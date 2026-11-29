import { SpillGuard, spillGuardOptions } from './spillGuard.mjs';
import { randomUUID } from 'node:crypto';
import { admission, commitNeedMiB, residencyChoice, textLatencyDecision } from './policy.mjs';
import { measuredRamMiB } from './ramEstimates.mjs';
import { speculativeTag, sleepsLight } from './backend.mjs';
import { memberCacheOptions } from './memberCache.mjs';
import { estimateNeedMiB, modelIdentities, estimateRamMiB } from './models.mjs';
import { footprintKey, observedFootprint, FOOTPRINT_REVISION } from './footprints.mjs';
import { creditedSnapshot, imageResidency, residentCredit, IMAGE_IDLE_GRACE_MS } from './imageResidency.mjs';
import { LightStreamStats, comfyOom, learnedUseMiB, lightStreamOptions, noteStreamUse, retryBody, streamUseKey } from './lightStream.mjs';

export const RAM_REFUSAL = /Insufficient (physical RAM|commit) headroom/;
export const TIMING_WINDOW = 15;

export function median(values) {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return null;
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const fileStem = (name) => String(name).split(/[\\/]/).pop().replace(/\.(safetensors|gguf|ckpt|pt|pth|bin|onnx)$/i, '').slice(0, 60);

export function leaseKind(body = {}) {
    const files = Array.isArray(body.modelFiles) ? body.modelFiles : [];
    const main = files.find((file) => file?.kind === 'checkpoints') ?? files.find((file) => file?.kind === 'diffusionModels') ?? files[0];
    let recipe = null;
    if (typeof body.workflowKey === 'string') {
        try { const parsed = JSON.parse(body.workflowKey); if (parsed && typeof parsed.recipe === 'string') recipe = parsed.recipe.slice(0, 40); }
        catch { if (body.workflowKey.length <= 40 && !main) recipe = body.workflowKey; }
    }
    const model = main ? `${main.kind === 'checkpoints' ? 'checkpoint' : main.kind === 'diffusionModels' ? 'diffusion' : main.kind}:${fileStem(main.name)}` : 'no-model';
    const size = Number.isFinite(body.width) && Number.isFinite(body.height) ? `${body.width}x${body.height}${body.hires === true ? '+hires' : ''}` : null;
    return [model, recipe, size].filter(Boolean).join(' ');
}

export const timingProfile = (config, profile) => { const tag = speculativeTag(config); return tag ? `${profile}+${tag}` : profile; };

export class ResidencyScheduler {
    constructor({ config, backend, snapshot, queue, freeImages, startComfy, saveFootprints, footprints = {}, timings = {}, saveTimings = async () => {}, runtime = async () => ({ id: 'unknown', streaming: false }), log = () => {}, comfyPid = () => null, comfy = null }) {
        Object.assign(this, { config, backend, snapshot, queue, freeImages, startComfy, saveFootprints, footprints, timings, saveTimings, runtime, log, comfyPid, comfy });
        lightStreamOptions(config);
        this.lightStream = new LightStreamStats();
        const spillOptions = spillGuardOptions(config);
        this.spillGuard = spillOptions ? new SpillGuard(spillOptions) : null;
        this.spill = { events: [], backoffMiB: 0, textSpilled: false };
        this.residentImages = null;
        this.imagesNeedRelease = false;
        this.imageReleaseTargetMiB = null;
        this.warmImageRam = null;
        this.freeImages = async (options = {}) => {
            this.residentImages = null;
            this.imagesNeedRelease = true;
            await this.checkSleepingText();
            const release = () => freeImages({ ...options, maxUsedGpuMiB: options.maxUsedGpuMiB ?? this.imageReleaseTargetMiB, otherMiB: (snapshot) => this.textHeldMiB(snapshot) });
            let result;
            try {
                try { result = await release(); }
                catch (error) {
                    if (RAM_REFUSAL.test(error.message) || !this.backend.status().sleeping || !this.backend.dropSleeping) throw error;
                    this.log(`image release: GPU memory stayed above ComfyUI's release target while text slept, so the sleeping text server is stopped (member cache dropped) and the release retried: ${error.message}`);
                    await this.backend.dropSleeping();
                    result = await release();
                }
            } catch (error) {
                this.releaseFailures = (this.releaseFailures ?? 0) + 1;
                if (!RAM_REFUSAL.test(error.message) && this.imageReleaseTargetMiB !== null && this.releaseFailures >= (this.config.releaseGiveUpAfter ?? 3)) {
                    this.lastReleaseGiveUp = { at: new Date().toISOString(), targetMiB: Math.round(this.imageReleaseTargetMiB), failures: this.releaseFailures, error: error.message };
                    this.log(`image release: ${this.releaseFailures} releases in a row missed the ${Math.round(this.imageReleaseTargetMiB)} MiB target; the next one needs only ComfyUI's own release and the text load's admission`);
                    this.imageReleaseTargetMiB = null;
                    this.releaseFailures = 0;
                }
                throw error;
            }
            this.releaseFailures = 0;
            this.imagesNeedRelease = false;
            this.imageReleaseTargetMiB = null;
            this.lastCacheMode = result?.mode ?? null;
            if (this.lastCacheMode !== 'ram-warm') this.warmImageRam = null;
            return result;
        };
        this.pending = [];
        this.activeText = 0;
        this.activeLanes = new Set();
        this.arrivals = new Set();
        this.burst = null;
        this.burstStats = { opened: 0, finished: 0, closed: 0, expired: 0, heldReloads: 0 };
        this.replyWaits = { replies: 0, cold: 0, coldMs: [], last: null };
        this.imagePending = false;
        this.lease = null;
        this.manualHold = false;
        this.restoring = false;
        this.lastLeaseAt = null;
        this.lastImageRequestAt = null;
        this.lastDecision = null;
        this.lastResidency = null;
        this.lastNeedGpuMiB = null;
        this.lastError = null;
        this.releasing = null;
        this.lastTextDecision = null;
        this.lastWorkflow = null;
        this.lastCacheMode = null;
        this.reloadFailures = 0;
        this.reloadRetryAt = null;
        this.servedText = 0;
        this.imageQueued = null;
        this.ramShort = null;
    }

    openBurst({ count, ttlMs, kind } = {}, now = Date.now()) {
        if (!Number.isInteger(count) || count < 1 || count > 64) throw new Error('A burst needs count 1..64 (image leases still to come).');
        if (this.config.imageBursts !== true) return { burst: null, reason: 'imageBursts is off in the controller config.' };
        const maxMs = this.config.burstMaxMs ?? 600000;
        const ttl = Number.isInteger(ttlMs) ? Math.min(Math.max(ttlMs, 5000), maxMs) : (this.config.burstDefaultMs ?? 120000);
        if (this.burst) this.burstStats.closed += 1;
        this.burst = { id: randomUUID(), remaining: count, until: now + ttl, kind: typeof kind === 'string' ? kind.slice(0, 40) : null };
        this.burstStats.opened += 1;
        return { burst: this.burst.id, remaining: count, until: new Date(this.burst.until).toISOString() };
    }

    closeBurst(id, reason = 'closed') {
        if (!this.burst || (id && this.burst.id !== id)) return false;
        this.burst = null;
        this.burstStats[reason] = (this.burstStats[reason] ?? 0) + 1;
        return true;
    }

    burstOpen(now = Date.now()) {
        if (!this.burst) return false;
        if (now < this.burst.until) return true;
        this.closeBurst(null, 'expired');
        return false;
    }

    noteReplyWait({ waitedMs, cold }) {
        const waits = this.replyWaits;
        waits.replies += 1;
        if (cold) { waits.cold += 1; waits.coldMs.push(Math.round(waitedMs)); if (waits.coldMs.length > 50) waits.coldMs.shift(); }
        waits.last = { at: new Date().toISOString(), waitedMs: Math.round(waitedMs), cold: Boolean(cold) };
    }

    replyWaitStatus() {
        const waits = this.replyWaits;
        const sorted = [...waits.coldMs].sort((a, b) => a - b);
        return { replies: waits.replies, waitedOnReload: waits.cold, share: waits.replies ? Number((waits.cold / waits.replies).toFixed(3)) : null,
            reloadWaitP50Ms: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null, reloadWaitMaxMs: sorted.length ? sorted[sorted.length - 1] : null, last: waits.last };
    }

    async keepResident(now = Date.now()) {
        if (this.config.keepTextResident === false || this.restoring || this.lease || this.imagePending || this.imageQueued || this.activeText || this.manualHold || this.pending.length) return;
        const state = this.backend.status();
        if (state.pid || state.loading) return;
        if (this.burstOpen(now)) { if (this.lastHeldLease !== this.lastLeaseAt) { this.lastHeldLease = this.lastLeaseAt; this.burstStats.heldReloads += 1; } return; }
        if (this.lastLeaseAt && now - this.lastLeaseAt < (this.config.textReloadGraceMs ?? 5000)) return;
        if (this.imagesCooling(now)) return;
        if (this.reloadRetryAt && now < this.reloadRetryAt) return;
        this.restoring = true;
        const name = this.backend.desiredProfile ?? this.config.defaultProfile;
        try {
            await this.freeImages({ ramRequiredMiB: this.config.profiles?.[name]?.estimatedRamMiB ?? 6500 });
            await this.backend.load(name, { fitTarget: null });
            this.reloadFailures = 0; this.reloadRetryAt = null; this.lastError = null;
        } catch (error) {
            this.lastError = error.message;
            this.reloadFailures += 1;
            const backoffMs = Math.min(this.config.textReloadMaxBackoffMs ?? 60000, 5000 * 2 ** (this.reloadFailures - 1));
            this.reloadRetryAt = Date.now() + (error.commitShort ? Math.max(backoffMs, this.config.textCommitRetryMs ?? 600000) : backoffMs);
        } finally { this.restoring = false; void this.pump(); }
    }

    text(run, signal, budget = null, lane = 'side', { requeue = false } = {}) {
        if (this.manualHold) return Promise.reject(new Error('Text is manually unloaded. Select Automatic or Load text in the tray.'));
        if (!requeue && this.pending.length >= this.config.maxQueue) return Promise.reject(new Error('Local text queue is full.'));
        return new Promise((resolve, reject) => {
            const entry = { run, resolve, reject, signal, budget, lane: lane === 'chat' ? 'chat' : 'side', idle: lane === 'idle', timer: null, abort: null };
            const remove = (error) => { this.pending = this.pending.filter((row) => row !== entry); this.cleanup(entry); reject(error); };
            entry.abort = () => remove(new Error('Queued request was cancelled.'));
            entry.timer = setTimeout(() => remove(new Error('Local resource queue deadline exceeded.')), this.config.queueTimeoutMs);
            signal?.addEventListener('abort', entry.abort, { once: true });
            if (signal?.aborted) { entry.abort(); return; }
            if (requeue) { const lastChat = this.pending.findLastIndex((row) => row.lane === 'chat'); this.pending.splice(lastChat + 1, 0, entry); }
            else this.pending.push(entry);
            if (!entry.idle && !requeue) this.notifyArrival(entry.lane);
            void this.pump();
        });
    }

    onArrival(listener) { this.arrivals.add(listener); return () => this.arrivals.delete(listener); }

    notifyArrival(lane) { for (const listener of [...this.arrivals]) { try { listener(lane); } catch { this.arrivals.delete(listener); } } }

    cleanup(entry) { clearTimeout(entry.timer); entry.signal?.removeEventListener('abort', entry.abort); }

    concurrentLanes() {
        const lanes = this.config.slots;
        if (!lanes || lanes.enabled === false || !(lanes.count >= 2) || lanes.concurrent === false) return false;
        const state = this.backend.status();
        return Boolean(state.pid) && !state.loading && state.fitTargetMiB == null && !this.imagesNeedRelease;
    }

    chatFirstOn() { return this.config.chatFirst === true || Boolean(this.config.slots?.count >= 2 && this.config.slots?.enabled !== false); }

    chatNext() { return this.chatFirstOn() ? this.pending.some((row) => row.lane === 'chat') : this.pending[0]?.lane === 'chat'; }

    nextEntry() {
        const chatFirst = this.chatFirstOn();
        const free = (row) => !this.activeLanes.has(row.lane);
        if (chatFirst) { const chat = this.pending.findIndex((row) => row.lane === 'chat' && free(row)); if (chat >= 0) return chat; }
        return this.pending.findIndex(free);
    }

    async pump() {
        if (this.imagePending || this.lease || this.manualHold || this.restoring || (this.imageQueued && this.imageTurn())) return;
        if (this.activeText && !this.concurrentLanes()) return;
        const at = this.nextEntry();
        if (at < 0) return;
        const [entry] = this.pending.splice(at, 1);
        this.cleanup(entry);
        if (entry.signal?.aborted) { entry.reject(new Error('Request cancelled.')); void this.pump(); return; }
        const alone = this.activeText === 0;
        this.activeText += 1;
        this.activeLanes.add(entry.lane);
        if (!alone) this.overlapped = (this.overlapped ?? 0) + 1;
        void this.pump();
        try {
            const state = this.backend.status();
            if (alone && state.fitTargetMiB != null && this.config.residencyObjective !== 'switch') {
                this.lastTextDecision = textLatencyDecision({ budget: entry.budget, timings: this.timings, profile: timingProfile(this.config, state.profile), fitTarget: state.fitTargetMiB });
                if (this.lastTextDecision.restore) await this.restoreText();
            }
            if (alone && this.imagesNeedRelease) {
                const name = this.backend.desiredProfile ?? this.config.defaultProfile;
                await this.freeImages({ ramRequiredMiB: state.pid ? 0 : this.config.profiles?.[name]?.estimatedRamMiB ?? 6500 });
            }
            entry.resolve(await entry.run());
        }
        catch (error) { this.lastError = error.message; entry.reject(error); }
        finally { this.activeText -= 1; this.activeLanes.delete(entry.lane); if (!entry.idle) { this.servedText += 1; this.lastTextEndAt = Date.now(); } void this.pump(); }
    }

    async needFor(body, key) {
        const footprint = key ? this.footprints[key] : null;
        const measured = Number.isFinite(footprint?.gpuMiB) ? footprint.gpuMiB : null;
        const verified = footprint?.revision === FOOTPRINT_REVISION && footprint.verified && measured !== null ? measured : 0;
        if (Number.isFinite(body?.needGpuMiB) && body.needGpuMiB > 0) return Math.ceil(Math.max(verified, Number(body.needGpuMiB)));
        if (Array.isArray(body?.modelFiles) && body.modelFiles.length && this.config.modelDirs) {
            try {
                return Math.ceil(Math.max(verified, await estimateNeedMiB({ modelDirs: this.config.modelDirs, files: body.modelFiles,
                    width: body.width, height: body.height, hires: body.hires })));
            } catch (error) { this.lastError = error.message; }
        }
        if (measured !== null) return Math.ceil(measured);
        return Math.ceil(this.config.defaultImageMiB ?? 12000);
    }

    imageTurn() {
        const queued = this.imageQueued;
        if (!queued) return true;
        if (this.config.replyBeforeImage === true && this.pending.some((row) => row.lane === 'chat') && Date.now() - queued.at < (this.config.imageFairWaitMs ?? 45000)) return false;
        return this.servedText - queued.served >= (this.config.imageFairTextRequests ?? 3) || Date.now() - queued.at >= (this.config.imageFairWaitMs ?? 45000);
    }

    textHeldMiB(snapshot) { return this.backend.heldMiB?.(snapshot) ?? 0; }

    releaseTarget(lease) { return lease.before.gpus[0].usedMiB - (lease.textHeldMiB ?? 0) + 512; }

    async checkSleepingText(reading = null) {
        if (!this.backend.status().sleeping || !this.backend.checkSleeping) return null;
        let stray = null;
        try { stray = await this.backend.checkSleeping(reading); } catch (error) { this.lastError = error.message; }
        if (stray) this.log(`text sleep: the sleeping text server (pid ${stray.pid}) holds ${stray.heldMiB} MiB of GPU memory, so it was woken outside the controller; stopped it, text reloads on the next request`);
        return stray;
    }

    async dropSleepingForRam(needRamMiB) {
        if (!this.backend.status().sleeping || !this.backend.dropSleeping) return 0;
        const floor = Math.max(needRamMiB + (this.config.reserves?.ramMiB ?? 0), this.config.keepCacheRamFloorMiB ?? 10240);
        let reading = await this.snapshot({ fresh: true }).catch(() => null);
        let available = reading?.host?.availableMiB;
        if (Number.isFinite(available) && available >= floor) return 0;
        const spilled = this.onSpillForRam && Number.isFinite(available) ? await this.onSpillForRam({ needRamMiB, availableMiB: available, floorMiB: floor }).catch((error) => { this.lastError = error.message; return null; }) : null;
        if (spilled?.freedMiB > 0) {
            reading = await this.snapshot({ fresh: true }).catch(() => null);
            available = reading?.host?.availableMiB;
            if (Number.isFinite(available) && available >= floor) {
                this.log(`text sleep: spilled ${spilled.spilled} member cache entries (${spilled.freedMiB} MiB) to disk in ${spilled.wallMs} ms instead of dropping the sleeping text server; host RAM ${Math.round(available)} MiB`);
                return 0;
            }
        }
        this.log(`text sleep: dropping the sleeping text server and its member cache, host RAM ${Number.isFinite(available) ? Math.round(available) : 'unreadable'} MiB is under ${floor} MiB for this image`);
        const freed = await this.backend.dropSleeping();
        this.onSleepingDropped?.();
        return freed;
    }

    ramShortError(detail) {
        const error = new Error(`Image admission refused: ${detail} Host RAM is short for this image; the render waits and retries when RAM frees up, and the reserve is kept.`);
        error.retryable = true;
        return error;
    }

    async noteRamShort(before, detail) {
        let after = null;
        try { after = (await this.snapshot({ fresh: true }))?.host?.availableMiB ?? null; } catch (error) { this.lastError = error.message; }
        this.ramShort = { at: Date.now(), freedMiB: Number.isFinite(after) && Number.isFinite(before) ? Math.max(0, after - before) : 0, detail };
        this.recordResidency({ decision: 'ram-short', reason: `Host RAM is short: ${detail}`, admittedReadings: { gpuFreeMiB: null, ramAvailableMiB: after } });
        return this.ramShortError(detail);
    }

    async reserve(body = {}) {
        if (this.lease || this.imagePending || this.imageQueued) throw new Error('An image batch already owns the local GPU.');
        this.lastImageRequestAt = Date.now();
        const deadline = Date.now() + this.config.queueTimeoutMs;
        this.imageQueued = { at: Date.now(), served: this.servedText };
        this.notifyArrival('image');
        try {
            while (this.restoring || ((this.activeText || (this.pending.length && !this.manualHold)) && !this.imageTurn())) {
                if (Date.now() > deadline) throw new Error('The text generation did not finish before the image deadline.');
                await new Promise((resolve) => setTimeout(resolve, 25));
            }
        } finally { this.imageQueued = null; }
        this.imagePending = true;
        try {
            while (this.activeText || this.restoring) {
                if (Date.now() > deadline) throw new Error('The text generation did not finish before the image deadline.');
                await new Promise((resolve) => setTimeout(resolve, 100));
            }
            await this.startComfyFor(body);
            const queue = await this.queue();
            if (queue.queue_running?.length || queue.queue_pending?.length) throw new Error('ComfyUI has an existing job; the controller will not interrupt it.');
            const key = typeof body.workflowKey === 'string' && body.workflowKey.length < 20000 ? body.workflowKey : null;
            const runtime = await this.runtime();
            const models = body.modelFiles?.length && this.config.modelDirs ? await modelIdentities(this.config.modelDirs, body.modelFiles) : [];
            const identity = { workflowKey: key, runtime, models,
                text: this.backend.status().pid ? { profile: this.backend.status().profile, fitTarget: this.backend.status().fitTargetMiB } : null };
            const memory = await this.imageMemory(identity);
            identity.cacheState = memory.credit ? 'gpu-warm' : this.lastWorkflow === key && this.lastCacheMode === 'ram-warm' ? 'warm-possible' : 'cold-or-unknown';
            let observedKey = key ? footprintKey(identity) : null;
            let needGpuMiB = Math.max(await this.needFor(body, observedKey), memory.credit ? this.residentImages?.gpuMiB ?? 0 : 0);
            const footprint = observedKey ? this.footprints[observedKey] : null;
            let { needRamMiB, ramSource } = this.ramNeed({ body, footprint, models, runtime, resident: memory.credit ? this.residentImages : null });
            const benchmarkMode = this.config.experiments ? body.benchmarkMode : null;
            let snapshot = memory.snapshot;
            if (this.onImageRam) {
                try { if (await this.onImageRam({ needRamMiB, availableMiB: snapshot?.host?.availableMiB ?? null }) > 0) snapshot = await this.snapshot({ fresh: true }); }
                catch (error) { this.lastError = error.message; }
            }
            let decision;
            let lightNote = '';
            let lightStream = null;
            let besideSleeper = false;
            if (memory.credit && (benchmarkMode === 'swap' || !admission(creditedSnapshot(snapshot, memory.credit), { gpuMiB: needGpuMiB, ramMiB: needRamMiB }, this.config.reserves).allowed)) {
                await this.freeImages();
                memory.credit = null;
                snapshot = await this.snapshot({ fresh: true });
                needGpuMiB = await this.needFor(body, null);
                ({ needRamMiB, ramSource } = this.ramNeed({ body, models, runtime }));
            }
            const room = needGpuMiB + this.config.reserves.gpuMiB;
            const textState = this.backend.status();
            const textResident = Boolean(textState.pid);
            const needCommitMiB = () => commitNeedMiB(this.config, { gpuMiB: needGpuMiB, ramMiB: needRamMiB, growthMiB: this.backend.status().pid ? this.textGrowthMiB() : 0 });
            const choice = residencyChoice({ snapshot: creditedSnapshot(snapshot, memory.credit), needGpuMiB, needRamMiB, needCommitMiB: needCommitMiB(), reserves: this.config.reserves, textResident });
            let reason = choice.reason;
            if (memory.credit) reason += ` Reusing ${Math.round(memory.credit.gpuMiB)} MiB of resident image GPU allocations.`;
            this.lastResidency = { decision: 'deciding', kind: leaseKind(body), reason, textResident, textProfile: textState.profile ?? null, needGpuMiB, needRamMiB, ramSource,
                reserves: { ...this.config.reserves }, readings: { ...choice.readings, gpuFreeMiB: snapshot?.gpus?.[0]?.freeMiB ?? null, ramAvailableMiB: snapshot?.host?.availableMiB ?? null },
                residentCredit: memory.credit, shortBy: choice.shortBy, at: new Date().toISOString() };
            const fits = () => admission(creditedSnapshot(snapshot, this.residentImages ? memory.credit : null), { gpuMiB: needGpuMiB, ramMiB: needRamMiB, commitMiB: needCommitMiB() }, this.config.reserves);
            const ramMemory = this.ramShort && Date.now() - this.ramShort.at < (this.config.ramShortMemoryMs ?? 600000) ? this.ramShort : null;
            const ramBefore = choice.readings?.ramAvailableMiB ?? null;
            const freeFor = async (ramRequiredMiB) => {
                try { await this.freeImages({ ramRequiredMiB }); }
                catch (error) { throw RAM_REFUSAL.test(error.message) ? await this.noteRamShort(ramBefore, error.message.replace(/^Image memory admission refused after GPU release\.\s*/, '')) : error; }
            };
            if (body.background === true && textResident && !choice.keep && benchmarkMode !== 'swap' && this.textRecent()
                && !this.streams({ snapshot, runtime, models, needRamMiB })) {
                const idleS = Math.round((this.config.backgroundTextIdleMs ?? 60000) / 1000);
                this.recordResidency({ decision: 'text-busy', reason: `Background image waits: it would unload the text model, which answered in the last ${idleS} s or has work queued; text stays loaded.`,
                    admittedReadings: { gpuFreeMiB: snapshot?.gpus?.[0]?.freeMiB ?? null, ramAvailableMiB: snapshot?.host?.availableMiB ?? null } });
                const error = new Error(`Image admission deferred: a background image waits for the text model to go idle (${idleS} s without a request); text stays loaded.`);
                error.retryable = true;
                throw error;
            }
            if (choice.keep && benchmarkMode !== 'swap') {
                decision = 'retain-text';
            } else if (benchmarkMode !== 'swap' && this.streams({ snapshot, runtime, models, needRamMiB })) {
                decision = 'stream-image';
                reason = `${choice.reason} Streaming the image beside text instead.`;
            } else if (benchmarkMode !== 'swap' && textResident && sleepsLight(this.config)
                && this.noteLightSleep(this.lightSleepCheck(snapshot, needGpuMiB, memory.credit, this.lightSleepFreesMiB())).fits) {
                await this.backend.unload({ keepCache: true, light: true });
                snapshot = await this.snapshot({ fresh: true });
                const asleep = this.backend.status().sleeping?.light === true;
                const measured = this.noteLightSleep({ ...this.lightSleepCheck(snapshot, needGpuMiB, this.residentImages ? memory.credit : null, 0), stage: 'measured' });
                if (asleep && measured.fits && fits().allowed) {
                    decision = 'sleep-context';
                    reason = `${choice.reason} Text contexts freed, weights kept on the GPU: ${measured.freeMiB} MiB free covers image ${needGpuMiB} + reserve ${measured.reserveMiB} MiB.`;
                } else {
                    if (this.backend.status().sleeping) await this.backend.dropSleeping();
                    await this.dropSleepingForRam(needRamMiB);
                    await freeFor(needRamMiB);
                    snapshot = await this.snapshot({ fresh: true });
                    decision = 'swap-text';
                    lightNote = ` A light sleep left ${measured.freeMiB ?? '?'} MiB free, short of image ${needGpuMiB} + reserve ${measured.reserveMiB} MiB; text was stopped.`;
                }
            } else if (benchmarkMode !== 'swap' && textResident && textState.fitTargetMiB == null && sleepsLight(this.config)
                && (lightStream = this.lightStreamPlan({ snapshot, runtime, models, needRamMiB, credit: memory.credit, identity }))?.fits) {
                await this.backend.unload({ keepCache: true, light: true });
                snapshot = await this.snapshot({ fresh: true });
                const asleep = this.backend.status().sleeping?.light === true;
                lightStream = this.noteLightStream({ ...this.lightStreamCheck(snapshot, lightStream, 0), stage: 'measured' });
                if (asleep && lightStream.fits) {
                    decision = 'sleep-context';
                    besideSleeper = true;
                    reason = `${choice.reason} Text contexts freed, weights kept on the GPU; the image streams beside them: ${lightStream.freeMiB} MiB free covers stream need ${lightStream.needMiB} + margin ${lightStream.marginMiB} MiB.`;
                } else {
                    if (this.backend.status().sleeping) await this.backend.dropSleeping();
                    await this.dropSleepingForRam(needRamMiB);
                    await freeFor(needRamMiB);
                    snapshot = await this.snapshot({ fresh: true });
                    decision = 'swap-text';
                    lightNote = ` A light sleep left ${lightStream.freeMiB ?? '?'} MiB free, short of stream need ${lightStream.needMiB} + margin ${lightStream.marginMiB} MiB; text was stopped.`;
                }
            } else if (ramMemory && textResident && Number.isFinite(ramBefore) && ramBefore + ramMemory.freedMiB < needRamMiB + this.config.reserves.ramMiB) {
                const detail = `Insufficient physical RAM headroom. RAM available ${Math.round(ramBefore)} MiB, about ${Math.round(ramMemory.freedMiB)} MiB more after unloading text; workload ${needRamMiB} + reserve ${this.config.reserves.ramMiB} MiB.`;
                this.recordResidency({ decision: 'ram-short', reason: `Host RAM is short; text kept loaded: ${detail}`, admittedReadings: { gpuFreeMiB: snapshot?.gpus?.[0]?.freeMiB ?? null, ramAvailableMiB: ramBefore } });
                throw this.ramShortError(detail);
            } else if (benchmarkMode !== 'swap' && textResident && room <= (this.config.shedCeilingMiB ?? 13000) && (benchmarkMode === 'shed' || this.shouldShed(room, body.nextTextTokens))) {
                try {
                    await this.backend.load(this.backend.desiredProfile ?? this.config.defaultProfile, { fitTarget: room });
                    snapshot = await this.snapshot({ fresh: true });
                    if (fits().allowed) { decision = 'shed-text'; reason = `${choice.reason} Text reloaded smaller to leave room.`; }
                } catch (error) {
                    if (!/memory|RAM|headroom/.test(error.message)) throw error;
                    this.lastError = error.message;
                }
                if (!decision) {
                    await this.backend.unload({ keepCache: true }); await this.dropSleepingForRam(needRamMiB); await freeFor(needRamMiB);
                    snapshot = await this.snapshot({ fresh: true }); decision = 'swap-text';
                }
            } else {
                await this.backend.unload({ keepCache: true });
                await this.dropSleepingForRam(needRamMiB);
                await freeFor(needRamMiB);
                snapshot = await this.snapshot({ fresh: true });
                decision = 'swap-text';
                if (benchmarkMode === 'swap') reason = 'Benchmark forced a swap.';
            }
            if (decision === 'swap-text' && textResident && benchmarkMode !== 'swap') reason = `Swapped text out. ${choice.reason}`;
            const light = this.lastResidency.lightSleep;
            if (light?.stage === 'estimate' && !light.fits && !lightNote && !besideSleeper) lightNote = ` Light sleep skipped: about ${light.freeMiB ?? '?'} MiB free after it, short of image ${needGpuMiB} + reserve ${light.reserveMiB} MiB.`;
            if (light?.stream?.stage === 'estimate' && !light.stream.fits) lightNote += ` Streaming beside a light sleeper skipped: about ${light.stream.freeMiB ?? '?'} MiB free after it, short of stream need ${light.stream.needMiB} + margin ${light.stream.marginMiB} MiB.`;
            reason += lightNote;
            const admitted = decision === 'stream-image' ? { allowed: this.streams({ snapshot, runtime, models, needRamMiB }), reason: 'Streaming headroom changed.' }
                : besideSleeper ? { allowed: lightStream.fits, reason: 'Streaming headroom changed after the light sleep.' } : fits();
            const admittedReadings = { gpuFreeMiB: snapshot?.gpus?.[0]?.freeMiB ?? null, ramAvailableMiB: snapshot?.host?.availableMiB ?? null };
            if (!admitted.allowed && RAM_REFUSAL.test(admitted.reason)) throw await this.noteRamShort(ramBefore, `${admitted.reason} RAM available ${Math.round(admittedReadings.ramAvailableMiB ?? -1)} MiB; workload ${needRamMiB} + reserve ${this.config.reserves.ramMiB} MiB.`);
            if (!admitted.allowed) {
                this.recordResidency({ decision: 'refused', reason: `Image admission refused: ${admitted.reason}`, admittedReadings });
                throw new Error(`Image admission refused: ${admitted.reason}`);
            }
            this.ramShort = null;
            this.recordResidency({ decision, reason, admittedReadings });
            this.lastDecision = decision;
            this.lastError = null;
            this.lastNeedGpuMiB = needGpuMiB;
            this.lastLeaseAt = Date.now();
            const residentText = this.backend.status();
            identity.text = residentText.pid ? { profile: residentText.profile, fitTarget: residentText.fitTargetMiB } : null;
            if (!this.residentImages && identity.cacheState === 'gpu-warm') identity.cacheState = this.lastCacheMode === 'ram-warm' ? 'warm-possible' : 'cold-or-unknown';
            observedKey = key ? footprintKey(identity) : null;
            this.lease = { id: randomUUID(), at: Date.now(), touched: Date.now(), key: observedKey, workflowKey: key, identity, before: creditedSnapshot(snapshot, this.residentImages ? memory.credit : null),
                peakGpu: snapshot.gpus[0].usedMiB, lowRam: snapshot.host.availableMiB, lowCommit: snapshot.host.commitFreeMiB,
                lowGpu: snapshot.gpus[0].freeMiB, highCadence: snapshot.highCadence === true, seenJob: false, decision, needGpuMiB, needRamMiB,
                textHeldMiB: residentText.pid ? this.textHeldMiB(snapshot) : 0, trace: [], kind: this.lastResidency?.kind ?? leaseKind(body) };
            if (besideSleeper) {
                this.lease.lightStream = { useKey: lightStream.useKey, needMiB: lightStream.needMiB, learnedMiB: lightStream.learnedMiB, marginMiB: lightStream.marginMiB,
                    freeAtAdmissionMiB: snapshot.gpus[0].freeMiB, beforeUsedMiB: snapshot.gpus[0].usedMiB, oomRetry: lightStreamOptions(this.config)?.oomRetry !== false, handled: new Set(), retried: false, lowGpuMiB: null };
                this.lightStream.leases += 1;
            }
            return { lease: this.lease.id, brokered: true, decision };
        } catch (error) {
            this.lastError = error.message;
            if (this.lastResidency?.decision === 'deciding') this.lastResidency = { ...this.lastResidency, decision: error.retryable ? 'ram-short' : 'error', reason: error.message };
            throw error;
        }
        finally { this.imagePending = false; if (!this.lease) void this.pump(); }
    }

    async imageMemory(identity) {
        let snapshot = await this.snapshot({ fresh: true });
        const credit = this.config.imageCacheMode === 'evict' ? null : residentCredit(this.residentImages, identity, snapshot, this.config.reserves);
        if (this.imagesNeedRelease && !credit) {
            await this.freeImages();
            snapshot = await this.snapshot({ fresh: true });
        }
        return { snapshot, credit };
    }

    ramNeed({ body, footprint, models, runtime, resident = null }) {
        const requested = Number.isFinite(body.needRamMiB) && body.needRamMiB >= 0 ? body.needRamMiB : 0;
        const measured = footprint?.revision === FOOTPRINT_REVISION && footprint.verified && Number.isFinite(footprint.ramMiB) ? { ramMiB: footprint.ramMiB, source: 'footprint' } : null;
        const retained = Number.isFinite(resident?.ramMiB) ? { ramMiB: resident.ramMiB, source: 'resident-observation' } : null;
        const table = measured || retained ? null : measuredRamMiB({ models, width: body.width, height: body.height, hires: body.hires === true, streaming: runtime?.streaming === true, rows: this.config.ramEstimates });
        const estimate = measured ?? retained ?? table ?? (models.length ? { ramMiB: estimateRamMiB({ weightMiB: models.reduce((sum, row) => sum + row.weightsMiB, 0),
            width: body.width, height: body.height, hires: body.hires, streaming: runtime?.streaming }), source: 'loader-estimate' } : { ramMiB: this.config.defaultImageRamMiB ?? 8192, source: 'default' });
        return requested > estimate.ramMiB ? { needRamMiB: Math.ceil(requested), ramSource: 'request' } : { needRamMiB: Math.ceil(estimate.ramMiB), ramSource: estimate.source };
    }

    streamEligible({ runtime, models }) {
        const policy = this.config.streamImages;
        if (!policy?.enabled || !runtime?.streaming) return false;
        if (!models.length || models.some((row) => !(policy.kinds ?? ['checkpoints']).includes(row.kind))) return false;
        return models.reduce((sum, row) => sum + row.weightsMiB, 0) <= (policy.maxWeightMiB ?? 8192);
    }

    lightStreamPlan({ snapshot, runtime, models, needRamMiB, credit, identity }) {
        const options = lightStreamOptions(this.config);
        if (!options || !this.streamEligible({ runtime, models })) return null;
        const useKey = streamUseKey(identity);
        const learnedMiB = learnedUseMiB(this.footprints[useKey]);
        const floorMiB = this.config.streamImages.minFreeGpuMiB ?? 2400;
        const base = { useKey, needMiB: Math.max(floorMiB, learnedMiB ?? 0), floorMiB, learnedMiB, marginMiB: options.marginMiB, needRamMiB };
        return this.noteLightStream(this.lightStreamCheck(creditedSnapshot(snapshot, credit), base, this.lightSleepFreesMiB()));
    }

    lightStreamCheck(snapshot, base, freesMiB) {
        const gpu = snapshot?.gpus?.[0];
        const freeMiB = Number.isFinite(gpu?.freeMiB) ? Math.round(gpu.freeMiB + freesMiB) : null;
        const reading = freeMiB === null ? null : { ...snapshot, gpus: [{ ...gpu, freeMiB }, ...snapshot.gpus.slice(1)] };
        const fits = reading !== null && admission(reading, { gpuMiB: base.needMiB, ramMiB: base.needRamMiB }, { gpuMiB: base.marginMiB, ramMiB: this.config.reserves.ramMiB }).allowed;
        return { ...base, stage: 'estimate', freeMiB, predictedMinMiB: freeMiB === null ? null : freeMiB - base.needMiB, fits };
    }

    noteLightStream(check) {
        if (this.lastResidency) this.lastResidency = { ...this.lastResidency, lightSleep: { ...(this.lastResidency.lightSleep ?? {}), stream: { ...check, useKey: undefined } } };
        return check;
    }

    async watchStreamOom(lease) {
        const stream = lease.lightStream;
        if (!this.comfy?.recent) return;
        const history = await this.comfy.recent(8);
        for (const [id, item] of Object.entries(history ?? {})) {
            if (this.lease !== lease || stream.handled.has(id)) continue;
            const started = (item?.status?.messages ?? []).find((entry) => Array.isArray(entry) && entry[0] === 'execution_start')?.[1]?.timestamp;
            if (!(started >= lease.at)) continue;
            const oom = comfyOom(item);
            if (!oom) { if (item?.status?.completed !== undefined) stream.handled.add(id); continue; }
            stream.handled.add(id);
            await this.retryStreamOom(lease, id, item, oom);
        }
    }

    async retryStreamOom(lease, id, item, oom) {
        const stream = lease.lightStream;
        const at = new Date().toISOString();
        if (stream.retried || !stream.oomRetry) {
            if (stream.retried) this.lightStream.oomAfterRetry += 1;
            this.lightStream.lastOom = { at, id, ...oom, retried: false, reason: stream.retried ? 'already-retried' : 'retry-off' };
            this.log(`light-sleep stream: ComfyUI ran out of GPU memory on ${id} (${oom.message}); not retried (${this.lightStream.lastOom.reason})`);
            return;
        }
        const body = retryBody(item, id);
        stream.retried = true;
        stream.lowGpuMiB = lease.lowGpu;
        if (!body) { this.lightStream.oomRetryFailed += 1; this.lightStream.lastOom = { at, id, ...oom, retried: false, reason: 'no-graph' }; return; }
        this.log(`light-sleep stream: ComfyUI ran out of GPU memory on ${id} (${oom.message}); stopping the sleeping text and retrying the job once as a full swap`);
        try {
            if (this.backend.status().sleeping) await this.backend.dropSleeping();
            const fresh = await this.snapshot({ fresh: true });
            if (this.lease !== lease) return;
            Object.assign(lease, { decision: 'swap-text', textHeldMiB: 0, before: fresh, peakGpu: fresh.gpus[0].usedMiB });
            await this.comfy.deleteHistory(id);
            await this.comfy.submit(body);
            this.lightStream.oomRetries += 1;
            this.lightStream.lastOom = { at, id, ...oom, retried: true };
            if (this.lastResidency) this.lastResidency = { ...this.lastResidency, decision: 'swap-text', reason: `${this.lastResidency.reason} ComfyUI ran out of GPU memory streaming beside the light sleeper; the job was retried once as a full swap.` };
        } catch (error) {
            this.lightStream.oomRetryFailed += 1;
            this.lastError = error.message;
            this.lightStream.lastOom = { at, id, ...oom, retried: false, reason: 'retry-failed', error: error.message };
        }
    }

    async noteStreamLease(lease) {
        const stream = lease.lightStream;
        if (!lease.seenJob && !stream.retried) return;
        const lowGpuMiB = stream.retried ? stream.lowGpuMiB : lease.lowGpu;
        const useMiB = stream.retried ? stream.freeAtAdmissionMiB : Math.max(0, lease.peakGpu - stream.beforeUsedMiB);
        this.footprints[stream.useKey] = noteStreamUse(this.footprints[stream.useKey], { useMiB, lowGpuMiB, freeAtAdmissionMiB: stream.freeAtAdmissionMiB, oom: stream.retried });
        if (Number.isFinite(lowGpuMiB) && lowGpuMiB < stream.marginMiB) this.lightStream.belowMargin += 1;
        this.lightStream.lastLease = { at: new Date().toISOString(), kind: lease.kind ?? null, needMiB: stream.needMiB, learnedMiB: stream.learnedMiB, marginMiB: stream.marginMiB,
            freeAtAdmissionMiB: Math.round(stream.freeAtAdmissionMiB), useMiB: Math.round(useMiB), lowGpuMiB: Number.isFinite(lowGpuMiB) ? Math.round(lowGpuMiB) : null, retried: stream.retried };
        try { await this.saveFootprints(this.footprints); } catch (error) { this.lastError = error.message; }
    }

    lightSleepCheck(snapshot, needGpuMiB, credit, freesMiB) {
        const reading = creditedSnapshot(snapshot, credit)?.gpus?.[0]?.freeMiB;
        const freeMiB = Number.isFinite(reading) ? Math.round(reading + freesMiB) : null;
        const reserveMiB = this.config.reserves.gpuMiB;
        return { stage: 'estimate', freeMiB, needGpuMiB, reserveMiB, leftMiB: freeMiB === null ? null : freeMiB - needGpuMiB, fits: freeMiB !== null && freeMiB - needGpuMiB >= reserveMiB };
    }

    noteLightSleep(check) {
        if (this.lastResidency) this.lastResidency = { ...this.lastResidency, lightSleep: check };
        return check;
    }

    recordResidency({ decision, reason, admittedReadings }) {
        const row = { ...this.lastResidency, decision, reason, admittedReadings };
        this.lastResidency = row;
        const mib = (value) => (Number.isFinite(value) ? Math.round(value) : '?');
        this.log(`lease ${decision} [${row.kind ?? 'unknown'}]: ${reason} (GPU free ${mib(row.readings?.gpuFreeMiB)} MiB, need ${row.needGpuMiB} + reserve ${row.reserves?.gpuMiB}; RAM available ${mib(row.readings?.ramAvailableMiB)} MiB, need ${row.needRamMiB} [${row.ramSource}] + reserve ${row.reserves?.ramMiB})`);
    }

    streams({ snapshot, runtime, models, needRamMiB }) {
        const text = this.backend.status();
        if (!text.pid || text.fitTargetMiB != null || !this.streamEligible({ runtime, models })) return false;
        const streamGpuMiB = this.config.streamImages.minFreeGpuMiB ?? 2400;
        return admission(snapshot, { gpuMiB: streamGpuMiB, ramMiB: needRamMiB, commitMiB: commitNeedMiB(this.config, { gpuMiB: streamGpuMiB, ramMiB: needRamMiB, growthMiB: this.textGrowthMiB() }) }, this.config.reserves).allowed;
    }

    textGrowthMiB() { return this.backend.cacheGrowthMiB?.() ?? 0; }

    textRecent(now = Date.now()) {
        return this.activeText > 0 || this.pending.length > 0 || (Number.isFinite(this.lastTextEndAt) && now - this.lastTextEndAt < (this.config.backgroundTextIdleMs ?? 60000));
    }

    async startComfyFor(body = {}) {
        try { await this.startComfy(); }
        catch (error) {
            if (error.commitShort !== true || !this.backend.status().pid) throw error;
            if (body.background === true) {
                this.log(`image start: ${error.message} Background work never puts the loaded text to sleep; text stays loaded.`);
                throw Object.assign(new Error(`${error.message} Background image work waits; the loaded text model keeps its memory.`), { commitShort: true });
            }
            const plan = await this.comfySleepPlan(error);
            if (!plan.admitted) {
                this.log(`image start: ${error.message} Text stays loaded: ${plan.reason}.`);
                throw Object.assign(new Error(`${error.message} The text model stays loaded: ${plan.reason}.`), { commitShort: true });
            }
            this.log(`image start: ${error.message} The text server sleeps for the image first (${plan.reason}), so the picture cannot take memory the text needs.`);
            await this.backend.unload({ keepCache: true });
            try { await this.startComfy(); }
            catch (second) {
                await this.wakeTextAfterImage(`the image server still did not start (${second.message})`);
                throw second;
            }
        }
    }

    async comfySleepPlan(error) {
        const freeMiB = error.freeMiB;
        const startMiB = Number.isFinite(error.needMiB) ? error.needMiB - (error.growthMiB ?? 0) : NaN;
        if (!Number.isFinite(freeMiB) || !Number.isFinite(startMiB)) return { admitted: false, reason: 'the commit reading is missing' };
        let snapshot = null;
        try { snapshot = await this.snapshot({ fresh: true }); } catch (failure) { this.lastError = failure.message; }
        const plan = this.backend.textCommitPlan?.(snapshot) ?? null;
        if (!Number.isFinite(plan?.freesMiB)) return { admitted: false, reason: 'how much commit the text frees is unknown' };
        const afterMiB = freeMiB + plan.freesMiB;
        const reserveMiB = this.config.reserves?.ramMiB ?? 0;
        if (afterMiB < startMiB) return { admitted: false, reason: `about ${afterMiB} MiB of commit would be free after the text ${plan.sleeps ? 'sleeps' : 'stops'} (${plan.freesFrom} ${plan.freesMiB} MiB), short of the image server's ${startMiB} MiB` };
        if (afterMiB < plan.returnMiB + reserveMiB) return { admitted: false, reason: `the text could not load again afterwards: about ${afterMiB} MiB of commit free, ${plan.returnMiB} + reserve ${reserveMiB} MiB needed` };
        return { admitted: true, reason: `about ${afterMiB} MiB free after it (${plan.freesFrom} ${plan.freesMiB} MiB) covers the image server's ${startMiB} MiB and the text's way back ${plan.returnMiB} + reserve ${reserveMiB} MiB` };
    }

    async wakeTextAfterImage(reason) {
        const name = this.backend.desiredProfile ?? this.config.defaultProfile;
        try {
            await this.backend.load(name, { fitTarget: null });
            this.log(`image start: text woke again because ${reason}.`);
        } catch (failure) {
            this.lastError = failure.message;
            this.log(`image start: text could not wake again after ${reason}: ${failure.message}`);
        }
    }

    lightStreamStatus() {
        let options = null;
        try { options = lightStreamOptions(this.config); } catch { options = null; }
        return this.lightStream.status(options);
    }

    lightSleepFreesMiB() { return memberCacheOptions(this.config)?.lightSleepFreesMiB ?? 2900; }

    renew(id) { if (this.lease?.id !== id) return false; this.lease.touched = Date.now(); return true; }

    shouldShed(room, budget = this.config.nextTextTokens ?? 256) {
        if (this.config.residencyObjective === 'switch') return true;
        const profile = this.backend.desiredProfile ?? this.config.defaultProfile;
        const timed = timingProfile(this.config, profile);
        const choice = textLatencyDecision({ budget, timings: this.timings, profile: timed, fitTarget: room });
        const reduced = this.timings[`${timed}:${room}`];
        return Number.isFinite(choice.retainedMs) && Number.isFinite(reduced?.loadMs) && reduced.loadMs + choice.retainedMs < choice.restoredMs;
    }

    async recordTiming(data) {
        const state = this.backend.status();
        const timing = data?.timings;
        if (!state.profile || !Number.isFinite(timing?.predicted_per_second) || timing.predicted_per_second <= 0 || timing.predicted_n < 8) return;
        const key = `${timingProfile(this.config, state.profile)}:${state.fitTargetMiB ?? 'full'}`;
        const old = this.timings[key];
        const recent = (values, value) => [...(Array.isArray(values) ? values : []), value].filter(Number.isFinite).slice(-TIMING_WINDOW);
        const promptSamples = recent(old?.promptSamples, timing.prompt_ms);
        const speedSamples = recent(old?.speedSamples, timing.predicted_per_second);
        this.timings[key] = { loadMs: state.loadMs ?? old?.loadMs, tokensPerSecond: median(speedSamples), promptMs: median(promptSamples) ?? 0,
            promptSamples, speedSamples, samples: (old?.samples ?? 0) + 1, at: new Date().toISOString() };
        await this.saveTimings(this.timings);
    }

    leaseExpired(lease, now = Date.now()) {
        return now - lease.touched > (this.config.leaseIdleMs ?? 120000) || now - lease.at > (this.config.leaseMaxMs ?? 1800000);
    }

    async sampleLease(now = Date.now()) {
        const lease = this.lease;
        if (!lease) return;
        let busy = null;
        try {
            const [snapshot, queue] = await Promise.all([this.snapshot({ fresh: true }), this.queue()]);
            if (this.lease !== lease) return;
            this.observe(snapshot);
            await this.checkSleepingText(snapshot);
            busy = Boolean(queue.queue_running?.length || queue.queue_pending?.length);
            lease.seenJob ||= busy;
            if (lease.lightStream) await this.watchStreamOom(lease);
        } catch (error) { this.lastError = error.message; }
        if (this.lease !== lease || busy === true || !this.leaseExpired(lease, now)) return;
        try { await this.release(lease.id); } catch (error) { this.lastError = error.message; }
    }

    watchSpill(snapshot, now = Date.now()) {
        if (!this.spillGuard) return null;
        const state = this.backend.status();
        if (state.loading) return null;
        const event = this.spillGuard.observe(snapshot, { text: state.pid, comfy: this.comfyPid() }, now);
        if (!event) return null;
        const step = this.spillGuard.nextStep(this.spill.backoffMiB, event.deltaMiB);
        if (step > 0 && this.config.reserves) {
            this.config.reserves.gpuMiB += step;
            if (this.config.streamImages) this.config.streamImages.minFreeGpuMiB = (this.config.streamImages.minFreeGpuMiB ?? 2400) + step;
            this.spill.backoffMiB += step;
        }
        if (event.role === 'text') this.spill.textSpilled = true;
        this.spill.events.push({ at: new Date(now).toISOString(), ...event, stepMiB: step, during: this.lease ? 'image' : this.activeText ? 'text' : 'idle', reserveMiB: this.config.reserves?.gpuMiB ?? null });
        if (this.spill.events.length > 20) this.spill.events.shift();
        this.log(`GPU memory spilled to shared memory: ${event.role} +${event.deltaMiB} MiB; GPU headroom raised by ${step} MiB to ${this.config.reserves?.gpuMiB} MiB`);
        return event;
    }

    observe(snapshot) {
        this.watchSpill(snapshot);
        const lease = this.lease;
        if (!lease) return;
        lease.peakGpu = Math.max(lease.peakGpu, snapshot.gpus[0].usedMiB);
        lease.lowRam = Math.min(lease.lowRam, snapshot.host.availableMiB);
        lease.lowCommit = Math.min(lease.lowCommit, snapshot.host.commitFreeMiB);
        lease.lowGpu = Math.min(lease.lowGpu, snapshot.gpus[0].freeMiB);
        lease.highCadence &&= snapshot.highCadence === true;
        lease.trace.push(snapshot);
        if (lease.trace.length > 5000) { lease.trace.shift(); lease.highCadence = false; }
    }

    async release(id) {
        const lease = this.lease;
        if (!lease || lease.id !== id) return false;
        if (this.releasing) return this.releasing;
        this.releasing = this.releaseOwned(lease);
        try { return await this.releasing; }
        finally { this.releasing = null; }
    }

    async drainImages() {
        const deadline = Date.now() + this.config.queueTimeoutMs;
        while (true) {
            let busy = false;
            try {
                const queue = await this.queue();
                busy = Boolean(queue.queue_running?.length || queue.queue_pending?.length);
                if (!busy) return;
            } catch (error) { this.lastError = error.message; }
            if (Date.now() > deadline) {
                if (busy) throw new Error('Image work is still running; text remains queued.');
                return;
            }
            await new Promise((resolve) => setTimeout(resolve, 500));
        }
    }

    async releaseOwned(lease) {
        await this.drainImages();
        const profile = this.config.profiles?.[this.backend.desiredProfile ?? this.config.defaultProfile];
        let cache = null;
        try {
            const snapshot = this.config.imageCacheMode === 'evict' ? null : await this.snapshot({ fresh: true }).catch((error) => { this.lastError = error.message; return null; });
            const warm = this.config.imageCacheMode !== 'evict' && snapshot && admission(snapshot, { gpuMiB: 0, ramMiB: 0 }, this.config.reserves).allowed;
            if (warm) {
                this.observe(snapshot);
                this.residentImages = imageResidency(lease, snapshot, this.config.reserves);
                this.imagesNeedRelease = true;
                this.imageReleaseTargetMiB = this.releaseTarget(lease);
                cache = { mode: 'gpu-warm' };
            } else try {
                cache = await this.freeImages({ ramRequiredMiB: this.backend.status().pid ? 0 : profile?.estimatedRamMiB ?? 6500,
                    maxUsedGpuMiB: this.releaseTarget(lease) });
            } catch (error) { this.lastError = error.message; }
            if (!warm) try { this.observe(await this.snapshot({ fresh: true })); } catch (error) { this.lastError = error.message; }
            this.lastWorkflow = lease.workflowKey;
            this.lastCacheMode = cache?.mode ?? null;
            this.warmImageRam = ['gpu-warm', 'ram-warm'].includes(this.lastCacheMode) && Number.isFinite(lease.needRamMiB) ? { ramMiB: lease.needRamMiB, comfyPid: this.comfyPid() } : null;
            if (lease.lightStream) await this.noteStreamLease(lease);
            else if (lease.key && lease.seenJob) {
                this.footprints[lease.key] = observedFootprint(lease, this.footprints[lease.key], this.config.reserves);
                try { await this.saveFootprints(this.footprints); } catch (error) { this.lastError = error.message; }
            }
            this.lastMeasurement = { key: lease.key, workflowKey: lease.workflowKey, identity: lease.identity, lowRamMiB: lease.lowRam,
                lowGpuMiB: lease.lowGpu, lowCommitMiB: lease.lowCommit, highCadence: lease.highCadence, seenJob: lease.seenJob, trace: lease.trace };
        } finally {
            if (this.lease === lease) this.lease = null;
            this.lastLeaseAt = Date.now();
            this.log(`lease released [${lease.kind ?? 'unknown'}]: ${lease.decision}, held ${Math.round((this.lastLeaseAt - lease.at) / 1000)} s, job seen ${lease.seenJob}, cache ${cache?.mode ?? 'none'}`);
            if (this.burstOpen()) { this.burst.remaining -= 1; if (this.burst.remaining <= 0) this.closeBurst(null, 'finished'); }
            void this.pump();
        }
        return true;
    }

    async recoverFitSpill(now = Date.now()) {
        const state = this.backend.status();
        const spilled = this.spill.textSpilled;
        if (!(state.fitCorrectionMiB > 0 || spilled) || !state.pid || state.loading || state.fitTargetMiB !== null || this.restoring) return false;
        if (this.lease || this.imagePending || this.imageQueued || this.activeText || this.manualHold || this.pending.length) return false;
        if (!spilled && (this.imagesCooling(now) || (this.lastLeaseAt && now - this.lastLeaseAt < (this.config.reclaimImageGraceMs ?? 180000)))) return false;
        if (!spilled && this.lastSpillRecoveryAt && now - this.lastSpillRecoveryAt < (this.config.fitRecoverMs ?? 600000)) return false;
        this.lastSpillRecoveryAt = now;
        this.restoring = true;
        try {
            const cleared = this.backend.clearFitCorrection(state.profile);
            this.spill.textSpilled = false;
            this.log(`text spill recovery: reloading ${state.profile} without its ${cleared} MiB fit correction${spilled ? ' after a shared-memory spill' : ''}`);
            await this.backend.unload();
            await this.backend.load(state.profile, { fitTarget: null });
            this.lastError = null;
            return true;
        } catch (error) { this.lastError = error.message; return false; }
        finally { this.restoring = false; void this.pump(); }
    }

    async restoreIfIdle() {
        if (this.burstOpen()) return;
        if (await this.recoverFitSpill()) return;
        const idleMs = this.config.idleRestoreMs ?? 0;
        if (!idleMs || this.restoring) return;
        if (this.lease || this.imagePending || this.imageQueued || this.activeText || this.manualHold || this.pending.length) return;
        if (this.backend.status().fitTargetMiB === null) return;
        if (!this.lastLeaseAt || Date.now() - this.lastLeaseAt < idleMs) return;
        if (this.imagesCooling()) return;
        this.restoring = true;
        try {
            await this.restoreText();
            this.lastLeaseAt = null;
        } catch (error) { this.lastError = error.message; }
        finally { this.restoring = false; void this.pump(); }
    }

    imagesCooling(now = Date.now()) {
        const since = Math.max(this.lastLeaseAt ?? 0, this.lastImageRequestAt ?? 0);
        return this.config.imageCacheMode !== 'evict' && since > 0 && now - since < (this.config.imageIdleGraceMs ?? IMAGE_IDLE_GRACE_MS);
    }

    async restoreText() {
        const name = this.backend.desiredProfile ?? this.config.defaultProfile;
        const current = this.backend.status();
        if (current.pid && current.profile === name && current.fitTargetMiB === null) return;
        await this.backend.unload();
        await this.freeImages({ ramRequiredMiB: this.config.profiles?.[name]?.estimatedRamMiB ?? 6500 });
        await this.backend.load(name, { fitTarget: null });
        this.lastError = null;
    }

    async exclusive(run) {
        if (this.activeText || this.lease || this.imagePending || this.imageQueued || this.restoring) throw new Error('Wait for the active work before changing text residency.');
        this.restoring = true;
        try { return await run(); }
        finally { this.restoring = false; void this.pump(); }
    }

    async restoreNow() {
        if (this.manualHold) throw new Error('Text is manually unloaded. Select Automatic or Load text first.');
        await this.exclusive(async () => { await this.restoreText(); this.lastLeaseAt = null; });
    }

    async load(profile, options = {}) {
        await this.exclusive(async () => {
            const selected = this.config.profiles?.[profile];
            if (this.config.profiles && (!selected || selected.disabled)) throw new Error('That residency profile is unavailable.');
            const current = this.backend.status();
            const fitTarget = Number.isFinite(options.fitTarget) ? Math.ceil(options.fitTarget) : null;
            if (current.pid && current.profile === profile && current.fitTargetMiB === fitTarget) { this.manualHold = false; return; }
            await this.backend.unload();
            await this.freeImages({ ramRequiredMiB: this.config.profiles?.[profile]?.estimatedRamMiB ?? 6500 });
            await this.backend.load(profile, options);
            this.manualHold = false;
            this.lastError = null;
        });
    }

    async unload({ force = false, waitMs = 15000 } = {}) {
        if (!force) { await this.exclusive(async () => { this.manualHold = true; await this.backend.unload(); }); return { forced: false }; }
        this.manualHold = true;
        const deadline = Date.now() + waitMs;
        while ((this.activeText || this.restoring) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
        if (this.restoring) throw new Error('A text load or residency change is still running; unload again when it ends.');
        const interrupted = { activeText: this.activeText, imageLease: Boolean(this.lease), imagePending: Boolean(this.imagePending), imageQueued: Boolean(this.imageQueued) };
        this.restoring = true;
        try { await this.backend.unload(); } finally { this.restoring = false; void this.pump(); }
        return { forced: true, interrupted };
    }

    async drainForStop(waitMs = 15000) {
        this.manualHold = true;
        const busy = () => this.activeText || this.restoring || this.lease || this.imagePending || this.imageQueued;
        const deadline = Date.now() + waitMs;
        while (busy() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
        if (!busy()) return { forced: false };
        return { forced: true, interrupted: { activeText: this.activeText, restoring: this.restoring, imageLease: Boolean(this.lease), imagePending: Boolean(this.imagePending), imageQueued: Boolean(this.imageQueued) } };
    }

    resume() { this.manualHold = false; void this.pump(); }

    warmImageRamMiB() {
        if (!this.warmImageRam || this.lease || this.imagePending) return 0;
        if (this.warmImageRam.comfyPid !== this.comfyPid()) { this.warmImageRam = null; return 0; }
        return this.warmImageRam.ramMiB;
    }

    status() {
        return { phase: this.imagePending ? 'reserving' : this.lease ? 'image' : this.restoring ? 'restoring' : this.manualHold ? 'manual-hold' : 'text',
            activeText: this.activeText, overlappedText: this.overlapped ?? 0, burst: { open: this.burstOpen() ? { remaining: this.burst.remaining, until: new Date(this.burst.until).toISOString(), kind: this.burst.kind } : null, ...this.burstStats }, replyWaits: this.replyWaitStatus(), spill: { backoffMiB: this.spill.backoffMiB, textSpilled: this.spill.textSpilled, events: this.spill.events.slice(-5) }, waitingText: this.pending.length, imageLease: Boolean(this.lease),
            readPreemption: this.readPreemption?.status() ?? null, lightStream: this.lightStreamStatus(), imageWaiting: Boolean(this.imageQueued), servedText: this.servedText, fairImages: true, ramShort: this.ramShort,
            text: this.backend.status(), objective: this.config.residencyObjective ?? 'total-wait', timings: this.timings, lastTextDecision: this.lastTextDecision,
            lastDecision: this.lastDecision, lastResidency: this.lastResidency, lastNeedGpuMiB: this.lastNeedGpuMiB, measurement: this.lastMeasurement ? { ...this.lastMeasurement, trace: undefined } : null,
            imageResidency: { mode: this.residentImages ? 'gpu-warm' : this.lastCacheMode, warmRamMiB: this.warmImageRamMiB(), awaitingReclaim: this.imagesNeedRelease, releaseTargetMiB: this.imageReleaseTargetMiB, releaseFailures: this.releaseFailures ?? 0, lastReleaseGiveUp: this.lastReleaseGiveUp ?? null },
            lastError: this.lastError };
    }
}
