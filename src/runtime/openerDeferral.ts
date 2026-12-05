import type { Checkpoint } from "@engine/index";
import { isRecord } from "@utils/guards";

export interface DeferredOpener {
  checkpointId: string;
  at: number;
  gate?: number;
  recheck?: true;
}

interface ChatRow {
  is_user?: boolean;
  is_system?: boolean;
  mes?: string;
}

const SECOND_PERSON = /\b(?:you|your|yours|yourself)\b/i;

const escapeWord = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const quotedSpeech = (text: string): string[] => [...text.matchAll(/"([^"]+)"|“([^”]+)”/g)].map((match) => match[1] ?? match[2] ?? "");

const lastSentence = (text: string): string => text.trim().split(/(?<=[.!?])\s+/).at(-1) ?? "";

export const addressesPlayer = (text: string, playerNames: readonly string[]): boolean => {
  const words = playerNames.flatMap((name) => name.toLowerCase().split(/\s+/)).filter((word) => word.length > 2);
  const named = (line: string) => words.some((word) => new RegExp(`\\b${escapeWord(word)}\\b`, "i").test(line));
  const spoken = quotedSpeech(text).slice(-2);
  if (!spoken.length) return lastSentence(text.replace(/\*[^*]*\*/g, " ")).endsWith("?");
  return spoken.some((line) => line.includes("?") || SECOND_PERSON.test(line) || named(line));
};

const rowOf = (value: unknown): ChatRow => (isRecord(value) ? value as ChatRow : {});

export const lastReplyAwaitsPlayer = (chat: readonly unknown[], playerNames: readonly string[]): boolean => {
  const last = chat.map(rowOf).reverse().find((row) => !row.is_system);
  return Boolean(last && !last.is_user && addressesPlayer(last.mes ?? "", playerNames));
};

export const playerAnsweredSince = (chat: readonly unknown[], at: number): boolean => chat.slice(at + 1).map(rowOf).some((row) => row.is_user && !row.is_system);

export const openerMembers = (checkpoint: Checkpoint): string[] =>
  (checkpoint.effects?.npc_replies ?? []).filter((reply) => reply.trigger === "onEnter" && reply.enabled !== false && reply.new_chat_only !== true).map((reply) => reply.member);

export const opensWithLines = (checkpoint: Checkpoint): boolean => openerMembers(checkpoint).length > 0;

export const openerSpokenSince = (chat: readonly unknown[], at: number, members: readonly string[], isMember: (name: string, member: string) => boolean): string | null => {
  const spoken = chat.slice(at + 1).filter(isRecord).filter((row) => row.is_user !== true && row.is_system !== true && typeof row.name === "string");
  return members.find((member) => spoken.some((row) => isMember(String(row.name), member))) ?? null;
};

export const holdOpener = (checkpoint: Checkpoint, chat: readonly unknown[], playerName: string, gate?: number): DeferredOpener | null =>
  opensWithLines(checkpoint) && lastReplyAwaitsPlayer(chat, [playerName])
    ? { checkpointId: checkpoint.id, at: chat.length - 1, ...(gate !== undefined ? { gate } : {}) }
    : null;

export const heldOpenerLine = (checkpoint: Checkpoint, held: DeferredOpener): [string, string] =>
  [`the opening of ${checkpoint.name || checkpoint.id} waits for the player's answer`, `message ${held.at} ends on a line addressed to the player`];

export type OpenerRelease = { kind: "wait" } | { kind: "drop" } | { kind: "fire"; gate?: number; recheck?: true };

export const openerRelease = (deferred: DeferredOpener | undefined, checkpointId: string, chat: readonly unknown[]): OpenerRelease => {
  if (!deferred) return { kind: "wait" };
  if (deferred.checkpointId !== checkpointId) return { kind: "drop" };
  const gate = deferred.gate !== undefined ? { gate: deferred.gate } : {};
  if (deferred.recheck) return { kind: "fire", ...gate, recheck: true };
  return playerAnsweredSince(chat, deferred.at) ? { kind: "fire", ...gate } : { kind: "wait" };
};

export const rewindDeferredOpener = (deferred: DeferredOpener | undefined, messageId: number, mutation?: { kind: "edit" | "delete" | "swipe"; removed?: number }): DeferredOpener | undefined => {
  const removed = mutation?.kind === "delete" ? Math.max(1, mutation.removed ?? 1) : 0;
  if (!deferred || (!removed && (deferred.gate ?? -1) >= messageId)) return undefined;
  if (deferred.at < messageId) return deferred;
  if (!mutation) return undefined;
  const shifted = (index: number) => (index >= messageId + removed ? index - removed : Math.min(index, messageId - 1));
  const gate = deferred.gate === undefined ? {} : { gate: shifted(deferred.gate) };
  if (deferred.at >= messageId + Math.max(removed, 1)) return { ...deferred, at: deferred.at - removed, ...gate };
  return { checkpointId: deferred.checkpointId, at: messageId - 1, ...gate, recheck: true };
};

export const sanitizeDeferredOpener = (value: unknown): DeferredOpener | undefined =>
  isRecord(value) && typeof value.checkpointId === "string" && typeof value.at === "number" && (value.gate === undefined || typeof value.gate === "number")
    ? { checkpointId: value.checkpointId, at: value.at, ...(typeof value.gate === "number" ? { gate: value.gate } : {}), ...(value.recheck === true ? { recheck: true as const } : {}) }
    : undefined;
