// v2.3 plan 01 §A0. Two things are under test:
//
// 1. The in-page capture ring's index. It used to be `entries.length`, which collides past the
//    ring cap of 100 — every later capture got index 100, `watch` stopped printing and a persisted
//    record would have lost every turn after the hundredth without saying so.
// 2. The persist drain: it must survive a reload (the globals go with the page), never write the
//    same capture twice, and report anything the ring evicted before it was drained.
//
// Every test arms through the real `armPayloadCapture` against a fake page that runs the closure
// in this process, so what is exercised is the shipped capture path — the fetch patch, the ring
// cap, the index rule — and not a replica of it that could drift.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { armPayloadCapture, payloadUrlWanted, persistPayloads, drainPayloads, drainResponses, stPageOf, watchPayloads } from './st-payload.mts';
import { testTempDir } from '../lib/testTemp.mjs';

const RING = 100;

const fakePage = { evaluate: async (fn: any, arg: any) => fn(arg) };

const realFetch = globalThis.fetch;
const realXHR = globalThis.XMLHttpRequest;

// Stand in for a freshly loaded ST page: unpatched fetch, no capture state, a context whose only
// used surface is the two event subscriptions the arm makes.
function freshPage() {
  delete (globalThis as any).__soDebugPayloads;
  globalThis.fetch = (async () => ({ ok: true })) as any;
  (globalThis as any).SillyTavern = { getContext: () => ({ eventSource: { on: () => {} }, eventTypes: { GROUP_MEMBER_DRAFTED: 'a', GENERATION_ENDED: 'b' } }) };
}

// One captured generation request, through whatever fetch the arm installed.
const generate = (tag: string) => globalThis.fetch('/api/backends/text-completions/generate', { method: 'POST', body: JSON.stringify({ tag }) } as any);
const tags = (rows: any[]) => rows.filter((row) => row.kind !== 'response').map((row) => row.parsedBody?.tag ?? JSON.parse(row.body).tag);

beforeEach(async () => {
  freshPage();
  await armPayloadCapture(fakePage);
});

afterEach(() => {
  delete (globalThis as any).__soDebugPayloads;
  delete (globalThis as any).SillyTavern;
  globalThis.fetch = realFetch;
  globalThis.XMLHttpRequest = realXHR;
});

test('arming patches fetch and captures only generation requests', async () => {
  await generate('a');
  await globalThis.fetch('/api/settings/get', { method: 'POST', body: '{}' } as any);
  const state = (globalThis as any).__soDebugPayloads;
  assert.equal(state.entries.length, 1, 'only backend generation calls belong in a payload record');
  assert.match(state.entries[0].url, /\/api\/backends\//);
});

test('capture indices stay unique and monotonic past the ring cap', async () => {
  for (let i = 0; i < RING + 25; i += 1) await generate(`t${i}`);
  const state = (globalThis as any).__soDebugPayloads;
  const indices = state.entries.map((entry: any) => entry.index);
  assert.equal(state.entries.length, RING);
  assert.equal(new Set(indices).size, indices.length, 'every retained capture needs its own index');
  assert.ok(indices.every((value: number, i: number) => i === 0 || value > indices[i - 1]), 'indices must increase');
  assert.equal(indices.at(-1), RING + 24);
});

test('AS-24: each capture records its chat, the newest message, the story boundary and the drafted member by name', async () => {
  delete (globalThis as any).__soDebugPayloads;
  globalThis.fetch = (async () => ({ ok: true })) as any;
  const handlers: Record<string, (value?: unknown) => void> = {};
  const context = { chatId: 'chat-a', chat: [{}, {}, {}], characters: [{ name: 'Narrator' }, { name: 'Belle' }], eventSource: { on: (key: string, fn: any) => { handlers[key] = fn; } }, eventTypes: { GROUP_MEMBER_DRAFTED: 'a', GENERATION_ENDED: 'b' } };
  (globalThis as any).SillyTavern = { getContext: () => context };
  let built = 0;
  (globalThis as any).storyOrchestratorRuntime = { getCachedSnapshot: () => ({ boundary: 4 }), getSnapshot: () => { built += 1; return { boundary: 4 }; } };
  try {
    await armPayloadCapture(fakePage);
    handlers.a(1);
    await generate('x');
    context.chatId = 'chat-b';
    handlers.b();
    await generate('y');
    const [first, second] = (globalThis as any).__soDebugPayloads.entries;
    assert.deepEqual({ chatId: first.chatId, lastMessageId: first.lastMessageId, boundary: first.boundary, draftMember: first.draftMember, draftMemberName: first.draftMemberName }, { chatId: 'chat-a', lastMessageId: 2, boundary: 4, draftMember: 1, draftMemberName: 'Belle' });
    assert.equal(second.chatId, 'chat-b');
    assert.equal(second.draftMemberName, null);
    assert.equal(built, 0, 'a capture reads the cached snapshot, never builds one');
  } finally {
    delete (globalThis as any).storyOrchestratorRuntime;
  }
});

test('AS-22: persist acknowledges readiness once it has drained the armed page, and a drain request still gets a final poll', async () => {
  const dir = await testTempDir('so-payload-ack-');
  const out = join(dir, 'payloads.jsonl');
  const ready: any[] = [];
  let requested = false;
  let polls = 0;
  const { drainGate } = await import('./lib/sessionTails.mts');
  const gate = drainGate(() => requested);
  await generate('before');
  const run = persistPayloads(fakePage, {
    out, intervalMs: 5, onEntry: () => {}, onReady: async (where: any) => { ready.push(where); },
    shouldStop: () => { polls += 1; if (polls === 2) { requested = true; void generate('during'); } return gate(); },
  });
  const result = await run;
  assert.equal(ready.length, 1);
  assert.ok(ready[0].epoch);
  assert.deepEqual(tags((await readFile(out, 'utf-8')).trim().split('\n').map((line) => JSON.parse(line))), ['before', 'during']);
  assert.equal(result.written, 2);
  await rm(dir, { recursive: true, force: true });
});

test('re-arming an already armed page does not double-patch fetch', async () => {
  const again = await armPayloadCapture(fakePage);
  assert.equal(again.alreadyArmed, true);
  await generate('a');
  assert.equal((globalThis as any).__soDebugPayloads.entries.length, 1, 'a double patch would record each request twice');
});

test('drain returns only what is new, with the body parsed', async () => {
  await generate('a');
  await generate('b');
  const first = await drainPayloads(fakePage, 0);
  assert.deepEqual(tags(first.entries), ['a', 'b']);
  assert.equal(first.dropped, 0);
  assert.deepEqual(first.entries[0].parsedBody, { tag: 'a' });

  await generate('c');
  const second = await drainPayloads(fakePage, first.nextIndex);
  assert.deepEqual(tags(second.entries), ['c']);
});

test('drain reports the hole when the ring evicted captures before they were drained', async () => {
  for (let i = 0; i < RING + 10; i += 1) await generate(`t${i}`);
  const frame = await drainPayloads(fakePage, 0);
  assert.equal(frame.dropped, 10, 'a silent hole in a P0 record is worse than a loud one');
  assert.equal(frame.entries.length, RING);
});

test('drain on an unarmed page says so instead of throwing', async () => {
  delete (globalThis as any).__soDebugPayloads;
  const frame = await drainPayloads(fakePage, 0);
  assert.equal(frame.armed, false);
  assert.deepEqual(frame.entries, []);
});

test('persist writes each capture exactly once across polls', async () => {
  const dir = await testTempDir('so-payload-');
  const out = join(dir, 'nested', 'session.jsonl');
  await generate('a');
  let poll = 0;
  try {
    const result = await persistPayloads(fakePage, {
      out,
      intervalMs: 0,
      shouldStop: () => {
        poll += 1;
        if (poll === 1) void generate('b');
        return poll >= 3;
      },
    });
    const rows = (await readFile(out, 'utf-8')).trim().split('\n').map((line) => JSON.parse(line));
    assert.deepEqual(tags(rows), ['a', 'b']);
    assert.equal(result.written, 2);
    assert.equal(result.dropped, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('persist re-arms after a reload and keeps the new page captures', async () => {
  const dir = await testTempDir('so-payload-');
  const out = join(dir, 'session.jsonl');
  await generate('before-reload');
  let poll = 0;
  try {
    const result = await persistPayloads(fakePage, {
      out,
      intervalMs: 0,
      shouldStop: () => {
        poll += 1;
        // A reload throws away the capture state and the fetch patch. persistPayloads must notice
        // on its next poll, re-arm, and treat the new page's index 0 as new rather than as a
        // capture it has already written.
        if (poll === 1) freshPage();
        if (poll === 3) void generate('after-reload');
        return poll >= 5;
      },
    });
    const rows = (await readFile(out, 'utf-8')).trim().split('\n').map((row) => JSON.parse(row));
    assert.deepEqual(tags(rows), ['before-reload', 'after-reload'], 'an index restarting at 0 must not look like an already-seen capture');
    assert.equal(result.rearmed, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('persist keeps the drafted member with the request', async () => {
  const dir = await testTempDir('so-payload-');
  const out = join(dir, 'session.jsonl');
  (globalThis as any).__soDebugPayloads.currentDraftMember = 'Belle';
  await generate('group-turn');
  let poll = 0;
  try {
    await persistPayloads(fakePage, { out, intervalMs: 0, shouldStop: () => (poll += 1) >= 1 });
    const [row] = (await readFile(out, 'utf-8')).trim().split('\n').map((line) => JSON.parse(line));
    assert.equal(row.draftMember, 'Belle', 'plan 09 correlates the preview against the member ST actually drafted');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// --- Astra review 2026-09-20: mutations that survived the first round. ---

test('a re-arm by someone else (same page, new epoch) is detected, not treated as the same session', async () => {
  // The earlier reload test entered through `!frame.armed`, so deleting the epoch check alone
  // still passed. Here the page stays armed and only the epoch changes.
  const dir = await testTempDir('so-payload-');
  const out = join(dir, 'session.jsonl');
  await generate('first-session');
  let poll = 0;
  try {
    const result = await persistPayloads(fakePage, {
      out,
      intervalMs: 0,
      shouldStop: () => {
        poll += 1;
        if (poll === 1) {
          const state = (globalThis as any).__soDebugPayloads;
          state.epoch = 'someone-elses-epoch';
          state.entries = [];
          state.nextIndex = 0;
          state.entries.push({ url: '/api/backends/x', method: 'POST', body: JSON.stringify({ tag: 'second-session' }), index: 0, epoch: state.epoch, draftMember: null, capturedAt: new Date().toISOString() });
          state.nextIndex = 1;
        }
        return poll >= 3;
      },
    });
    const rows = (await readFile(out, 'utf-8')).trim().split('\n').map((line) => JSON.parse(line));
    assert.deepEqual(tags(rows), ['first-session', 'second-session']);
    assert.equal(result.rearmed, 1, 'an epoch change is a new session even when the page never went away');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a page restart makes the gap UNKNOWN, so the record is not called clean', async () => {
  // The count of captures that died with the old page is itself gone with the page. Reporting 0
  // would be a claim we cannot make; the run is marked not-ok and the restart is named.
  const dir = await testTempDir('so-payload-');
  const out = join(dir, 'session.jsonl');
  let poll = 0;
  try {
    const result = await persistPayloads(fakePage, {
      out,
      intervalMs: 0,
      shouldStop: () => {
        poll += 1;
        if (poll === 1) { void generate('doomed'); freshPage(); }
        return poll >= 3;
      },
    });
    assert.equal(result.rearmed, 1);
    assert.equal(result.unknownGaps, 1, 'a restart is an unknown gap, never a zero');
    assert.equal(result.ok, false, 'a record with an unknown gap is not a clean record');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a write failure stops the run and is reported, never swallowed', async () => {
  const dir = await testTempDir('so-payload-');
  // Point --out at a directory: every append fails with EISDIR.
  const out = join(dir, 'a-directory');
  await testTempDir('x-');
  const { mkdir } = await import('node:fs/promises');
  await mkdir(out, { recursive: true });
  await generate('a');
  let poll = 0;
  try {
    const result = await persistPayloads(fakePage, { out, intervalMs: 0, shouldStop: () => (poll += 1) >= 3 });
    assert.ok(result.writeErrors >= 1, 'a disk failure must be counted');
    assert.equal(result.ok, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a final drain runs after the stop, so Ctrl-C does not drop the last turn', async () => {
  const dir = await testTempDir('so-payload-');
  const out = join(dir, 'session.jsonl');
  let poll = 0;
  try {
    await persistPayloads(fakePage, {
      out,
      intervalMs: 0,
      shouldStop: () => {
        poll += 1;
        // Arrives after the loop has decided to stop.
        if (poll === 1) void generate('last-turn');
        return true;
      },
    });
    const rows = (await readFile(out, 'utf-8')).trim().split('\n').map((line) => JSON.parse(line));
    assert.deepEqual(tags(rows), ['last-turn']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('watch prints the number of rows asked for, not index arithmetic', async () => {
  // `printed = entry.index + 1` treated the monotonic session index as a count, so `watch 2` on a
  // page that had already generated twice returned after a single row (Astra review 2026-09-20).
  const watchPage = { ...fakePage, waitForTimeout: async () => {} };
  for (let i = 0; i < 5; i += 1) await generate(`warm-${i}`);   // the ring is already warm
  const printed: string[] = [];
  const realLog = console.log;
  console.log = (line: string) => { printed.push(line); };
  try {
    const pending = watchPayloads(watchPage, 2, 3000);
    await generate('new-1');
    await generate('new-2');
    await generate('new-3');
    await pending;
  } finally {
    console.log = realLog;
  }
  assert.equal(printed.length, 2, 'watch 2 must print exactly two rows');
  assert.deepEqual(printed.map((line) => JSON.parse(line).parsedBody.tag), ['new-1', 'new-2'], 'and only captures made after arming');
});

test('responses: a profile route answer is captured with its request index, body and status', async () => {
  globalThis.fetch = (async () => ({
    status: 200, ok: true, headers: { get: () => 'application/json' },
    clone: () => ({ text: async () => JSON.stringify({ usage: { prompt_tokens: 12, completion_tokens: 3 }, choices: [{ message: { content: 'DELTA x' } }] }) }),
  })) as any;
  delete (globalThis as any).__soDebugPayloads;
  await armPayloadCapture(fakePage);
  await generate('deepseek-read');
  await new Promise((done) => setTimeout(done, 0));
  const frame = await drainResponses(fakePage, 0);
  assert.equal(frame.entries.length, 1);
  const [row] = frame.entries;
  assert.equal(row.kind, 'response');
  assert.equal(row.requestIndex, 0);
  assert.equal(row.status, 200);
  assert.equal(row.streamed, false);
  assert.equal(JSON.parse(row.text).usage.completion_tokens, 3);
});

test('responses: a streamed answer is kept as text and marked streamed; an unreadable body is null, not dropped', async () => {
  let call = 0;
  globalThis.fetch = (async () => {
    call += 1;
    return call === 1
      ? { status: 200, ok: true, headers: { get: () => 'text/event-stream' }, clone: () => ({ text: async () => 'data: {"token":"Hi"}' }) }
      : { status: 500, ok: false, headers: { get: () => 'application/json' }, clone: () => ({ text: async () => { throw new Error('locked'); } }) };
  }) as any;
  delete (globalThis as any).__soDebugPayloads;
  await armPayloadCapture(fakePage);
  await generate('stream');
  await generate('broken');
  await new Promise((done) => setTimeout(done, 0));
  const rows = (await drainResponses(fakePage, 0)).entries;
  assert.deepEqual(rows.map((row: any) => [row.requestIndex, row.streamed, row.text, row.status]), [[0, true, 'data: {"token":"Hi"}', 200], [1, false, null, 500]]);
});

test('persist writes response rows beside their requests, once each', async () => {
  globalThis.fetch = (async () => ({ status: 200, ok: true, headers: { get: () => 'application/json' }, clone: () => ({ text: async () => '{"choices":[]}' }) })) as any;
  delete (globalThis as any).__soDebugPayloads;
  await armPayloadCapture(fakePage);
  const dir = await testTempDir('so-payload-');
  const out = join(dir, 'session.jsonl');
  await generate('a');
  let poll = 0;
  try {
    const result = await persistPayloads(fakePage, {
      out,
      intervalMs: 0,
      shouldStop: () => {
        poll += 1;
        if (poll === 1) void generate('b');
        return poll >= 3;
      },
    });
    const rows = (await readFile(out, 'utf-8')).trim().split('\n').map((line) => JSON.parse(line));
    assert.deepEqual(tags(rows), ['a', 'b']);
    assert.deepEqual(rows.filter((row) => row.kind === 'response').map((row) => row.requestIndex), [0, 1]);
    assert.equal(result.written, 2);
    assert.equal(result.responses, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('vast b1: status polls (/props, /status) never enter the ring, so 4,345 evictions of real captures cannot recur', async () => {
  for (let i = 0; i < RING * 3; i += 1) await globalThis.fetch('/api/backends/text-completions/props', { method: 'POST', body: '{}' } as any);
  await globalThis.fetch('/api/backends/chat-completions/status', { method: 'POST', body: '{}' } as any);
  await generate('kept');
  const frame = await drainPayloads(fakePage, 0);
  assert.deepEqual(tags(frame.entries), ['kept']);
  assert.equal(frame.dropped, 0);
  assert.equal(payloadUrlWanted('/api/backends/text-completions/props'), false);
  assert.equal(payloadUrlWanted('/api/backends/text-completions/props?x=1'), false);
  assert.equal(payloadUrlWanted('/api/backends/text-completions/generate'), true);
  assert.equal(payloadUrlWanted('/api/backends/chat-completions/generate'), true);
  assert.equal(payloadUrlWanted('/api/settings/get'), false);
});

test('vast b1: a closed capture page is replaced by the ST page still open in the browser, and the tail keeps going', async () => {
  const dir = await testTempDir('so-payload-repick-');
  const out = join(dir, 'p.jsonl');
  const closed = { ...fakePage, isClosed: () => true };
  const live = { ...fakePage, isClosed: () => false };
  let polls = 0;
  const result: any = await persistPayloads(closed, { out, intervalMs: 1, repick: async () => live, shouldStop: () => { polls += 1; if (polls === 1) void generate('after-repick'); return polls >= 3; } });
  assert.equal(result.repicked, 1);
  const rows = (await readFile(out, 'utf-8')).trim().split('\n').map((line) => JSON.parse(line));
  assert.ok(tags(rows).includes('after-repick'));
  const browser = { contexts: () => [{ pages: () => [{ isClosed: () => false, url: () => 'about:blank' }, { isClosed: () => false, url: () => 'http://127.0.0.1:8146/' }] }] };
  assert.equal((await stPageOf(browser, 'http://127.0.0.1:8146/'))?.url(), 'http://127.0.0.1:8146/');
  assert.equal(await stPageOf(browser, 'http://127.0.0.1:8100/'), null);
});

test('a loud generation carries its prompt composition, its reply and served token counts', async () => {
  delete (globalThis as any).__soDebugPayloads;
  globalThis.fetch = (async () => ({ ok: true })) as any;
  const handlers: Record<string, Function[]> = {};
  const chat: any[] = [];
  const ctx = {
    eventSource: { on: (type: string, fn: Function) => { (handlers[type] ||= []).push(fn); } },
    eventTypes: { GROUP_MEMBER_DRAFTED: 'a', GENERATION_ENDED: 'b', GENERATION_STARTED: 's', WORLD_INFO_ACTIVATED: 'w', GENERATE_AFTER_DATA: 'g', MESSAGE_RECEIVED: 'r' },
    extensionPrompts: { story_orchestrator_memory_facts: { value: 'facts block', position: 1, depth: 4 }, empty: { value: ' ' } },
    chat,
    mainApi: 'textgenerationwebui',
    getTokenCountAsync: async (text: string) => text.length,
  };
  (globalThis as any).SillyTavern = { getContext: () => ctx };
  await armPayloadCapture(fakePage);
  const emit = (type: string, ...args: any[]) => (handlers[type] ?? []).forEach((fn) => fn(...args));
  emit('s', 'normal', {}, false);
  emit('w', [{ world: 'Book', uid: 3, content: 'lore entry' }]);
  emit('g', { prompt: 'PROMPT facts block lore entry' }, false);
  await globalThis.fetch('/api/backends/text-completions/generate', { method: 'POST', body: JSON.stringify({ prompt: 'side', so_pass: 'read' }) } as any);
  await globalThis.fetch('/api/backends/text-completions/generate', { method: 'POST', body: JSON.stringify({ prompt: 'PROMPT facts block lore entry' }) } as any);
  chat.push({ is_user: false, name: 'N', mes: 'the reply' });
  emit('r', 0);
  const frame = await drainPayloads(fakePage, 0);
  const [side, loud, reply] = frame.entries;
  assert.equal(side.composition, undefined, 'a side pass never takes the composition');
  assert.deepEqual(loud.composition.ext.map((row: any) => row.key), ['story_orchestrator_memory_facts']);
  assert.deepEqual(loud.composition.wi.map((row: any) => row.content), ['lore entry']);
  assert.deepEqual(loud.composition.tokens.ext, [11]);
  assert.equal(loud.composition.tokens.total, 'PROMPT facts block lore entry'.length);
  assert.equal(loud.composition.tokens.estimate, false);
  assert.equal(loud.composition.sig, undefined);
  assert.deepEqual([reply.kind, reply.forIndex, reply.text], ['reply', loud.index, 'the reply']);
});
