import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { rm } from 'node:fs/promises';
import { admission, commitNeedMiB, residencyChoice } from './policy.mjs';
import { NativeBackend } from './backend.mjs';
import { ResidencyScheduler } from './scheduler.mjs';
import { testTempDir } from '../../../scripts/lib/testTemp.mjs';

const reserves = { gpuMiB: 1024, ramMiB: 2048 };
const profile = { args: ['--ctx-size', '32768', '--n-gpu-layers', 'auto'], estimatedGpuMiB: 20500, estimatedRamMiB: 3000 };

test('commit guard: GPU memory and text cache growth count against commit only while the guard is on', () => {
    assert.equal(commitNeedMiB({}, { gpuMiB: 9000, ramMiB: 9000, growthMiB: 4096 }), 9000);
    assert.equal(commitNeedMiB({ commitGuard: true }, { gpuMiB: 9000, ramMiB: 9000, growthMiB: 4096 }), 22096);
    const snapshot = { gpus: [{ freeMiB: 22000 }], host: { availableMiB: 16000, commitFreeMiB: 12000 } };
    assert.equal(admission(snapshot, { gpuMiB: 9000, ramMiB: 9000 }, reserves).allowed, true);
    assert.deepEqual(admission(snapshot, { gpuMiB: 9000, ramMiB: 9000, commitMiB: 18000 }, reserves).reason, 'Insufficient commit headroom.');
    const choice = residencyChoice({ snapshot, needGpuMiB: 9000, needRamMiB: 9000, needCommitMiB: 18000, reserves, textResident: true });
    assert.equal(choice.keep, false);
    assert.equal(choice.reason, 'Text must unload: Insufficient commit headroom.');
    assert.equal(choice.shortBy.ramMiB, 8048);
    assert.equal(residencyChoice({ snapshot, needGpuMiB: 9000, needRamMiB: 9000, reserves, textResident: true }).keep, true);
});

async function guardedBackend(t, { commit = [30000], guard = true, reclaim = () => false } = {}) {
    const stateDir = await testTempDir('so-commit-');
    let child = null;
    let reads = 0;
    const spawned = [];
    const reclaims = [];
    const backend = new NativeBackend({ defaultProfile: 'fast', maxContext: 32768, stateDir, backendPort: 18889, model: 'fixture', modelAlias: 'fixture', admissionWindowMs: 0,
        reserves, commitGuard: guard, profiles: { fast: profile }, memberCache: { enabled: true, store: 'ram', budgetMiB: 4096 } }, {
        snapshot: async () => {
            const commitFreeMiB = child ? 9000 : commit[Math.min(reads, commit.length - 1)];
            reads += 1;
            return { at: Date.now(), host: { availableMiB: 16000, commitFreeMiB }, gpus: [{ freeMiB: child ? 3000 : 24000 }] };
        },
        fetch: async () => { if (!child) throw new Error('not listening'); return { ok: true, json: async () => ({}) }; },
        reclaimGpu: async (request) => { reclaims.push(request); return reclaim(request, reclaims.length); },
        spawn: (_binary, args) => {
            spawned.push(args);
            const next = new EventEmitter();
            next.pid = spawned.length; next.exitCode = null;
            next.kill = () => { child = null; next.exitCode = 0; next.emit('exit', 0); };
            child = next;
            return next;
        },
    });
    t.after(async () => { await backend.unload().catch(() => {}); await rm(stateDir, { recursive: true, force: true }); });
    return { backend, spawned, reclaims };
}

const cacheArg = (args) => Number(args[args.indexOf('--cache-ram') + 1]);

test('commit guard: a text load short of commit frees the idle image server, then stops it, then shrinks the member cache to fit', async (t) => {
    const { backend, spawned, reclaims } = await guardedBackend(t, { commit: [27000, 27000, 28000], reclaim: () => true });
    await backend.load('fast');
    assert.deepEqual(reclaims.map(({ commit, stop }) => [commit, stop]), [[true, false], [true, true]]);
    assert.equal(spawned.length, 1);
    assert.equal(cacheArg(spawned[0]), 2304);
    assert.deepEqual([backend.status().lastCommitFit.fromMiB, backend.status().lastCommitFit.toMiB], [4096, 2304]);
    assert.equal(backend.status().cacheRamMiB, 2304);
});

test('commit guard: a text load that cannot fit even with the smallest cache is refused before anything starts', async (t) => {
    const { backend, spawned } = await guardedBackend(t, { commit: [20000] });
    await assert.rejects(backend.load('fast'), (error) => error.commitShort === true && /Not enough memory to load fast: 20000 MiB of commit free/.test(error.message));
    assert.equal(spawned.length, 0);
    assert.equal(backend.status().lastCommitFit.refused, true);
});

test('commit guard off: the load admission counts RAM only, as before', async (t) => {
    const { backend, spawned, reclaims } = await guardedBackend(t, { commit: [20000], guard: false });
    await backend.load('fast');
    assert.equal(spawned.length, 1);
    assert.equal(cacheArg(spawned[0]), 4096);
    assert.equal(reclaims.length, 0);
});

test('commit guard: waking a sleeping text server re-charges its GPU memory, so a short wake is refused before the request', async (t) => {
    const { backend, reclaims } = await guardedBackend(t, { commit: [15000] });
    const calls = [];
    backend.fetch = async (url) => { calls.push(url); return { ok: true, json: async () => ({}) }; };
    backend.child = { pid: 7 };
    backend.sleeping = { profile: 'fast', correction: 0, at: 0 };
    await assert.rejects(backend.wake('fast', profile), (error) => error.commitShort === true && /wake the sleeping text server/.test(error.message));
    assert.equal(reclaims.length, 2);
    assert.equal(calls.length, 0);
    backend.child = null;
    backend.sleeping = null;
});

test('commit guard: the text cache growth still to come is reserved only while text is awake with a RAM store', async (t) => {
    const { backend } = await guardedBackend(t);
    assert.equal(backend.cacheGrowthMiB(), 0);
    backend.child = { pid: 7 };
    assert.equal(backend.cacheGrowthMiB(), 4096);
    backend.sleeping = { profile: 'fast', at: 0 };
    assert.equal(backend.cacheGrowthMiB(), 0);
    backend.sleeping = null;
    backend.config.commitGuard = false;
    assert.equal(backend.cacheGrowthMiB(), 0);
    backend.child = null;
});

const comfyShort = () => Object.assign(new Error('Not enough memory to start the image server: 6000 MiB of commit free, 10240 MiB needed.'), { commitShort: true, freeMiB: 6000, needMiB: 10240, growthMiB: 2304 });

function startScheduler({ plan = { sleeps: true, freesMiB: 18000, freesFrom: 'learned', returnMiB: 19000 }, startsAfterSleep = true } = {}) {
    const calls = { unloads: [], loads: [], starts: 0, lines: [] };
    let awake = true;
    const scheduler = new ResidencyScheduler({ config: { reserves, maxQueue: 4, queueTimeoutMs: 1000, defaultProfile: 'fast' },
        backend: { status: () => ({ pid: awake ? 7 : null }), desiredProfile: 'fast', textCommitPlan: () => plan,
            unload: async (options) => { calls.unloads.push(options); awake = false; },
            load: async (name, options) => { calls.loads.push([name, options]); awake = true; } },
        snapshot: async () => null, queue: async () => ({}), freeImages: async () => ({}), saveFootprints: async () => {},
        startComfy: async () => {
            calls.starts += 1;
            if (!awake && startsAfterSleep) return;
            throw awake ? comfyShort() : new Error('ComfyUI did not become ready.');
        },
        log: (line) => calls.lines.push(line) });
    return { scheduler, calls, awake: () => awake };
}

test('commit guard: an image server that cannot start beside awake text puts text to sleep only when the start and the way back both fit', async () => {
    const { scheduler, calls } = startScheduler();
    await scheduler.startComfyFor();
    assert.equal(calls.starts, 2);
    assert.deepEqual(calls.unloads, [{ keepCache: true }]);
    assert.match(calls.lines[0], /text server sleeps for the image first \(about 24000 MiB free after it \(learned 18000 MiB\) covers the image server's 7936 MiB and the text's way back 19000 \+ reserve 2048 MiB\)/);
    const other = new ResidencyScheduler({ config: { reserves, maxQueue: 4, queueTimeoutMs: 1000 },
        backend: { status: () => ({ pid: 7 }), unload: async () => { throw new Error('must not unload'); } },
        snapshot: async () => null, queue: async () => ({}), freeImages: async () => ({}), saveFootprints: async () => {},
        startComfy: async () => { throw new Error('ComfyUI did not become ready.'); } });
    await assert.rejects(other.startComfyFor(), /did not become ready/);
});

test('commit guard (playtest C32): the text is not put to sleep for an image start it could not come back from', async () => {
    const { scheduler, calls, awake } = startScheduler({ plan: { sleeps: true, freesMiB: 5000, freesFrom: 'learned', returnMiB: 19000 } });
    await assert.rejects(scheduler.startComfyFor(), (error) => error.commitShort === true && /The text model stays loaded: the text could not load again afterwards: about 11000 MiB of commit free, 19000 \+ reserve 2048 MiB needed/.test(error.message));
    assert.deepEqual(calls.unloads, []);
    assert.equal(calls.starts, 1);
    assert.equal(awake(), true);
    assert.match(calls.lines[0], /Text stays loaded/);
});

test('commit guard (playtest C32): an unknown text commit charge or a short start keeps the text loaded', async () => {
    const unknown = startScheduler({ plan: { sleeps: true, freesMiB: null, freesFrom: 'gpu-held', returnMiB: 19000 } });
    await assert.rejects(unknown.scheduler.startComfyFor(), /how much commit the text frees is unknown/);
    assert.deepEqual(unknown.calls.unloads, []);
    const short = startScheduler({ plan: { sleeps: true, freesMiB: 1000, freesFrom: 'gpu-held', returnMiB: 1000 } });
    await assert.rejects(short.scheduler.startComfyFor(), /short of the image server's 7936 MiB/);
    assert.deepEqual(short.calls.unloads, []);
});

test('commit guard (playtest C32): background image work never puts the loaded text to sleep for the image server', async () => {
    const { scheduler, calls } = startScheduler();
    await assert.rejects(scheduler.startComfyFor({ background: true }), /Background image work waits; the loaded text model keeps its memory/);
    assert.deepEqual(calls.unloads, []);
    assert.match(calls.lines[0], /Background work never puts the loaded text to sleep/);
});

test('commit guard (playtest C32): when the image server still does not start after the text slept, the text wakes at once', async () => {
    const { scheduler, calls, awake } = startScheduler({ startsAfterSleep: false });
    await assert.rejects(scheduler.startComfyFor(), /did not become ready/);
    assert.deepEqual(calls.unloads, [{ keepCache: true }]);
    assert.deepEqual(calls.loads, [['fast', { fitTarget: null }]]);
    assert.equal(awake(), true);
    assert.match(calls.lines.at(-1), /text woke again because the image server still did not start/);
});

test('commit guard (playtest C32): a learned load charge, not the estimate, sizes the next load, so the text can come back', async (t) => {
    const { backend, spawned } = await guardedBackend(t, { commit: [30000, 26000] });
    await backend.load('fast');
    assert.equal(backend.status().commitChargeMiB['fast:load'], 21000);
    await backend.unload();
    await backend.load('fast');
    assert.equal(spawned.length, 2);
    assert.equal(cacheArg(spawned[1]), 1792);
    const fresh = await guardedBackend(t, { commit: [26000] });
    await assert.rejects(fresh.backend.load('fast'), (error) => error.commitShort === true && /26000 MiB of commit free/.test(error.message));
});

test('commit guard (playtest C32): a full sleep learns the commit it frees, and the wake is sized by it', async (t) => {
    const { backend } = await guardedBackend(t);
    const readings = [3800, 21800, 21500, 3700];
    backend.snapshot = async () => ({ at: Date.now(), host: { availableMiB: 16000, commitFreeMiB: readings.shift() ?? 3700 }, gpus: [{ freeMiB: 24000 }], gpuProcesses: { 7: { dedicatedMiB: 19000 } } });
    backend.fetch = async () => ({ ok: true, json: async () => ({ is_sleeping: true }) });
    backend.child = { pid: 7 };
    backend.profile = 'fast';
    backend.fitTarget = null;
    await backend.sleep();
    assert.equal(backend.status().commitChargeMiB['fast:sleep'], 18000);
    await backend.wake('fast', profile);
    assert.equal(backend.status().profile, 'fast');
    assert.equal(backend.status().commitChargeMiB['fast:wake'], 17800);
    backend.child = null;
});

test('commit guard (playtest C32): the text commit plan reports what a sleep frees and what the way back costs', async (t) => {
    const { backend } = await guardedBackend(t);
    backend.config.memberCache = { ...backend.config.memberCache, keepAcrossImages: true, serverKeys: true };
    backend.child = { pid: 7 };
    backend.profile = 'fast';
    const reading = { gpuProcesses: { 7: { dedicatedMiB: 19000 } } };
    assert.deepEqual(backend.textCommitPlan(reading), { sleeps: true, freesMiB: 19000, freesFrom: 'gpu-held', returnMiB: 20500 });
    backend.commitCharge.set('fast:sleep', 18000);
    assert.deepEqual(backend.textCommitPlan(reading), { sleeps: true, freesMiB: 18000, freesFrom: 'learned', returnMiB: 19024 });
    backend.sleeping = { profile: 'fast', at: 0 };
    assert.equal(backend.textCommitPlan(reading), null);
    backend.sleeping = null;
    backend.child = null;
});

test('commit guard: after the idle image server has dropped its models, it is not stopped for a shortfall stopping it cannot cover', async (t) => {
    const { backend, spawned, reclaims } = await guardedBackend(t, { commit: [20000], reclaim: () => true });
    await assert.rejects(backend.load('fast'), (error) => error.commitShort === true);
    assert.deepEqual(reclaims.map(({ stop }) => stop), [false]);
    assert.equal(spawned.length, 0);
});
