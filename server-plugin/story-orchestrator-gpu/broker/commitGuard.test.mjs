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

test('commit guard: an image server that cannot start beside awake text puts text to sleep first, then starts', async () => {
    let awake = true;
    const unloads = [];
    const lines = [];
    let starts = 0;
    const scheduler = new ResidencyScheduler({ config: { reserves, maxQueue: 4, queueTimeoutMs: 1000 },
        backend: { status: () => ({ pid: awake ? 7 : null }), unload: async (options) => { unloads.push(options); awake = false; } },
        snapshot: async () => null, queue: async () => ({}), freeImages: async () => ({}), saveFootprints: async () => {},
        startComfy: async () => {
            starts += 1;
            if (!awake) return;
            const error = new Error('Not enough memory to start the image server: 6000 MiB of commit free, 10240 MiB needed.');
            error.commitShort = true;
            throw error;
        },
        log: (line) => lines.push(line) });
    await scheduler.startComfyFor();
    assert.equal(starts, 2);
    assert.deepEqual(unloads, [{ keepCache: true }]);
    assert.match(lines[0], /text server sleeps for the image first/);
    awake = true;
    const other = new ResidencyScheduler({ config: { reserves, maxQueue: 4, queueTimeoutMs: 1000 },
        backend: { status: () => ({ pid: 7 }), unload: async () => { throw new Error('must not unload'); } },
        snapshot: async () => null, queue: async () => ({}), freeImages: async () => ({}), saveFootprints: async () => {},
        startComfy: async () => { throw new Error('ComfyUI did not become ready.'); } });
    await assert.rejects(other.startComfyFor(), /did not become ready/);
});
