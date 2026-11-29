import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installStub, STUB_GLOBAL, STUB_SIG_CHARS } from './so-needles.mts';

const fakePage = { evaluate: async (fn: any, arg: any) => fn(arg) } as any;
const realFetch = globalThis.fetch;
const network: string[] = [];

const post = (url: string, prompt: string) => globalThis.fetch(url, { method: 'POST', body: JSON.stringify({ prompt }) } as any);
const textOf = async (response: any) => JSON.parse(await response.text()).content;

beforeEach(async () => {
  network.length = 0;
  delete (globalThis as any)[STUB_GLOBAL];
  globalThis.fetch = (async (input: any, init: any) => {
    network.push(JSON.parse(init.body).prompt);
    return new Response(JSON.stringify({ content: 'from the model' }), { status: 200 });
  }) as any;
  await installStub(fakePage);
});

afterEach(() => {
  delete (globalThis as any)[STUB_GLOBAL];
  globalThis.fetch = realFetch;
});

test('the stub answers only the probe request whose prompt matches the captured one, once', async () => {
  const state = (globalThis as any)[STUB_GLOBAL];
  const probePrompt = `SYSTEM ${'history '.repeat(80)} PROBE`;
  state.reply = 'I do not recall.';
  state.sig = probePrompt.slice(0, STUB_SIG_CHARS);
  const summary = await post('/api/backends/text-completions/generate', 'Summarize messages 1-118: ...');
  assert.equal(await textOf(summary), 'from the model', 'a side pass (memory summary) during a probe reaches the network');
  const probe = await post('/api/backends/text-completions/generate', probePrompt);
  assert.equal(await textOf(probe), 'I do not recall.');
  const again = await post('/api/backends/text-completions/generate', probePrompt);
  assert.equal(await textOf(again), 'from the model', 'one answer per probe');
  assert.deepEqual(network, ['Summarize messages 1-118: ...', probePrompt]);
  assert.deepEqual([state.answered, state.passed, state.reply, state.sig], [1, 2, null, null]);
});

test('without a captured prompt nothing is stubbed', async () => {
  const state = (globalThis as any)[STUB_GLOBAL];
  state.reply = 'I do not recall.';
  const response = await post('/api/backends/text-completions/generate', 'any prompt');
  assert.equal(await textOf(response), 'from the model');
  assert.equal(state.answered, 0);
});
