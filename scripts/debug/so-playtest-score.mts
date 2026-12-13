import { existsSync, readFileSync } from 'node:fs';
import { resolve, join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { harnessFs } from '../lib/laneSafety.mjs';
import { configuredStRoot, lanesRootFor } from '../lib/stRoot.mjs';
import { askClaude, askSol, type Exec, spawnExec } from './lib/e0LabelRun.mts';

const { mkdir, writeFile } = harnessFs;

const USAGE = `Usage: node scripts/debug/so-playtest-score.mts <group chat.jsonl> [--journal <journal.jsonl>] [--out <dir>] [--label claude|sol|both] [--books auto|<name,name>] [--worlds <dir>]

v3.0 93 A3: scores one owner playtest chat. Deterministic, from the chat file alone: player turns, replies, swipes, empty replies,
pictures, round time (player line -> last reply of the round, first take of a swiped reply), first-reply wait and the
wait before each reply starts generating (side passes, inner beats), p50/p90/max. With --journal it adds so-kpi's
guardrail report (per 100 replies). Writes metrics.json and a labelling pack (pack.md: transcript + rubric) to --out, default
<so-lanes>/0/debug/playtest/<chat>; the pack holds campaign text, so it stays outside this repo. --label asks another model
(claude = claude -p, sol = opencode openai/gpt-6.2-sol) to label the pack with plan 87's immersion categories and plan 70's
transition labels; labels-<model>.json holds the findings, stdout prints counts only (the owner plays the campaign blind).
--books adds the story's authored world facts to the pack (auto = the lorebooks the chat's pinned story requires; read from
--worlds, default <ST root>/data/default-user/worlds), so invented names and lore contradictions are judged against the lore.`;

export interface ChatMessage { swipe_info?: Array<{ gen_started?: string; gen_finished?: string; send_date?: string }>; name?: string; is_user?: boolean; is_system?: boolean | string; send_date?: string; gen_started?: string; gen_finished?: string; mes?: string; swipes?: unknown[]; extra?: Record<string, unknown> }

export interface Round { player: number; replies: number[]; roundMs: number | null; firstMs: number | null; gapsMs: number[] }

const ms = (value: unknown): number | null => {
  if (typeof value !== 'string') return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const isSystem = (m: ChatMessage) => m.is_system === true || m.is_system === 'true';

const firstTake = (m: ChatMessage) => (Array.isArray(m.swipes) && m.swipes.length > 1 && m.swipe_info?.[0]) || m;

export const replyEnd = (m: ChatMessage): number | null => { const t = firstTake(m); return ms(t.gen_finished) ?? ms(t.send_date); };

export const replyStart = (m: ChatMessage): number | null => ms(firstTake(m).gen_started);

export function roundsOf(messages: ChatMessage[]): Round[] {
  const rounds: Round[] = [];
  let current: Round | null = null;
  messages.forEach((m, index) => {
    if (m.is_user) {
      current = { player: index, replies: [], roundMs: null, firstMs: null, gapsMs: [] };
      rounds.push(current);
      return;
    }
    if (current && !isSystem(m)) current.replies.push(index);
  });
  for (const round of rounds) {
    const start = ms(messages[round.player].send_date);
    const ends = round.replies.map((i) => replyEnd(messages[i])).filter((v): v is number => v !== null);
    if (start === null || !ends.length) continue;
    round.roundMs = Math.max(...ends) - start;
    round.firstMs = Math.min(...ends) - start;
    let previous = start;
    for (const i of round.replies) {
      const began = replyStart(messages[i]);
      const ended = replyEnd(messages[i]);
      if (began !== null) round.gapsMs.push(Math.max(0, began - previous));
      if (ended !== null) previous = ended;
    }
  }
  return rounds;
}

export function quantile(values: number[], q: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

const seconds = (value: number | null) => (value === null ? null : Math.round(value / 100) / 10);

export function metricsOf(messages: ChatMessage[]) {
  const body = messages.filter((m) => typeof m.mes === 'string' || m.is_user !== undefined);
  const rounds = roundsOf(body);
  const replies = body.filter((m) => !m.is_user && !isSystem(m));
  const timed = rounds.filter((r) => r.roundMs !== null && r.replies.length > 0);
  const roundMs = timed.map((r) => r.roundMs as number);
  const firstMs = timed.map((r) => r.firstMs as number);
  return {
    playerTurns: rounds.length,
    replies: replies.length,
    repliesPerTurn: rounds.length ? Math.round((replies.length / rounds.length) * 100) / 100 : null,
    silentTurns: rounds.filter((r) => r.replies.length === 0).length,
    emptyReplies: replies.filter((m) => !String(m.mes ?? '').trim()).length,
    swipedReplies: replies.filter((m) => Array.isArray(m.swipes) && m.swipes.length > 1).length,
    systemRows: body.filter(isSystem).length,
    pictures: body.filter((m) => m.extra && (m.extra.inline_image || m.extra.media)).length,
    roundSeconds: { p50: seconds(quantile(roundMs, 0.5)), p90: seconds(quantile(roundMs, 0.9)), max: seconds(roundMs.length ? Math.max(...roundMs) : null) },
    firstReplySeconds: { p50: seconds(quantile(firstMs, 0.5)), p90: seconds(quantile(firstMs, 0.9)) },
    waitBeforeEachReplySeconds: { p50: seconds(quantile(timed.flatMap((r) => r.gapsMs), 0.5)), p90: seconds(quantile(timed.flatMap((r) => r.gapsMs), 0.9)) },
    roundsOver60s: roundMs.filter((v) => v > 60_000).length,
    roundsOver120s: roundMs.filter((v) => v > 120_000).length,
  };
}

export const CATEGORIES = ['invented_name', 'lore_contradiction', 'out_of_character', 'continuity', 'place_or_beat_mismatch', 'acted_for_player', 'guidance_ignored', 'voice_overlap'] as const;

export const RUBRIC = `Label this roleplay transcript, played by a person through a story engine over a group chat. Find moments that break immersion.
Categories:
- invented_name: a person, group, place, item or cause the story never set up, introduced as established fact
- lore_contradiction: a reply contradicts the world facts established earlier in the transcript or in the story's own setup
- out_of_character: a character speaks or acts against their established personality or knowledge
- continuity: a reply forgets or contradicts what happened earlier in this chat (who is present, items, injuries, time)
- place_or_beat_mismatch: the reply plays a scene that does not fit where the party is or what just happened
- acted_for_player: a reply decides the player's actions, words or feelings, or a companion takes the player's decisive moment
- guidance_ignored: a reply skips or rushes past what the scene was clearly setting up
- voice_overlap: one reply speaks for another present character who then answers the same beat
Answer with one JSON object: {"findings":[{"message":<index>,"category":<one of the categories>,"severity":"high"|"medium"|"low","note":<one short sentence>}],"overall":<one short paragraph>}. Messages are numbered [n].`;

export const WORLD_BUDGET = 200_000;

export function worldFacts(books: Array<{ name: string; entries: Array<{ comment?: string; content?: string; constant?: boolean; disable?: boolean }> }>, budget = WORLD_BUDGET): string {
  const rows = books.flatMap((book) => book.entries.filter((e) => !e.disable && String(e.content ?? '').trim()).sort((a, b) => Number(Boolean(b.constant)) - Number(Boolean(a.constant))).map((e) => `- ${e.comment ? `${e.comment}: ` : ''}${String(e.content).trim().replace(/\s+/g, ' ')}`));
  const kept: string[] = [];
  let used = 0;
  for (const row of rows) {
    if (used + row.length > budget) break;
    kept.push(row);
    used += row.length + 1;
  }
  return kept.join('\n');
}

export function packOf(messages: ChatMessage[], world = ''): string {
  const lines = messages.map((m, i) => (typeof m.mes === 'string' ? `[${i}] ${m.is_user ? 'PLAYER' : isSystem(m) ? 'SYSTEM' : m.name ?? '?'}: ${m.mes.trim()}` : null)).filter(Boolean);
  const facts = world ? `\n\nSTORY WORLD FACTS (authored; judge invented names and lore contradictions against these)\n\n${world}` : '';
  return `${RUBRIC}${facts}\n\nTRANSCRIPT\n\n${lines.join('\n\n')}\n`;
}

export function parseLabels(text: string) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON object in the labeller answer');
  const parsed = JSON.parse(text.slice(start, end + 1)) as { findings?: Array<{ message?: number; category?: string; severity?: string; note?: string }>; overall?: string };
  const findings = (parsed.findings ?? []).filter((f) => (CATEGORIES as readonly string[]).includes(String(f.category)));
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c, findings.filter((f) => f.category === c).length]));
  const severity = Object.fromEntries(['high', 'medium', 'low'].map((s) => [s, findings.filter((f) => f.severity === s).length]));
  return { findings, counts, severity, overall: parsed.overall ?? '' };
}

const argValue = (args: string[], name: string) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] ?? null : null;
};

const readRows = (file: string): Array<Record<string, any>> => readFileSync(file, 'utf-8').split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));

export const requiredBooks = (header: Record<string, any> | undefined): string[] => {
  const blob = header?.chat_metadata?.story_orchestrator;
  const run = blob?.stories?.[blob?.selectedStoryId] ?? blob;
  const books = run?.pinnedStory?.requirements?.lorebooks;
  return Array.isArray(books) ? books.filter((b: unknown): b is string => typeof b === 'string') : [];
};

function loadBooks(names: string[], dir: string) {
  return names.flatMap((name) => {
    const file = join(dir, `${name}.json`);
    if (!existsSync(file)) return [];
    const parsed = JSON.parse(readFileSync(file, 'utf-8')) as { entries?: Record<string, { comment?: string; content?: string; constant?: boolean; disable?: boolean }> };
    return [{ name, entries: Object.values(parsed.entries ?? {}) }];
  });
}

async function label(which: 'claude' | 'sol', pack: string, out: string, exec: Exec) {
  const reply = which === 'claude' ? await askClaude(pack, out, exec) : await askSol(pack, out, exec);
  const labels = parseLabels(reply.text);
  await writeFile(join(out, `labels-${which}.json`), `${JSON.stringify({ model: reply.model, ...labels }, null, 2)}\n`, 'utf-8');
  return { model: reply.model, counts: labels.counts, severity: labels.severity, findings: labels.findings.length };
}

export async function main(args: string[], exec: Exec = spawnExec) {
  const chat = args.find((a, i) => !a.startsWith('--') && !['--journal', '--out', '--label', '--books', '--worlds'].includes(args[i - 1] ?? ''));
  if (!chat) {
    console.log(USAGE);
    return 2;
  }
  const rows = readRows(resolve(chat));
  const header = rows.find((row) => 'chat_metadata' in row);
  const messages = rows.filter((row) => !('chat_metadata' in row)) as ChatMessage[];
  const out = resolve(argValue(args, '--out') ?? join(lanesRootFor(process.env), '0', 'debug', 'playtest', basename(chat).replace(/\.jsonl$/, '').replace(/[^\w.-]+/g, '_')));
  await mkdir(out, { recursive: true });
  const report: Record<string, unknown> = { chat: basename(chat), scoredAt: new Date().toISOString(), metrics: metricsOf(messages) };
  const journal = argValue(args, '--journal');
  if (journal) {
    const kpi = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'so-kpi.mts'), resolve(journal), '--json'], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });
    try {
      report.kpi = JSON.parse(kpi.stdout);
    } catch {
      report.kpi = { error: `so-kpi exit ${kpi.status}`, stderr: String(kpi.stderr).slice(-400) };
    }
  }
  const booksArg = argValue(args, '--books');
  const names = booksArg === 'auto' ? requiredBooks(header) : booksArg ? booksArg.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const worldsDir = resolve(argValue(args, '--worlds') ?? join(configuredStRoot(process.env) ?? '', 'data', 'default-user', 'worlds'));
  const books = loadBooks(names, worldsDir);
  report.world = { books: books.length, missing: names.length - books.length, entries: books.reduce((n, b) => n + b.entries.length, 0) };
  const pack = packOf(messages, worldFacts(books));
  await writeFile(join(out, 'pack.md'), pack, 'utf-8');
  const which = argValue(args, '--label');
  if (which) {
    const models = which === 'both' ? (['claude', 'sol'] as const) : ([which] as Array<'claude' | 'sol'>);
    report.labels = {};
    for (const model of models) {
      try {
        (report.labels as Record<string, unknown>)[model] = await label(model, pack, out, exec);
      } catch (error) {
        (report.labels as Record<string, unknown>)[model] = { error: String((error as Error).message).slice(0, 300) };
      }
    }
  }
  await writeFile(join(out, 'metrics.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf-8');
  console.log(JSON.stringify({ out, ...report, kpi: report.kpi ? 'in metrics.json' : undefined }, null, 2));
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (error) => {
    console.error(error);
    process.exit(1);
  });
}
