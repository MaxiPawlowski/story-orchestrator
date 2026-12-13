import { createHash } from 'node:crypto';
import { seededRandom } from './ratingPack.mts';
import { guardrailKpis, percentile, KPI_RATES, type KpiRate } from './guardrailKpi.mts';

export const ABLATION_FORMAT = 'so-ablate/1';
export const ON_ARM = 'on';

export interface AblationFeature { id: string; label: string; off: Record<string, unknown>; perReply: boolean; note: string }

export const FEATURES: Record<string, AblationFeature> = {
  inner: {
    id: 'inner', label: 'inner beat', off: { 'memory.innerBeat': false }, perReply: true,
    note: 'the beat made at a boundary is injected into the next reply of that member; the off arm keeps beats made before the cut',
  },
  living: {
    id: 'living', label: 'living director', off: { 'stagecraft.livingEnabled': false }, perReply: true,
    note: 'leads and candidates reach the reply prompt; graph ops land only at a boundary, so a one-reply window sees the leads only',
  },
  scene: {
    id: 'scene', label: 'scene judge uses', off: { 'judge.uses.sceneTrigger': false, 'judge.uses.sceneTracker': false }, perReply: false,
    note: 'scene reads feed scene breaks and summaries at later boundaries; a one-reply window measures their cost, not their value',
  },
  curator: {
    id: 'curator', label: 'WI curator', off: { 'stagecraft.curatorEnabled': false }, perReply: false,
    note: 'curator writes land at a boundary and reach later replies only; use --lead to give them turns',
  },
  polish: {
    id: 'polish', label: 'reply polish', off: { 'characters.polish': false }, perReply: false,
    note: 'polish runs in shadow mode: the visible reply is unchanged by construction, so only its cost is measurable',
  },
  pacingJudge: {
    id: 'pacingJudge', label: 'pacing judge uses', off: { 'judge.uses.adversityTrend': false, 'judge.uses.idleCheck': false, 'judge.uses.toneCheck': false }, perReply: false,
    note: 'trend windows feed pacing notes at later boundaries',
  },
  openers: {
    id: 'openers', label: 'recent openers note', off: { 'characters.deliveryOpeners': false }, perReply: true,
    note: 'default off: the lane must set characters.deliveryOpeners true before plan/run so the on arm names each member\'s recent spoken openers',
  },
  repetition: {
    id: 'repetition', label: 'repeated phrases note', off: { 'characters.deliveryRepetition': false }, perReply: true,
    note: "on by default: the off arm drops the line naming each member's own repeated phrases; plan 75 C saw named appearance descriptors rise from about a third to two thirds of replies, so this asks whether the line primes them",
  },
  chunk: {
    id: 'chunk', label: 'chunked history', off: { 'talk.chunkTrim': false }, perReply: true,
    note: 'default off: the lane must set talk.chunkTrim true before plan/run so the on arm trims; the on arm keeps up to one chunk less old history in the reply prompt',
  },
  world: {
    id: 'world', label: 'member world line', off: { 'memory.memberWorldLine': false }, perReply: true,
    note: 'default off: the lane must set memory.memberWorldLine true before plan/run; the on arm gives each non-narrator member a depth-0 line leaving arrivals and outcomes to the narrator; needs an omniscient narrator enabled in the group',
  },
  placeBreaks: {
    id: 'placeBreaks', label: "confirmed move ends the scene", off: { 'memory.placeSceneBreak': false }, perReply: false,
    note: "default off: the lane must set memory.placeSceneBreak true before plan/run; the on arm closes and summarizes a scene when two reads agree on a move, so its value lands at later boundaries: use --lead to give it turns after a move",
  },
  meanwhileAway: {
    id: 'meanwhileAway', label: "off-stage lines only while away", off: { 'memory.meanwhileAway': false }, perReply: true,
    note: "default off: the lane must set memory.meanwhileAway true before plan/run; the on arm drops a present member's own 'Meanwhile, off stage, you' lines from its private block; needs a story whose members have agendas with landed steps",
  },
  placeExpiry: {
    id: 'placeExpiry', label: "scene details dropped after a move", off: { 'memory.placeExpiry': false }, perReply: true,
    note: "on by default: the off arm keeps session scene details made before the last confirmed move in the prompt; pick chat points after a move",
  },
  removalHold: {
    id: 'removalHold', label: "removals need evidence", off: { 'memory.removalHold': false }, perReply: false,
    note: "default off: the lane must set memory.removalHold true before plan/run; the on arm keeps a tracked state the scene does not show changing and holds a relationship step down, mood change or quest failure read on a one-word quote, so its value lands at later boundaries: pick chat points after a state change or a falling-out",
  },
  summaryPrivacy: {
    id: 'summaryPrivacy', label: "summaries checked for private tellings", off: { 'memory.tellingCheck': false }, perReply: false,
    note: "default off: the lane must set memory.tellingCheck true before plan/run; the on arm rewrites or trims a summary that restates a private telling, so its value lands after the next summary write: pick chat points after a secret was told in private and a summary followed",
  },
  holdStepDown: {
    id: 'holdStepDown', label: "pacing note eased after a long hold", off: { 'pacing.holdStepDown': false }, perReply: true,
    note: "default off: the lane must set pacing.holdStepDown true before plan/run; the on arm drops the level from the hold note once the last six tension readings at the checkpoint sat near its target, so pick chat points deep in a long anchor holding its target (a peak beat read as critical is the case that prompted it)",
  },
  holdThreshold: {
    id: 'holdThreshold', label: "next scene's threshold held", off: { 'pacing.holdThreshold': false }, perReply: true,
    note: "on by default (owner 2026-12-12): the off arm drops the guidance line naming a near exit's next scene; pick chat points where an exit is one step away (Author Steer column 'Near exits'), not on urgent exits or an open stretch's arrival",
  },
  decisiveAct: {
    id: 'decisiveAct', label: "decisive act left to the player", off: { 'pacing.decisiveAct': false }, perReply: true,
    note: "on by default (owner 2026-12-12): the off arm drops the guidance line and the companions' inner-beat line at a beat whose decisive act is the player's (critical/peak tension target, a check, or agency.decisive_act player); pick chat points inside such a climax beat",
  },
  discoveries: {
    id: 'discoveries', label: "discoveries handed out by effort", off: { 'pacing.discoveries': false }, perReply: true,
    note: "on by default (owner 2026-12-12): the off arm drops the guidance line offering the next codex fact of a beat's discoveries; needs a test story whose beat lists discoveries, and chat points right after a player question or investigation there",
  },
  toldRetires: {
    id: 'toldRetires', label: "told secrets retired", off: { 'memory.toldRetires': false }, perReply: false,
    note: "default off: the lane must set memory.toldRetires true before plan/run; the on arm retires a hiding/unaware row once a read says its target knows the content, so its value lands at later boundaries: pick chat points after a secret is told aloud",
  },
};

export const DECISION_RULE = Object.freeze({
  version: 1,
  recorded: '2026-11-29 (Claude, plan 73 W-G), before the first run',
  minPairs: 20,
  valueShare: 0.55,
  lossShare: 0.55,
  text: 'Per feature, over N rated pairs (on vs off, same chat point and seed; byte-identical replies count as ties without asking the rater): '
    + 'the feature SHOWS VALUE when N >= 20 and wins/N >= 0.55 (win = the rater prefers the feature-on reply); it SHOWS A LOSS when N >= 20 and '
    + 'losses/N >= 0.55; otherwise NO MEASURED VALUE (N >= 20) or INSUFFICIENT (N < 20). Latency and cost deltas are reported beside it and decide nothing. '
    + 'A feature whose value lands after the measured reply (perReply false) is reported as cost only unless the run gave it lead turns. Never retuned after a run.',
});

export type Decision = 'shows-value' | 'shows-loss' | 'no-measured-value' | 'insufficient';

export const armOff = (feature: string) => `off:${feature}`;
export const featureOfArm = (arm: string) => (arm.startsWith('off:') ? arm.slice(4) : null);

export const sha = (text: string) => createHash('sha256').update(text, 'utf-8').digest('hex');

export interface ChatRow { is_user?: boolean; is_system?: boolean; name?: string; mes?: string; extra?: Record<string, any> }

export interface AblationPoint { id: string; chat?: string; start: number; turns: Array<{ player: string | null; playerAt: number; member: string; replyAt: number }> }

export function playerTurns(rows: readonly ChatRow[]) {
  const turns: Array<{ playerAt: number; replyAt: number; member: string }> = [];
  rows.forEach((row, at) => {
    const next = rows[at + 1];
    if (row?.is_user && next && !next.is_user && !next.is_system && next.name) turns.push({ playerAt: at, replyAt: at + 1, member: String(next.name) });
  });
  return turns;
}

export function choosePoints(rows: readonly ChatRow[], count: number, lead = 0): AblationPoint[] {
  const turns = playerTurns(rows);
  const points: AblationPoint[] = [];
  for (let last = turns.length - 1; last - lead >= 0 && points.length < count; last -= 1) {
    const window = turns.slice(last - lead, last + 1);
    const start = window[0].playerAt;
    points.push({
      id: `p${String(window.at(-1)!.replyAt).padStart(4, '0')}`,
      start,
      turns: window.map((turn, index) => ({ player: index === 0 ? null : String(rows[turn.playerAt].mes ?? ''), playerAt: turn.playerAt, member: turn.member, replyAt: turn.replyAt })),
    });
  }
  return points;
}

export interface ScheduledRun { key: string; point: string; seed: number; arm: string; order: number }

export function schedule(points: readonly AblationPoint[], seeds: readonly number[], features: readonly string[]): ScheduledRun[] {
  const arms = [ON_ARM, ...features.map(armOff)];
  const out: ScheduledRun[] = [];
  let block = 0;
  for (const point of points) {
    for (const seed of seeds) {
      const shift = block % arms.length;
      const rotated = [...arms.slice(shift), ...arms.slice(0, shift)];
      rotated.forEach((arm, order) => out.push({ key: `${point.id}|${seed}|${arm}`, point: point.id, seed, arm, order }));
      block += 1;
    }
  }
  return out;
}

export function armSettings(arm: string, baseline: Record<string, unknown>, features: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const id of features) for (const path of Object.keys(FEATURES[id].off)) out[path] = baseline[path];
  const feature = featureOfArm(arm);
  if (feature) Object.assign(out, FEATURES[feature].off);
  return out;
}

export function unknownFeatures(ids: readonly string[]): string[] {
  return ids.filter((id) => !FEATURES[id]);
}

export interface PayloadRow { url?: string; draftMemberName?: string | null; parsedBody?: Record<string, any> | null; capturedAt?: string }

export const isLoud = (row: PayloadRow) => Boolean(row.draftMemberName) && row.parsedBody?.stream === true;

export function promptOf(row: PayloadRow): { kind: 'prompt' | 'messages'; value: unknown } | null {
  const body = row.parsedBody;
  if (!body || typeof body !== 'object') return null;
  if (typeof body.prompt === 'string') return { kind: 'prompt', value: body.prompt };
  if (Array.isArray(body.messages)) return { kind: 'messages', value: body.messages };
  return null;
}

export interface TurnRecord { player: string | null; member: string; ok: boolean; speaker: string | null; text: string; reasoning: string | null; replyMs: number; error?: string }
export interface RunRecord {
  key: string; point: string; seed: number; arm: string; order: number; at: string; ok: boolean; problems: string[];
  turns: TurnRecord[]; settleMs: number | null; settings: Record<string, unknown>;
  promptSha: string | null; tokens: { loud: number | null; side: number | null; requests: number; loudRequests: number; untokenized: number };
  journal: Array<Record<string, any>>;
}

export interface ArmStats {
  runs: number; ok: number; replyMs: { p50: number | null; mean: number | null }; settleMs: { p50: number | null; mean: number | null };
  judge: { calls: number; answered: number; fallbacks: number; p50: number | null };
  modelCalls: { calls: number; ok: number; msTotalMean: number | null };
  tokens: { loudMean: number | null; sideMean: number | null; requestsMean: number | null };
  guardrails: Record<KpiRate, number | null>; replies: number;
}

const mean = (values: number[]) => (values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null);
const finite = (values: Array<number | null | undefined>) => values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));

export function armStats(records: readonly RunRecord[]): ArmStats {
  const ok = records.filter((record) => record.ok);
  const replyMs = finite(ok.flatMap((record) => record.turns.map((turn) => turn.replyMs)));
  const settle = finite(ok.map((record) => record.settleMs));
  const rows = ok.flatMap((record) => record.journal);
  const judgeRows = rows.filter((row) => row.kind === 'judge' && row.detail?.fallback !== 'disabled');
  const judgeMs = finite(judgeRows.filter((row) => !row.detail?.fallback && !row.detail?.cached).map((row) => row.detail?.latencyMs));
  const callRows = rows.filter((row) => row.kind === 'model-call');
  const perRunCallMs = ok.map((record) => record.journal.filter((row) => row.kind === 'model-call' && row.detail?.result === 'ok').reduce((sum, row) => sum + (Number(row.detail?.ms) || 0), 0));
  const kpi = guardrailKpis(rows);
  return {
    runs: records.length,
    ok: ok.length,
    replyMs: { p50: percentile(replyMs, 0.5), mean: mean(replyMs) },
    settleMs: { p50: percentile(settle, 0.5), mean: mean(settle) },
    judge: { calls: judgeRows.length, answered: judgeRows.filter((row) => !row.detail?.fallback).length, fallbacks: judgeRows.filter((row) => row.detail?.fallback).length, p50: percentile(judgeMs, 0.5) },
    modelCalls: { calls: callRows.length, ok: callRows.filter((row) => row.detail?.result === 'ok').length, msTotalMean: mean(perRunCallMs) },
    tokens: { loudMean: mean(finite(ok.map((record) => record.tokens.loud))), sideMean: mean(finite(ok.map((record) => record.tokens.side))), requestsMean: mean(ok.map((record) => record.tokens.requests)) },
    guardrails: Object.fromEntries(KPI_RATES.map((rate) => [rate, kpi.totals.rates[rate]])) as Record<KpiRate, number | null>,
    replies: kpi.totals.replies,
  };
}

export interface PairedDelta { pairs: number; replyMs: number | null; settleMs: number | null; loudTokens: number | null; sideTokens: number | null; judgeCalls: number | null; modelCalls: number | null; promptChanged: number }

const median = (values: number[]) => percentile(values, 0.5);

export function pairedDeltas(records: readonly RunRecord[], feature: string): PairedDelta {
  const byCell = new Map<string, Partial<Record<'on' | 'off', RunRecord>>>();
  for (const record of records) {
    if (!record.ok) continue;
    const side = record.arm === ON_ARM ? 'on' : record.arm === armOff(feature) ? 'off' : null;
    if (!side) continue;
    const cell = `${record.point}|${record.seed}`;
    byCell.set(cell, { ...byCell.get(cell), [side]: record });
  }
  const pairs = [...byCell.values()].filter((cell): cell is Record<'on' | 'off', RunRecord> => Boolean(cell.on && cell.off));
  const diff = (pick: (record: RunRecord) => number | null) => median(finite(pairs.map((pair) => {
    const on = pick(pair.on);
    const off = pick(pair.off);
    return on === null || off === null ? null : on - off;
  })));
  const replyTotal = (record: RunRecord) => record.turns.reduce((sum, turn) => sum + turn.replyMs, 0);
  return {
    pairs: pairs.length,
    replyMs: diff(replyTotal),
    settleMs: diff((record) => record.settleMs),
    loudTokens: diff((record) => record.tokens.loud),
    sideTokens: diff((record) => record.tokens.side),
    judgeCalls: diff((record) => record.journal.filter((row) => row.kind === 'judge' && row.detail?.fallback !== 'disabled').length),
    modelCalls: diff((record) => record.journal.filter((row) => row.kind === 'model-call').length),
    promptChanged: pairs.filter((pair) => pair.on.promptSha !== pair.off.promptSha).length,
  };
}

export interface ContextLine { who: string; text: string }
export interface Continuation { lines: ContextLine[] }
export interface PackPair { id: string; context: ContextLine[]; A: Continuation; B: Continuation }
export interface SealedPair { feature: string; point: string; seed: number; A: 'on' | 'off'; B: 'on' | 'off' }
export interface SealedKey { format: string; seed: string; pairs: Record<string, SealedPair>; identical: Array<{ feature: string; point: string; seed: number }> }

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)} [...]` : text);

export function contextLines(rows: readonly ChatRow[], start: number, turns = 8, maxChars = 1200): ContextLine[] {
  return rows.slice(0, start + 1).filter((row) => !row.is_system && typeof row.mes === 'string' && row.mes.trim())
    .slice(-turns).map((row) => ({ who: row.is_user ? 'Player' : String(row.name ?? 'Narrator'), text: clip(String(row.mes).trim(), maxChars) }));
}

export const continuationOf = (record: RunRecord): Continuation => ({
  lines: record.turns.flatMap((turn) => [
    ...(turn.player ? [{ who: 'Player', text: turn.player.trim() }] : []),
    { who: turn.speaker ?? turn.member, text: turn.text.trim() || '(empty)' },
  ]),
});

const continuationText = (record: RunRecord) => JSON.stringify(continuationOf(record));

export function buildPack(seed: string, records: readonly RunRecord[], features: readonly string[], contextOf: (point: string) => ContextLine[]): { pairs: PackPair[]; key: SealedKey } {
  const random = seededRandom(`so-ablate:${seed}`);
  const cells = new Map<string, RunRecord>();
  for (const record of records) if (record.ok) cells.set(`${record.point}|${record.seed}|${record.arm}`, record);
  const key: SealedKey = { format: `${ABLATION_FORMAT}-key`, seed, pairs: {}, identical: [] };
  const staged: Array<{ order: number; pair: PackPair }> = [];
  const sortedCells = [...cells.values()].filter((record) => record.arm === ON_ARM).sort((left, right) => left.key.localeCompare(right.key));
  for (const feature of features) {
    for (const on of sortedCells) {
      const off = cells.get(`${on.point}|${on.seed}|${armOff(feature)}`);
      if (!off) continue;
      if (continuationText(on) === continuationText(off)) {
        key.identical.push({ feature, point: on.point, seed: on.seed });
        continue;
      }
      const id = `ab-${sha(`${seed}\u0000${feature}\u0000${on.point}\u0000${on.seed}`).slice(0, 12)}`;
      const onFirst = random() < 0.5;
      key.pairs[id] = { feature, point: on.point, seed: on.seed, A: onFirst ? 'on' : 'off', B: onFirst ? 'off' : 'on' };
      staged.push({ order: random(), pair: { id, context: contextOf(on.point), A: continuationOf(onFirst ? on : off), B: continuationOf(onFirst ? off : on) } });
    }
  }
  return { pairs: staged.sort((left, right) => left.order - right.order).map((entry) => entry.pair), key };
}

export function packLeaks(pairs: readonly PackPair[], words: readonly string[]): string[] {
  const text = JSON.stringify(pairs).toLowerCase();
  return words.filter((word) => word && text.includes(word.toLowerCase()));
}

export const RATER_SYSTEM = 'You are a careful, impartial rater of interactive roleplay fiction. You work alone: do not spawn sub-agents and do not use tools. You answer with exactly one JSON object.';

export function judgePrompt(pair: PackPair): string {
  const render = (lines: ContextLine[]) => lines.map((line) => `${line.who}: ${line.text}`).join('\n\n');
  return [
    'Do not spawn sub-agents and do not use tools; answer from this text alone.',
    '',
    'You compare two candidate continuations of the same interactive roleplay chat at the same moment. The recent messages are shown; the story began earlier.',
    'Both continuations were written by the same model from the same chat state. When a continuation holds more than one message, the player lines in it are the same in both; judge the character replies.',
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
    'Judge as a player of this story would: staying in character, continuity with what came before, a living scene, room left for the player, prose quality. Length alone is not quality.',
    'Score each continuation 1 (bad) to 5 (excellent) overall, then name the one you prefer ("A", "B" or "tie" when you honestly cannot choose).',
    'Answer with one JSON object only: {"A":n,"B":n,"prefer":"A"|"B"|"tie","why":"one sentence"}',
  ].join('\n');
}

export interface Judged { A: number; B: number; prefer: 'A' | 'B' | 'tie'; why: string | null }

export function parseJudge(text: string): Judged | { problem: string } {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return { problem: 'no JSON object' };
  let value: any;
  try { value = JSON.parse(text.slice(start, end + 1)); } catch { return { problem: 'JSON does not parse' }; }
  for (const letter of ['A', 'B'] as const) if (!Number.isInteger(value?.[letter]) || value[letter] < 1 || value[letter] > 5) return { problem: `${letter} is not 1-5` };
  if (!['A', 'B', 'tie'].includes(value.prefer)) return { problem: 'prefer is not A, B or tie' };
  return { A: value.A, B: value.B, prefer: value.prefer, why: typeof value.why === 'string' ? value.why : null };
}

export interface FeatureVerdict { feature: string; perReply: boolean; pairs: number; rated: number; identical: number; wins: number; ties: number; losses: number; winShare: number | null; lossShare: number | null; decisiveWinShare: number | null; meanOn: number | null; meanOff: number | null; decision: Decision }

export function decide(pairs: number, wins: number, losses: number): Decision {
  if (pairs < DECISION_RULE.minPairs) return 'insufficient';
  if (wins / pairs >= DECISION_RULE.valueShare) return 'shows-value';
  if (losses / pairs >= DECISION_RULE.lossShare) return 'shows-loss';
  return 'no-measured-value';
}

const share = (count: number, of: number) => (of ? Number((count / of).toFixed(3)) : null);

export function verdicts(judged: Record<string, Judged>, key: SealedKey, features: readonly string[]): FeatureVerdict[] {
  return features.map((feature) => {
    let wins = 0;
    let losses = 0;
    let ties = 0;
    let rated = 0;
    const on: number[] = [];
    const off: number[] = [];
    for (const [id, sealed] of Object.entries(key.pairs)) {
      if (sealed.feature !== feature || !judged[id]) continue;
      const row = judged[id];
      rated += 1;
      on.push(sealed.A === 'on' ? row.A : row.B);
      off.push(sealed.A === 'on' ? row.B : row.A);
      if (row.prefer === 'tie') ties += 1;
      else if (sealed[row.prefer] === 'on') wins += 1;
      else losses += 1;
    }
    const identical = key.identical.filter((row) => row.feature === feature).length;
    const pairs = rated + identical;
    const allTies = ties + identical;
    const avg = (values: number[]) => (values.length ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(3)) : null);
    return {
      feature, perReply: FEATURES[feature]?.perReply ?? false, pairs, rated, identical, wins, ties: allTies, losses,
      winShare: share(wins, pairs), lossShare: share(losses, pairs), decisiveWinShare: share(wins, wins + losses),
      meanOn: avg(on), meanOff: avg(off), decision: decide(pairs, wins, losses),
    };
  });
}
