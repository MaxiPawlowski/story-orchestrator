import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { childEnv, gpuPlacement, judgeConfig, serverCommands, setupSteps } from './judgeModels.mjs';
import { testTempDirSync } from '../lib/testTemp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const python = ['python', 'python3', 'py'].find((name) => spawnSync(name, ['--version'], { encoding: 'utf8' }).status === 0);

test('v3.0 92 B2: d1-2B runs from its hand-made env and folder, offline, on cuda in bf16 or on the CPU in fp32, and its served id names the dtype', () => {
    const config = judgeConfig({}, { model: 'd1-2b', platform: 'win32' });
    assert.equal(config.python, 'C:/dev/tools/judge-local/venv/Scripts/python.exe');
    assert.equal(config.modelDir, 'C:/dev/models/judge/d1-2B');
    assert.equal(config.url, 'http://127.0.0.1:8095');
    assert.deepEqual(setupSteps(config), [], 'set up by hand: setup never installs or upgrades the pinned transformers');
    const [judge] = serverCommands(config, 'judgeServer.py');
    assert.deepEqual(judge.command.slice(1), ['judgeServer.py', '--backend', 'd1', '--model-path', 'C:/dev/models/judge/d1-2B', '--model-id', 'd1-2B-b5e57368-bfloat16', '--port', '8095', '--device', 'cuda', '--dtype', 'bfloat16']);
    assert.equal(config.servedId, 'd1-2B-b5e57368-bfloat16');
    const env = childEnv(config, {});
    assert.equal(env.HF_HUB_OFFLINE, '1');
    assert.equal(env.TRANSFORMERS_OFFLINE, '1');
    assert.equal(env.CUDA_VISIBLE_DEVICES, undefined);
    const cpu = judgeConfig({ SO_JUDGE_D1_DEVICE: 'cpu' }, { model: 'd1-2b', platform: 'win32' });
    assert.deepEqual([cpu.device, cpu.dtype, cpu.servedId, childEnv(cpu, {}).CUDA_VISIBLE_DEVICES], ['cpu', 'float32', 'd1-2B-b5e57368-float32', '']);
    assert.equal(judgeConfig({}, { model: 'decider-4b' }).servedId, 'decider-4b-v2.1-Q4_K_M', 'control: other models keep their id');
});

test('v3.0 92 B2: d1 on cuda drops to the CPU while the local controller runs, unless forced', () => {
    const config = judgeConfig({}, { model: 'd1-2b', platform: 'win32' });
    const refused = gpuPlacement(config, { controllerUp: true, env: {} });
    assert.deepEqual([refused.device, refused.dtype], ['cpu', 'float32']);
    assert.match(refused.note, /starts on the CPU/);
    assert.equal(gpuPlacement(config, { controllerUp: true, env: { SO_JUDGE_LOCAL_GPU_FORCE: '1' } }).device, 'cuda');
    assert.deepEqual(gpuPlacement(config, { controllerUp: false }), { gpuLayers: 0, device: 'cuda', dtype: 'bfloat16', note: null });
});

test('v3.0 92 B3: the reranker is a stock llama-server with --reranking behind the judge server on its own port, loopback only', () => {
    const config = judgeConfig({ SO_JUDGE_RERANK_MAP: 'C:/maps/lore.json' }, { model: 'qwen3-reranker-0.6b', platform: 'win32' });
    assert.equal(config.url, 'http://127.0.0.1:8097');
    assert.equal(config.modelPath, 'C:/dev/models/judge/qwen3-reranker-0.6b/Qwen3-Reranker-0.6B-fixed-Q8_0.gguf');
    const [upstream, judge] = serverCommands(config, 'judgeServer.py');
    assert.equal(upstream.command[0], 'C:/dev/tools/llama-b11889-cuda12.4/llama-server.exe');
    for (const flag of ['--embedding', '--reranking', '127.0.0.1']) assert.ok(upstream.command.includes(flag), flag);
    assert.deepEqual(upstream.command.slice(upstream.command.indexOf('--pooling'), upstream.command.indexOf('--pooling') + 2), ['--pooling', 'rank']);
    assert.ok(upstream.command.includes('8098'));
    assert.deepEqual(judge.command.slice(1, 5), ['judgeServer.py', '--backend', 'rerank', '--upstream']);
    assert.ok(judge.command.includes('http://127.0.0.1:8098') && judge.command.includes('C:/maps/lore.json'));
    assert.equal(judgeConfig({ SO_JUDGE_RERANK_PORT: '9100' }, { model: 'qwen3-reranker-0.6b' }).port, 9100);
    assert.ok(!serverCommands(judgeConfig({}, { model: 'qwen3-reranker-0.6b' }), 'judgeServer.py')[1].command.includes('--score-map'), 'no map: the raw score');
});

async function fakeReranker() {
    const seen = [];
    const server = http.createServer((request, response) => {
        if (request.method === 'GET') {
            response.writeHead(request.url === '/health' ? 200 : 404, { 'Content-Type': 'application/json' });
            response.end('{"status":"ok"}');
            return;
        }
        let text = '';
        request.on('data', (chunk) => { text += chunk; });
        request.on('end', () => {
            const body = JSON.parse(text);
            seen.push({ path: request.url, body });
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify({ results: body.documents.map((_, index) => ({ index, relevance_score: index === 0 ? 0.9 : 0.2 })).reverse() }));
        });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    return { url: `http://127.0.0.1:${server.address().port}`, seen, close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }) };
}

async function startServer(args) {
    const child = spawn(python, [path.join(here, 'judgeServer.py'), ...args, '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let errors = '';
    child.stderr.on('data', (chunk) => { errors += chunk; });
    const base = await new Promise((resolve, reject) => {
        let text = '';
        const timer = setTimeout(() => reject(new Error('judge server did not start')), 60_000);
        child.stdout.on('data', (chunk) => {
            text += chunk.toString('utf8');
            const found = text.match(/ on (http:\/\/127\.0\.0\.1:\d+),/);
            if (found) {
                clearTimeout(timer);
                resolve(found[1]);
            }
        });
        child.on('exit', (code) => {
            clearTimeout(timer);
            reject(new Error(`judge server exited ${code}: ${errors}`));
        });
    });
    return { base, stop: () => child.kill() };
}

const post = async (base, body) => {
    const response = await fetch(`${base}/v1/systemone`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
};

test('v3.0 92 B3: the rerank backend answers yes/no questions with the mapped score, returns the raw score beside it and names the map in its model id', { skip: python ? false : 'no python on PATH' }, async () => {
    const upstream = await fakeReranker();
    const dir = testTempDirSync('so-rerank-map-');
    const mapFile = path.join(dir, 'map.json');
    fs.writeFileSync(mapFile, JSON.stringify({ id: 'iso-test0001', kind: 'isotonic', x: [0, 1], y: [0, 0.5] }));
    const raw = await startServer(['--backend', 'rerank', '--upstream', upstream.url, '--model-id', 'rr']);
    const mapped = await startServer(['--backend', 'rerank', '--upstream', upstream.url, '--model-id', 'rr', '--score-map', mapFile]);
    try {
        const request = { state: { transcript: [{ speaker: 'A', text: 'hello' }] }, questions: { 'e:0': { type: 'noul', instructions: 'first entry' }, 'e:1': { type: 'noul', instructions: 'second entry' } } };
        const plain = await post(raw.base, request);
        assert.equal(plain.status, 200);
        assert.equal(plain.body.model, 'rr+raw');
        assert.deepEqual(plain.body.answers, { 'e:0': { type: 'noul', noul: 0.9 }, 'e:1': { type: 'noul', noul: 0.2 } });
        assert.deepEqual(plain.body.scores, { 'e:0': 0.9, 'e:1': 0.2 });
        assert.equal(upstream.seen[0].path, '/v1/rerank');
        assert.deepEqual(upstream.seen[0].body.documents, ['first entry', 'second entry']);
        assert.match(upstream.seen[0].body.query, /hello/);
        const fitted = await post(mapped.base, request);
        assert.equal(fitted.body.model, 'rr+iso-test0001');
        assert.ok(Math.abs(fitted.body.answers['e:0'].noul - 0.45) < 2e-6 && Math.abs(fitted.body.answers['e:1'].noul - 0.1) < 2e-6, JSON.stringify(fitted.body.answers));
        const choice = await post(raw.base, { state: {}, questions: { a: { type: 'choice', instructions: 'which?', criteria: { x: 'x', y: 'y' } } } });
        assert.equal(choice.status, 400);
        assert.match(choice.body.error, /yes\/no/);
        const health = await (await fetch(`${raw.base}/health`)).json();
        assert.deepEqual([health.model, health.backend, health.ok], ['rr+raw', 'rerank', true]);
    } finally {
        raw.stop();
        mapped.stop();
        await upstream.close();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('v3.0 92 B2/B3: the server refuses a d1 folder without config.json and a malformed score map before listening', { skip: python ? false : 'no python on PATH' }, () => {
    const dir = testTempDirSync('so-d1-missing-');
    try {
        const d1 = spawnSync(python, [path.join(here, 'judgeServer.py'), '--backend', 'd1', '--model-path', dir, '--model-id', 'd1'], { encoding: 'utf8' });
        assert.equal(d1.status, 2);
        assert.match(d1.stderr, /d1 checkpoint not found/);
        const bad = path.join(dir, 'bad.json');
        fs.writeFileSync(bad, JSON.stringify({ id: 'x', kind: 'isotonic', x: [1, 0], y: [0, 1] }));
        const map = spawnSync(python, [path.join(here, 'judgeServer.py'), '--backend', 'rerank', '--upstream', 'http://127.0.0.1:1', '--model-id', 'r', '--score-map', bad], { encoding: 'utf8' });
        assert.equal(map.status, 2);
        assert.match(map.stderr, /never decrease/);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('v3.0 92 B3: the rerank server reports not ready until its llama-server answers /health, so start waits for the model', { skip: python ? false : 'no python on PATH' }, async () => {
    const server = await startServer(['--backend', 'rerank', '--upstream', 'http://127.0.0.1:9', '--model-id', 'rr']);
    try {
        const health = await (await fetch(`${server.base}/health`)).json();
        assert.equal(health.ok, false);
    } finally {
        server.stop();
    }
});
