import { playerTurns, type AblationPoint, type ChatRow } from './ablation.mts';

export const ACTS_FORMAT = 'so-ablate-acts/1';
export const MIN_ACTING_POINTS = 24;
export const ACT_FEATURES = ['removalHold', 'summaryPrivacy', 'toldRetires', 'placeBreaks'] as const;
export type ActFeature = typeof ACT_FEATURES[number];

export type ActDecision = 'run' | 'too-rare' | 'needs-model';
export interface FeatureActs { feature: ActFeature; method: 'journal' | 'replay' | 'replay+model' | 'places'; messages: number[]; count: number; candidates: number; decision: ActDecision; note: string }

export interface CorpusRead { at: string; reason: string; window: { from: number; to: number }; accepted: Array<{ q: string; v: unknown; evidence: string }>; raw: string }

export function corpusReads(rows: ReadonlyArray<Record<string, any>>, chatId: string): CorpusRead[] {
  const seen = new Set<string>();
  const reads: CorpusRead[] = [];
  for (const row of rows) {
    const detail = row?.detail;
    if (row?.kind !== 'audit' || row.chatId !== chatId || !detail?.window) continue;
    const key = `${row.at}|${detail.reason}|${detail.window.from}-${detail.window.to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    reads.push({
      at: String(row.at), reason: String(detail.reason ?? ''), window: { from: Number(detail.window.from), to: Number(detail.window.to) },
      accepted: Array.isArray(detail.accepted) ? detail.accepted.map((entry: any) => ({ q: String(entry.q), v: entry.v, evidence: String(entry.evidence ?? '') })) : [],
      raw: typeof detail.rawResponse === 'string' ? detail.rawResponse : '',
    });
  }
  return reads.sort((left, right) => Date.parse(left.at) - Date.parse(right.at));
}

export type Markers = Readonly<Record<ActFeature, (summary: string) => boolean>>;

export function journalActs(rows: ReadonlyArray<Record<string, any>>, chatId: string | null, markers: Markers): Record<ActFeature, number[]> {
  const out = Object.fromEntries(ACT_FEATURES.map((feature) => [feature, new Set<number>()])) as Record<ActFeature, Set<number>>;
  for (const row of rows) {
    if (chatId && row?.chatId && row.chatId !== chatId) continue;
    if (typeof row?.summary !== 'string' || !Number.isInteger(row.messageId) || row.messageId < 0) continue;
    for (const feature of ACT_FEATURES) if (markers[feature](row.summary)) out[feature].add(row.messageId);
  }
  return Object.fromEntries(ACT_FEATURES.map((feature) => [feature, [...out[feature]].sort((a, b) => a - b)])) as Record<ActFeature, number[]>;
}

export interface Reading { delta: { q: string; v: unknown }; evidence: string }
export interface ProtectRow { messageId: number; [key: string]: unknown }
export interface Told { tag: string; subject: string; content: string }

export interface ActsKit {
  initialValues: () => Record<string, unknown>;
  removalsHeld: (values: Readonly<Record<string, unknown>>, readings: Reading[]) => number;
  ledgerSignals: (raw: string) => unknown[];
  flipsHeld: (signals: unknown[], ledger: unknown[], scene: string[]) => number;
  applyLedger: (ledger: unknown[], signals: unknown[], at: { boundary: number; messageId: number }) => unknown[];
  epistemicSignals: (raw: string) => Told[];
  told: (row: ProtectRow, signals: Told[]) => boolean;
  restates: (text: string, rows: ProtectRow[]) => boolean;
}

export interface RemovalAct { messageId: number; removals: number; flips: number }

export function removalHoldActs(reads: readonly CorpusRead[], chat: readonly ChatRow[], kit: ActsKit): RemovalAct[] {
  let values = kit.initialValues();
  let ledger: unknown[] = [];
  const acts: RemovalAct[] = [];
  reads.forEach((read, index) => {
    const removals = kit.removalsHeld(values, read.accepted.map((entry) => ({ delta: { q: entry.q, v: entry.v }, evidence: entry.evidence })));
    values = { ...values, ...Object.fromEntries(read.accepted.map((entry) => [entry.q, entry.v])) };
    const signals = kit.ledgerSignals(read.raw);
    const scene = chat.slice(read.window.from, read.window.to + 1).map((row) => String(row?.mes ?? ''));
    const flips = signals.length ? kit.flipsHeld(signals, ledger, scene) : 0;
    ledger = kit.applyLedger(ledger, signals, { boundary: index, messageId: read.window.to });
    if (removals + flips > 0) acts.push({ messageId: read.window.to, removals, flips });
  });
  return acts;
}

export function toldRetiresActs(reads: readonly CorpusRead[], protect: readonly ProtectRow[], knows: ReadonlyArray<Told & { messageId: number }>, kit: ActsKit): number[] {
  const events = [
    ...reads.map((read) => ({ messageId: read.window.to, signals: kit.epistemicSignals(read.raw).filter((signal) => signal.tag === 'knows') })),
    ...knows.map((row) => ({ messageId: row.messageId, signals: [{ tag: 'knows', subject: row.subject, content: row.content }] })),
  ].filter((event) => event.signals.length).sort((left, right) => left.messageId - right.messageId);
  const open = new Set(protect);
  const acts = new Set<number>();
  for (const event of events) {
    for (const row of [...open]) {
      if (row.messageId >= event.messageId || !kit.told(row, event.signals)) continue;
      open.delete(row);
      acts.add(event.messageId);
    }
  }
  return [...acts].sort((a, b) => a - b);
}

export interface RecordedSummary { messageId: number; kind: string; text: string; range: { from: number; to: number } | null }

export function recordedSummaries(memory: { entries?: any[]; derived?: any[] }): RecordedSummary[] {
  const texts = new Map<string, string>();
  for (const entry of memory.entries ?? []) if (entry?.id && typeof entry.text === 'string') texts.set(entry.id, entry.text);
  for (const record of memory.derived ?? []) for (const entry of record?.removed ?? []) if (entry?.id && typeof entry.text === 'string' && !texts.has(entry.id)) texts.set(entry.id, entry.text);
  return (memory.derived ?? []).filter((record) => record?.kind === 'short_term' || record?.kind === 'scene_summary').flatMap((record) => {
    const text = texts.get(record.outputId);
    return typeof text === 'string' ? [{ messageId: Number(record.messageId), kind: String(record.kind), text, range: record.range ?? null }] : [];
  });
}

export function summaryPrivacyActs(summaries: readonly RecordedSummary[], protect: readonly ProtectRow[], kit: ActsKit): number[] {
  return summaries.filter((summary) => kit.restates(summary.text, protect.filter((row) => row.messageId < summary.messageId))).map((summary) => summary.messageId);
}

export const placeBreakActs = (rows: ReadonlyArray<{ at: number; by?: string }>): number[] =>
  [...new Set(rows.filter((row) => row?.by === 'agree' && Number.isInteger(row.at)).map((row) => row.at))].sort((a, b) => a - b);

export function decide(count: number, candidates: number, modelOwed: boolean): ActDecision {
  if (count >= MIN_ACTING_POINTS) return 'run';
  return modelOwed && candidates >= MIN_ACTING_POINTS ? 'needs-model' : 'too-rare';
}

export function actingPoints(rows: readonly ChatRow[], acts: readonly number[], count: number, lead: number): AblationPoint[] {
  const turns = playerTurns(rows);
  const points = new Map<string, AblationPoint>();
  for (const act of [...new Set(acts)].sort((a, b) => b - a)) {
    if (points.size >= count) break;
    const first = turns.reduce((found, turn, index) => (turn.playerAt <= act ? index : found), -1);
    if (first < 0 || first + lead >= turns.length) continue;
    const window = turns.slice(first, first + lead + 1);
    const id = `p${String(window.at(-1)!.replyAt).padStart(4, '0')}`;
    if (points.has(id)) continue;
    points.set(id, {
      id, start: window[0].playerAt,
      turns: window.map((turn, index) => ({ player: index === 0 ? null : String(rows[turn.playerAt].mes ?? ''), playerAt: turn.playerAt, member: turn.member, replyAt: turn.replyAt })),
    });
  }
  return [...points.values()].sort((left, right) => right.start - left.start);
}

export interface ChatActs { key: string; rows: readonly ChatRow[]; acts: readonly number[] }

export function multiChatPoints(chats: readonly ChatActs[], count: number, lead: number): AblationPoint[] {
  const lists = chats.map((chat) => actingPoints(chat.rows, chat.acts, Number.POSITIVE_INFINITY, lead).map((point) => ({ ...point, id: `${chat.key}-${point.id}`, chat: chat.key })));
  const picked: AblationPoint[] = [];
  for (let round = 0; picked.length < count && lists.some((list) => round < list.length); round += 1) {
    for (const list of lists) if (round < list.length && picked.length < count) picked.push(list[round]);
  }
  const order = new Map(chats.map((chat, index) => [chat.key, index]));
  return picked.sort((left, right) => (order.get(left.chat!) ?? 0) - (order.get(right.chat!) ?? 0) || right.start - left.start);
}

export function summedActs(features: readonly string[], reports: ReadonlyArray<{ features: Partial<Record<string, { count: number }>> }>) {
  const counts = Object.fromEntries(features.map((id) => [id, reports.reduce((sum, report) => sum + (report.features[id]?.count ?? 0), 0)]));
  const counted = Object.fromEntries(features.map((id) => [id, reports.some((report) => report.features[id])]));
  return { counts, short: features.filter((id) => !counted[id] || counts[id] < MIN_ACTING_POINTS) };
}
