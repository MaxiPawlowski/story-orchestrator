import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { termPresent } from '../../../src/utils/termPresent.ts';

export const COMPOSITION_SCHEMA = 'so-composition/1';
export const PRECISION_VERSION = 1;

export interface RawExt { key: string; value: string; position?: number; depth?: number; role?: number }
export interface RawWi { world: string; uid: number | string; comment?: string; content: string; position?: number; depth?: number }
export interface RawTokens { ext: Array<number | null>; wi: Array<number | null>; total: number | null; method: string; estimate: boolean; identity?: Record<string, unknown> }
export interface RawComposition { ext: RawExt[]; wi: RawWi[]; storyBooks: string[]; mirrorBook: string | null; chatLength?: number | null; checkpoint?: string | null; tokens?: RawTokens | null }
export interface PayloadRow { index?: number; chatId?: string | null; kind?: string; url?: string; parsedBody?: any; body?: unknown; composition?: RawComposition | null; capturedAt?: string; forIndex?: number; text?: string; draftMemberName?: string | null }

export type BlockKind = 'story' | 'host' | 'lore' | 'other' | 'rest';
export interface Block { id: string; label: string; kind: BlockKind; chars: number; tokens: number; estimate: boolean; text: string; inPrompt: boolean | null }
export interface Composition { index: number | null; chatId: string; member: string | null; total: { chars: number; tokens: number; estimate: boolean }; blocks: Block[]; method: string }

const HOST_LABELS: Array<[RegExp, string]> = [
  [/^1_memory$/, 'ST Summarize'],
  [/^2_floating_prompt$/, "Author's Note"],
  [/^3_vectors$/, 'Vector Storage (chat)'],
  [/^4_vectors_data_bank$/, 'Vector Storage (data bank)'],
  [/^PERSONA_DESCRIPTION$/, 'Persona description'],
  [/^DEPTH_PROMPT(_\d+)?$/, 'Character depth prompt'],
  [/^QUIET_PROMPT$/, 'Quiet prompt'],
  [/^__STORY_STRING__$/, 'Story string'],
  [/^script_inject_/, '/inject'],
];

export const WI_DEPTH_KEY = /^(customDepthWI|customWIOutlet)/;

const REGISTRY_ROW = /(\w+):\s*\{[^}]*?key:\s*([`"])([^`"]+)\2[^}]*?label:\s*"([^"]+)"/g;

export function registryLabels(source?: string): Map<string, string> {
  const text = source ?? readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../src/constants/injectionRegistry.ts'), 'utf-8');
  const prefix = /MEMORY_INJECTION_KEY_PREFIX\s*=\s*"([^"]+)"/.exec(text)?.[1] ?? '';
  const labels = new Map<string, string>();
  for (const match of text.matchAll(REGISTRY_ROW)) labels.set(match[3].replace('${MEMORY_INJECTION_KEY_PREFIX}', prefix), match[4]);
  return labels;
}

export function classifyKey(key: string, labels: Map<string, string>): { label: string; kind: BlockKind } {
  const known = labels.get(key);
  if (known) return { label: known, kind: 'story' };
  if (/^story_/.test(key)) return { label: key, kind: 'story' };
  const host = HOST_LABELS.find(([pattern]) => pattern.test(key));
  return host ? { label: host[1], kind: 'host' } : { label: key, kind: 'other' };
}

export const promptTextOf = (body: any): string => {
  if (!body || typeof body !== 'object') return '';
  if (typeof body.prompt === 'string') return body.prompt;
  if (Array.isArray(body.messages)) return body.messages.map((message: any) => (typeof message?.content === 'string' ? message.content : JSON.stringify(message?.content ?? ''))).join('\n');
  return '';
};

export const bodyOf = (row: PayloadRow): any => {
  if (row.parsedBody) return row.parsedBody;
  if (typeof row.body === 'string') {
    try { return JSON.parse(row.body); } catch { return null; }
  }
  return null;
};

const estimateTokens = (chars: number) => Math.ceil(chars / 4);

const HEAD = 48;
const headsOf = (text: string) => text.split('\n').map((line) => line.trim()).filter((line) => line.length >= 8).map((line) => line.slice(0, HEAD));

export function placedIn(text: string, prompt: string): boolean {
  const heads = headsOf(text);
  if (!heads.length) return prompt.includes(text.trim());
  return heads.filter((head) => prompt.includes(head)).length * 2 >= heads.length;
}

export function withoutBlock(prompt: string, text: string): string {
  const heads = headsOf(text);
  return prompt.split('\n').filter((line) => !heads.some((head) => line.includes(head))).join('\n');
}

const loreGroup = (wi: RawWi, raw: RawComposition) => {
  if (raw.mirrorBook && wi.world === raw.mirrorBook) return { id: 'wi:mirror', label: 'Memory mirror lorebook' };
  if (raw.storyBooks.includes(wi.world)) return { id: 'wi:story', label: 'Story lore' };
  return { id: 'wi:other', label: 'Other World Info' };
};

export function compositionOf(row: PayloadRow, labels: Map<string, string>): Composition | null {
  const raw = row.composition;
  if (!raw) return null;
  const prompt = promptTextOf(bodyOf(row));
  const counted = raw.tokens ?? null;
  const estimate = !counted || counted.estimate;
  const tokensFor = (value: number | null | undefined, chars: number) => (!estimate && typeof value === 'number' ? value : estimateTokens(chars));
  const blocks: Block[] = [];
  raw.ext.forEach((ext, i) => {
    if (WI_DEPTH_KEY.test(ext.key) || !ext.value?.trim()) return;
    const { label, kind } = classifyKey(ext.key, labels);
    blocks.push({ id: `ext:${ext.key}`, label, kind, chars: ext.value.length, tokens: tokensFor(counted?.ext?.[i], ext.value.length), estimate, text: ext.value, inPrompt: prompt ? placedIn(ext.value, prompt) : null });
  });
  const lore = new Map<string, Block>();
  raw.wi.forEach((wi, i) => {
    if (!wi.content?.trim()) return;
    const group = loreGroup(wi, raw);
    const block = lore.get(group.id) ?? { id: group.id, label: group.label, kind: 'lore' as BlockKind, chars: 0, tokens: 0, estimate, text: '', inPrompt: null };
    block.chars += wi.content.length;
    block.tokens += tokensFor(counted?.wi?.[i], wi.content.length);
    block.text = block.text ? `${block.text}\n${wi.content}` : wi.content;
    block.inPrompt = prompt ? (block.inPrompt ?? true) && placedIn(wi.content, prompt) : null;
    lore.set(group.id, block);
  });
  blocks.push(...lore.values());
  const totalChars = prompt.length;
  const totalTokens = !estimate && typeof counted?.total === 'number' ? counted.total : estimateTokens(totalChars);
  const placed = blocks.filter((block) => block.inPrompt !== false);
  const restTokens = Math.max(0, totalTokens - placed.reduce((sum, block) => sum + block.tokens, 0));
  const restChars = Math.max(0, totalChars - placed.reduce((sum, block) => sum + block.chars, 0));
  blocks.push({ id: 'rest', label: 'Rest (chat history, cards, system, instruct)', kind: 'rest', chars: restChars, tokens: restTokens, estimate, text: '', inPrompt: true });
  return { index: typeof row.index === 'number' ? row.index : null, chatId: String(row.chatId ?? 'unknown'), member: row.draftMemberName ?? null, total: { chars: totalChars, tokens: totalTokens, estimate }, blocks, method: counted ? counted.method : 'chars/4' };
}

const STOPWORDS = new Set(('about above after again against along also although among another anyone anything around because been before being below between both cannot could does doing down during each either else even ever every from further have having here hers herself himself into itself just least less made make many might more most much must myself neither never none nothing once only other ought ours ourselves over own perhaps quite rather really same says seem seems shall should since some something still such than that their theirs them themselves then there these they thing things this those though through thus till together too toward under until upon very want were what whatever when where whether which while whom whose will with within without would your yours yourself yourselves known story scene character characters player turn reply speaker write keep only says said like back away still into onto them they their there here then than what when where while with without would could should shall must just also even ever never always often again').split(' '));

export const contentTerms = (text: string): string[] => {
  const seen = new Set<string>();
  for (const match of text.toLowerCase().matchAll(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu)) {
    const term = match[0].replace(/['-]+$/, '');
    if (term.length < 4 || STOPWORDS.has(term)) continue;
    seen.add(term);
  }
  return [...seen];
};

export type UseVerdict = 'used' | 'unused' | 'unattributable' | 'absent';
export interface BlockUse { id: string; verdict: UseVerdict; exclusive: number; hits: number }

export function blockUse(block: Pick<Block, 'id' | 'text' | 'inPrompt'>, prompt: string, reply: string): BlockUse {
  if (block.inPrompt === false || !block.text.trim()) return { id: block.id, verdict: 'absent', exclusive: 0, hits: 0 };
  const rest = withoutBlock(prompt, block.text);
  const exclusive = contentTerms(block.text).filter((term) => !termPresent(rest, term));
  if (!exclusive.length) return { id: block.id, verdict: 'unattributable', exclusive: 0, hits: 0 };
  const hits = exclusive.filter((term) => termPresent(reply, term)).length;
  const needed = exclusive.length <= 3 ? 1 : 2;
  return { id: block.id, verdict: hits >= needed ? 'used' : 'unused', exclusive: exclusive.length, hits };
}

export interface BlockStat { id: string; label: string; kind: BlockKind; present: number; notPlaced: number; meanTokens: number; share: number; firstThird: number | null; lastThird: number | null; growth: number | null; used: number; unused: number; unattributable: number; absent: number; precision: number | null }
export interface CompositionGroup { generations: number; estimate: number; meanTotal: number; totalFirstThird: number | null; totalLastThird: number | null; blocks: BlockStat[] }
export interface CompositionReport { schema: string; precisionVersion: number; methods: Record<string, number>; overall: CompositionGroup; chats: Array<CompositionGroup & { chatId: string }>; replies: number }

const mean = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0);
const round = (value: number, places = 1) => Math.round(value * 10 ** places) / 10 ** places;
const thirds = <T,>(rows: T[]) => {
  if (rows.length < 3) return null;
  const size = Math.floor(rows.length / 3);
  return { first: rows.slice(0, size), last: rows.slice(rows.length - size) };
};

function groupOf(rows: Array<{ composition: Composition; uses: Map<string, BlockUse> | null }>): CompositionGroup {
  const ids = new Map<string, { label: string; kind: BlockKind }>();
  for (const { composition } of rows) for (const block of composition.blocks) if (!ids.has(block.id)) ids.set(block.id, { label: block.label, kind: block.kind });
  const totalAll = rows.reduce((sum, row) => sum + row.composition.total.tokens, 0);
  const split = thirds(rows);
  const tokensOf = (row: { composition: Composition }, id: string) => row.composition.blocks.find((block) => block.id === id)?.tokens ?? 0;
  const blocks: BlockStat[] = [...ids.entries()].map(([id, meta]) => {
    const present = rows.filter((row) => row.composition.blocks.some((block) => block.id === id && block.tokens > 0));
    const sum = rows.reduce((total, row) => total + (row.composition.blocks.find((block) => block.id === id)?.inPrompt === false ? 0 : tokensOf(row, id)), 0);
    const notPlaced = rows.filter((row) => row.composition.blocks.find((block) => block.id === id)?.inPrompt === false).length;
    const first = split ? round(mean(split.first.map((row) => tokensOf(row, id)))) : null;
    const last = split ? round(mean(split.last.map((row) => tokensOf(row, id)))) : null;
    const verdicts = rows.map((row) => row.uses?.get(id)?.verdict).filter(Boolean) as UseVerdict[];
    const count = (verdict: UseVerdict) => verdicts.filter((value) => value === verdict).length;
    const used = count('used');
    const unused = count('unused');
    return { id, ...meta, present: present.length, notPlaced, meanTokens: round(mean(present.map((row) => tokensOf(row, id)))), share: totalAll ? round(sum / totalAll, 3) : 0, firstThird: first, lastThird: last, growth: first === null || last === null ? null : round(last - first), used, unused, unattributable: count('unattributable'), absent: count('absent'), precision: used + unused ? round(used / (used + unused), 3) : null };
  }).sort((a, b) => b.share - a.share);
  return {
    generations: rows.length,
    estimate: rows.filter((row) => row.composition.total.estimate).length,
    meanTotal: round(mean(rows.map((row) => row.composition.total.tokens))),
    totalFirstThird: split ? round(mean(split.first.map((row) => row.composition.total.tokens))) : null,
    totalLastThird: split ? round(mean(split.last.map((row) => row.composition.total.tokens))) : null,
    blocks,
  };
}

export function compositionReport(rows: PayloadRow[], labels: Map<string, string> = registryLabels()): CompositionReport {
  const replies = new Map<number, string>();
  for (const row of rows) if (row.kind === 'reply' && typeof row.forIndex === 'number' && typeof row.text === 'string') replies.set(row.forIndex, row.text);
  const parsed = rows.filter((row) => !row.kind && row.composition).map((row) => {
    const composition = compositionOf(row, labels)!;
    const reply = composition.index !== null ? replies.get(composition.index) : undefined;
    const prompt = promptTextOf(bodyOf(row));
    const uses = reply ? new Map(composition.blocks.filter((block) => block.kind !== 'rest').map((block) => [block.id, blockUse(block, prompt, reply)])) : null;
    return { composition, uses };
  }).sort((a, b) => (a.composition.index ?? 0) - (b.composition.index ?? 0));
  const methods: Record<string, number> = {};
  for (const { composition } of parsed) methods[composition.method] = (methods[composition.method] ?? 0) + 1;
  const chats = new Map<string, typeof parsed>();
  for (const row of parsed) chats.set(row.composition.chatId, [...(chats.get(row.composition.chatId) ?? []), row]);
  return {
    schema: COMPOSITION_SCHEMA,
    precisionVersion: PRECISION_VERSION,
    methods,
    overall: groupOf(parsed),
    chats: [...chats.entries()].map(([chatId, group]) => ({ chatId, ...groupOf(group) })),
    replies: parsed.filter((row) => row.uses).length,
  };
}

const fmt = (value: number | null) => (value === null ? '-' : String(value));

export function renderComposition(report: CompositionReport): string {
  const lines = ['## Prompt composition', ''];
  const all = report.overall;
  if (!all.generations) return [...lines, '- no loud generation carried a composition capture (arm st-payload on this build of the harness)', ''].join('\n');
  lines.push(`- loud generations with a composition: ${all.generations} (${all.estimate} counted as chars/4 estimate); token methods: ${Object.entries(report.methods).map(([method, count]) => `${method} ${count}`).join(', ')}`);
  lines.push(`- mean prompt tokens ${all.meanTotal}; first third ${fmt(all.totalFirstThird)} -> last third ${fmt(all.totalLastThird)}`);
  lines.push(`- replies joined for the precision estimate (v${report.precisionVersion}, term overlap, an estimate): ${report.replies}`, '');
  lines.push('| block | kind | present | not in prompt | mean tokens | share | first third | last third | growth | used | unused | unattributable | precision |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const block of all.blocks) lines.push(`| ${block.label} (${block.id}) | ${block.kind} | ${block.present} | ${block.notPlaced} | ${block.meanTokens} | ${block.share} | ${fmt(block.firstThird)} | ${fmt(block.lastThird)} | ${fmt(block.growth)} | ${block.used} | ${block.unused} | ${block.unattributable} | ${fmt(block.precision)} |`);
  lines.push('');
  return lines.join('\n');
}
