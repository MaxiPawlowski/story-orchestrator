import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEntry } from './bundleEntry.mts';
import { laneChatDirs, sessionChatLines } from './voiceCorpus.mts';

export const SUMMARY_KINDS = ['scene', 'arc', 'chapter', 'canon', 'era'] as const;
export type SummaryKind = (typeof SUMMARY_KINDS)[number];

export interface ProseReply { chat: string; text: string; player: string | null }
export interface ProseSummary { kind: SummaryKind; text: string }
export interface ProseCorpus { chats: number; replies: ProseReply[]; summaries: ProseSummary[] }

type Counts = Record<string, number>;
type Tally = { version: number; texts: number; words: number; narrationWords: number; totals: Counts; textsWithHit: Counts; per1000: Record<string, number | null> };
export interface ProseModule {
  PROSE_MEASURES_VERSION: number;
  PROSE_FAMILIES: readonly string[];
  measureProse(text: string, context?: { player?: string }): { words: number; narrationWords: number; counts: Counts };
  tallyProse(list: ReturnType<ProseModule['measureProse']>[]): Tally;
  topFamilies(tally: Tally, count?: number): string[];
  openerVariety(texts: readonly string[]): { texts: number; distinct: number; ratio: number | null };
  diffTallies(a: Tally, b: Tally): Record<string, number | null>;
  PROSE_REPAIR_VERSION: number;
  repairGaze(text: string): { text: string; found: number; repaired: number };
  repairDashes(text: string): { text: string; found: number; repaired: number };
}

export const loadProse = () => loadEntry<ProseModule>('scripts/debug/lib/proseEntry.ts');

const isRecord = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null);

export function repliesOfChat(chat: string, lines: readonly string[]): ProseReply[] {
  const out: ProseReply[] = [];
  let player: string | null = null;
  for (const line of lines) {
    if (!line.trim()) continue;
    let row: Record<string, unknown>;
    try { row = JSON.parse(line); } catch { continue; }
    const mes = text(row.mes);
    if (typeof row.name !== 'string' || !mes || row.is_system === true) continue;
    if (row.is_user === true) player = mes;
    else out.push({ chat, text: mes, player });
  }
  return out;
}

export function summariesOfMetadata(firstLine: string): ProseSummary[] {
  let head: unknown;
  try { head = JSON.parse(firstLine); } catch { return []; }
  const blob = isRecord(head) && isRecord(head.chat_metadata) ? head.chat_metadata.story_orchestrator : null;
  if (!isRecord(blob) || !isRecord(blob.stories)) return [];
  const out: ProseSummary[] = [];
  const push = (kind: SummaryKind, value: unknown) => { const found = text(value); if (found) out.push({ kind, text: found }); };
  for (const story of Object.values(blob.stories)) {
    const memory = isRecord(story) && isRecord(story.extras) && isRecord(story.extras.memory) ? story.extras.memory : null;
    if (!memory) continue;
    for (const entry of Array.isArray(memory.entries) ? memory.entries : []) if (isRecord(entry) && entry.tier === 'scene_history') push('scene', entry.text);
    for (const arc of Array.isArray(memory.arcs) ? memory.arcs : []) if (isRecord(arc)) push('arc', arc.summary);
    for (const record of Array.isArray(memory.chapters) ? memory.chapters : []) if (isRecord(record)) { push('chapter', record.summary); push('chapter', record.short); }
    if (isRecord(memory.canon)) push('canon', memory.canon.text);
    for (const era of isRecord(memory.chronicle) && Array.isArray(memory.chronicle.eras) ? memory.chronicle.eras : []) if (isRecord(era)) push('era', era.text);
  }
  return out;
}

export function dedupe(corpus: ProseCorpus): ProseCorpus {
  const seenReplies = new Set<string>();
  const seenSummaries = new Set<string>();
  return {
    chats: corpus.chats,
    replies: corpus.replies.filter((reply) => { const key = `${reply.player ?? ''}\u0000${reply.text}`; if (seenReplies.has(key)) return false; seenReplies.add(key); return true; }),
    summaries: corpus.summaries.filter((summary) => { const key = `${summary.kind}\u0000${summary.text}`; if (seenSummaries.has(key)) return false; seenSummaries.add(key); return true; }),
  };
}

const add = (into: ProseCorpus, chat: string, lines: string[]) => {
  into.chats += 1;
  into.replies.push(...repliesOfChat(chat, lines));
  if (lines[0]) into.summaries.push(...summariesOfMetadata(lines[0]));
};

export function readChatFile(file: string, into: ProseCorpus): void {
  const raw = readFileSync(file, 'utf-8');
  if (file.endsWith('.jsonl')) add(into, file, raw.split(/\r?\n/));
  else {
    const rows = JSON.parse(raw);
    if (Array.isArray(rows)) add(into, file, sessionChatLines(rows));
  }
}

export function loadLaneCorpus(roots: readonly string[], into: ProseCorpus): void {
  for (const dir of roots.flatMap(laneChatDirs)) {
    for (const file of readdirSync(dir)) if (file.endsWith('.jsonl')) readChatFile(join(dir, file), into);
  }
}

export function loadSessionCorpus(gitDir: string, into: ProseCorpus): void {
  if (!existsSync(gitDir)) return;
  const git = (...args: string[]) => execFileSync('git', [`--git-dir=${gitDir}`, ...args], { encoding: 'utf-8', maxBuffer: 1 << 28 });
  const files = git('ls-tree', '-r', '--name-only', 'HEAD').split('\n').map((line) => line.trim());
  for (const file of files) {
    try {
      if (/chat-full-[^/]+\.json$/.test(file)) {
        const rows = JSON.parse(git('show', `HEAD:${file}`));
        if (Array.isArray(rows)) add(into, file, sessionChatLines(rows));
      } else if (/\/\d{4}-\d{2}-\d{2}@[^/]+\.jsonl$/.test(file)) add(into, file, git('show', `HEAD:${file}`).split(/\r?\n/));
    } catch { continue; }
  }
}

export const emptyCorpus = (): ProseCorpus => ({ chats: 0, replies: [], summaries: [] });

export function repairCorpus(prose: ProseModule, corpus: ProseCorpus) {
  let changed = 0;
  const after = corpus.replies.map((reply) => {
    const repaired = prose.repairDashes(prose.repairGaze(reply.text).text).text;
    if (repaired !== reply.text) changed += 1;
    return prose.measureProse(repaired, reply.player ? { player: reply.player } : {});
  });
  const before = prose.tallyProse(corpus.replies.map((reply) => prose.measureProse(reply.text, reply.player ? { player: reply.player } : {})));
  const repaired = prose.tallyProse(after);
  const pick = (tally: Tally) => Object.fromEntries(['gaze', 'dash'].map((family) => [family, { total: tally.totals[family], per1000: tally.per1000[family], textsWithHit: tally.textsWithHit[family] }]));
  return { version: prose.PROSE_MEASURES_VERSION, repairVersion: prose.PROSE_REPAIR_VERSION, replies: corpus.replies.length, changed, before: pick(before), after: pick(repaired), change: prose.diffTallies(before, repaired) };
}

export function scoreCorpus(prose: ProseModule, corpus: ProseCorpus) {
  const replyCounts = corpus.replies.map((reply) => prose.measureProse(reply.text, reply.player ? { player: reply.player } : {}));
  const replies = prose.tallyProse(replyCounts);
  const byChat = new Map<string, string[]>();
  for (const reply of corpus.replies) byChat.set(reply.chat, [...(byChat.get(reply.chat) ?? []), reply.text]);
  const ratios = [...byChat.values()].filter((list) => list.length >= 2).map((list) => prose.openerVariety(list).ratio).filter((ratio): ratio is number => ratio !== null);
  const summaries = Object.fromEntries(SUMMARY_KINDS.map((kind) => [kind, prose.tallyProse(corpus.summaries.filter((summary) => summary.kind === kind).map((summary) => prose.measureProse(summary.text)))]));
  const allSummaries = prose.tallyProse(corpus.summaries.map((summary) => prose.measureProse(summary.text)));
  return {
    version: prose.PROSE_MEASURES_VERSION,
    chats: corpus.chats,
    repliesWithPlayer: corpus.replies.filter((reply) => reply.player).length,
    replies,
    openerVariety: { chats: ratios.length, meanRatio: ratios.length ? Number((ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length).toFixed(3)) : null },
    summaries,
    allSummaries,
    top: { replies: prose.topFamilies(replies), summaries: prose.topFamilies(allSummaries) },
  };
}
