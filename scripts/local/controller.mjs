import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createArbiter, brokerBuild } from '../../server-plugin/story-orchestrator-gpu/broker/arbiter.mjs';
import { createGateway } from '../../server-plugin/story-orchestrator-gpu/broker/gateway.mjs';
import { runtimeMemoryProfile } from '../../server-plugin/story-orchestrator-gpu/broker/runtimeIdentity.mjs';
import { controllerStatus, withControllerDefaults } from '../../server-plugin/story-orchestrator-gpu/broker/controllerStatus.mjs';
import { createLiveSettings, createSettingsReload, currentMode } from './modes.mjs';
import { createSettingsRoutes } from './settingsUi.mjs';
import { createControllerStop } from './controllerStop.mjs';
import { createLedger, guardTextOnExit, killTree, reapOrphans, recordingSpawn, startReaper } from './orphans.mjs';

const configFile = process.argv[2];
if (!configFile) throw new Error('Usage: node scripts/local/controller.mjs <config.json>');
const guard = new URL('./comfyMemoryGuard/__init__.py', import.meta.url);
const config = withControllerDefaults(JSON.parse(await fs.readFile(configFile, 'utf8')));
const imagesOff = config.images === false;
const arbiterConfig = { ...config, comfySupervise: !imagesOff, telemetryPython: config.telemetryPython ?? config.comfyPython, commitGuard: config.commitGuard ?? process.platform === 'win32',
    comfyExtraArgs: ['--cache-ram', '8', '--reserve-vram', '2', ...(config.comfyExtraArgs ?? [])] };
const controllerBuild = await brokerBuild([guard]);
const comfyGet = async (route) => {
    if (imagesOff) return { queue_running: [], queue_pending: [] };
    const response = await fetch(`${config.comfyUrl}${route}`, { signal: AbortSignal.timeout(config.comfyRequestTimeoutMs ?? 60000) });
    if (!response.ok) throw new Error(`ComfyUI ${route} answered ${response.status}`);
    return response.json();
};
const log = (line) => console.log(`[local-controller] ${line}`);
const textLedger = createLedger(path.join(config.stateDir, 'owned-text.json'));
const liveText = new Set();
const textOrphans = await reapOrphans({ binary: config.binary, port: config.backendPort, ledger: textLedger, log })
    .catch((error) => { log(`orphan check failed: ${error.message}`); return { error: error.message }; });
startReaper({ script: fileURLToPath(new URL('./textReaper.mjs', import.meta.url)), ledgerFile: textLedger.file, binary: config.binary });
const arbiter = createArbiter(arbiterConfig, {
    killTree,
    spawn: recordingSpawn({ binary: config.binary, port: config.backendPort, ledger: textLedger, live: liveText, log }),
    runtime: imagesOff ? undefined : async () => {
        const stats = await comfyGet('/system_stats');
        const code = createHash('sha256');
        for (const name of ['main.py', 'comfy/model_management.py', 'comfy/model_patcher.py']) code.update(await fs.readFile(path.join(config.comfyRoot, name)));
        code.update(await fs.readFile(guard));
        return runtimeMemoryProfile(stats.system, code.digest('hex'), { hostCacheRelease: 'pressure-only-public-api-v1', cacheMode: arbiterConfig.imageCacheMode ?? 'warm',
            warmReleaseMs: arbiterConfig.imageWarmReleaseMs ?? 5000 });
    },
});
guardTextOnExit({ live: liveText, stop: async () => { await arbiter.stop(); await gateway.memberCache?.sweepSpilled?.(null); await gateway.close(); } });
await arbiter.start();
const performance = createLiveSettings({ target: arbiterConfig, scheduler: () => arbiter.scheduler, backend: arbiter.backend, mode: currentMode(config),
    reload: createSettingsReload({ backend: arbiter.backend, scheduler: () => arbiter.scheduler, snapshot: () => arbiter.scheduler.snapshot({ fresh: true }), target: arbiterConfig }),
    onApplied: () => gateway.memberCache?.refit?.('settings') });
const status = async () => {
    await gateway.memberCache?.nativeState?.().catch(() => null);
    await gateway.memberCache?.refreshSpillUsage?.().catch(() => null);
    return { ...controllerStatus({ config: arbiterConfig, scheduler: arbiter.scheduler.status(), imageCache: arbiter.imageCache,
    telemetry: (await arbiter.status({ fresh: true })).telemetry, controllerBuild, pid: process.pid, configFile, performance: performance.status(), promptReuse: gateway.promptReuse?.status() ?? null, memberCache: gateway.memberCache?.status() ?? null, textOrphans }),
    commitGuard: arbiterConfig.commitGuard === true, crashRecovery: arbiter.crashRecovery() };
};
const gateway = createGateway({ arbiter, config: arbiterConfig, allowOrigin: /^http:\/\/(127\.0\.0\.1|localhost):(8000|81\d\d)$/,
    routes: createSettingsRoutes({ configFile, port: config.gatewayPort, live: performance,
        telemetry: async () => { const data = await arbiter.status({ fresh: true }); return { ...data.telemetry, phase: data.phase }; } }),
    extraGet: { '/': status, '/status': status, '/health': status, '/measurement': async () => arbiter.scheduler.lastMeasurement ?? null },
    controls: {
        stop: createControllerStop({ scheduler: arbiter.scheduler, ownedChildren: () => arbiter.ownedChildren(), comfyQueue: () => comfyGet('/queue'),
            performance, stopArbiter: () => arbiter.stop(), close: () => gateway.close(), afterStop: async () => { await gateway.memberCache?.sweepSpilled?.(null); } }),
    } });
await gateway.listen(config.gatewayPort, '127.0.0.1');
console.log(`Local residency gateway listening on 127.0.0.1:${config.gatewayPort}`);
