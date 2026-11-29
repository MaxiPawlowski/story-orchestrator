export const FLAG_CASE_SCHEMA = 'so-flag-case/1';
export const FLAG_DIR = ['test', 'sessions', 'flags'] as const;
export const WINDOW_BEFORE = 30;

type Row = Record<string, any>;

const isRecord = (value: unknown): value is Row => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export const blobOf = (value: unknown): Row | null => {
  if (!isRecord(value)) return null;
  if (isRecord(value.stories) && 'chatId' in value) return value;
  if (isRecord(value.chat_metadata)) return isRecord(value.chat_metadata.story_orchestrator) ? value.chat_metadata.story_orchestrator : null;
  if (isRecord(value.chatMetadata)) return isRecord(value.chatMetadata.story_orchestrator) ? value.chatMetadata.story_orchestrator : null;
  if (isRecord(value.story_orchestrator)) return value.story_orchestrator;
  return null;
};

export interface ChatSource {
  chatId: string | null;
  blob: Row | null;
  rows: Row[];
}

export function readChatText(text: string): ChatSource {
  const trimmed = text.trim();
  if (!trimmed) return { chatId: null, blob: null, rows: [] };
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      const blob = blobOf(parsed[0]);
      return { chatId: blob?.chatId ?? null, blob, rows: blob ? parsed.slice(1) : parsed };
    }
    const blob = blobOf(parsed);
    const rows = Array.isArray(parsed.chat) ? parsed.chat : [];
    return { chatId: blob?.chatId ?? parsed.chatId ?? null, blob, rows };
  } catch {}
  const lines = trimmed.split(/\r?\n/).map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(isRecord);
  const blob = lines[0] ? blobOf(lines[0]) : null;
  return { chatId: blob?.chatId ?? null, blob, rows: blob ? lines.slice(1) : lines };
}

export function ledgerOf(blob: Row | null): Row | null {
  if (!blob || !isRecord(blob.stories)) return null;
  const selected = typeof blob.selectedStoryId === 'string' ? blob.stories[blob.selectedStoryId] : null;
  if (isRecord(selected?.extras?.feedback)) return selected.extras.feedback;
  const withFeedback = Object.values(blob.stories).filter((story) => isRecord(story?.extras?.feedback));
  return withFeedback.length ? (withFeedback.at(-1) as Row).extras.feedback : null;
}

export const turnMessageId = (turnId: string | null | undefined): number | null => {
  if (!turnId) return null;
  const last = turnId.lastIndexOf(':');
  const middle = last > 0 ? turnId.lastIndexOf(':', last - 1) : -1;
  if (middle <= 0) return null;
  const id = Number(turnId.slice(middle + 1, last));
  return Number.isInteger(id) && id >= 0 ? id : null;
};

export function pickCase(ledger: Row | null, turnId?: string | null): Row | null {
  const cases = Array.isArray(ledger?.cases) ? ledger.cases as Row[] : [];
  const matching = turnId ? cases.filter((entry) => entry.turnId === turnId) : cases;
  return matching.at(-1) ?? null;
}

export const isPlayerRow = (row: Row | undefined): boolean => row?.is_user === true && row?.is_system !== true;

export function nextPlayerAfter(rows: readonly Row[], messageId: number): number {
  for (let id = messageId + 1; id < rows.length; id += 1) if (isPlayerRow(rows[id])) return id;
  return rows.length;
}

export function chatWindow(rows: readonly Row[], from: number, to: number) {
  return rows.slice(Math.max(0, from), Math.min(rows.length, to + 1)).map((row, offset) => ({
    id: Math.max(0, from) + offset,
    name: typeof row.name === 'string' ? row.name : null,
    isUser: row.is_user === true,
    isSystem: row.is_system === true,
    mes: typeof row.mes === 'string' ? row.mes : '',
    swipes: Array.isArray(row.swipes) ? row.swipes.length : 0,
    swipeId: typeof row.swipe_id === 'number' ? row.swipe_id : null,
  }));
}

export function playerLines(rows: readonly Row[], upTo: number, limit: number | null = null): Array<{ id: number; text: string }> {
  const lines = rows.slice(0, upTo + 1).map((row, id) => ({ row, id })).filter(({ row }) => isPlayerRow(row) && typeof row.mes === 'string' && row.mes.trim())
    .map(({ row, id }) => ({ id, text: String(row.mes) }));
  return limit === null ? lines : lines.slice(-limit);
}

export function turnPayloads(entries: readonly Row[], chatId: string, from: number, to: number): Row[] {
  return entries.filter((entry) => entry.chatId === chatId && typeof entry.lastMessageId === 'number' && entry.lastMessageId >= from && entry.lastMessageId < to);
}

export const slug = (value: string): string => value.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80) || 'chat';

export interface SkeletonInput {
  caseId: string;
  note: string;
  storyId: string | null;
  checkpoint: string | null;
  group: string | null;
  lines: Array<{ id: number; text: string }>;
  omitted: number;
}

export function scenarioSkeleton(input: SkeletonInput): Row {
  const steps: Row[] = [];
  if (input.storyId) steps.push({ select_story: input.storyId });
  input.lines.forEach((line, index) => {
    const last = index === input.lines.length - 1;
    steps.push({ send_generate: { text: line.text, ...(last ? { expectReply: true } : {}) }, ...(last ? { log: true } : {}) });
    steps.push({ wait: { schedulerIdle: true, quietMs: 1500 } });
  });
  if (input.checkpoint) steps.push({ expect: { activeCheckpointIn: [input.checkpoint] } });
  return {
    model: 'any',
    _note: `Flag-to-fixture skeleton (plan 73 W-E) for ${input.caseId}${input.note ? ` ("${input.note}")` : ''}: replays the player's lines up to the flagged turn `
      + `in a sandbox chat${input.omitted ? ` (the first ${input.omitted} player lines are left out; seed or add them if the turn depends on them)` : ''}. `
      + 'Record once on a model lane (st-lanes batch --record <store>), then rerun without the GPU (batch --replay <store>). '
      + 'Add the expectation that names the problem before it counts as a regression; case.json holds the trace, payloads and story blocks of the original turn.',
    requires: { lane: 'model', ...(input.group ? { group: input.group } : {}), why: 'real replies to replay the flagged turn' },
    steps,
  };
}
