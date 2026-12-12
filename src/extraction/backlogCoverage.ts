import { textRevision } from "./playerSpan";
import type { ChatMessageWindowEntry } from "./types";

export const BACKLOG_COVERAGE_LIMIT = 5000;

export const coverageKey = (message: Pick<ChatMessageWindowEntry, "messageId" | "swipeId" | "text">): string =>
  `${message.messageId}:${message.swipeId ?? 0}:${textRevision(message.text)}`;

export const coveredCount = (messages: readonly ChatMessageWindowEntry[], covered: readonly string[] | undefined): number => {
  if (!covered?.length) return 0;
  const keys = new Set(covered);
  return messages.filter((message) => keys.has(coverageKey(message))).length;
};

export const addCoverage = (covered: readonly string[] | undefined, messages: readonly ChatMessageWindowEntry[]): string[] => {
  const fresh = messages.map(coverageKey);
  const added = new Set(fresh);
  return [...(covered ?? []).filter((key) => !added.has(key)), ...fresh].slice(-BACKLOG_COVERAGE_LIMIT);
};

export const sanitizeCoverage = (value: unknown): string[] | undefined =>
  (Array.isArray(value) ? value.filter((key): key is string => typeof key === "string").slice(-BACKLOG_COVERAGE_LIMIT) : undefined);
