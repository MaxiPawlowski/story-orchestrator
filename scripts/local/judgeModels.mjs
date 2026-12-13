import path from 'node:path';

export const DEFAULT_JUDGE_ROOT = 'C:/dev/models/so-judge';
export const DEFAULT_JUDGE_PORT = 8095;
export const DEFAULT_JUDGE_MODEL = 'decider-4b';
export const ENV_ROOT = 'SO_JUDGE_MODELS_DIR';
export const ENV_PORT = 'SO_JUDGE_LOCAL_PORT';
export const ENV_THREADS = 'SO_JUDGE_LOCAL_THREADS';
export const ENV_GPU_LAYERS = 'SO_JUDGE_LOCAL_GPU_LAYERS';
export const ENV_GPU_FORCE = 'SO_JUDGE_LOCAL_GPU_FORCE';
export const ENV_D1_DEVICE = 'SO_JUDGE_D1_DEVICE';
export const ENV_D1_DTYPE = 'SO_JUDGE_D1_DTYPE';
export const ENV_RERANK_PORT = 'SO_JUDGE_RERANK_PORT';
export const ENV_RERANK_LLAMA = 'SO_JUDGE_RERANK_LLAMA';
export const ENV_RERANK_MAP = 'SO_JUDGE_RERANK_MAP';
export const ENV_RERANK_TIMEOUT = 'SO_JUDGE_RERANK_TIMEOUT_S';
export const DEFAULT_RERANK_PORT = 8097;
export const DEFAULT_RERANK_LLAMA = 'C:/dev/tools/llama-b11889-cuda12.4/llama-server.exe';
export const RERANK_CONTEXT = 8192;
export const D1_DTYPES = Object.freeze(['bfloat16', 'float16', 'float32']);

export const wantsGpu = (config) => (config.model.backend === 'd1' ? config.device === 'cuda' : config.gpuLayers > 0);

export function gpuPlacement(config, { controllerUp = false, env = {} } = {}) {
    const d1 = config.model.backend === 'd1';
    const keep = { gpuLayers: config.gpuLayers, ...(d1 ? { device: config.device, dtype: config.dtype } : {}) };
    if (!wantsGpu(config) || !controllerUp) return { ...keep, note: null };
    if (env[ENV_GPU_FORCE] === '1') return { ...keep, note: `${ENV_GPU_FORCE}=1: the judge takes GPU memory beside the local controller, which does not count its VRAM; text may lose GPU layers or spill.` };
    return { gpuLayers: 0, ...(d1 ? { device: 'cpu', dtype: 'float32' } : {}), note: `The local controller is running and does not count the judge's VRAM in its GPU reserve, so the judge starts on the CPU. Stop the controller first, or set ${ENV_GPU_FORCE}=1 to take GPU memory anyway.` };
}
export const ENV_EXTRA_INDEX = 'SO_JUDGE_PIP_EXTRA_INDEX';
export const PYTHON_VERSION = '3.12';
export const HEADROOM_GB = 1;

export const JUDGE_MODELS = Object.freeze({
    'decider-4b': Object.freeze({
        key: 'decider-4b',
        id: 'decider-4b-v2.1-Q4_K_M',
        repo: 'Mapika/decider-4b-GGUF',
        file: 'decider-4b-v2.1-Q4_K_M.gguf',
        companions: Object.freeze(['tokenizer.json', 'tokenizer_config.json', 'decider_config.json']),
        revision: null,
        licence: 'Apache-2.0',
        weightsGB: 2.7,
        runtimeGB: 2.5,
        packages: ['decider-ai[gguf]'],
        distributions: Object.freeze(['decider_ai', 'llama_cpp_python']),
        backend: 'decider',
        verified: 'README read 2026-10-10; not run on this box yet',
    }),
    'plumb-4b': Object.freeze({
        key: 'plumb-4b',
        id: 'plumb-4b-55de0378',
        repo: 'crh225/plumb-4b',
        file: null,
        companions: Object.freeze([]),
        revision: '55de037801a8a9b9de3db5c0e16cef86210c2186',
        licence: 'Apache-2.0',
        weightsGB: 8.4,
        runtimeGB: 3,
        packages: ['jevk5[fast] @ git+https://github.com/allebee/jevk5@v0.2.0'],
        distributions: Object.freeze(['jevk5']),
        backend: 'proxy',
        verified: 'README read 2026-10-10; served by jevk5-serve behind the proxy backend; not run on this box yet',
    }),
    'd1-2b': Object.freeze({
        key: 'd1-2b',
        id: 'd1-2B-b5e57368',
        repo: 'LiquidAI/d1-2B',
        file: null,
        companions: Object.freeze([]),
        revision: null,
        licence: 'LFM Open License v1.0',
        weightsGB: 3.8,
        runtimeGB: 6,
        packages: [],
        distributions: Object.freeze(['torch', 'transformers', 'kernels']),
        backend: 'd1',
        modelDir: 'C:/dev/models/judge/d1-2B',
        venv: 'C:/dev/tools/judge-local/venv',
        manual: 'downloaded and set up by hand (v3.0 92 gate record): torch 2.11 cu128, transformers 5.19.0 and kernels 0.19.1 exactly; do not upgrade',
        verified: 'remote code read 2026-12-12; CPU latency measured (v3.0 92 S2); GPU not run yet. Id suffix = model.safetensors sha256',
    }),
    'qwen3-reranker-0.6b': Object.freeze({
        key: 'qwen3-reranker-0.6b',
        id: 'qwen3-reranker-0.6b-fixed-q8_0',
        repo: 'cicaba/Qwen3-Reranker-0.6B-GGUF-llamacpp-fixed',
        file: 'Qwen3-Reranker-0.6B-fixed-Q8_0.gguf',
        companions: Object.freeze([]),
        revision: null,
        licence: 'Apache-2.0',
        weightsGB: 0.6,
        runtimeGB: 0,
        packages: [],
        distributions: Object.freeze([]),
        backend: 'rerank',
        modelDir: 'C:/dev/models/judge/qwen3-reranker-0.6b',
        venv: 'C:/dev/tools/judge-local/venv',
        manual: 'downloaded by hand (v3.0 92 gate record, sha256 checked against SHA256SUMS); served by a stock llama-server with --reranking',
        verified: 'README read 2026-12-12; not run on this box yet',
    }),
});

const integer = (raw, fallback, min = 0) => (typeof raw === 'string' && /^\d+$/.test(raw.trim()) && Number(raw) >= min ? Number(raw) : fallback);

export function judgeConfig(env = process.env, { model = DEFAULT_JUDGE_MODEL, platform = process.platform } = {}) {
    const entry = JUDGE_MODELS[model];
    if (!entry) throw new Error(`unknown judge model "${model}" (known: ${Object.keys(JUDGE_MODELS).join(', ')})`);
    const root = path.posix.normalize((env[ENV_ROOT]?.trim() || DEFAULT_JUDGE_ROOT).replace(/\\/g, '/')).replace(/\/$/, '');
    const rerank = entry.backend === 'rerank';
    const port = rerank ? integer(env[ENV_RERANK_PORT], DEFAULT_RERANK_PORT, 1) : integer(env[ENV_PORT], DEFAULT_JUDGE_PORT, 1);
    const venv = entry.venv ?? `${root}/venv`;
    const bin = platform === 'win32' ? `${venv}/Scripts` : `${venv}/bin`;
    const exe = platform === 'win32' ? '.exe' : '';
    const modelDir = entry.modelDir ?? `${root}/models/${entry.key}`;
    const device = env[ENV_D1_DEVICE]?.trim() === 'cpu' ? 'cpu' : 'cuda';
    const dtypeRaw = env[ENV_D1_DTYPE]?.trim();
    const dtype = D1_DTYPES.includes(dtypeRaw) ? dtypeRaw : device === 'cpu' ? 'float32' : 'bfloat16';
    return {
        model: entry,
        device,
        dtype,
        servedId: entry.backend === 'd1' ? `${entry.id}-${dtype}` : entry.id,
        llamaServer: env[ENV_RERANK_LLAMA]?.trim() || DEFAULT_RERANK_LLAMA,
        scoreMap: env[ENV_RERANK_MAP]?.trim() || null,
        rerankTimeoutS: integer(env[ENV_RERANK_TIMEOUT], 30, 1),
        root,
        port,
        upstreamPort: port + 1,
        url: `http://127.0.0.1:${port}`,
        threads: integer(env[ENV_THREADS], 0),
        gpuLayers: integer(env[ENV_GPU_LAYERS], 0),
        extraIndex: env[ENV_EXTRA_INDEX]?.trim() || null,
        venv,
        python: `${bin}/python${exe}`,
        sitePackages: platform === 'win32' ? `${venv}/Lib/site-packages` : `${venv}/lib/python${PYTHON_VERSION}/site-packages`,
        hf: `${bin}/hf${exe}`,
        jevk5Serve: `${bin}/jevk5-serve${exe}`,
        modelDir,
        modelPath: entry.file ? `${modelDir}/${entry.file}` : modelDir,
        companionPaths: entry.companions.map((name) => `${modelDir}/${name}`),
        cache: { HF_HOME: `${root}/hf`, HF_HUB_CACHE: `${root}/hf/hub`, UV_CACHE_DIR: `${root}/uv-cache`, PIP_CACHE_DIR: `${root}/pip-cache` },
        logDir: `${root}/logs`,
        pidFile: `${root}/server-${entry.key}.json`,
    };
}

export const requiredGB = (config, { venvPresent = false, weightsPresent = false } = {}) =>
    Math.round(((weightsPresent ? 0 : config.model.weightsGB) + (venvPresent ? 0 : config.model.runtimeGB) + HEADROOM_GB) * 10) / 10;

export function setupSteps(config) {
    const entry = config.model;
    if (entry.manual) return [];
    const download = entry.file
        ? [config.hf, 'download', entry.repo, entry.file, ...entry.companions, '--local-dir', config.modelDir]
        : [config.hf, 'download', entry.repo, '--revision', entry.revision, '--local-dir', config.modelDir];
    return [
        { label: `create the Python ${PYTHON_VERSION} environment in ${config.venv}`, command: ['uv', 'venv', '--python', PYTHON_VERSION, config.venv], skipIf: 'venv' },
        { label: `install ${entry.packages.join(', ')} and huggingface_hub`, command: ['uv', 'pip', 'install', '--python', config.python, ...(config.extraIndex ? ['--extra-index-url', config.extraIndex, '--index-strategy', 'unsafe-best-match'] : []), ...entry.packages, 'huggingface_hub[cli]'], skipIf: 'packages' },
        { label: `download ${entry.repo}${entry.file ? ` ${entry.file}` : ` at ${entry.revision.slice(0, 8)}`} (~${entry.weightsGB} GB) to ${config.modelDir}`, command: download, skipIf: 'weights' },
    ];
}

export const distributionName = (name) => name.toLowerCase().replace(/[-_.]+/g, '_');

export function missingDistributions(config, listDir) {
    const wanted = [...config.model.distributions, 'huggingface_hub'];
    let entries;
    try {
        entries = listDir(config.sitePackages);
    } catch {
        return wanted;
    }
    const installed = new Set(entries.filter((entry) => entry.endsWith('.dist-info')).map((entry) => distributionName(entry.split('-')[0])));
    return wanted.filter((name) => !installed.has(distributionName(name)));
}

export function serverCommands(config, serverScript) {
    const entry = config.model;
    const common = ['--model-id', entry.id, '--port', String(config.port), '--threads', String(config.threads), '--gpu-layers', String(config.gpuLayers)];
    if (entry.backend === 'decider') return [{ name: 'judge', command: [config.python, serverScript, '--backend', 'decider', '--model-path', config.modelPath, ...common] }];
    if (entry.backend === 'd1') {
        return [{ name: 'judge', command: [config.python, serverScript, '--backend', 'd1', '--model-path', config.modelDir, '--model-id', `${entry.id}-${config.dtype}`, '--port', String(config.port), '--device', config.device, '--dtype', config.dtype] }];
    }
    if (entry.backend === 'rerank') {
        const context = String(RERANK_CONTEXT);
        return [
            { name: 'upstream', command: [config.llamaServer, '-m', config.modelPath, '--embedding', '--pooling', 'rank', '--reranking', '--host', '127.0.0.1', '--port', String(config.upstreamPort), '-c', context, '-b', context, '-ub', context, '-np', '1', '-ngl', String(config.gpuLayers)] },
            { name: 'judge', command: [config.python, serverScript, '--backend', 'rerank', '--upstream', `http://127.0.0.1:${config.upstreamPort}`, '--model-path', config.modelPath, '--model-id', entry.id, '--port', String(config.port), '--upstream-timeout', String(config.rerankTimeoutS), ...(config.scoreMap ? ['--score-map', config.scoreMap] : [])] },
        ];
    }
    return [
        { name: 'upstream', command: [config.jevk5Serve, '--model', config.modelDir, '--host', '127.0.0.1', '--port', String(config.upstreamPort)] },
        { name: 'judge', command: [config.python, serverScript, '--backend', 'proxy', '--upstream', `http://127.0.0.1:${config.upstreamPort}`, '--model-path', config.modelPath, ...common] },
    ];
}

export const childEnv = (config, base = process.env) => ({
    ...base,
    ...config.cache,
    PYTHONUNBUFFERED: '1',
    ...(config.model.backend === 'd1' ? { HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1' } : {}),
    ...(!wantsGpu(config) ? { CUDA_VISIBLE_DEVICES: '' } : {}),
});

export const PROBE_REQUEST = Object.freeze({
    state: { scene: 'The guild hall is loud. Arin slams a tankard on the table and laughs.' },
    questions: { loud: { type: 'noul', instructions: 'Is the scene in `scene` described as loud?' } },
});

export function readinessLine(health, probe, latencyMs) {
    if (!health?.ok) return { ok: false, line: 'local judge not ready: the health check failed' };
    const noul = probe?.answers?.loud?.noul;
    if (typeof noul !== 'number') return { ok: false, line: `local judge ${health.model ?? '?'} answered without a decision` };
    return { ok: true, line: `ok ${health.model} · ${latencyMs} ms · p(loud)=${noul.toFixed(2)} · ${health.modelPath ?? 'path unknown'}` };
}
