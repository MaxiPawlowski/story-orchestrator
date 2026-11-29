import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { refusePrivateOutput } from './lib/bundleEntry.mts';
import {
  chatWindow, FLAG_CASE_SCHEMA, FLAG_DIR, ledgerOf, nextPlayerAfter, pickCase, playerLines, readChatText, scenarioSkeleton, slug, turnMessageId,
  turnPayloads, WINDOW_BEFORE,
} from './lib/flagFixture.mts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const USAGE = `Usage: node scripts/debug/so-flag-fixture.mts <chatId|current|session dir|chat file> [--turn <turnId>] [--out <dir>] [--turns <n>] [--list]

v3.0 73 W-E (plan 72 G3): turn a flagged moment into a replayable case. The player's Flag (#so-flag-moment, /story flag)
and the author's /cp case freeze the turn in the chat's feedback ledger (extras.feedback.cases: the turn's trace, story
blocks, checkpoint, story and the switches that were off). This tool materialises one case:

  case.json       the frozen case, the turn's feedback rows, the chat window around it, the live snapshot and trace
                  export (live source only) and the payload count
  payloads.jsonl  the turn's captured requests (st-payload arm ring when live, payloads.jsonl[.gz] of a session dir)
  scenario.json   a so-scenario skeleton (model: any) that replays the player's lines up to the flagged turn in a sandbox
                  chat of the same group: record it once on a model lane (st-lanes batch --record <store>), then rerun it
                  without the GPU (batch --replay <store>); add the expectation that names the problem

Sources: a chat id (or "current") reads the open page (the shared browser, or a lane's with st-lanes run <n> --); the page's
chat must be that chat. A session dir reads its chat-full-*.json (newest) and payloads.jsonl[.gz]; a chat file is an ST chat
.jsonl or JSON with chat_metadata. --turn picks the case of that turn (default: the newest case); with no case for the turn,
a live source still writes the turn's rows, trace and payloads.
Output defaults to test/sessions/flags/<chat>/<case>/ (gitignored here, archived to so-sessions by npm run sessions:archive);
anything else inside the public repo is refused. --list prints the chat's cases.`;

type Row = Record<string, any>;

const flag = (args: string[], name: string): string | null => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] !== undefined ? args[index + 1] : null;
};

interface Source {
  chatId: string;
  ledger: Row | null;
  rows: Row[];
  group: string | null;
  snapshot: Row | null;
  payloads: Row[];
  live: boolean;
  from: string;
}

const readJsonl = (path: string): Row[] => {
  const raw = path.endsWith('.gz') ? gunzipSync(readFileSync(path)).toString('utf-8') : readFileSync(path, 'utf-8');
  return raw.split(/\r?\n/).filter(Boolean).flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } });
};

function fileSource(target: string): Source {
  const isDir = statSync(target).isDirectory();
  const chatFile = isDir
    ? readdirSync(target).filter((name) => name.startsWith('chat-full-') && name.endsWith('.json')).sort().map((name) => join(target, name)).at(-1)
    : target;
  if (!chatFile) throw new Error(`no chat-full-*.json in ${target}`);
  const chat = readChatText(readFileSync(chatFile, 'utf-8'));
  if (!chat.chatId) throw new Error(`${chatFile} holds no story blob (chat_metadata.story_orchestrator)`);
  const dir = isDir ? target : dirname(target);
  const payloadFile = [join(dir, 'payloads.jsonl'), join(dir, 'payloads.jsonl.gz')].find((path) => existsSync(path));
  return { chatId: chat.chatId, ledger: ledgerOf(chat.blob), rows: chat.rows, group: null, snapshot: null, payloads: payloadFile ? readJsonl(payloadFile) : [], live: false, from: chatFile };
}

async function liveSource(wanted: string): Promise<{ source: Source; trace: (turnId: string) => Promise<unknown> }> {
  const { withST, commonConnectOptions } = await import('./lib/cli.mts');
  const { evaluateInST } = await import('./lib/evaluate.mts');
  const read = await withST(async (page) => evaluateInST(page, () => {
    const g = globalThis as any;
    const ctx = g.SillyTavern.getContext();
    const group = (ctx.groups ?? []).find((entry: any) => String(entry?.id ?? '') === String(ctx.groupId ?? ''));
    return JSON.parse(JSON.stringify({
      chatId: ctx.chatId ?? null,
      group: group?.name ?? null,
      ledger: g.storyOrchestratorFeedback?.ledger?.() ?? null,
      rows: (ctx.chat ?? []).map((row: any) => ({ name: row?.name, is_user: row?.is_user, is_system: row?.is_system, mes: row?.mes, swipes: row?.swipes, swipe_id: row?.swipe_id })),
      snapshot: g.storyOrchestratorRuntime?.getSnapshot?.() ?? null,
      payloads: g.__soDebugPayloads?.entries ?? [],
    }));
  }), commonConnectOptions());
  if (!read.chatId) throw new Error('the page has no open chat');
  if (wanted !== 'current' && read.chatId !== wanted) throw new Error(`the page's open chat is ${read.chatId}, not ${wanted}; open it first (st-navigation open-chat)`);
  const trace = (turnId: string) => withST(async (page) => evaluateInST(page, async (id: string) => (globalThis as any).storyOrchestratorTrace?.export?.(id) ?? null, turnId), commonConnectOptions());
  return { source: { ...read, live: true, from: 'page' }, trace };
}

async function main(args: string[]): Promise<number> {
  const target = args.find((arg, index) => !arg.startsWith('--') && !['--turn', '--out', '--turns'].includes(args[index - 1] ?? ''));
  if (!target || args.includes('--help') || args.includes('-h')) {
    console.log(USAGE);
    return target ? 0 : 1;
  }
  const isPath = existsSync(resolve(target));
  const live = isPath ? null : await liveSource(target);
  const source = live ? live.source : fileSource(resolve(target));
  const cases = Array.isArray(source.ledger?.cases) ? source.ledger.cases as Row[] : [];
  if (args.includes('--list')) {
    console.log(JSON.stringify(cases.map((entry) => ({ id: entry.id, by: entry.by, at: entry.at, turnId: entry.turnId, checkpoint: entry.checkpoint, note: entry.note })), null, 1));
    return 0;
  }
  const turnArg = flag(args, '--turn');
  const picked = pickCase(source.ledger, turnArg);
  const turnId: string | null = turnArg ?? picked?.turnId ?? null;
  if (!picked && !(live && turnId)) throw new Error(turnArg ? `no case for turn ${turnArg} in ${source.from} (a live source needs the turn to still be in the page's trace)` : `no flagged case in ${source.from}; flag a moment or use /cp case first`);
  const caseId = picked?.id ?? `turn-${slug(turnId ?? 'none')}`;
  const anchor = turnMessageId(turnId) ?? picked?.messageId ?? Math.max(0, source.rows.length - 1);
  const end = nextPlayerAfter(source.rows, anchor);
  const limit = flag(args, '--turns');
  const all = playerLines(source.rows, anchor);
  const lines = limit ? all.slice(-Number(limit)) : all;
  const payloads = turnPayloads(source.payloads, source.chatId, anchor, end);
  const liveTrace = live && turnId ? await live.trace(turnId) as Row | null : null;
  const trace = Array.isArray(liveTrace?.turns) && liveTrace.turns.length ? liveTrace : picked?.trace ?? liveTrace;
  const out = resolve(flag(args, '--out') ?? join(ROOT, ...FLAG_DIR, slug(source.chatId), slug(caseId)));
  refusePrivateOutput(false, out, 'flag fixture');
  await mkdir(out, { recursive: true });
  const rows = (Array.isArray(source.ledger?.rows) ? source.ledger.rows as Row[] : []).filter((row) => turnId && row.turnId === turnId);
  const record = {
    schema: FLAG_CASE_SCHEMA, from: source.from, live: source.live, chatId: source.chatId, group: source.group, turnId, caseId,
    storyId: picked?.storyId ?? source.snapshot?.storyId ?? null, checkpoint: picked?.checkpoint ?? source.snapshot?.activeCheckpointId ?? null,
    note: picked?.note ?? '', case: picked, feedbackRows: rows, chatWindow: chatWindow(source.rows, anchor - WINDOW_BEFORE, end - 1), trace,
    snapshot: source.snapshot, payloads: { count: payloads.length, file: payloads.length ? 'payloads.jsonl' : null },
  };
  await writeFile(join(out, 'case.json'), `${JSON.stringify(record, null, 1)}\n`, 'utf-8');
  if (payloads.length) await writeFile(join(out, 'payloads.jsonl'), payloads.map((entry) => JSON.stringify(entry)).join('\n') + '\n', 'utf-8');
  const scenario = scenarioSkeleton({ caseId, note: record.note, storyId: record.storyId, checkpoint: record.checkpoint, group: source.group, lines, omitted: all.length - lines.length });
  await writeFile(join(out, 'scenario.json'), `${JSON.stringify(scenario, null, 2)}\n`, 'utf-8');
  console.log(JSON.stringify({ out, caseId, turnId, storyId: record.storyId, checkpoint: record.checkpoint, playerLines: lines.length, payloads: payloads.length,
    traceSpans: Array.isArray((trace as Row | null)?.turns?.[0]?.spans) ? (trace as Row).turns[0].spans.length : Array.isArray((trace as Row | null)?.spans) ? (trace as Row).spans.length : 0,
    feedbackRows: rows.length }, null, 1));
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
