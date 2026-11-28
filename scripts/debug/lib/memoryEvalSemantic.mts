// v3.0 66 instrument fix: a semantic fact scorer beside the needle matcher. One TypeSafe (Jev) request per answer and tier: the
// answer's notes as state, one noul per labelled fact ("does any note state it?"), the same question the audit asked Sol. Pure here:
// request, reading, metrics, threshold rule, label split, and a lenient needle matcher for comparison. No model call in this file.

import { createHash } from 'node:crypto';
import { termPresent } from '../../../src/utils/termPresent.ts';
import type { MemoryRow, NeedleGroup } from './memoryEval.mts';

export const SEMANTIC_SCHEMA = 'so-memfacts-semantic/1';
/** v1 (failed, 66 §Instrument fix): stricter than the audit's Sol question (partial = no). v2: the Sol question's own wording. */
export const SEMANTIC_QUESTION_VERSION = 2;
export const SEMANTIC_SPLIT_SALT = '66-instr-fix';
export const SEMANTIC_GRID = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8] as const;
export const SEMANTIC_MAX_FALSE_ACCEPT = 0.1;
export const SEMANTIC_FLOOR = { recall: 0.85, falseAccept: 0.1, overMatcher: 0.1, minPositives: 20, armGap: 0.2 } as const;
export const SEMANTIC_MAX_NOTES = 200;
export const SEMANTIC_MAX_STATE_CHARS = 100_000;

export type SemanticTier = 'facts' | 'any';

export const SEMANTIC_CRITERIA = {
  true: 'At least one note asserts the core of the fact, in any wording or detail level, a partial paraphrase included',
  false: 'The notes only mention the same people or objects without the fact, state it negated or reversed, give it to the wrong person, or only as a guess or question',
} as const;

const NOT_ASSERTED = /^epistemic:(?:unaware|believes|suspects|intends)$/;

/** The notes a tier offers: facts = facts-tier rows; any = every asserted, non-rejected row. Deduplicated, capped. */
export function notesOf(rows: readonly MemoryRow[], tier: SemanticTier): string[] {
  const kept = rows.filter((row) => row.state !== 'rejected' && !NOT_ASSERTED.test(row.tier) && (tier === 'any' || row.tier === 'facts'));
  const texts = [...new Set(kept.map((row) => row.text.trim()).filter(Boolean))].slice(0, SEMANTIC_MAX_NOTES);
  const out: string[] = [];
  let chars = 0;
  for (const text of texts) {
    if (chars + text.length > SEMANTIC_MAX_STATE_CHARS) break;
    out.push(text);
    chars += text.length + 4;
  }
  return out;
}

export interface SemanticQuestion { type: 'noul'; instructions: string; criteria: { true: string; false: string } }
export interface SemanticRequest { state: { notes: string[] }; questions: Record<string, SemanticQuestion> }

export const semanticQuestion = (fact: string): SemanticQuestion => ({
  type: 'noul',
  instructions: `These \`notes\` were written about one part of a story. Does at least one note state this fact: "${fact}"? Any wording and any `
    + 'detail level count, and a partial paraphrase counts if the core of the fact is asserted. Answer no if the notes only mention the same '
    + 'people or objects without the fact, state it negated or reversed, give it to the wrong person, or only as a guess or question.',
  criteria: { ...SEMANTIC_CRITERIA },
});

/** One request for one answer and tier, or null when the tier has no notes (every label then scores 0). */
export function semanticRequest(notes: readonly string[], facts: readonly string[]): SemanticRequest | null {
  if (!notes.length || !facts.length) return null;
  return { state: { notes: [...notes] }, questions: Object.fromEntries(facts.map((fact, index) => [`fact:${index}`, semanticQuestion(fact)])) };
}

export function readSemantic(answers: Record<string, { type?: string; noul?: number }>, count: number): Array<number | null> {
  return Array.from({ length: count }, (_, index) => {
    const answer = answers[`fact:${index}`];
    return answer?.type === 'noul' && Number.isFinite(answer.noul) ? Number(answer.noul) : null;
  });
}

/** Dev or held-out, by label, so a label's pairs (both arms, several runs) always fall on one side. */
export const splitOf = (label: string, salt = SEMANTIC_SPLIT_SALT): 'dev' | 'held' =>
  (parseInt(createHash('sha256').update(`${salt}|${label}`).digest('hex').slice(0, 8), 16) % 2 === 0 ? 'dev' : 'held');

export interface Agreement { n: number; positives: number; negatives: number; tp: number; fn: number; fp: number; tn: number; recall: number | null; falseAccept: number | null }

export function agreement(rows: ReadonlyArray<{ truth: boolean; hit: boolean }>): Agreement {
  const tp = rows.filter((row) => row.truth && row.hit).length;
  const fn = rows.filter((row) => row.truth && !row.hit).length;
  const fp = rows.filter((row) => !row.truth && row.hit).length;
  const tn = rows.filter((row) => !row.truth && !row.hit).length;
  const round = (value: number) => Number(value.toFixed(3));
  return { n: rows.length, positives: tp + fn, negatives: fp + tn, tp, fn, fp, tn, recall: tp + fn ? round(tp / (tp + fn)) : null, falseAccept: fp + tn ? round(fp / (fp + tn)) : null };
}

export interface TruthRow { label: string; arm: string; split: 'dev' | 'held'; truthAny: boolean; truthFacts: boolean; pAny: number | null; pFacts: number | null }

const hitAt = (p: number | null, threshold: number) => p !== null && p >= threshold;

export const semanticAgreement = (rows: readonly TruthRow[], tier: SemanticTier, threshold: number): Agreement =>
  agreement(rows.map((row) => ({ truth: tier === 'any' ? row.truthAny : row.truthFacts, hit: hitAt(tier === 'any' ? row.pAny : row.pFacts, threshold) })));

/**
 * The predeclared threshold rule (66 instrument fix): on dev only, among grid thresholds whose false accept is <= 0.10 on both tiers,
 * the one with the highest summed recall; ties go to the higher threshold. None qualifies = null (the scorer is not used).
 */
export function chooseThreshold(dev: readonly TruthRow[], grid: readonly number[] = SEMANTIC_GRID): { threshold: number | null; table: Array<{ threshold: number; any: Agreement; facts: Agreement }> } {
  const table = grid.map((threshold) => ({ threshold, any: semanticAgreement(dev, 'any', threshold), facts: semanticAgreement(dev, 'facts', threshold) }));
  const ok = table.filter((row) => (row.any.falseAccept ?? 0) <= SEMANTIC_MAX_FALSE_ACCEPT && (row.facts.falseAccept ?? 0) <= SEMANTIC_MAX_FALSE_ACCEPT);
  const best = [...ok].sort((a, b) => ((b.any.recall ?? 0) + (b.facts.recall ?? 0)) - ((a.any.recall ?? 0) + (a.facts.recall ?? 0)) || b.threshold - a.threshold)[0];
  return { threshold: best?.threshold ?? null, table };
}

export interface FloorVerdict { verdict: 'pass' | 'fail' | 'no-verdict'; reasons: string[] }

/** Held-out floor, both tiers: recall >= 0.85, false accept <= 0.10, recall >= matcher + 0.10, arm recall gap <= 0.20; >= 20 positives a tier. */
export function floorVerdict(held: readonly TruthRow[], threshold: number | null, matcherRecall: Record<SemanticTier, number | null>): FloorVerdict {
  if (threshold === null) return { verdict: 'fail', reasons: ['no dev threshold meets false accept <= 0.10 on both tiers'] };
  const reasons: string[] = [];
  for (const tier of ['any', 'facts'] as const) {
    const all = semanticAgreement(held, tier, threshold);
    if (all.positives < SEMANTIC_FLOOR.minPositives) return { verdict: 'no-verdict', reasons: [`${tier}: ${all.positives} Sol positives < ${SEMANTIC_FLOOR.minPositives}`] };
    if ((all.recall ?? 0) < SEMANTIC_FLOOR.recall) reasons.push(`${tier}: recall ${all.recall} < ${SEMANTIC_FLOOR.recall}`);
    if ((all.falseAccept ?? 0) > SEMANTIC_FLOOR.falseAccept) reasons.push(`${tier}: false accept ${all.falseAccept} > ${SEMANTIC_FLOOR.falseAccept}`);
    const matcher = matcherRecall[tier];
    if (matcher !== null && (all.recall ?? 0) < matcher + SEMANTIC_FLOOR.overMatcher) reasons.push(`${tier}: recall ${all.recall} < matcher ${matcher} + ${SEMANTIC_FLOOR.overMatcher}`);
    const arms = [...new Set(held.map((row) => row.arm))].map((arm) => semanticAgreement(held.filter((row) => row.arm === arm), tier, threshold).recall).filter((value): value is number => value !== null);
    if (arms.length > 1 && Math.max(...arms) - Math.min(...arms) > SEMANTIC_FLOOR.armGap) reasons.push(`${tier}: arm recall gap ${Number((Math.max(...arms) - Math.min(...arms)).toFixed(3))} > ${SEMANTIC_FLOOR.armGap}`);
  }
  return { verdict: reasons.length ? 'fail' : 'pass', reasons };
}

const prefixHit = (text: string, needle: string) => termPresent(text, needle.replace(/\*$/, ''), 'prefix');

/** Lenient needle matcher (audit causes 1 and 2): every needle is a prefix; `crossRow` lets the groups sit in different rows. */
export function lenientStates(rows: readonly string[], needles: readonly NeedleGroup[], { crossRow = false } = {}): boolean {
  if (crossRow) return needles.every((group) => group.some((needle) => rows.some((row) => prefixHit(row, needle))));
  return rows.some((row) => needles.every((group) => group.some((needle) => prefixHit(row, needle))));
}

/** Per label, a majority over runs: true when more than half of the runs that scored it say true. */
export function majority(perRun: ReadonlyArray<ReadonlyMap<string, boolean>>, id: string): boolean {
  const need = Math.floor(perRun.length / 2) + 1;
  return perRun.filter((run) => run.get(id) === true).length >= need;
}
