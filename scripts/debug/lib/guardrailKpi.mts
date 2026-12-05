import { createHash } from 'node:crypto';
import type { FeedbackReport } from './feedbackKpi.mts';
import type { ParticipationReport } from './participation.mts';

export const KPI_SCHEMA = 'so-kpi/1';

export const GUARDRAILS = {
  crossVoiceTrimmed: "A reply went on to write another character's lines; it was cut where they began",
  crossVoiceLeadTrimmed: "A reply opened with another character's lines; only that part was removed",
  crossVoiceSaidTrimmed: 'A reply wrote lines for a character who speaks on their own turn; those lines were removed',
  crossVoiceActedTrimmed: 'A narrator reply acted for a character who plays their own turn; those sentences were removed',
  crossVoiceWorldTrimmed: "A member's reply told how the world answered (an arrival or an outcome), which the narrator writes; those sentences were removed",
  crossVoiceRetoldTrimmed: 'A narrator reply retold what a member had already told this round; those sentences were removed',
  crossVoiceKept: "A reply was written under another character's name; it was kept as written",
  ownName: "A reply began with its speaker's name outside the action; the name was moved inside it",
  thoughtLeak: "A reply's thinking ran past its budget; the leaked planning was moved back into the thought",
  emptyAsked: 'A reply came back empty, asked again',
  emptyLeft: 'A reply came back empty again, left for the player',
  emptyNotAsked: 'A reply came back empty, not asked again',
  emptyPromoted: 'A reply came back empty again, its drafted reply was shown',
  refused: 'A reply did not arrive, the text model refused the request',
  failedRemoved: 'A reply did not arrive, its empty message was removed',
  failedKept: 'A reply did not arrive, its empty message was left in place',
  noteEcho: 'A reply opened with a time and place note; the note was taken out',
  questionsTrimmed: 'A line meant to ask you one thing asked more; only its last question was kept',
  strayScript: 'A reply carried a stray word in another script inside English prose; it was taken out, its English gloss kept',
  gluedCapital: 'A reply carried a stray capital letter stuck to the end of a word; it was taken out',
} as const;

export const GUARDRAIL_SOURCES: Record<keyof typeof GUARDRAILS, string> = {
  crossVoiceTrimmed: 'src/runtime/crossVoicePass.ts', crossVoiceLeadTrimmed: 'src/runtime/crossVoicePass.ts', crossVoiceSaidTrimmed: 'src/runtime/crossVoicePass.ts',
  crossVoiceActedTrimmed: 'src/runtime/crossVoicePass.ts', crossVoiceWorldTrimmed: 'src/runtime/crossVoicePass.ts',
  crossVoiceRetoldTrimmed: 'src/runtime/crossVoicePass.ts', crossVoiceKept: 'src/runtime/crossVoicePass.ts', ownName: 'src/runtime/ownNamePass.ts', thoughtLeak: 'src/runtime/replyEffortHost.ts',
  emptyAsked: 'src/runtime/emptyReply.ts', emptyLeft: 'src/runtime/emptyReply.ts', emptyNotAsked: 'src/runtime/emptyReply.ts', emptyPromoted: 'src/runtime/emptyReply.ts',
  refused: 'src/runtime/failedReply.ts', failedRemoved: 'src/runtime/failedReply.ts', failedKept: 'src/runtime/failedReply.ts',
  noteEcho: 'src/runtime/historyNotes.ts', questionsTrimmed: 'src/runtime/keepLastQuestionPass.ts', strayScript: 'src/runtime/strayScriptPass.ts',
  gluedCapital: 'src/runtime/strayScriptPass.ts',
};

type GuardrailId = keyof typeof GUARDRAILS;
const BY_SUMMARY = new Map<string, GuardrailId>(Object.entries(GUARDRAILS).map(([id, summary]) => [summary, id as GuardrailId]));

export const KPI_RATES = ['crossVoiceTrims', 'crossVoiceKept', 'ownName', 'thoughtLeak', 'emptyReplies', 'refusals', 'failedReplies', 'noteEcho', 'questionsTrimmed', 'strayScript', 'polishCalls'] as const;
export type KpiRate = (typeof KPI_RATES)[number];

const ROLLUP: Record<KpiRate, GuardrailId[]> = {
  crossVoiceTrims: ['crossVoiceTrimmed', 'crossVoiceLeadTrimmed', 'crossVoiceSaidTrimmed', 'crossVoiceActedTrimmed', 'crossVoiceWorldTrimmed', 'crossVoiceRetoldTrimmed'],
  crossVoiceKept: ['crossVoiceKept'],
  ownName: ['ownName'],
  thoughtLeak: ['thoughtLeak'],
  emptyReplies: ['emptyAsked', 'emptyLeft', 'emptyNotAsked', 'emptyPromoted'],
  refusals: ['refused'],
  failedReplies: ['failedRemoved', 'failedKept'],
  noteEcho: ['noteEcho'],
  questionsTrimmed: ['questionsTrimmed'],
  strayScript: ['strayScript', 'gluedCapital'],
  polishCalls: [],
};

export interface Tally { replies: number; generations: number; counts: Record<string, number> }
export interface RatedTally extends Tally { rates: Record<KpiRate, number | null> }
export interface LatencyRow { calls: number; answered: number; p50: number | null; p95: number | null; results: Record<string, number>; routes: string[] }
export interface SessionKpi extends RatedTally { chatId: string; storyId: string | null; route: string }
export interface KpiReport {
  schema: string;
  source?: Record<string, unknown>;
  totals: RatedTally;
  sessions: SessionKpi[];
  routes: Array<RatedTally & { route: string; chats: number }>;
  judge: Record<string, LatencyRow & { cached: number }>;
  modelCalls: Record<string, LatencyRow>;
  flags?: string[];
  feedback?: FeedbackReport | null;
  participation?: ParticipationReport | null;
}

export function percentile(values: number[], share: number): number | null {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((left, right) => left - right);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(share * sorted.length) - 1))] : null;
}

const per100 = (count: number, replies: number) => (replies ? Math.round((count / replies) * 10000) / 100 : null);

const empty = (): Tally => ({ replies: 0, generations: 0, counts: Object.fromEntries([...Object.keys(GUARDRAILS), 'polishCalls'].map((id) => [id, 0])) });

const add = (into: Tally, from: Tally) => {
  into.replies += from.replies;
  into.generations += from.generations;
  for (const [id, count] of Object.entries(from.counts)) into.counts[id] = (into.counts[id] ?? 0) + count;
};

const rated = (tally: Tally): RatedTally => ({
  ...tally,
  rates: Object.fromEntries(KPI_RATES.map((rate) => [rate, per100(rate === 'polishCalls' ? tally.counts.polishCalls : ROLLUP[rate].reduce((sum, id) => sum + (tally.counts[id] ?? 0), 0), tally.replies)])) as Record<KpiRate, number | null>,
});

const latency = (bucket: { values: number[]; calls: number; answered: number; results: Record<string, number>; routes: Set<string> }): LatencyRow => ({
  calls: bucket.calls, answered: bucket.answered, p50: percentile(bucket.values, 0.5), p95: percentile(bucket.values, 0.95), results: bucket.results, routes: [...bucket.routes].sort(),
});

const bucketOf = () => ({ values: [] as number[], calls: 0, answered: 0, results: {} as Record<string, number>, routes: new Set<string>(), cached: 0 });

export const UNKNOWN_ROUTE = 'unknown (no reply payloads)';

export function guardrailKpis(rows: ReadonlyArray<Record<string, any>>, replyRoutes: ReadonlyMap<string, string> = new Map()): KpiReport {
  const chats = new Map<string, Tally>();
  const stories = new Map<string, string | null>();
  const judge = new Map<string, ReturnType<typeof bucketOf>>();
  const calls = new Map<string, ReturnType<typeof bucketOf>>();
  const chatOf = (row: Record<string, any>) => String(row.chatId ?? row.detail?.chatId ?? '');
  const tallyOf = (chatId: string) => {
    if (!chats.has(chatId)) chats.set(chatId, empty());
    return chats.get(chatId) as Tally;
  };
  for (const row of rows) {
    const chatId = chatOf(row);
    if (row.kind === 'session') {
      if (row.detail?.chatId) stories.set(String(row.detail.chatId), row.detail.storyId ?? null);
      continue;
    }
    if (row.kind === 'boundary' && row.detail?.source !== 'manual') tallyOf(chatId).replies += 1;
    if (row.kind === 'payload' && /\(generation\)$/.test(String(row.summary ?? ''))) tallyOf(chatId).generations += 1;
    const guardrail = BY_SUMMARY.get(String(row.summary ?? ''));
    if (guardrail) tallyOf(chatId).counts[guardrail] += 1;
    if (row.kind === 'judge') {
      const use = String(row.detail?.use ?? '?');
      if (!judge.has(use)) judge.set(use, bucketOf());
      const bucket = judge.get(use) as ReturnType<typeof bucketOf>;
      const fallback = row.detail?.fallback ? String(row.detail.fallback) : null;
      if (fallback === 'disabled') continue;
      bucket.calls += 1;
      if (row.detail?.route) bucket.routes.add(String(row.detail.route));
      bucket.results[fallback ?? (row.detail?.cached ? 'cached' : 'ok')] = (bucket.results[fallback ?? (row.detail?.cached ? 'cached' : 'ok')] ?? 0) + 1;
      if (row.detail?.cached) bucket.cached += 1;
      if (!fallback) bucket.answered += 1;
      if (!fallback && !row.detail?.cached && Number.isFinite(row.detail?.latencyMs)) bucket.values.push(row.detail.latencyMs);
    }
    if (row.kind === 'model-call') {
      const role = String(row.detail?.role ?? '?');
      const pass = String(row.detail?.pass ?? role);
      const key = role === pass ? role : `${role}/${pass}`;
      if (!calls.has(key)) calls.set(key, bucketOf());
      const bucket = calls.get(key) as ReturnType<typeof bucketOf>;
      const result = String(row.detail?.result ?? '?');
      bucket.calls += 1;
      bucket.results[result] = (bucket.results[result] ?? 0) + 1;
      if (row.detail?.route) bucket.routes.add(String(row.detail.route));
      if (result === 'ok') {
        bucket.answered += 1;
        if (Number.isFinite(row.detail?.ms)) bucket.values.push(row.detail.ms);
      }
      if ((role === 'polish' || pass === 'polish') && result === 'ok') tallyOf(String(row.detail?.chatId ?? chatId)).counts.polishCalls += 1;
    }
  }
  const sessions: SessionKpi[] = [...chats.entries()]
    .filter(([chatId, tally]) => chatId && (tally.replies || tally.generations || Object.values(tally.counts).some(Boolean)))
    .map(([chatId, tally]) => ({ chatId, storyId: stories.get(chatId) ?? null, route: replyRoutes.get(chatId) ?? UNKNOWN_ROUTE, ...rated(tally) }));
  const totals = empty();
  const byRoute = new Map<string, { tally: Tally; chats: number }>();
  for (const session of sessions) {
    add(totals, session);
    if (!byRoute.has(session.route)) byRoute.set(session.route, { tally: empty(), chats: 0 });
    const entry = byRoute.get(session.route) as { tally: Tally; chats: number };
    add(entry.tally, session);
    entry.chats += 1;
  }
  return {
    schema: KPI_SCHEMA,
    totals: rated(totals),
    sessions,
    routes: [...byRoute.entries()].map(([route, entry]) => ({ route, chats: entry.chats, ...rated(entry.tally) })),
    judge: Object.fromEntries([...judge.entries()].sort().map(([use, bucket]) => [use, { ...latency(bucket), cached: bucket.cached }])),
    modelCalls: Object.fromEntries([...calls.entries()].sort().map(([key, bucket]) => [key, latency(bucket)])),
  };
}

const PRESET_KEYS = ['temperature', 'min_p', 'top_p', 'top_k', 'typical_p', 'repetition_penalty', 'frequency_penalty', 'presence_penalty', 'dry_multiplier', 'dry_base', 'dry_allowed_length', 'xtc_threshold', 'xtc_probability', 'samplers', 'max_tokens'];

export function replyRouteOf(payload: Record<string, any>): string | null {
  const body = payload?.parsedBody;
  if (payload?.kind || !body || body.stream !== true || body.so_pass) return null;
  const preset = createHash('sha1').update(JSON.stringify(PRESET_KEYS.map((key) => body[key] ?? null))).digest('hex').slice(0, 6);
  return `${body.model ?? '?'} [${body.api_type ?? payload.url ?? '?'}] samplers#${preset}`;
}

export function replyRoutes(payloads: Iterable<Record<string, any>>): Map<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const payload of payloads) {
    const route = replyRouteOf(payload);
    if (!route || !payload.chatId) continue;
    const chat = String(payload.chatId);
    if (!counts.has(chat)) counts.set(chat, new Map());
    const own = counts.get(chat) as Map<string, number>;
    own.set(route, (own.get(route) ?? 0) + 1);
  }
  return new Map([...counts.entries()].map(([chat, own]) => [chat, [...own.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))[0][0]]));
}

export const RATE_JUMP_ABS = 2;
export const RATE_JUMP_REL = 0.5;
export const RATE_MIN_REPLIES = 20;
export const LATENCY_JUMP_REL = 0.5;
export const LATENCY_JUMP_ABS_MS = 200;
export const LATENCY_MIN_CALLS = 10;

export function kpiJumps(current: KpiReport, baseline: KpiReport): string[] {
  const flags: string[] = [];
  if (current.totals.replies >= RATE_MIN_REPLIES && baseline.totals.replies >= RATE_MIN_REPLIES) {
    for (const rate of KPI_RATES) {
      const now = current.totals.rates[rate];
      const before = baseline.totals.rates[rate] ?? 0;
      if (now !== null && now > before + Math.max(RATE_JUMP_ABS, before * RATE_JUMP_REL)) flags.push(`${rate}: ${now} per 100 replies (baseline ${before})`);
    }
  }
  const latencyJumps = (label: string, now: Record<string, LatencyRow>, before: Record<string, LatencyRow>) => {
    for (const [key, row] of Object.entries(now)) {
      const base = before[key];
      if (!base || row.p95 === null || base.p95 === null || row.answered < LATENCY_MIN_CALLS || base.answered < LATENCY_MIN_CALLS) continue;
      if (row.p95 > base.p95 * (1 + LATENCY_JUMP_REL) && row.p95 - base.p95 > LATENCY_JUMP_ABS_MS) flags.push(`${label} ${key} p95: ${row.p95} ms (baseline ${base.p95} ms)`);
    }
  };
  latencyJumps('judge', current.judge, baseline.judge);
  latencyJumps('model-call', current.modelCalls, baseline.modelCalls);
  return flags;
}

const fmt = (value: number | null) => (value === null ? '—' : String(value));

export function renderKpi(report: KpiReport): string {
  const lines = ['## Guardrail KPIs', ''];
  if (report.source) lines.push(`- journal: ${report.source.unique} unique of ${report.source.total} lines (${report.source.duplicates} duplicates dropped)`);
  lines.push(`- replies (committed boundaries): ${report.totals.replies}; loud generations: ${report.totals.generations}`, '');
  lines.push('| group | replies | ' + KPI_RATES.join(' | ') + ' |', '|---|---|' + KPI_RATES.map(() => '---').join('|') + '|');
  const row = (label: string, tally: RatedTally) => lines.push(`| ${label} | ${tally.replies} | ${KPI_RATES.map((rate) => fmt(tally.rates[rate])).join(' | ')} |`);
  row('all', report.totals);
  for (const route of report.routes) row(`route ${route.route}`, route);
  for (const session of report.sessions.filter((entry) => entry.replies)) row(`chat ${session.chatId}`, session);
  lines.push('', 'Rates are per 100 replies.', '', '| judge use | calls | answered | p50 ms | p95 ms | results |', '|---|---|---|---|---|---|');
  for (const [use, entry] of Object.entries(report.judge)) lines.push(`| ${use} | ${entry.calls} | ${entry.answered} | ${fmt(entry.p50)} | ${fmt(entry.p95)} | ${Object.entries(entry.results).map(([key, count]) => `${key} ${count}`).join(', ')} |`);
  lines.push('', '| model-call role/pass | calls | ok | p50 ms | p95 ms | results |', '|---|---|---|---|---|---|');
  for (const [key, entry] of Object.entries(report.modelCalls)) lines.push(`| ${key} | ${entry.calls} | ${entry.answered} | ${fmt(entry.p50)} | ${fmt(entry.p95)} | ${Object.entries(entry.results).map(([name, count]) => `${name} ${count}`).join(', ')} |`);
  if (report.flags) lines.push('', report.flags.length ? '### Jumps vs baseline' : 'No jump vs baseline.', ...report.flags.map((flag) => `- ${flag}`));
  lines.push('');
  return lines.join('\n');
}
