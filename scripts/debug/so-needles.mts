import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright';
import { hasHelpFlag, runCli } from './lib/cli.mts';
import { PROJECT_ROOT } from './lib/connection.mts';
import { authorSlashArgs, authorSlashInPage } from './lib/authorSlash.mts';
import { schedulerIdle } from './lib/schedulerIdle.mts';
import { ARMS, checkCorpus, loadCorpus, NEEDLE_FLOORS, NEEDLE_SUITE, probeText, renderSuite, scoreSuite, type Arm, type NeedleCorpus, type ProbeRecord } from './lib/needles.mts';
import { armPayloadCapture, drainPayloads, drainResponses } from './st-payload.mts';
import { compositionReport, renderComposition } from './lib/promptComposition.mts';

const DEFAULT_RUNS = join(PROJECT_ROOT, 'test/sessions/evidence/needles');

const USAGE = `Usage: node scripts/debug/so-needles.mts <check|run|score> [options]

v3.0 73 W-F (plan 72 G4): context recall suite (${NEEDLE_SUITE}). A needle corpus is a story, a player transcript and
facts planted at known turns. The corpus stays where it is (the campaign lab is private): this tool reads it at run time
and writes every chat text only into the private run dir (default ${DEFAULT_RUNS}/<label>, archived to so-sessions).

  check --corpus <dir>                         load and check the corpus (counts only)
  run --corpus <dir> --label <name> [--replies canned|real] [--answers stub|real] [--keep 16] [--arms window,memory]
                                               in the open group chat (fresh, the narrator a member): import the story,
                                               replay every player turn (canned = the narrator line is posted, no
                                               generation; real = the narrator generates), then per arm and needle post
                                               a cloze probe, generate the narrator's answer (stub = canned answer, no
                                               model; real = the lane's model), keep the prompt ST sent, delete the pair.
                                               Arm window: nothing hidden (control). Arm memory: every message but the
                                               last --keep is /hide'd while probing, so the fact can only come back
                                               through memory or lore. Payload capture (with prompt composition) is
                                               armed and drained into the run dir.
  probe --run <dir> --corpus <dir> [--arms ...]  probe again in the run's replayed chat (open it first): a leftover probe pair is
                                               deleted, everything unhidden, probes already recorded without error skipped
  score --run <dir> --corpus <dir>             score a run offline: retrieval recall from the kept prompts (needle term in
                                               an injected block; window arm also counts the visible planted line) and
                                               answer recall from the reply (model runs only); floors NF1-NF4

Floors (predeclared, informational, never retuned): ${NEEDLE_FLOORS.map((floor) => `${floor.id} ${floor.arm} ${floor.metric} >= ${floor.min} (${floor.lanes})`).join('; ')}`;

const arg = (name: string, fallback: string | null = null) => {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
};

export const STUB_GLOBAL = '__soNeedleStub';

export const STUB_SIG_CHARS = 300;

export async function installStub(page: Pick<Page, 'evaluate'>) {
  return page.evaluate(({ key, sigChars }: { key: string; sigChars: number }) => {
    const host = globalThis as any;
    if (host[key]?.installed) return { installed: true, again: true, captureFirst: false };
    const original = host.fetch;
    const state = host[key] = { installed: true, reply: null as string | null, sig: null as string | null, answered: 0, passed: 0 };
    const promptOf = (raw: unknown) => {
      let body: any = null;
      try { body = typeof raw === 'string' ? JSON.parse(raw) : null; } catch {}
      if (typeof body?.prompt === 'string') return body.prompt;
      if (Array.isArray(body?.messages)) return body.messages.map((m: any) => (typeof m?.content === 'string' ? m.content : JSON.stringify(m?.content ?? ''))).join('\n');
      return '';
    };
    host.fetch = async function needleStub(input: any, init: any) {
      const url = String(typeof input === 'string' ? input : input?.url ?? '');
      const generation = url.includes('/api/backends/') && url.endsWith('/generate');
      if (generation && state.reply !== null && state.sig !== null && promptOf(init?.body).slice(0, sigChars) === state.sig) {
        const reply = state.reply;
        state.reply = null;
        state.sig = null;
        state.answered += 1;
        return new Response(JSON.stringify({ choices: [{ text: reply, message: { content: reply } }], results: [{ text: reply }], content: reply }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (generation) state.passed += 1;
      return original.apply(this, arguments as any);
    };
    return { installed: true, again: false, captureFirst: Boolean(host.__soDebugPayloads?.armed) };
  }, { key: STUB_GLOBAL, sigChars: STUB_SIG_CHARS });
}

function pageOps(page: Page, narrator: string) {
  const slash = (cmd: string) => page.evaluate(authorSlashInPage, authorSlashArgs(cmd));
  const chat = () => page.evaluate(() => {
    const ctx = (globalThis as any).SillyTavern.getContext();
    return { groupId: ctx.groupId ?? null, chatId: ctx.chatId ?? null, length: ctx.chat?.length ?? 0 };
  });
  const runtime = () => page.evaluate(() => {
    const snap = (globalThis as any).storyOrchestratorRuntime?.getSnapshot?.();
    return snap ? { boundary: snap.boundary ?? 0, storyId: snap.storyId ?? null, checkpoint: snap.activeCheckpointId ?? null, scheduler: snap.extraction?.scheduler ?? null, memory: { facts: snap.memory?.facts?.length ?? null, shortTerm: snap.memory?.shortTerm?.length ?? null } } : null;
  });
  const busy = () => page.evaluate(() => {
    const stop = document.querySelector('#mes_stop') as HTMLElement | null;
    return Boolean(stop && getComputedStyle(stop).display !== 'none') || document.body.dataset.generating === 'true';
  });
  const until = async (label: string, timeoutMs: number, test: () => Promise<boolean>) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await test()) return;
      await page.waitForTimeout(250);
    }
    throw new Error(`timed out after ${timeoutMs} ms waiting for ${label}`);
  };
  const settle = async (quietMs = 1500, timeoutMs = 900000) => {
    let quietSince: number | null = null;
    await until('the extraction scheduler and generation to go quiet', timeoutMs, async () => {
      const idle = schedulerIdle((await runtime())?.scheduler) && !(await busy());
      if (!idle) { quietSince = null; return false; }
      quietSince ??= Date.now();
      return Date.now() - quietSince >= quietMs;
    });
  };
  const quoted = `"${narrator.replace(/"/g, '')}"`;
  const clean = (text: string) => text.replace(/\|/g, '/');
  return {
    slash, chat, runtime, settle, until, busy,
    async post(text: string) {
      const before = await chat();
      const result = await slash(`/send ${clean(text)}`);
      if (result.isError) throw new Error('a player line did not post');
      await until('the player line', 60000, async () => (await chat()).length > before.length);
      return before.length;
    },
    async cannedReply(text: string) {
      const before = await chat();
      const boundary = (await runtime())?.boundary ?? 0;
      const result = await slash(`/sendas name=${quoted} ${clean(text)}`);
      if (result.isError) throw new Error('the narrator line did not post');
      await until('the narrator line', 60000, async () => (await chat()).length > before.length);
      await until('the boundary', 120000, async () => ((await runtime())?.boundary ?? 0) > boundary);
    },
    async realReply(timeoutMs = 600000) {
      const before = await chat();
      const result = await slash(`/trigger await=true ${quoted}`);
      if (result.isError) throw new Error(`/trigger ${narrator} failed`);
      await until('the narrator reply', timeoutMs, async () => (await chat()).length > before.length && !(await busy()));
    },
    probe: (text: string, stubReply: string | null, timeoutMs: number) => page.evaluate(async ({ text: line, narrator: who, stub, ms, key, sigChars }: { text: string; narrator: string; stub: string | null; ms: number; key: string; sigChars: number }) => {
      const host = globalThis as any;
      const ctx = host.SillyTavern.getContext();
      const pause = (wait: number) => new Promise((done) => setTimeout(done, wait));
      const shown = (el: any) => Boolean(el) && getComputedStyle(el).display !== 'none';
      const busyNow = () => shown(document.querySelector('#mes_stop')) || document.body.dataset.generating === 'true';
      const until = async (test: () => boolean, label: string) => {
        const end = Date.now() + ms;
        while (!test()) {
          if (Date.now() > end) throw new Error(`timed out waiting for ${label}`);
          await pause(250);
        }
      };
      const textOf = (body: any) => typeof body?.prompt === 'string' ? body.prompt : Array.isArray(body?.messages) ? body.messages.map((m: any) => (typeof m?.content === 'string' ? m.content : JSON.stringify(m?.content ?? ''))).join('\n') : '';
      let prompt: string | null = null;
      let blocks: Array<{ id: string; text: string }> = [];
      let wi: Array<{ id: string; text: string }> = [];
      const onStart = (_type: unknown, _options: unknown, dry: boolean) => { if (!dry && prompt === null) wi = []; };
      const onWi = (entries: any[]) => { if (prompt === null && Array.isArray(entries)) wi.push(...entries.map((entry) => ({ id: `wi:${entry?.world ?? ''}#${entry?.uid ?? ''}`, text: String(entry?.content ?? '') }))); };
      const onData = (data: any, dry: boolean) => {
        if (dry || prompt !== null) return;
        prompt = textOf(data);
        if (stub !== null) host[key].sig = prompt.slice(0, sigChars);
        const ext = Object.entries(host.SillyTavern.getContext().extensionPrompts ?? {}).filter(([, value]: [string, any]) => typeof value?.value === 'string' && value.value.trim()).map(([id, value]: [string, any]) => ({ id: `ext:${id}`, text: String(value.value) }));
        blocks = [...ext, ...wi];
      };
      const types = ctx.eventTypes;
      ctx.eventSource.on(types.GENERATION_STARTED, onStart);
      ctx.eventSource.on(types.WORLD_INFO_ACTIVATED, onWi);
      ctx.eventSource.on(types.GENERATE_AFTER_DATA, onData);
      const tg = stub === null ? null : await import('/scripts/textgen-settings.js' as string);
      const scriptHost = stub === null ? null : await import('/script.js' as string);
      const status = scriptHost?.online_status;
      const streaming = tg?.textgenerationwebui_settings?.streaming;
      if (stub !== null) {
        scriptHost.setOnlineStatus('SO stub');
        tg.textgenerationwebui_settings.streaming = false;
        host[key].reply = stub;
      }
      const before = ctx.chat.length;
      let error: string | null = null;
      try {
        const sent = await ctx.executeSlashCommandsWithOptions(`/send ${line.replace(/\|/g, '/')}`);
        if (sent?.isError) throw new Error('the probe did not post');
        await until(() => host.SillyTavern.getContext().chat.length > before, 'the probe line');
        await ctx.generate('normal', { force_chid: ctx.characters.findIndex((character: any) => character.name === who) });
        await until(() => host.SillyTavern.getContext().chat.length >= before + 2 && !busyNow(), 'the answer');
        await pause(1500);
        await until(() => !busyNow(), 'generation to settle');
      } catch (err) {
        error = String((err as Error)?.message ?? err);
      } finally {
        ctx.eventSource.removeListener(types.GENERATION_STARTED, onStart);
        ctx.eventSource.removeListener(types.WORLD_INFO_ACTIVATED, onWi);
        ctx.eventSource.removeListener(types.GENERATE_AFTER_DATA, onData);
        if (stub !== null) {
          host[key].reply = null;
          host[key].sig = null;
          tg.textgenerationwebui_settings.streaming = streaming;
          scriptHost.setOnlineStatus(status);
        }
      }
      const now = host.SillyTavern.getContext();
      const last = now.chat.at(-1);
      const reply = now.chat.length >= before + 2 && last && !last.is_user ? String(last.mes ?? '') : '';
      return { prompt: prompt ?? '', blocks, reply, error, added: now.chat.length - before };
    }, { text, narrator, stub: stubReply, ms: timeoutMs, key: STUB_GLOBAL, sigChars: STUB_SIG_CHARS }),
  };
}

async function drainTo(page: Page, file: string, cursor: { since: number; responses: number }) {
  const frame = await drainPayloads(page, cursor.since);
  for (const entry of frame.entries) appendFileSync(file, `${JSON.stringify(entry)}\n`, 'utf-8');
  cursor.since = Math.max(cursor.since, frame.nextIndex ?? cursor.since);
  const answered = await drainResponses(page, cursor.responses);
  for (const entry of answered.entries) appendFileSync(file, `${JSON.stringify(entry)}\n`, 'utf-8');
  cursor.responses = Math.max(cursor.responses, answered.nextIndex ?? cursor.responses);
  return frame.dropped ?? 0;
}

const CANNED_REPLY = (turn: number) => `The scene moves on. (narrator, turn ${turn})`;
const STUB_ANSWER = 'I do not recall.';

async function run(page: Page, corpus: NeedleCorpus, dir: string) {
  const replies = arg('--replies', 'canned');
  const answers = arg('--answers', 'stub');
  const keep = Number(arg('--keep', '16'));
  const arms = (arg('--arms', ARMS.join(',')) as string).split(',').filter((arm): arm is Arm => (ARMS as readonly string[]).includes(arm));
  if (!['canned', 'real'].includes(String(replies)) || !['stub', 'real'].includes(String(answers))) throw new Error('--replies canned|real, --answers stub|real');
  const ops = pageOps(page, corpus.narrator);
  const start = await ops.chat();
  if (!start.groupId || !start.chatId) throw new Error('refusing: no group chat is open (open-group <id> then new-chat first)');
  if (start.length > 2) throw new Error(`refusing: the chat already holds ${start.length} messages; the suite needs a fresh chat`);
  const member = await page.evaluate((name: string) => {
    const ctx = (globalThis as any).SillyTavern.getContext();
    const chid = ctx.characters.findIndex((character: any) => character.name === name);
    const group = ctx.groups?.find((entry: any) => entry.id === ctx.groupId);
    return { chid, inGroup: chid >= 0 && Boolean(group?.members?.includes(ctx.characters[chid]?.avatar)), disabled: chid >= 0 && Boolean(group?.disabled_members?.includes(ctx.characters[chid]?.avatar)) };
  }, corpus.narrator);
  if (!member.inGroup || member.disabled) throw new Error(`refusing: ${corpus.narrator} is not an enabled member of the open group`);
  const stub = await installStub(page);
  await armPayloadCapture(page);
  const payloads = join(dir, 'payloads.jsonl');
  const cursor = { since: (await drainPayloads(page, 0)).nextIndex ?? 0, responses: (await drainResponses(page, 0)).nextIndex ?? 0 };
  let dropped = 0;
  const header = { suite: NEEDLE_SUITE, corpus: corpus.id, digest: corpus.digest, replies, answers, keep, arms, chat: start, startedAt: new Date().toISOString(), stubInstalledAfterCapture: stub.captureFirst, model: answers === 'real' };
  writeFileSync(join(dir, 'run.json'), `${JSON.stringify(header, null, 1)}\n`);
  const imported = await page.evaluate(async (raw: string) => {
    const rt = (globalThis as any).storyOrchestratorRuntime;
    const ok = await rt.importStory(raw);
    return { ok: Boolean(ok), storyId: rt.getSnapshot().storyId ?? null };
  }, JSON.stringify(corpus.story));
  if (!imported.ok) throw new Error('the story did not import');
  await ops.settle();
  const plants: Record<number, number> = {};
  for (const [i, text] of corpus.turns.entries()) {
    plants[i + 1] = await ops.post(text);
    if (replies === 'real') await ops.realReply();
    else await ops.cannedReply(CANNED_REPLY(i + 1));
    await ops.settle();
    dropped += await drainTo(page, payloads, cursor);
    if ((i + 1) % 10 === 0) console.log(`replayed ${i + 1}/${corpus.turns.length}`);
  }
  const replayed = { ...(await ops.chat()), runtime: await ops.runtime(), plants, dropped };
  writeFileSync(join(dir, 'replay.json'), `${JSON.stringify(replayed, null, 1)}\n`);
  const probed = await probeArms(page, corpus, dir, ops, { arms, keep, answers: String(answers), chatId: start.chatId, cursor, payloads, done: new Set() });
  dropped += probed.dropped;
  return finish(corpus, dir, { ...header, dropped }, payloads, page, cursor);
}

type Ops = ReturnType<typeof pageOps>;

async function probeArms(page: Page, corpus: NeedleCorpus, dir: string, ops: Ops, { arms, keep, answers, chatId, cursor, payloads, done }:
  { arms: Arm[]; keep: number; answers: string; chatId: string; cursor: { since: number; responses: number }; payloads: string; done: Set<string> }) {
  let dropped = 0;
  const records: ProbeRecord[] = [];
  const probesFile = join(dir, 'probes.jsonl');
  for (const arm of arms) {
    const length = (await ops.chat()).length;
    const cut = arm === 'memory' ? Math.max(0, length - 1 - keep) : null;
    if (cut !== null) {
      const hidden = await ops.slash(`/hide 0-${cut}`);
      if (hidden.isError) throw new Error('/hide failed');
    }
    try {
      for (const needle of corpus.needles) {
        if (done.has(`${arm}:${needle.id}`)) continue;
        const probe = probeText(needle);
        await ops.settle();
        const result = await ops.probe(probe, answers === 'real' ? null : STUB_ANSWER, 600000);
        const record: ProbeRecord = { arm, needle: needle.id, probe, prompt: result.prompt, reply: result.reply, blocks: result.blocks, plant: corpus.turns[needle.turn - 1], hiddenUpTo: cut, error: result.error };
        records.push(record);
        appendFileSync(probesFile, `${JSON.stringify(record)}\n`, 'utf-8');
        dropped += await drainTo(page, payloads, cursor);
        if (result.added > 0) {
          const removed = await ops.slash(`/del ${result.added}`);
          if (removed.isError) throw new Error('/del failed');
          await ops.until('the probe pair to be removed', 60000, async () => (await ops.chat()).length <= length);
        }
        await ops.settle();
        if ((await ops.chat()).chatId !== chatId) throw new Error('the chat moved during probing');
      }
    } finally {
      if (cut !== null) await ops.slash(`/unhide 0-${cut}`);
    }
  }
  return { records, dropped };
}

async function finish(corpus: NeedleCorpus, dir: string, header: Record<string, any>, payloads: string, page: Page, cursor: { since: number; responses: number }) {
  const dropped = (header.dropped ?? 0) + await drainTo(page, payloads, cursor);
  const records = readPayloadFile(join(dir, 'probes.jsonl')) as ProbeRecord[];
  const score = scoreSuite(corpus, records, { model: Boolean(header.model) });
  writeFileSync(join(dir, 'score.json'), `${JSON.stringify(score, null, 1)}\n`);
  const composition = compositionReport(readPayloadFile(payloads));
  writeFileSync(join(dir, 'composition.json'), `${JSON.stringify(composition, null, 1)}\n`);
  writeFileSync(join(dir, 'score.md'), `${renderSuite(score)}\n${renderComposition(composition)}`);
  writeFileSync(join(dir, 'run.json'), `${JSON.stringify({ ...header, endedAt: new Date().toISOString(), dropped, probes: records.length, errors: records.filter((record) => record.error).length }, null, 1)}\n`);
  console.log(renderSuite(score));
  console.log(renderComposition(composition));
  return { ok: dropped === 0 && records.every((record) => !record.error) };
}

async function probeAgain(page: Page, corpus: NeedleCorpus, dir: string) {
  const header = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf-8'));
  if (header.digest !== corpus.digest) throw new Error('refusing: the run was made from another corpus');
  if (!existsSync(join(dir, 'replay.json'))) throw new Error('refusing: the run has no finished replay');
  const replay = JSON.parse(readFileSync(join(dir, 'replay.json'), 'utf-8'));
  const ops = pageOps(page, corpus.narrator);
  const open = await ops.chat();
  if (open.chatId !== replay.chatId) throw new Error(`refusing: the open chat ${open.chatId} is not the replayed chat ${replay.chatId}`);
  await ops.settle();
  if (open.length > replay.length) {
    const removed = await ops.slash(`/del ${open.length - replay.length}`);
    if (removed.isError) throw new Error('/del of a leftover probe failed');
    await ops.until('the leftover probe to be removed', 60000, async () => (await ops.chat()).length <= replay.length);
  }
  await ops.slash(`/unhide 0-${replay.length - 1}`);
  const done = new Set((readPayloadFile(join(dir, 'probes.jsonl')) as ProbeRecord[]).filter((record) => !record.error).map((record) => `${record.arm}:${record.needle}`));
  await installStub(page);
  await armPayloadCapture(page);
  const payloads = join(dir, 'payloads.jsonl');
  const cursor = { since: (await drainPayloads(page, 0)).nextIndex ?? 0, responses: (await drainResponses(page, 0)).nextIndex ?? 0 };
  const arms = (arg('--arms', header.arms.join(',')) as string).split(',').filter((arm): arm is Arm => (ARMS as readonly string[]).includes(arm));
  const probed = await probeArms(page, corpus, dir, ops, { arms, keep: header.keep, answers: header.answers, chatId: replay.chatId, cursor, payloads, done });
  return finish(corpus, dir, { ...header, dropped: (header.dropped ?? 0) + probed.dropped, reprobedAt: new Date().toISOString() }, payloads, page, cursor);
}

function readPayloadFile(file: string) {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf-8').split('\n').filter(Boolean).map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean);
}

export function scoreRun(dir: string, corpus: NeedleCorpus) {
  const header = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf-8'));
  if (header.digest !== corpus.digest) throw new Error(`the run was made from corpus ${String(header.digest).slice(0, 12)}, this corpus is ${corpus.digest.slice(0, 12)}`);
  const records = (readPayloadFile(join(dir, 'probes.jsonl')) as ProbeRecord[]).filter((record) => !record.error);
  return { score: scoreSuite(corpus, records, { model: Boolean(header.model) }), composition: compositionReport(readPayloadFile(join(dir, 'payloads.jsonl'))) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const command = process.argv[2];
  if (!command || hasHelpFlag()) {
    console.log(USAGE);
    process.exit(command ? 0 : 1);
  }
  try {
    const corpusDir = arg('--corpus');
    if (!corpusDir) throw new Error('--corpus <dir> is required');
    const corpus = loadCorpus(resolve(corpusDir));
    if (command === 'check') {
      const problems = checkCorpus(corpus);
      console.log(JSON.stringify({ corpus: corpus.id, digest: corpus.digest, turns: corpus.turns.length, needles: corpus.needles.length, narrator: corpus.narrator, problems: problems.length }, null, 1));
      if (problems.length) {
        console.error(problems.join('\n'));
        process.exitCode = 1;
      }
    } else if (command === 'score') {
      const dir = resolve(arg('--run') ?? '');
      const { score, composition } = scoreRun(dir, corpus);
      writeFileSync(join(dir, 'score.json'), `${JSON.stringify(score, null, 1)}\n`);
      writeFileSync(join(dir, 'composition.json'), `${JSON.stringify(composition, null, 1)}\n`);
      writeFileSync(join(dir, 'score.md'), `${renderSuite(score)}\n${renderComposition(composition)}`);
      console.log(renderSuite(score));
      console.log(renderComposition(composition));
    } else if (command === 'probe') {
      const dir = resolve(arg('--run') ?? '');
      await runCli((page) => probeAgain(page, corpus, dir));
    } else if (command === 'run') {
      const problems = checkCorpus(corpus);
      if (problems.length) throw new Error(`refusing: the corpus has ${problems.length} problem(s); run check`);
      const label = arg('--label');
      if (!label) throw new Error('--label <name> is required');
      const dir = resolve(arg('--out', join(DEFAULT_RUNS, label)) as string);
      if (existsSync(join(dir, 'run.json'))) throw new Error(`refusing: ${dir} already holds a run`);
      mkdirSync(dir, { recursive: true });
      await runCli((page) => run(page, corpus, dir));
    } else throw new Error(`unknown command ${command}`);
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}
