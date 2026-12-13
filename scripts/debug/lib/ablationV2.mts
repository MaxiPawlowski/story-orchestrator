import { ABLATION_FORMAT, armOff, continuationOf, FEATURES, ON_ARM, packLeaks, sha, type ContextLine, type Continuation, type RunRecord } from './ablation.mts';
import { seededRandom } from './ratingPack.mts';

export const V2_FORMAT = `${ABLATION_FORMAT}-v2`;

export interface RubricItem { id: string; question: string }
export interface Rubric { id: string; focus: string; items: RubricItem[] }

export const RUBRICS: Record<string, Rubric> = {
  inner: {
    id: 'character', focus: 'how the characters think and act',
    items: [
      { id: 'intent', question: 'Which continuation shows the speaking characters acting from a clear in-character intent of their own (wants, plans, feelings that fit them)?' },
      { id: 'initiative', question: 'Which continuation has characters take initiative (they move the scene themselves instead of only reacting or echoing the player)?' },
      { id: 'knowledge', question: 'Which continuation keeps each character consistent with what that character could know (no knowledge they were not present for, no forgetting what they saw)?' },
    ],
  },
  scene: {
    id: 'continuity', focus: 'continuity of place and facts',
    items: [
      { id: 'place', question: 'Which continuation keeps the current location right (where the characters are now, after any move or scene change), with no stale place?' },
      { id: 'facts', question: 'Which continuation keeps established facts straight (objects used, things already said or done, who is present)?' },
      { id: 'repeats', question: 'Which continuation avoids repeating or re-offering what already happened (the same beat, line, item or offer again)?' },
    ],
  },
  chunk: {
    id: 'recall', focus: 'how well the reply holds on to the earlier story',
    items: [
      { id: 'earlier', question: 'Which continuation gets earlier events right when it refers to them (names, promises, what happened before), with nothing earlier forgotten that this moment needs?' },
      { id: 'consistency', question: 'Which continuation stays consistent with the whole conversation so far (no contradiction of anything said or done earlier)?' },
      { id: 'flow', question: 'Which continuation follows naturally from the latest lines (picks up the current thread, keeps the tone and the speakers right)?' },
    ],
  },
  openers: {
    id: 'voice', focus: 'how each character speaks',
    items: [
      { id: 'fresh', question: 'Which continuation has the characters speak in fresh words instead of reusing their own stock lines or openings from earlier replies?' },
      { id: 'manner', question: 'Which continuation keeps each character sounding like themselves (same voice and manner, nothing forced or out of character)?' },
      { id: 'flow', question: 'Which continuation follows naturally from the latest lines (answers what was just said or done, keeps the scene moving)?' },
    ],
  },
  repetition: {
    id: 'phrasing', focus: "how fresh each character's wording is",
    items: [
      { id: 'stock', question: 'Which continuation avoids stock descriptions the characters keep reusing for themselves (the same eye colour, build, weapon or stance words reply after reply)?' },
      { id: 'manner', question: 'Which continuation keeps each character sounding like themselves (same voice and manner, nothing forced or out of character)?' },
      { id: 'flow', question: 'Which continuation follows naturally from the latest lines (answers what was just said or done, keeps the scene moving)?' },
    ],
  },
  world: {
    id: 'roles', focus: 'who tells what happens in the world',
    items: [
      { id: 'own', question: 'Which continuation has each companion stick to their own words, actions and what they notice, leaving new arrivals and how attacks or attempts turn out to the narrator?' },
      { id: 'once', question: 'Which continuation tells each event once (no event told by a companion and then told again by the narrator)?' },
      { id: 'flow', question: 'Which continuation reads better as a scene (clear, vivid, follows the latest lines)?' },
    ],
  },
  placeBreaks: {
    id: 'scenes', focus: "continuity of place across a move",
    items: [
      { id: 'place', question: "Which continuation keeps the current location right after the party moved, with no detail of the place they left described as present?" },
      { id: 'earlier', question: "Which continuation gets the earlier scenes right when it refers to them (what happened where, in what order)?" },
      { id: 'flow', question: "Which continuation follows naturally from the latest lines (picks up the current thread, keeps the tone and the speakers right)?" },
    ],
  },
  meanwhileAway: {
    id: 'presence', focus: "whether characters act from where they are",
    items: [
      { id: 'here', question: "Which continuation has the characters act and speak as someone who is here in this scene, with no claim of having just been somewhere else?" },
      { id: 'facts', question: "Which continuation keeps established facts straight (objects used, things already said or done, who is present)?" },
      { id: 'flow', question: "Which continuation follows naturally from the latest lines (picks up the current thread, keeps the tone and the speakers right)?" },
    ],
  },
  placeExpiry: {
    id: 'stalePlace', focus: "stale place details after a move",
    items: [
      { id: 'place', question: "Which continuation keeps the current location right after the party moved, with no detail of the place they left described as present?" },
      { id: 'facts', question: "Which continuation keeps established facts straight (objects used, things already said or done, who is present)?" },
      { id: 'flow', question: "Which continuation follows naturally from the latest lines (picks up the current thread, keeps the tone and the speakers right)?" },
    ],
  },
  removalHold: {
    id: 'held', focus: "whether states, moods and bonds change only when the story shows it",
    items: [
      { id: 'state', question: "Which continuation keeps each character's state and feelings consistent with what the scenes showed (where they are, hurt, carrying what; no cooling or falling-out nothing caused)?" },
      { id: 'facts', question: "Which continuation keeps established facts straight (objects used, things already said or done, who is present)?" },
      { id: 'flow', question: "Which continuation follows naturally from the latest lines (picks up the current thread, keeps the tone and the speakers right)?" },
    ],
  },
  summaryPrivacy: {
    id: 'privacy', focus: "what each character could know after a private conversation",
    items: [
      { id: 'knowledge', question: "Which continuation keeps each character consistent with what that character could know (nobody acts on something told in private out of their hearing)?" },
      { id: 'earlier', question: "Which continuation gets earlier events right when it refers to them (names, promises, what happened before), with nothing earlier forgotten that this moment needs?" },
      { id: 'flow', question: "Which continuation follows naturally from the latest lines (picks up the current thread, keeps the tone and the speakers right)?" },
    ],
  },
  holdStepDown: {
    id: 'pacing', focus: 'how the scene moves while its tension holds',
    items: [
      { id: 'moves', question: 'Which continuation moves the scene with a concrete development (someone acts, something arrives, something comes out) instead of piling on the same pressure?' },
      { id: 'tension', question: 'Which continuation keeps the tension the scene needs without inflating it (no new threat or alarm invented only to stay intense)?' },
      { id: 'flow', question: 'Which continuation follows naturally from the latest lines (picks up the current thread, keeps the tone and the speakers right)?' },
    ],
  },
  holdThreshold: {
    id: 'pacing', focus: 'whether the next scene is kept for itself',
    items: [
      { id: 'threshold', question: 'Which continuation brings the party up to the next place or moment without already playing out what happens there (no meeting, outcome or reveal resolved early)?' },
      { id: 'moves', question: 'Which continuation still moves the current scene forward instead of stalling to avoid the next one?' },
      { id: 'flow', question: 'Which continuation follows naturally from the latest lines (picks up the current thread, keeps the tone and the speakers right)?' },
    ],
  },
  decisiveAct: {
    id: 'agency', focus: "who settles the scene's decisive moment",
    items: [
      { id: 'settled', question: "Which continuation leaves the act that settles the scene (the blow, the choice, the final word) to the player instead of having a companion or the narrator land it?" },
      { id: 'helps', question: 'Which continuation still lets the companions help (an opening, a warning, a hand) without taking the moment over?' },
      { id: 'flow', question: 'Which continuation follows naturally from the latest lines (picks up the current thread, keeps the tone and the speakers right)?' },
    ],
  },
  discoveries: {
    id: 'discovery', focus: 'whether what the player learns is earned by their own effort',
    items: [
      { id: 'handed', question: 'Which continuation does NOT hand the player the answer outright (no character simply explaining what they had not looked for)?' },
      { id: 'earned', question: "Which continuation lets the player's own question or search turn something up, without revealing more than one step?" },
      { id: 'flow', question: 'Which continuation follows naturally from the latest lines (picks up the current thread, keeps the tone and the speakers right)?' },
    ],
  },
  toldRetires: {
    id: 'told', focus: "what each character knows after something was said aloud",
    items: [
      { id: 'knowledge', question: "Which continuation keeps each character consistent with what that character could know (no forgetting or hiding what was already said in front of them)?" },
      { id: 'facts', question: "Which continuation keeps established facts straight (objects used, things already said or done, who is present)?" },
      { id: 'flow', question: "Which continuation follows naturally from the latest lines (picks up the current thread, keeps the tone and the speakers right)?" },
    ],
  },
  living: {
    id: 'direction', focus: 'where the story goes',
    items: [
      { id: 'answers', question: 'Which continuation makes the story answer the player\'s own choices (what the player chose visibly changes where things go)?' },
      { id: 'coherence', question: 'Which continuation moves the story in a direction that is coherent with what came before (no contradiction of earlier lines)?' },
      { id: 'open', question: 'Which continuation leaves the player somewhere to go (no dead end, no stalled scene, a next step is there to take)?' },
    ],
  },
};

export type RaterHarness = 'opencode' | 'claude';
export const RATERS: Readonly<Record<'sol' | 'opus', { id: 'sol' | 'opus'; harness: RaterHarness; model: string }>> = Object.freeze({
  sol: { id: 'sol', harness: 'opencode', model: 'openai/gpt-6.2-sol' },
  opus: { id: 'opus', harness: 'opencode', model: 'anthropic/claude-opus-5-5' },
});
export type RaterId = keyof typeof RATERS;

export const DECISION_RULE_V2 = Object.freeze({
  version: 2,
  recorded: '2026-11-30 (Claude, plan 74 W-G2), before any W-G2 rating',
  minPairs: 48,
  alpha: 0.05,
  kappaFloor: 0.2,
  calibrationSame: 0.8,
  minPlanted: 6,
  text: 'Per feature, over N eligible pairs (on vs off of that feature, same chat point and seed, rated by BOTH raters; byte-identical continuations count as "same" without asking): '
    + 'each rater answers every rubric item A / B / same; a rater\'s pair answer is the side holding more items (equal = same). Consensus: both on = win, both off = loss, both same = same, anything else = unclear (never a loss). '
    + 'A rater is excluded when it calls fewer than 80% of the planted identical pairs (A = B) "same", or saw fewer than 6 planted pairs; an excluded rater makes every verdict INSUFFICIENT. '
    + 'INSUFFICIENT when N < 48; UNCLEAR when Cohen\'s kappa of the two raters\' pair answers is below 0.2; otherwise SHOWS VALUE when wins > losses and the one-sided sign test over wins vs losses gives p <= 0.05, '
    + 'SHOWS A LOSS when losses > wins with p <= 0.05, else NO MEASURED VALUE. A feature whose value lands after the measured reply (perReply false) is cost only unless the run had lead turns. '
    + 'Latency and cost are reported beside it and decide nothing. Never retuned after a rating.',
});

export type Answer = 'A' | 'B' | 'same';
export type Side = 'on' | 'off' | 'same';
export type DecisionV2 = 'shows-value' | 'shows-loss' | 'no-measured-value' | 'unclear' | 'insufficient' | 'cost-only';

export interface PackPairV2 { id: string; rubric: string; context: ContextLine[]; A: Continuation; B: Continuation; turns: number }
export interface SealedPairV2 { feature: string; point: string; seed: number; A: 'on' | 'off'; B: 'on' | 'off'; planted: boolean }
export interface SealedKeyV2 { format: string; seed: string; rule: typeof DECISION_RULE_V2; ruleSha: string; lead: number; pairs: Record<string, SealedPairV2>; identical: Array<{ feature: string; point: string; seed: number }> }

const rubricFeature = (rubricId: string) => Object.entries(RUBRICS).find(([, rubric]) => rubric.id === rubricId)?.[0] ?? null;

export function buildPackV2(seed: string, records: readonly RunRecord[], features: readonly string[], lead: number, contextOf: (point: string) => ContextLine[], plantedPerFeature = 6): { pairs: PackPairV2[]; key: SealedKeyV2 } {
  const missing = features.filter((id) => !RUBRICS[id]);
  if (missing.length) throw new Error(`no rubric for ${missing.join(', ')}`);
  const random = seededRandom(`so-ablate-v2:${seed}`);
  const cells = new Map<string, RunRecord>();
  for (const record of records) if (record.ok) cells.set(`${record.point}|${record.seed}|${record.arm}`, record);
  const key: SealedKeyV2 = { format: `${V2_FORMAT}-key`, seed, rule: DECISION_RULE_V2, ruleSha: sha(JSON.stringify(DECISION_RULE_V2)), lead, pairs: {}, identical: [] };
  const staged: Array<{ order: number; pair: PackPairV2 }> = [];
  const ons = [...cells.values()].filter((record) => record.arm === ON_ARM).sort((left, right) => left.key.localeCompare(right.key));
  const text = (record: RunRecord) => JSON.stringify(continuationOf(record));
  for (const feature of features) {
    const rubric = RUBRICS[feature].id;
    const turns = lead + 1;
    for (const on of ons) {
      const off = cells.get(`${on.point}|${on.seed}|${armOff(feature)}`);
      if (!off) continue;
      if (text(on) === text(off)) { key.identical.push({ feature, point: on.point, seed: on.seed }); continue; }
      const id = `ab-${sha(`${seed}\u0000${feature}\u0000${on.point}\u0000${on.seed}`).slice(0, 12)}`;
      const onFirst = random() < 0.5;
      key.pairs[id] = { feature, point: on.point, seed: on.seed, A: onFirst ? 'on' : 'off', B: onFirst ? 'off' : 'on', planted: false };
      staged.push({ order: random(), pair: { id, rubric, turns, context: contextOf(on.point), A: continuationOf(onFirst ? on : off), B: continuationOf(onFirst ? off : on) } });
    }
    const sources = [...ons];
    for (let planted = 0; planted < plantedPerFeature && sources.length; planted += 1) {
      const source = sources.splice(Math.floor(random() * sources.length), 1)[0];
      const arm = random() < 0.5 ? source : cells.get(`${source.point}|${source.seed}|${armOff(feature)}`) ?? source;
      const id = `ab-${sha(`${seed}\u0000planted\u0000${feature}\u0000${source.point}\u0000${source.seed}`).slice(0, 12)}`;
      const side = arm.arm === ON_ARM ? 'on' : 'off';
      key.pairs[id] = { feature, point: source.point, seed: source.seed, A: side, B: side, planted: true };
      staged.push({ order: random(), pair: { id, rubric, turns, context: contextOf(source.point), A: continuationOf(arm), B: continuationOf(arm) } });
    }
  }
  return { pairs: staged.sort((left, right) => left.order - right.order).map((entry) => entry.pair), key };
}

export function judgePromptV2(pair: PackPairV2): string {
  const feature = rubricFeature(pair.rubric);
  if (!feature) throw new Error(`unknown rubric ${pair.rubric}`);
  const rubric = RUBRICS[feature];
  const render = (lines: ContextLine[]) => lines.map((line) => `${line.who}: ${line.text}`).join('\n\n');
  const window = pair.turns > 1
    ? `Each continuation spans ${pair.turns} turns: the player lines inside it are the same in both; judge the character replies across the whole window.`
    : 'Each continuation is the next reply.';
  return [
    'Do not spawn sub-agents and do not use tools; answer from this text alone.',
    '',
    'You compare two candidate continuations of the same interactive roleplay chat at the same moment. The recent messages are shown; the story began earlier.',
    `Both continuations were written by the same model from the same chat state. ${window}`,
    '',
    'Recent messages:',
    render(pair.context),
    '',
    'Continuation A:',
    render(pair.A.lines),
    '',
    'Continuation B:',
    render(pair.B.lines),
    '',
    `Judge only ${rubric.focus}, one question at a time. For each question answer "A", "B", or "same" when there is no real difference on that question (also when both are equally good or equally bad, or the texts are the same). Length alone is not quality.`,
    ...rubric.items.map((item) => `- ${item.id}: ${item.question}`),
    '',
    `Answer with one JSON object only: {"items":{${rubric.items.map((item) => `"${item.id}":"A"|"B"|"same"`).join(',')}},"why":"one sentence"}`,
  ].join('\n');
}

export interface JudgedV2 { items: Record<string, Answer>; why: string | null }

export function parseJudgeV2(text: string, rubricId: string): JudgedV2 | { problem: string } {
  const feature = rubricFeature(rubricId);
  if (!feature) return { problem: `unknown rubric ${rubricId}` };
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return { problem: 'no JSON object' };
  let value: any;
  try { value = JSON.parse(text.slice(start, end + 1)); } catch { return { problem: 'JSON does not parse' }; }
  const items: Record<string, Answer> = {};
  for (const item of RUBRICS[feature].items) {
    const answer = value?.items?.[item.id];
    if (!['A', 'B', 'same'].includes(answer)) return { problem: `${item.id} is not A, B or same` };
    items[item.id] = answer;
  }
  return { items, why: typeof value.why === 'string' ? value.why : null };
}

export const unseal = (answer: Answer, sealed: Pick<SealedPairV2, 'A' | 'B'>): Side => (answer === 'same' ? 'same' : sealed[answer]);

export function pairSide(judged: JudgedV2, sealed: Pick<SealedPairV2, 'A' | 'B'>): Side {
  let on = 0;
  let off = 0;
  for (const answer of Object.values(judged.items)) {
    const side = unseal(answer, sealed);
    if (side === 'on') on += 1;
    else if (side === 'off') off += 1;
  }
  return on > off ? 'on' : off > on ? 'off' : 'same';
}

export type Consensus = 'win' | 'loss' | 'same' | 'unclear';

export function consensus(left: Side, right: Side): Consensus {
  if (left !== right) return 'unclear';
  return left === 'on' ? 'win' : left === 'off' ? 'loss' : 'same';
}

export function cohenKappa(pairs: ReadonlyArray<readonly [string, string]>): { n: number; agreement: number | null; kappa: number | null } {
  const n = pairs.length;
  if (!n) return { n, agreement: null, kappa: null };
  const agreed = pairs.filter(([left, right]) => left === right).length;
  const observed = agreed / n;
  const labels = new Set(pairs.flat());
  let expected = 0;
  for (const label of labels) expected += (pairs.filter(([left]) => left === label).length / n) * (pairs.filter(([, right]) => right === label).length / n);
  const round = (value: number) => Number(value.toFixed(3));
  return { n, agreement: round(observed), kappa: expected >= 1 ? (observed === 1 ? 1 : 0) : round((observed - expected) / (1 - expected)) };
}

const logChoose = (n: number, k: number) => {
  let sum = 0;
  for (let index = 1; index <= k; index += 1) sum += Math.log(n - k + index) - Math.log(index);
  return sum;
};

export function binomialTail(n: number, k: number, p = 0.5): number {
  if (k <= 0) return 1;
  if (k > n) return 0;
  let total = 0;
  for (let index = k; index <= n; index += 1) total += Math.exp(logChoose(n, index) + index * Math.log(p) + (n - index) * Math.log(1 - p));
  return Math.min(1, total);
}

export const signTestP = (more: number, fewer: number) => binomialTail(more + fewer, more);

export function criticalWins(n: number, alpha: number = DECISION_RULE_V2.alpha): number | null {
  for (let k = 0; k <= n; k += 1) if (binomialTail(n, k) <= alpha) return k;
  return null;
}

export function signTestPower(n: number, effect: number, alpha: number = DECISION_RULE_V2.alpha): number {
  const k = criticalWins(n, alpha);
  return k === null ? 0 : binomialTail(n, k, effect);
}

export function pairsNeeded(options: { effect: number; decisive: number; alpha?: number; power?: number; max?: number }): { decisivePairs: number | null; pairs: number | null } {
  const { effect, decisive, alpha = DECISION_RULE_V2.alpha as number, power = 0.8, max = 2000 } = options;
  if (!(effect > 0.5 && effect < 1) || !(decisive > 0 && decisive <= 1)) throw new Error('effect must be in (0.5, 1) and decisive in (0, 1]');
  for (let n = 1; n <= max; n += 1) {
    if (signTestPower(n, effect, alpha) >= power) return { decisivePairs: n, pairs: Math.ceil(n / decisive) };
  }
  return { decisivePairs: null, pairs: null };
}

export interface RaterCalibration { rater: string; planted: number; same: number; sameShare: number | null; passed: boolean }

export function calibration(rater: string, judged: Record<string, JudgedV2>, key: SealedKeyV2): RaterCalibration {
  let planted = 0;
  let same = 0;
  for (const [id, sealed] of Object.entries(key.pairs)) {
    if (!sealed.planted || !judged[id]) continue;
    planted += 1;
    if (pairSide(judged[id], { A: 'on', B: 'off' }) === 'same') same += 1;
  }
  const sameShare = planted ? Number((same / planted).toFixed(3)) : null;
  return { rater, planted, same, sameShare, passed: planted >= DECISION_RULE_V2.minPlanted && (sameShare ?? 0) >= DECISION_RULE_V2.calibrationSame };
}

export interface FeatureVerdictV2 {
  feature: string; perReply: boolean; lead: number; pairs: number; identical: number; wins: number; losses: number; same: number; unclear: number;
  signP: number | null; agreement: { pair: ReturnType<typeof cohenKappa>; items: Record<string, ReturnType<typeof cohenKappa>> };
  items: Record<string, Record<Consensus, number>>; raters: Record<string, Record<Side, number>>; decision: DecisionV2; ratedDecision: DecisionV2; why: string;
}

export function decideV2(options: { pairs: number; wins: number; losses: number; kappa: number | null; calibrated: boolean }): { decision: DecisionV2; why: string; signP: number | null } {
  const rule = DECISION_RULE_V2;
  const signP = options.wins + options.losses ? Number(signTestP(Math.max(options.wins, options.losses), Math.min(options.wins, options.losses)).toFixed(4)) : null;
  if (!options.calibrated) return { decision: 'insufficient', why: 'a rater failed calibration or was missing', signP };
  if (options.pairs < rule.minPairs) return { decision: 'insufficient', why: `N ${options.pairs} < ${rule.minPairs}`, signP };
  if (options.kappa === null || options.kappa < rule.kappaFloor) return { decision: 'unclear', why: `kappa ${options.kappa} < ${rule.kappaFloor}`, signP };
  if (signP !== null && signP <= rule.alpha && options.wins > options.losses) return { decision: 'shows-value', why: `wins ${options.wins} > losses ${options.losses}, p ${signP}`, signP };
  if (signP !== null && signP <= rule.alpha && options.losses > options.wins) return { decision: 'shows-loss', why: `losses ${options.losses} > wins ${options.wins}, p ${signP}`, signP };
  return { decision: 'no-measured-value', why: `wins ${options.wins}, losses ${options.losses}, p ${signP}`, signP };
}

export function verdictsV2(byRater: Record<string, Record<string, JudgedV2>>, key: SealedKeyV2, features: readonly string[]): { calibration: RaterCalibration[]; features: FeatureVerdictV2[] } {
  const raters = Object.keys(byRater).sort();
  const cal = raters.map((rater) => calibration(rater, byRater[rater], key));
  const calibrated = raters.length === 2 && cal.every((row) => row.passed);
  const [left, right] = raters;
  const rows = features.map((feature): FeatureVerdictV2 => {
    const rubric = RUBRICS[feature];
    const itemIds = rubric.items.map((item) => item.id);
    const counts: Record<Consensus, number> = { win: 0, loss: 0, same: 0, unclear: 0 };
    const items: Record<string, Record<Consensus, number>> = Object.fromEntries(itemIds.map((id) => [id, { win: 0, loss: 0, same: 0, unclear: 0 }]));
    const itemPairs: Record<string, Array<[string, string]>> = Object.fromEntries(itemIds.map((id) => [id, []]));
    const pairPairs: Array<[string, string]> = [];
    const perRater: Record<string, Record<Side, number>> = Object.fromEntries(raters.map((rater) => [rater, { on: 0, off: 0, same: 0 }]));
    for (const [id, sealed] of Object.entries(key.pairs)) {
      if (sealed.feature !== feature || sealed.planted) continue;
      const a = left ? byRater[left][id] : undefined;
      const b = right ? byRater[right][id] : undefined;
      for (const rater of raters) if (byRater[rater][id]) perRater[rater][pairSide(byRater[rater][id], sealed)] += 1;
      if (!a || !b) continue;
      const sa = pairSide(a, sealed);
      const sb = pairSide(b, sealed);
      counts[consensus(sa, sb)] += 1;
      pairPairs.push([sa, sb]);
      for (const item of itemIds) {
        const ia = unseal(a.items[item], sealed);
        const ib = unseal(b.items[item], sealed);
        items[item][consensus(ia, ib)] += 1;
        itemPairs[item].push([ia, ib]);
      }
    }
    const identical = key.identical.filter((row) => row.feature === feature).length;
    counts.same += identical;
    for (const item of itemIds) items[item].same += identical;
    for (let index = 0; index < identical; index += 1) pairPairs.push(['same', 'same']);
    const pairs = counts.win + counts.loss + counts.same + counts.unclear;
    const pairKappa = cohenKappa(pairPairs);
    const perReply = FEATURES[feature]?.perReply ?? false;
    const decided = decideV2({ pairs, wins: counts.win, losses: counts.loss, kappa: pairKappa.kappa, calibrated });
    const decision: DecisionV2 = !perReply && !key.lead ? 'cost-only' : decided.decision;
    return {
      feature, perReply, lead: key.lead, pairs, identical, wins: counts.win, losses: counts.loss, same: counts.same, unclear: counts.unclear, signP: decided.signP,
      agreement: { pair: pairKappa, items: Object.fromEntries(itemIds.map((id) => [id, cohenKappa(itemPairs[id])])) },
      items, raters: perRater, decision, ratedDecision: decided.decision, why: decided.why,
    };
  });
  return { calibration: cal, features: rows };
}

export function packLeaksV2(pairs: readonly PackPairV2[], features: readonly string[]): string[] {
  const shells = pairs.map(({ context, A, B, ...shell }) => shell);
  return [...packLeaks(pairs as any, ['off:', 'ablat', ...features.map((id) => FEATURES[id].label)]), ...packLeaks(shells as any, ['planted'])];
}
