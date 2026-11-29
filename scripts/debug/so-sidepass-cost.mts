import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { loadJournalRows } from './lib/journalLoad.mts';
import { coverage, extrasValue, measureSession, type ChatMessage, type JudgeCallRow, type JournalRow, type ModelCallRow, type PayloadRow, type SessionInput } from './lib/sidePassCost.mts';

const USAGE = `Usage: node scripts/debug/so-sidepass-cost.mts <session dir> [<session dir> ...] [--out <file.json>]

v3.0 38: what each side pass (every model call that is not a chat reply, plus judge uses) cost and changed in a recorded
so-session, offline. Reads payloads.jsonl[.gz] (request/response pairs, llama-server timings), journal.jsonl (model-call,
judge and value events; falls back to the runtime export's rings when the tail is shorter), chat-full-*.json (gen_started,
time to first token per swipe) and runtime-*.json (extras). Measures over the window every source covers.
Per pass: calls per player turn, wall and GPU seconds per turn, prompt tokens (median), cached share, output tokens,
seconds inside the pre-reply window (gen_started -> loud request) and in flight when a loud request started. Per judge use:
calls per turn, answered share, latency, pre-reply seconds. Value counters from journal summaries and extras.
Counts only; never prints chat text.`;

const readJsonl = (path: string): Record<string, unknown>[] => {
  const raw = path.endsWith('.gz') ? gunzipSync(readFileSync(path)).toString('utf-8') : readFileSync(path, 'utf-8');
  return raw.split(/\r?\n/).flatMap((line) => { if (!line.trim()) return []; try { return [JSON.parse(line)]; } catch { return []; } });
};
const firstFile = (dir: string, test: (name: string) => boolean) => readdirSync(dir).filter(test).map((name) => join(dir, name))[0] ?? null;

type Rec = Record<string, unknown>;

export function loadSession(dir: string): { input: SessionInput; extras: Rec | null; sources: Rec } {
  const payloadPath = [join(dir, 'payloads.jsonl'), join(dir, 'payloads.jsonl.gz')].find(existsSync) ?? null;
  const journalTail = loadJournalRows(join(dir, 'journal.jsonl'));
  const chatPath = firstFile(dir, (name) => name.startsWith('chat-full-') && name.endsWith('.json'));
  const runtimePath = firstFile(dir, (name) => name.startsWith('runtime-') && name.endsWith('.json'));
  const exportPath = firstFile(dir, (name) => name.startsWith('journal-') && name.endsWith('.json'));
  const runtime = runtimePath ? JSON.parse(readFileSync(runtimePath, 'utf-8')) as Rec : null;
  const stories = Object.values((runtime?.stories ?? {}) as Record<string, Rec>);
  const extras = (stories.map((story) => story.extras as Rec | undefined).find((value) => Array.isArray(value?.modelCalls) && (value?.modelCalls as unknown[]).length) ?? null) as Rec | null;
  const exported = exportPath ? ((JSON.parse(readFileSync(exportPath, 'utf-8')) as Rec).events as Rec[] ?? []) : [];
  const tailCalls = journalTail.filter((row) => row.kind === 'model-call').map((row) => row.detail as ModelCallRow);
  const ringCalls = (extras?.modelCalls ?? []) as ModelCallRow[];
  const modelCalls = tailCalls.length >= ringCalls.length ? tailCalls : ringCalls;
  const tailJudge = journalTail.filter((row) => row.kind === 'judge').map((row) => ({ at: row.at, ...(row.detail as Rec) }) as unknown as JudgeCallRow);
  const ringJudge = (((extras?.judge ?? {}) as Rec).calls ?? []) as JudgeCallRow[];
  const judgeCalls = tailJudge.length >= ringJudge.length ? tailJudge : ringJudge;
  const journal = (journalTail.length >= exported.length ? journalTail : exported) as unknown as JournalRow[];
  const input: SessionInput = {
    payloads: payloadPath ? readJsonl(payloadPath) as unknown as PayloadRow[] : [],
    modelCalls, judgeCalls, journal,
    chat: chatPath ? JSON.parse(readFileSync(chatPath, 'utf-8')) as ChatMessage[] : [],
    turns: existsSync(join(dir, 'turns.jsonl')) ? readJsonl(join(dir, 'turns.jsonl')) : [],
  };
  return {
    input, extras,
    sources: {
      modelCalls: tailCalls.length >= ringCalls.length ? 'journal.jsonl' : 'runtime ring', judge: tailJudge.length >= ringJudge.length ? 'journal.jsonl' : 'runtime ring',
      journal: journalTail.length >= exported.length ? 'journal.jsonl' : 'journal export', payloads: payloadPath ? payloadPath.split(/[\\/]/).pop() : null,
    },
  };
}

export function report(dir: string) {
  const { input, extras, sources } = loadSession(dir);
  const window = coverage(input);
  return { session: dir.split(/[\\/]/).filter(Boolean).slice(-2).join('/'), sources, ...measureSession(input, window), extras: extras ? extrasValue(extras) : null };
}

export function main(argv: string[]) {
  const outAt = argv.indexOf('--out');
  const out = outAt >= 0 ? argv[outAt + 1] : null;
  const dirs = argv.filter((arg, index) => !arg.startsWith('--') && (outAt < 0 || index !== outAt + 1));
  if (!dirs.length || argv.includes('--help')) {
    console.log(USAGE);
    return null;
  }
  const reports = dirs.map(report);
  if (out) writeFileSync(out, `${JSON.stringify(reports, null, 1)}\n`, 'utf-8');
  return reports;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const result = main(process.argv.slice(2));
    if (result) console.log(JSON.stringify(result, null, 1));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
