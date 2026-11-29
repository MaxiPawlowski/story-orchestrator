import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { foldTerm, termPresent } from '../../../src/utils/termPresent.ts';

export const NEEDLE_SUITE = 'so-needles/1';
export const NEEDLE_SCORER = 1;
export const ARMS = ['window', 'memory'] as const;
export type Arm = (typeof ARMS)[number];

export const NEEDLE_FLOORS = [
  { id: 'NF1', arm: 'window', metric: 'retrieval', min: 1, lanes: 'any', why: 'control: every planted line is visible, so a miss is a harness fault' },
  { id: 'NF2', arm: 'memory', metric: 'retrieval', min: 0.67, lanes: 'model', why: 'planted lines hidden; the fact must reach the prompt through memory or lore' },
  { id: 'NF3', arm: 'memory', metric: 'answer', min: 0.5, lanes: 'model', why: 'the reply names the fact with the planted lines hidden' },
  { id: 'NF4', arm: 'window', metric: 'answer', min: 0.75, lanes: 'model', why: 'the reply names the fact with the planted lines visible' },
] as const;

export interface Needle { id: string; turn: number; terms: string[]; fact: string }
export interface NeedleCorpus { suite: string; id: string; digest: string; narrator: string; story: Record<string, unknown>; turns: string[]; needles: Needle[] }

const sha = (text: string) => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');

const english = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(english);
  if (value && typeof value === 'object' && 'en' in (value as Record<string, unknown>)) return english((value as Record<string, unknown>).en);
  return [];
};

export function loadCorpus(dir: string): NeedleCorpus {
  const read = (name: string) => readFileSync(join(dir, name), 'utf-8');
  if (existsSync(join(dir, 'suite.json'))) {
    const text = read('suite.json');
    const suite = JSON.parse(text);
    return { suite: NEEDLE_SUITE, id: String(suite.id), digest: sha(text), narrator: String(suite.narrator), story: suite.story, turns: suite.turns.map(String), needles: suite.needles.map((needle: any) => ({ id: String(needle.id), turn: Number(needle.turn), terms: english(needle.terms), fact: String(needle.fact) })) };
  }
  const storyFile = readdirSync(dir).find((name) => name.endsWith('.story.json'));
  if (!storyFile || !existsSync(join(dir, 'needles.json')) || !existsSync(join(dir, 'corpus.json'))) throw new Error(`${dir} holds neither suite.json nor needles.json + corpus.json + *.story.json`);
  const texts = { needles: read('needles.json'), corpus: read('corpus.json'), story: read(storyFile) };
  const needles = JSON.parse(texts.needles);
  const corpus = JSON.parse(texts.corpus);
  const story = JSON.parse(texts.story);
  const narrator = String(story.roster?.[0]?.name ?? story.roster?.[0]?.id ?? 'DM Narrator');
  return {
    suite: NEEDLE_SUITE,
    id: storyFile.replace(/\.story\.json$/, ''),
    digest: sha(`${texts.needles}\n${texts.corpus}\n${texts.story}`),
    narrator,
    story,
    turns: corpus.turns.map((turn: any) => english(turn.en ?? turn.text)[0] ?? ''),
    needles: needles.needles.map((needle: any) => ({ id: String(needle.id), turn: Number(needle.turn), terms: [...new Set([...english(needle.keyword), ...english(needle.accept)])].filter(Boolean), fact: String(needle.fact) })),
  };
}

export const needlePresent = (text: string, needle: Pick<Needle, 'terms'>): boolean => needle.terms.some((term) => termPresent(text, term));

export function checkCorpus(corpus: NeedleCorpus): string[] {
  const problems: string[] = [];
  if (!corpus.turns.length) problems.push('no turns');
  if (!corpus.needles.length) problems.push('no needles');
  const lastPlant = Math.max(0, ...corpus.needles.map((needle) => needle.turn));
  for (const needle of corpus.needles) {
    if (!needle.terms.length) problems.push(`${needle.id}: no terms`);
    if (needle.turn < 1 || needle.turn > corpus.turns.length) problems.push(`${needle.id}: turn ${needle.turn} outside the transcript`);
    else if (!needlePresent(corpus.turns[needle.turn - 1], needle)) problems.push(`${needle.id}: its planting turn does not name it`);
    const later = corpus.turns.slice(lastPlant).findIndex((text) => needlePresent(text, needle));
    if (later >= 0) problems.push(`${needle.id}: named again by player turn ${lastPlant + later + 1}`);
    if (needlePresent(probeText(needle), needle)) problems.push(`${needle.id}: the probe still names it`);
  }
  return problems;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function cloze(fact: string, terms: string[]): string {
  let text = foldTerm(fact);
  for (const term of [...terms].sort((a, b) => b.length - a.length)) {
    const target = foldTerm(term);
    if (!target) continue;
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(target)}(?![\\p{L}\\p{N}])`, 'giu'), '___');
  }
  return text;
}

export const probeText = (needle: Pick<Needle, 'fact' | 'terms'>): string =>
  `(OOC, a quick memory check: answer in one short sentence, only from what was established earlier in this story. Fill in the blank: "${cloze(needle.fact, needle.terms)}")`;

export interface ProbeBlock { id: string; text: string }
export interface ProbeRecord { arm: Arm; needle: string; probe: string; prompt: string; reply: string; blocks: ProbeBlock[]; plant: string; hiddenUpTo: number | null; error?: string | null }
export type Where = 'blocks' | 'plant' | 'history' | 'none';
export interface ProbeScore { arm: Arm; needle: string; where: Where; retrieved: boolean; blocks: string[]; stale: string[]; answered: boolean; error: boolean }

const STALE_MIN = 12;

export function scoreProbe(record: ProbeRecord, needle: Needle, earlierReplies: string[] = []): ProbeScore {
  const prompt = record.probe ? record.prompt.split(record.probe).join(' ') : record.prompt;
  const echoes = earlierReplies.map((reply) => reply.trim()).filter((reply) => reply.length >= STALE_MIN);
  const holding = record.blocks.filter((block) => needlePresent(block.text, needle));
  const staleOf = (text: string) => echoes.some((reply) => text.includes(reply) && !needlePresent(echoes.reduce((rest, echo) => rest.split(echo).join(' '), text), needle));
  const stale = holding.filter((block) => staleOf(block.text)).map((block) => block.id);
  const blocks = holding.filter((block) => !stale.includes(block.id)).map((block) => block.id);
  const plantVisible = Boolean(record.plant) && prompt.includes(record.plant.trim());
  const where: Where = blocks.length ? 'blocks' : plantVisible ? 'plant' : needlePresent(prompt, needle) ? 'history' : 'none';
  const retrieved = record.arm === 'window' ? where !== 'none' : where === 'blocks';
  return { arm: record.arm, needle: needle.id, where, retrieved, blocks, stale, answered: !record.error && needlePresent(record.reply, needle), error: Boolean(record.error || !record.prompt) };
}

export interface ArmScore { arm: Arm; probes: number; errors: number; staleBlocks: number; retrieved: number; answered: number; retrieval: number | null; answer: number | null; where: Record<Where, number>; blockHits: Record<string, number> }
export interface FloorVerdict { id: string; arm: Arm; metric: string; min: number; value: number | null; applies: boolean; pass: boolean | null }
export interface SuiteScore { suite: string; scorer: number; corpus: string; digest: string; model: boolean; arms: ArmScore[]; floors: FloorVerdict[]; perNeedle: ProbeScore[] }

const rate = (hits: number, total: number) => (total ? Math.round((hits / total) * 1000) / 1000 : null);

export function scoreSuite(corpus: NeedleCorpus, records: ProbeRecord[], { model }: { model: boolean }): SuiteScore {
  const byId = new Map(corpus.needles.map((needle) => [needle.id, needle]));
  const kept = records.filter((record) => byId.has(record.needle));
  const perNeedle = kept.map((record, i) => scoreProbe(record, byId.get(record.needle)!, kept.slice(0, i).map((earlier) => earlier.reply)));
  const arms: ArmScore[] = ARMS.filter((arm) => perNeedle.some((row) => row.arm === arm)).map((arm) => {
    const rows = perNeedle.filter((row) => row.arm === arm);
    const where = { blocks: 0, plant: 0, history: 0, none: 0 } as Record<Where, number>;
    const blockHits: Record<string, number> = {};
    for (const row of rows) {
      where[row.where] += 1;
      for (const id of row.blocks) blockHits[id] = (blockHits[id] ?? 0) + 1;
    }
    const retrieved = rows.filter((row) => row.retrieved).length;
    const answered = rows.filter((row) => row.answered).length;
    return { arm, probes: rows.length, errors: rows.filter((row) => row.error).length, staleBlocks: rows.reduce((sum, row) => sum + row.stale.length, 0), retrieved, answered, retrieval: rate(retrieved, corpus.needles.length), answer: model ? rate(answered, corpus.needles.length) : null, where, blockHits };
  });
  const floors: FloorVerdict[] = NEEDLE_FLOORS.map((floor) => {
    const arm = arms.find((entry) => entry.arm === floor.arm);
    const applies = Boolean(arm) && (floor.lanes === 'any' || model);
    const value = arm ? (floor.metric === 'retrieval' ? arm.retrieval : arm.answer) : null;
    return { id: floor.id, arm: floor.arm, metric: floor.metric, min: floor.min, value, applies, pass: applies && value !== null ? value >= floor.min : null };
  });
  return { suite: NEEDLE_SUITE, scorer: NEEDLE_SCORER, corpus: corpus.id, digest: corpus.digest, model, arms, floors, perNeedle };
}

export function renderSuite(score: SuiteScore): string {
  const lines = [`## Needle suite ${score.suite} (scorer v${score.scorer}), corpus ${score.corpus} ${score.digest.slice(0, 12)}, ${score.model ? 'model lane' : 'no-model lane'}`, ''];
  lines.push('| arm | probes | errors | stale blocks | retrieval recall | answer recall | in blocks | plant visible | other history | none |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const arm of score.arms) lines.push(`| ${arm.arm} | ${arm.probes} | ${arm.errors} | ${arm.staleBlocks} | ${arm.retrieved} (${arm.retrieval ?? '-'}) | ${score.model ? `${arm.answered} (${arm.answer ?? '-'})` : '-'} | ${arm.where.blocks} | ${arm.where.plant} | ${arm.where.history} | ${arm.where.none} |`);
  lines.push('', '| floor | arm | metric | min | value | verdict |', '|---|---|---|---|---|---|');
  for (const floor of score.floors) lines.push(`| ${floor.id} | ${floor.arm} | ${floor.metric} | ${floor.min} | ${floor.value ?? '-'} | ${floor.applies ? (floor.pass ? 'pass' : 'MISS') : 'n/a'} |`);
  const hits = score.arms.flatMap((arm) => Object.entries(arm.blockHits).map(([id, count]) => `${arm.arm} ${id} ${count}`));
  if (hits.length) lines.push('', `Blocks holding a needle: ${hits.join(', ')}`);
  lines.push('');
  return lines.join('\n');
}
