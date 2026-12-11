export interface PayloadRow {
  epoch?: string;
  index?: number;
  requestIndex?: number;
  kind?: string;
  body?: string;
  parsedBody?: Record<string, unknown>;
  draftMemberName?: string | null;
  url?: string;
  capturedAt: string;
  text?: string;
}

export interface ModelCallRow { at: string; role: string; pass: string; route: string; result: string; ms: number }
export interface JudgeCallRow { at: string; use: string; latencyMs: number; fallback?: string | null }
export interface JournalRow { at: string; kind: string; summary?: string }
export interface ChatSwipe { send_date?: string; gen_started?: string; gen_finished?: string; extra?: { time_to_first_token?: number } }
export interface ChatMessage { name?: string; isUser?: boolean; isSystem?: boolean; sendDate?: string; swipeInfo?: ChatSwipe[] | null }

export interface SessionInput {
  payloads: PayloadRow[];
  modelCalls: ModelCallRow[];
  judgeCalls: JudgeCallRow[];
  journal: JournalRow[];
  chat: ChatMessage[];
  turns?: { kind?: string; timing?: { actMs?: number; settleMs?: number } }[];
}

interface Timed { t0: number; t1: number }
interface PairedCall extends Timed {
  stream: boolean;
  member: string | null;
  promptN: number | null;
  cacheN: number | null;
  gpuMs: number | null;
  predN: number | null;
  pass?: string;
}
interface Generation { name: string; started: number; finished: number | null; ttftMs: number | null; request: number | null }

const ms = (iso: string | undefined): number => (iso ? Date.parse(iso) : Number.NaN);
const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const round = (value: number | null, digits = 2): number | null => (value === null || !Number.isFinite(value) ? null : Number(value.toFixed(digits)));
const overlap = (a: Timed, from: number, to: number): number => Math.max(0, Math.min(a.t1, to) - Math.max(a.t0, from));

const timingsOf = (text: string | undefined) => {
  try {
    const timings = (JSON.parse(text ?? '') as { timings?: Record<string, number> }).timings;
    if (!timings) return null;
    return { promptN: timings.prompt_n ?? null, cacheN: timings.cache_n ?? null, gpuMs: (timings.prompt_ms ?? 0) + (timings.predicted_ms ?? 0), predN: timings.predicted_n ?? null };
  } catch {
    return null;
  }
};

export function pairPayloads(rows: PayloadRow[]): PairedCall[] {
  const responses = new Map<string, PayloadRow>();
  for (const row of rows) if (row.kind === 'response') responses.set(`${row.epoch}|${row.requestIndex}`, row);
  const calls: PairedCall[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.body === undefined || row.kind || !String(row.url ?? '/generate').endsWith('/generate')) continue;
    const key = `${row.epoch}|${row.index}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const response = responses.get(`${row.epoch}|${row.index}`);
    const t0 = ms(row.capturedAt);
    const timings = response ? timingsOf(response.text) : null;
    calls.push({
      t0, t1: response ? ms(response.capturedAt) : t0, stream: Boolean(row.parsedBody?.stream), member: row.draftMemberName ?? null,
      promptN: timings?.promptN ?? null, cacheN: timings?.cacheN ?? null, gpuMs: timings?.gpuMs ?? null, predN: timings?.predN ?? null,
    });
  }
  return calls.sort((left, right) => left.t0 - right.t0);
}

export const MATCH_TOLERANCE_S = 1.5;

export function labelCalls(calls: PairedCall[], modelCalls: ModelCallRow[]): PairedCall[] {
  const used = new Set<number>();
  return calls.map((call) => {
    if (call.stream) return { ...call, pass: 'reply' };
    let best: { score: number; index: number } | null = null;
    modelCalls.forEach((row, index) => {
      if (used.has(index)) return;
      const score = Math.abs(ms(row.at) - call.t0) / 1000 + Math.abs(row.ms / 1000 - (call.t1 - call.t0) / 1000);
      if (!best || score < best.score) best = { score, index };
    });
    const found = best as { score: number; index: number } | null;
    if (!found || found.score >= MATCH_TOLERANCE_S) return { ...call, pass: 'unmatched' };
    used.add(found.index);
    return { ...call, pass: modelCalls[found.index].pass };
  });
}

export function generations(chat: ChatMessage[], calls: PairedCall[]): Generation[] {
  const replies = calls.filter((call) => call.stream);
  const out: Generation[] = [];
  for (const message of chat) {
    if (message.isUser || message.isSystem) continue;
    for (const swipe of message.swipeInfo ?? []) {
      const started = ms(swipe.gen_started);
      if (!Number.isFinite(started)) continue;
      const finished = ms(swipe.gen_finished);
      const request = replies.find((call) => call.t0 >= started && (!Number.isFinite(finished) || call.t0 <= finished) && (!call.member || call.member === message.name));
      out.push({ name: message.name ?? '', started, finished: Number.isFinite(finished) ? finished : null, ttftMs: swipe.extra?.time_to_first_token ?? null, request: request ? request.t0 : null });
    }
  }
  return out.sort((left, right) => left.started - right.started);
}

export interface Window { from: number; to: number }

export function coverage(input: SessionInput): Window {
  const spans: Window[] = [];
  const span = (times: number[]) => { const finite = times.filter(Number.isFinite); if (finite.length) spans.push({ from: Math.min(...finite), to: Math.max(...finite) }); };
  span(input.modelCalls.map((row) => ms(row.at)));
  span(input.judgeCalls.map((row) => ms(row.at)));
  return { from: Math.max(...spans.map((s) => s.from)), to: Math.min(...spans.map((s) => s.to)) };
}

export const VALUE_RULES: { feature: string; signal: string; pattern: RegExp; count?: 1 | 2 }[] = [
  { feature: 'inner', signal: 'beatUsed', pattern: /^Inner beat used for / },
  { feature: 'inner', signal: 'beatUnused', pattern: /^Inner beat unused/ },
  { feature: 'inner', signal: 'beatUnusable', pattern: /^Inner beat unusable/ },
  { feature: 'inner', signal: 'beatDropped', pattern: /^Inner beat dropped/ },
  { feature: 'inner', signal: 'beatLate', pattern: /^Inner beat late for / },
  { feature: 'inner', signal: 'beatStale', pattern: /^Inner beat stale for / },
  { feature: 'read', signal: 'accepted', pattern: /^read .* (\d+) accepted, \d+ rejected/, count: 1 },
  { feature: 'read', signal: 'rejected', pattern: /^read .* \d+ accepted, (\d+) rejected/, count: 1 },
  { feature: 'read', signal: 'readsWithAccepted', pattern: /^read .* [1-9]\d* accepted/ },
  { feature: 'read', signal: 'readsEmpty', pattern: /^read .* 0 accepted/ },
  { feature: 'curator', signal: 'proposedOps', pattern: /^World Info curator proposed (\d+) change/, count: 1 },
  { feature: 'curator', signal: 'passesWithOps', pattern: /^World Info curator proposed [1-9]/ },
  { feature: 'loreCreate', signal: 'proposedEntries', pattern: /^Lore creation proposed (\d+) new/, count: 1 },
  { feature: 'warden', signal: 'flags', pattern: /^Warden flagged / },
  { feature: 'loreSelect', signal: 'forcedLost', pattern: /^lore-force-lost: (\d+) of \d+/, count: 1 },
  { feature: 'loreSelect', signal: 'forced', pattern: /^lore-force-lost: \d+ of (\d+)/, count: 1 },
  { feature: 'living', signal: 'wroteWay', pattern: /^living director wrote another way forward/ },
  { feature: 'living', signal: 'changesApplied', pattern: /^the story grew: (\d+) director change/, count: 1 },
  { feature: 'meanwhile', signal: 'landed', pattern: /^(\d+) meanwhile event\(s\) landed/, count: 1 },
  { feature: 'meanwhile', signal: 'refused', pattern: /^(\d+) meanwhile line\(s\) refused/, count: 1 },
  { feature: 'thoughtCarry', signal: 'none', pattern: /^No thought to carry for / },
  { feature: 'stall', signal: 'checked', pattern: /^stall re-check (resolved|done)/ },
  { feature: 'stall', signal: 'read', pattern: /^stall re-check done: [1-9]/ },
  { feature: 'stall', signal: 'queued', pattern: /^stall re-check queued/ },
];

export function valueCounts(journal: JournalRow[], window: Window): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const row of journal) {
    const at = ms(row.at);
    if (!(at >= window.from && at <= window.to) || !row.summary) continue;
    for (const rule of VALUE_RULES) {
      const match = rule.pattern.exec(row.summary);
      if (!match) continue;
      out[rule.feature] ??= {};
      out[rule.feature][rule.signal] = (out[rule.feature][rule.signal] ?? 0) + (rule.count ? Number(match[rule.count]) : 1);
    }
    const talk = row.kind === 'talk' ? /speaks \((\w+)\)/.exec(row.summary) : null;
    if (talk) {
      out.talk ??= {};
      out.talk[talk[1]] = (out.talk[talk[1]] ?? 0) + 1;
      if (/^silence speaks/.test(row.summary)) out.talk.silence = (out.talk.silence ?? 0) + 1;
    }
  }
  return out;
}

export interface PassReport {
  calls: number;
  perTurn: number | null;
  results: Record<string, number>;
  wallSPerTurn: number | null;
  wallMedianS: number | null;
  gpuSPerTurn: number | null;
  inTokMedian: number | null;
  cachedShare: number | null;
  outTokMedian: number | null;
  preReplySPerTurn: number | null;
  preReplyCalls: number;
  deadSPerTurn: number | null;
  deadCalls: number;
  atReplyStartCalls: number;
  atReplyStartSPerTurn: number | null;
  remote: boolean;
}

export interface JudgeReport { calls: number; perTurn: number | null; answeredShare: number | null; fallbacks: Record<string, number>; latencyMedianMs: number | null; preReplySPerTurn: number | null; deadSPerTurn: number | null }

export interface SessionReport {
  window: { from: string; to: string; minutes: number };
  turns: number;
  replies: { generations: number; generationsWithRequest: number; preRequestMedianS: number | null; preRequestMeanS: number | null; ttftMedianS: number | null; decodeMedianS: number | null; turnToFirstRequestMedianS: number | null; deadSPerTurn: number | null; settleMedianS: number | null };
  passes: Record<string, PassReport>;
  judge: Record<string, JudgeReport>;
  matched: { sideRequests: number; labelled: number };
  value: Record<string, Record<string, number>>;
}

export function measureSession(input: SessionInput, window: Window = coverage(input)): SessionReport {
  const inWindow = (time: number) => time >= window.from && time <= window.to;
  const calls = labelCalls(pairPayloads(input.payloads), input.modelCalls).filter((call) => inWindow(call.t0));
  const gens = generations(input.chat, calls).filter((gen) => inWindow(gen.started));
  const userSends = input.chat.filter((message) => message.isUser && inWindow(ms(message.sendDate))).map((message) => ms(message.sendDate));
  const turns = userSends.length;
  const perTurn = (value: number) => (turns ? value / turns : null);
  const preWindows = gens.filter((gen) => gen.request !== null).map((gen) => ({ from: gen.started, to: gen.request as number }));
  const deadWindows = gens.filter((gen) => gen.request !== null).map((gen) => {
    const request = gen.request as number;
    const marks = [...userSends.filter((send) => send <= request), ...gens.flatMap((other) => (other.finished !== null && other.finished <= request ? [other.finished] : []))];
    return { from: marks.length ? Math.max(...marks) : gen.started, to: request };
  });
  const firstRequestAfterSend = userSends.map((send) => gens.find((gen) => gen.started >= send && gen.request !== null)).filter(Boolean).map((gen, index) => ((gen as Generation).request as number) - userSends[index]);
  const passes: Record<string, PassReport> = {};
  const rows = input.modelCalls.map((row) => ({ ...row, t0: ms(row.at), t1: ms(row.at) + row.ms })).filter((row) => inWindow(row.t0));
  const byPass = new Map<string, typeof rows>();
  for (const row of rows) byPass.set(row.pass, [...(byPass.get(row.pass) ?? []), row]);
  for (const [pass, list] of byPass) {
    const paired = calls.filter((call) => call.pass === pass);
    const timed = paired.filter((call) => call.gpuMs !== null);
    const inTok = timed.map((call) => (call.promptN ?? 0) + (call.cacheN ?? 0));
    const cached = timed.reduce((sum, call) => sum + (call.cacheN ?? 0), 0);
    const gpuPerCall = timed.length ? timed.reduce((sum, call) => sum + (call.gpuMs ?? 0), 0) / timed.length : null;
    const results: Record<string, number> = {};
    for (const row of list) results[row.result] = (results[row.result] ?? 0) + 1;
    let pre = 0; let preCalls = 0; let atStart = 0; let atStartCalls = 0; let dead = 0; let deadCalls = 0;
    for (const row of list) {
      const hit = preWindows.reduce((sum, win) => sum + overlap(row, win.from, win.to), 0);
      if (hit > 0) { pre += hit; preCalls += 1; }
      const idle = deadWindows.reduce((sum, win) => sum + overlap(row, win.from, win.to), 0);
      if (idle > 0) { dead += idle; deadCalls += 1; }
      for (const gen of gens) if (gen.request !== null && row.t0 < gen.request && row.t1 > gen.request) { atStart += row.t1 - gen.request; atStartCalls += 1; }
    }
    passes[pass] = {
      calls: list.length,
      perTurn: round(perTurn(list.length)),
      results,
      wallSPerTurn: round(perTurn(list.reduce((sum, row) => sum + row.ms, 0) / 1000)),
      wallMedianS: round((median(list.map((row) => row.ms)) ?? Number.NaN) / 1000),
      gpuSPerTurn: gpuPerCall === null ? null : round(perTurn((gpuPerCall * list.length) / 1000)),
      inTokMedian: median(inTok),
      cachedShare: inTok.length ? round(cached / Math.max(1, inTok.reduce((sum, value) => sum + value, 0)), 3) : null,
      outTokMedian: median(timed.map((call) => call.predN ?? 0)),
      preReplySPerTurn: round(perTurn(pre / 1000)),
      preReplyCalls: preCalls,
      deadSPerTurn: round(perTurn(dead / 1000)),
      deadCalls,
      atReplyStartCalls: atStartCalls,
      atReplyStartSPerTurn: round(perTurn(atStart / 1000)),
      remote: list.every((row) => row.route.startsWith('harness:')),
    };
  }
  const judge: Record<string, JudgeReport> = {};
  const judgeRows = input.judgeCalls.map((row) => ({ ...row, t1: ms(row.at), t0: ms(row.at) - (row.latencyMs ?? 0) })).filter((row) => inWindow(row.t1));
  const byUse = new Map<string, typeof judgeRows>();
  for (const row of judgeRows) byUse.set(row.use, [...(byUse.get(row.use) ?? []), row]);
  for (const [use, list] of byUse) {
    const fallbacks: Record<string, number> = {};
    for (const row of list) if (row.fallback) fallbacks[row.fallback] = (fallbacks[row.fallback] ?? 0) + 1;
    const pre = list.reduce((sum, row) => sum + preWindows.reduce((inner, win) => inner + overlap(row, win.from, win.to), 0), 0);
    const dead = list.reduce((sum, row) => sum + deadWindows.reduce((inner, win) => inner + overlap(row, win.from, win.to), 0), 0);
    judge[use] = {
      calls: list.length, perTurn: round(perTurn(list.length)), answeredShare: round(list.filter((row) => !row.fallback).length / list.length, 3), fallbacks,
      latencyMedianMs: median(list.map((row) => row.latencyMs ?? 0)), preReplySPerTurn: round(perTurn(pre / 1000)),
      deadSPerTurn: round(perTurn(dead / 1000)),
    };
  }
  const preRequest = preWindows.map((win) => (win.to - win.from) / 1000);
  const deadTotal = deadWindows.reduce((sum, win) => sum + (win.to - win.from), 0) / 1000;
  const settle = (input.turns ?? []).filter((turn) => turn.kind === 'turn' && typeof turn.timing?.settleMs === 'number').map((turn) => (turn.timing?.settleMs ?? 0) / 1000);
  return {
    window: { from: new Date(window.from).toISOString(), to: new Date(window.to).toISOString(), minutes: round((window.to - window.from) / 60000, 1) ?? 0 },
    turns,
    replies: {
      generations: gens.length,
      generationsWithRequest: preWindows.length,
      preRequestMedianS: round(median(preRequest)),
      preRequestMeanS: round(preRequest.length ? preRequest.reduce((sum, value) => sum + value, 0) / preRequest.length : null),
      ttftMedianS: round((median(gens.flatMap((gen) => (gen.ttftMs === null ? [] : [gen.ttftMs]))) ?? Number.NaN) / 1000),
      decodeMedianS: round((median(gens.flatMap((gen) => (gen.finished !== null && gen.request !== null ? [gen.finished - gen.request - (gen.ttftMs ?? 0)] : []))) ?? Number.NaN) / 1000),
      turnToFirstRequestMedianS: round((median(firstRequestAfterSend) ?? Number.NaN) / 1000),
      deadSPerTurn: round(perTurn(deadTotal)),
      settleMedianS: round(median(settle)),
    },
    passes,
    judge,
    matched: { sideRequests: calls.filter((call) => !call.stream).length, labelled: calls.filter((call) => !call.stream && call.pass !== 'unmatched').length },
    value: valueCounts(input.journal, window),
  };
}

type Rec = Record<string, unknown>;
const list = (value: unknown): Rec[] => (Array.isArray(value) ? value.filter((row): row is Rec => typeof row === 'object' && row !== null) : []);
const tally = (rows: Rec[], key: (row: Rec) => unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const row of rows) { const label = String(key(row) ?? 'none'); out[label] = (out[label] ?? 0) + 1; }
  return out;
};

export function extrasValue(extras: Rec): Record<string, Record<string, number>> {
  const stagecraft = (extras.stagecraft ?? {}) as Rec;
  const proposals = list(stagecraft.proposals);
  const living = (extras.living ?? {}) as Rec;
  const memory = (extras.memory ?? {}) as Rec;
  const expansion = (extras.expansion ?? {}) as Rec;
  return {
    curatorOps: tally(proposals.flatMap((proposal) => list(proposal.ops)), (op) => op.status),
    curatorMode: tally(proposals, (proposal) => proposal.mode),
    loreCreated: { created: list(stagecraft.created).length },
    livingProposals: { ...tally(list(living.proposals), (proposal) => proposal.status), passes: Number(living.passes ?? 0), ops: list(living.ops).length },
    meanwhile: tally(list(((extras.agendaProposals ?? {}) as Rec).proposals), (proposal) => proposal.status),
    innerBeats: tally(list(memory.innerBeats), (beat) => (beat.used ? 'used' : 'unused')),
    polish: tally(list(extras.polish), (row) => (typeof row.verdict === 'string' ? row.verdict : 'other')),
    expansion: tally(Object.values((expansion.entries ?? {}) as Record<string, Rec>), (entry) => entry.status),
    talkDecisions: tally(list(((extras.talk ?? {}) as Rec).decisions), (row) => row.source),
  };
}
