import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type DriftAnswer = { type: 'noul'; noul: number } | { type: 'choice'; choice: string } | { type: 'score'; score: number };
export type DriftQuestion = { type: 'noul' | 'choice' | 'score'; instructions: string; criteria?: unknown };

export interface DriftItem {
  key: string;
  chatId: string | null;
  storyId: string | null;
  at: string;
  boundary: number;
  messageId: number;
  use: string;
  families?: string[];
  provider?: string;
  model: string;
  latencyMs: number;
  request: { state: Record<string, unknown>; questions: Record<string, DriftQuestion> };
  answers: Record<string, DriftAnswer>;
  origin?: string;
}

export type Reference = string | boolean | number;

export const USE_FIXTURE: Record<string, string> = {
  scene: 'scene', lore: 'lore', director: 'director', memoryVerify: 'memory-verify', memoryPairs: 'memory-pairs', curatorFilter: 'curator-filter',
  typed: 'typed', stall: 'stall', critic: 'critic', warden: 'continuity', wardenLore: 'warden-lore',
};

export interface UseFloor { fixture: string; floor: number; calibrated: number | null; model: string | null }

const isRecord = (value: unknown): value is Record<string, any> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export function loadFloors(goldenDir: string): Record<string, UseFloor> {
  const floors: Record<string, UseFloor> = {};
  for (const [use, fixture] of Object.entries(USE_FIXTURE)) {
    const path = join(goldenDir, `${fixture}.calibration.json`);
    if (!existsSync(path)) continue;
    const summary = JSON.parse(readFileSync(path, 'utf-8')).summary ?? {};
    if (typeof summary.min !== 'number') continue;
    floors[use] = { fixture, floor: summary.min, calibrated: typeof summary.rate === 'number' ? summary.rate : null, model: summary.model ?? null };
  }
  return floors;
}

export const requestKey = (request: { state: unknown; questions: unknown }): string => JSON.stringify({ state: request.state, questions: request.questions });

export interface GoldenCall { fixture: string; state: Record<string, unknown>; questions: Record<string, DriftQuestion>; answers: Record<string, DriftAnswer> }

export function loadGoldenCalls(goldenDir: string): GoldenCall[] {
  const calls: GoldenCall[] = [];
  for (const file of readdirSync(goldenDir).filter((name) => name.endsWith('.json')).sort()) {
    let parsed: unknown;
    try { parsed = JSON.parse(readFileSync(join(goldenDir, file), 'utf-8')); } catch { continue; }
    if (!isRecord(parsed) || !Array.isArray(parsed.calls)) continue;
    for (const call of parsed.calls) {
      if (isRecord(call) && isRecord(call.state) && isRecord(call.questions) && isRecord(call.answers)) {
        calls.push({ fixture: file.replace(/\.json$/, ''), state: call.state, questions: call.questions as GoldenCall['questions'], answers: call.answers as GoldenCall['answers'] });
      }
    }
  }
  return calls;
}

export const goldenIndex = (calls: GoldenCall[]): Map<string, GoldenCall> => new Map(calls.map((call) => [requestKey(call), call]));

export function goldenItems(calls: GoldenCall[], fixture: string, use: string, limit: number, seed = 'w-h'): DriftItem[] {
  const pool = calls.filter((call) => call.fixture === fixture);
  const ranked = pool.map((call, index) => ({ call, index, rank: hashText(`${seed}|${String(index)}`) })).sort((left, right) => left.rank - right.rank).slice(0, limit);
  return ranked.map(({ call, index }) => ({
    key: `golden|${fixture}|${String(index)}`, chatId: null, storyId: null, at: '', boundary: 0, messageId: index, use, model: 'golden', latencyMs: 0,
    request: { state: call.state, questions: call.questions }, answers: call.answers, origin: `golden:${fixture}`,
  }));
}

export function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

const isSample = (value: unknown): boolean => isRecord(value) && typeof value.key === 'string' && typeof value.use === 'string'
  && isRecord(value.request) && isRecord(value.request.state) && isRecord(value.request.questions) && isRecord(value.answers);

function blobItems(blob: unknown, chatId: string | null): DriftItem[] {
  if (!isRecord(blob) || !isRecord(blob.stories)) return [];
  return Object.entries(blob.stories).flatMap(([storyId, record]) => {
    const samples = isRecord(record) && isRecord(record.extras) && isRecord(record.extras.judge) && isRecord(record.extras.judge.drift) ? record.extras.judge.drift.samples : [];
    return (Array.isArray(samples) ? samples : []).filter(isSample).map((sample) => ({ ...sample, chatId: chatId ?? (typeof blob.chatId === 'string' ? blob.chatId : null), storyId }));
  });
}

export interface DriftSource { kind: 'chat' | 'blob' | 'queue' | 'journal' | 'unknown'; items: DriftItem[]; tooLarge: number; journal?: JournalJudgeCounts }

export interface JournalJudgeCounts { rows: number; withAnswers: number; withRequest: number; byUse: Record<string, number> }

const tooLargeOf = (blob: unknown): number => (isRecord(blob) && isRecord(blob.stories)
  ? Object.values(blob.stories).reduce((sum: number, record) => sum + (isRecord(record) && isRecord(record.extras?.judge?.drift) ? Number(record.extras.judge.drift.tooLarge) || 0 : 0), 0)
  : 0);

const findBlob = (value: unknown): unknown => {
  if (!isRecord(value)) return null;
  if (isRecord(value.stories) && 'chatId' in value) return value;
  if (isRecord(value.chat_metadata)) return value.chat_metadata.story_orchestrator ?? null;
  if (isRecord(value.chatMetadata)) return value.chatMetadata.story_orchestrator ?? null;
  if (isRecord(value.story_orchestrator)) return value.story_orchestrator;
  if (isRecord(value.blob)) return value.blob;
  return null;
};

export function readDriftSource(text: string): DriftSource {
  const trimmed = text.trim();
  if (!trimmed) return { kind: 'unknown', items: [], tooLarge: 0 };
  try {
    const blob = findBlob(JSON.parse(trimmed));
    if (blob) return { kind: 'blob', items: blobItems(blob, null), tooLarge: tooLargeOf(blob) };
  } catch {}
  const rows = trimmed.split(/\r?\n/).map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(isRecord);
  const header = rows[0] ? findBlob(rows[0]) : null;
  if (header) return { kind: 'chat', items: blobItems(header, null), tooLarge: tooLargeOf(header) };
  if (rows.length && rows.every(isSample)) return { kind: 'queue', items: rows as DriftItem[], tooLarge: 0 };
  const judge = rows.filter((row) => row.kind === 'judge' && isRecord(row.detail));
  if (judge.length) {
    const byUse: Record<string, number> = {};
    let withAnswers = 0;
    let withRequest = 0;
    for (const row of judge) {
      byUse[row.detail.use] = (byUse[row.detail.use] ?? 0) + 1;
      if (row.detail.p) withAnswers += 1;
      if (isRecord(row.detail.request) || isRecord(row.detail.state)) withRequest += 1;
    }
    return { kind: 'journal', items: [], tooLarge: 0, journal: { rows: judge.length, withAnswers, withRequest, byUse } };
  }
  return { kind: 'unknown', items: [], tooLarge: 0 };
}

const LEVEL = /^-?\d+$/;

export function readReference(question: DriftQuestion, value: unknown): Reference | null {
  if (question.type === 'noul') {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string' && /^(true|yes)$/i.test(value.trim())) return true;
    if (typeof value === 'string' && /^(false|no)$/i.test(value.trim())) return false;
    return null;
  }
  if (question.type === 'score') {
    const level = typeof value === 'number' ? value : typeof value === 'string' && LEVEL.test(value.trim()) ? Number(value.trim()) : NaN;
    const levels = Array.isArray(question.criteria) ? question.criteria.length : 0;
    return Number.isInteger(level) && level >= 0 && level < levels ? level : null;
  }
  const keys = isRecord(question.criteria) ? Object.keys(question.criteria) : [];
  return typeof value === 'string' && keys.includes(value) ? value : null;
}

export function answerAgrees(answer: DriftAnswer | undefined, reference: Reference | null, question?: DriftQuestion): boolean | null {
  if (!answer || reference === null) return null;
  if (answer.type === 'noul' && typeof reference === 'boolean') return (answer.noul >= 0.5) === reference;
  if (answer.type === 'choice' && typeof reference === 'string') return answer.choice === reference;
  if (answer.type === 'score' && typeof reference === 'number') return Math.abs(answer.score - reference) < 1;
  if (answer.type === 'noul' && question?.type === 'noul' && typeof reference === 'number') return (answer.noul >= 0.5) === (reference >= 0.5);
  return null;
}

export const goldenReference = (answer: DriftAnswer): Reference => (answer.type === 'noul' ? answer.noul >= 0.5 : answer.type === 'choice' ? answer.choice : Math.round(answer.score));

export interface ItemVerdict { key: string; use: string; source: 'golden' | 'sol' | 'none'; agreed: number; total: number; unreadable: number; latencyMs: number; error?: string; questions?: Record<string, boolean | null> }

export function compareItem(item: DriftItem, references: Record<string, Reference | null> | null, source: ItemVerdict['source']): ItemVerdict {
  const base = { key: item.key, use: item.use, source, latencyMs: item.latencyMs };
  if (!references) return { ...base, agreed: 0, total: 0, unreadable: 0 };
  const questions: Record<string, boolean | null> = {};
  for (const [id, question] of Object.entries(item.request.questions)) questions[id] = answerAgrees(item.answers[id], references[id] ?? null, question);
  const verdicts = Object.values(questions);
  return { ...base, agreed: verdicts.filter((value) => value === true).length, total: verdicts.filter((value) => value !== null).length, unreadable: verdicts.filter((value) => value === null).length, questions };
}

export function goldenReferences(item: DriftItem, index: Map<string, GoldenCall>): Record<string, Reference | null> | null {
  const match = index.get(requestKey(item.request));
  if (!match) return null;
  return Object.fromEntries(Object.entries(item.request.questions).map(([id]) => [id, match.answers[id] ? goldenReference(match.answers[id]) : null]));
}

export const MIN_QUESTIONS_FOR_VERDICT = 10;

export interface UseReport {
  use: string; items: number; questions: number; agreed: number; unreadable: number; errors: number; agreement: number | null;
  floor: number | null; calibrated: number | null; fixture: string | null; sources: Record<string, number>; latencyP50Ms: number | null;
  verdict: 'ok' | 'below-floor' | 'too-few' | 'no-floor' | 'no-reference';
}

const p50 = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor((sorted.length - 1) / 2)];
};

export function reportByUse(verdicts: ItemVerdict[], floors: Record<string, UseFloor>, minQuestions = MIN_QUESTIONS_FOR_VERDICT): UseReport[] {
  const uses = [...new Set(verdicts.map((verdict) => verdict.use))].sort();
  return uses.map((use) => {
    const rows = verdicts.filter((verdict) => verdict.use === use);
    const questions = rows.reduce((sum, row) => sum + row.total, 0);
    const agreed = rows.reduce((sum, row) => sum + row.agreed, 0);
    const floor = floors[use] ?? null;
    const agreement = questions ? Math.round((agreed / questions) * 10_000) / 10_000 : null;
    const sources: Record<string, number> = {};
    for (const row of rows) sources[row.source] = (sources[row.source] ?? 0) + 1;
    const verdict: UseReport['verdict'] = agreement === null ? 'no-reference' : !floor ? 'no-floor' : questions < minQuestions ? 'too-few' : agreement < floor.floor ? 'below-floor' : 'ok';
    return {
      use, items: rows.length, questions, agreed, unreadable: rows.reduce((sum, row) => sum + row.unreadable, 0), errors: rows.filter((row) => row.error).length, agreement,
      floor: floor?.floor ?? null, calibrated: floor?.calibrated ?? null, fixture: floor?.fixture ?? null, sources,
      latencyP50Ms: p50(rows.filter((row) => row.source !== 'none' && row.latencyMs > 0).map((row) => row.latencyMs)), verdict,
    };
  });
}

export const RATER_SYSTEM = 'You are a careful reference rater. You read a JSON state and answer the questions about it. You answer with exactly one JSON object.';

export function raterPrompt(item: DriftItem): string {
  const questions = Object.entries(item.request.questions).map(([id, question]) => ({ id, type: question.type, instructions: question.instructions, criteria: question.criteria }));
  return [
    'Do not spawn sub-agents; answer directly, without tools.',
    'Read `state` and answer every question in `questions` exactly as its instructions say, using only what `state` shows.',
    'Answer format: one JSON object whose keys are the question ids.',
    '- a "noul" question: true or false (true = the instructions\' statement holds; when `criteria` is given, its "true" text describes true).',
    '- a "choice" question: the exact key of the one criterion that fits best.',
    '- a "score" question: the 0-based index of the level in `criteria` that fits best.',
    'Return the JSON object only.',
    '',
    'state:',
    JSON.stringify(item.request.state, null, 1),
    '',
    'questions:',
    JSON.stringify(questions, null, 1),
  ].join('\n');
}

export function solReferences(item: DriftItem, reply: Record<string, unknown> | null): Record<string, Reference | null> | null {
  if (!reply) return null;
  return Object.fromEntries(Object.entries(item.request.questions).map(([id, question]) => [id, readReference(question, reply[id])]));
}

export function formatReport(reports: UseReport[]): string[] {
  const lines = reports.map((row) => {
    const rate = row.agreement === null ? '-' : row.agreement.toFixed(3);
    const floor = row.floor === null ? 'no floor' : `floor ${row.floor.toFixed(2)}${row.calibrated === null ? '' : ` (calibrated ${row.calibrated.toFixed(3)})`}`;
    return `${row.use.padEnd(14)} items ${String(row.items).padStart(3)}  questions ${String(row.questions).padStart(4)}  agreement ${rate}  ${floor}  ${row.verdict}`;
  });
  const below = reports.filter((row) => row.verdict === 'below-floor').map((row) => row.use);
  lines.push(below.length ? `BELOW FLOOR (for the owner; routing is not changed): ${below.join(', ')}` : 'No use below its floor.');
  return lines;
}
