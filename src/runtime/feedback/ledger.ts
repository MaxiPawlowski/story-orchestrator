import { isRecord } from "@utils/guards";
import type { TurnStamp } from "../turnTrace";

export const FEEDBACK_KINDS = ["reply", "swipe", "kept", "edit", "regenerate", "delete", "flag", "empty-send"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export type FeedbackBy = "player" | "author" | "auto";

export const FEEDBACK_ROW_LIMIT = 600;
export const FEEDBACK_CASE_LIMIT = 8;
export const FEEDBACK_SETTINGS_LIMIT = 24;

export interface FeedbackRow {
  kind: FeedbackKind;
  at: string;
  turnId: string | null;
  cause?: string;
  messageId: number;
  boundary: number;
  checkpoint: string | null;
  route: string | null;
  settings: string;
  member?: string;
  line?: "reply" | "player";
  swipe?: number;
  swipes?: number;
  generated?: boolean;
  share?: number | null;
  editor?: "player" | "host";
  count?: number;
  note?: string;
  by?: FeedbackBy;
  caseId?: string;
}

export interface FeedbackPlace {
  boundary: number;
  checkpoint: string | null;
  storyId: string | null;
  route: string | null;
}

export interface FeedbackEvent {
  kind: FeedbackKind;
  at: string;
  chatId: string;
  messageId: number;
  stamp: TurnStamp;
  place: FeedbackPlace;
  member?: string;
  line?: "reply" | "player";
  swipe?: number;
  swipes?: number;
  generated?: boolean;
  before?: string | null;
  after?: string;
  editor?: "player" | "host";
  count?: number;
  note?: string;
  by?: FeedbackBy;
}

export interface FlagCase {
  id: string;
  by: "player" | "author";
  at: string;
  note: string;
  turnId: string | null;
  chatId: string;
  storyId: string | null;
  checkpoint: string | null;
  boundary: number;
  messageId: number;
  settings: string;
  off: string[];
  trace: unknown;
  storyBlocks: unknown[];
}

export interface FeedbackLedger {
  rows: FeedbackRow[];
  settings: Record<string, string[]>;
  cases: FlagCase[];
}

export const createFeedback = (): FeedbackLedger => ({ rows: [], settings: {}, cases: [] });

const keepSettings = (settings: Record<string, string[]>, hash: string, off: readonly string[] | undefined): Record<string, string[]> => {
  if (!off || settings[hash]) return settings;
  const next = { ...settings, [hash]: [...off] };
  const keys = Object.keys(next);
  return keys.length > FEEDBACK_SETTINGS_LIMIT ? Object.fromEntries(keys.slice(-FEEDBACK_SETTINGS_LIMIT).map((key) => [key, next[key]])) : next;
};

export const appendFeedbackRow = (ledger: FeedbackLedger | undefined, row: FeedbackRow, off?: readonly string[]): FeedbackLedger => {
  const base = ledger ?? createFeedback();
  return { ...base, rows: [...base.rows, row].slice(-FEEDBACK_ROW_LIMIT), settings: keepSettings(base.settings, row.settings, off) };
};

export const appendFlagCase = (ledger: FeedbackLedger | undefined, flagCase: FlagCase): FeedbackLedger => {
  const base = ledger ?? createFeedback();
  return { ...base, cases: [...base.cases, flagCase].slice(-FEEDBACK_CASE_LIMIT), settings: keepSettings(base.settings, flagCase.settings, flagCase.off) };
};

const isKind = (value: unknown): value is FeedbackKind => typeof value === "string" && (FEEDBACK_KINDS as readonly string[]).includes(value);

const isRow = (value: unknown): value is FeedbackRow => isRecord(value) && isKind(value.kind) && typeof value.at === "string"
  && (value.turnId === null || typeof value.turnId === "string") && Number.isInteger(value.messageId) && typeof value.settings === "string";

const isCase = (value: unknown): value is FlagCase => isRecord(value) && typeof value.id === "string" && typeof value.at === "string"
  && typeof value.chatId === "string" && Number.isInteger(value.messageId) && Array.isArray(value.off) && Array.isArray(value.storyBlocks);

export const sanitizeFeedback = (value: unknown): FeedbackLedger | undefined => {
  if (!isRecord(value)) return undefined;
  const settings = isRecord(value.settings)
    ? Object.fromEntries(Object.entries(value.settings).filter((entry): entry is [string, string[]] => Array.isArray(entry[1]) && entry[1].every((id) => typeof id === "string")))
    : {};
  return {
    rows: (Array.isArray(value.rows) ? value.rows.filter(isRow) : []).slice(-FEEDBACK_ROW_LIMIT),
    settings,
    cases: (Array.isArray(value.cases) ? value.cases.filter(isCase) : []).slice(-FEEDBACK_CASE_LIMIT),
  };
};

export const feedbackSummary = (row: FeedbackRow): string => {
  if (row.by === "auto") return row.kind === "swipe" ? "an empty reply was asked for again automatically" : `repaired automatically (${row.kind})`;
  if (row.kind === "edit") return `${row.editor ?? "someone"} edited a ${row.line ?? "reply"}${row.share === null || row.share === undefined ? "" : ` (${Math.round(row.share * 100)}% changed)`}`;
  if (row.kind === "swipe") return row.generated ? "swiped for a new reply" : `swiped to ${String((row.swipe ?? 0) + 1)} of ${String(row.swipes ?? 0)}`;
  if (row.kind === "kept") return `kept swipe ${String((row.swipe ?? 0) + 1)} of ${String(row.swipes ?? 0)}`;
  if (row.kind === "delete") return `deleted ${String(row.count ?? 1)} message(s)`;
  if (row.kind === "flag") return row.note ? `flagged: ${row.note}` : "flagged this moment";
  if (row.kind === "empty-send") return "sent an empty line";
  if (row.kind === "regenerate") return "asked for the replies again";
  return `reply${row.member ? ` from ${row.member}` : ""}`;
};
