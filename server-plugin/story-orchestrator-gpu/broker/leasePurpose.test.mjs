import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ResidencyScheduler } from './scheduler.mjs';
import { leaseRequest } from './arbiter.mjs';

const free = (freeMiB) => ({ highCadence: true, gpus: [{ usedMiB: 24576 - freeMiB, freeMiB }], host: { availableMiB: 24000, commitFreeMiB: 80000 } });

function setup(snapshotFree = 3000) {
    const calls = [];
    const lines = [];
    const backend = {
        profile: 'fast', desiredProfile: 'fast', fitTarget: null,
        status: () => ({ pid: backend.profile ? 42 : null, profile: backend.profile, desiredProfile: backend.desiredProfile, fitTargetMiB: backend.fitTarget }),
        unload: async () => { calls.push('unload'); backend.profile = null; },
        load: async (name) => { calls.push('load'); backend.profile = name; },
    };
    const config = { maxQueue: 4, queueTimeoutMs: 1000, reserves: { gpuMiB: 2048, ramMiB: 4096 }, shedCeilingMiB: 13000, defaultImageMiB: 12000, residencyObjective: 'switch', idleRestoreMs: 0, imageCacheMode: 'evict' };
    const scheduler = new ResidencyScheduler({ config, backend, snapshot: async () => free(backend.profile ? snapshotFree : 22000),
        queue: async () => ({ queue_running: [], queue_pending: [] }), freeImages: async () => { calls.push('free'); }, startComfy: async () => {}, saveFootprints: async () => {},
        log: (line) => lines.push(line) });
    return { scheduler, calls, lines, backend };
}

test('lease purpose: startOnly and background are carried as booleans', () => {
    assert.deepEqual(leaseRequest({ workflowKey: 'comfy-discovery', startOnly: 'yes', background: true, extra: 1 }), { workflowKey: 'comfy-discovery', startOnly: false, background: true });
});

test('lease purpose: a background image that would unload text right after a reply waits, text stays loaded', async () => {
    const { scheduler, calls, lines } = setup();
    await scheduler.text(async () => 'reply');
    await assert.rejects(scheduler.reserve({ workflowKey: 'backdrop-depth-dav2-vitl', width: 1024, height: 576, background: true }),
        (error) => error.retryable === true && /waits for the text model to go idle/.test(error.message));
    assert.deepEqual(calls, []);
    assert.equal(scheduler.backend.status().pid, 42);
    assert.match(lines.at(-1), /lease text-busy \[no-model backdrop-depth-dav2-vitl 1024x576\]/);
    assert.equal(scheduler.status().phase, 'text');
});

test('lease purpose: once text has been idle long enough the background image swaps as before; a foreground image never waits', async () => {
    const quiet = setup();
    quiet.scheduler.config.backgroundTextIdleMs = 0;
    await quiet.scheduler.text(async () => 'reply');
    const lease = await quiet.scheduler.reserve({ workflowKey: 'backdrop-depth-dav2-vitl', background: true });
    assert.equal(lease.decision, 'swap-text');
    await quiet.scheduler.release(lease.lease);
    const loud = setup();
    await loud.scheduler.text(async () => 'reply');
    const scene = await loud.scheduler.reserve({ workflowKey: 'scene', needGpuMiB: 17000 });
    assert.equal(scene.decision, 'swap-text');
    await loud.scheduler.release(scene.lease);
});

test('lease purpose: a background image that fits beside text is kept without waiting', async () => {
    const { scheduler, calls } = setup(20000);
    await scheduler.text(async () => 'reply');
    const lease = await scheduler.reserve({ workflowKey: 'backdrop-depth-dav2-vitl', needGpuMiB: 2000, background: true });
    assert.equal(lease.decision, 'retain-text');
    assert.deepEqual(calls, []);
    await scheduler.release(lease.lease);
});
