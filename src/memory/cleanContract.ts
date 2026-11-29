import type { MemoryEntryType, MemoryExpiration } from "./types";

export const CLAIM_TYPE = "claim";

type CleanText = typeof import("./cleanContractText");

let text: CleanText | null = null;

export const loadCleanText = async (): Promise<CleanText> => (text ??= await import("./cleanContractText"));

export const cleanText = (): CleanText => {
  if (!text) throw new Error("clean contract text not loaded (loadCleanText)");
  return text;
};

export const EXPIRATION_FOR_ENTRY_TYPE: Record<MemoryEntryType, MemoryExpiration> = {
  fact: "permanent",
  relationship: "permanent",
  preference: "permanent",
  event: "permanent",
  scene: "scene",
  revelation: "session",
  development: "session",
  detail: "session",
  claim: "session",
};

const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const claimText = (speaker: string, text: string): string => {
  const said = text.replace(new RegExp(`^${escaped(speaker.trim())}\\s+(?:says|said|claims|claimed)\\b[:,]?\\s*`, "i"), "").trim();
  return `${speaker.trim()} says: ${said || text.trim()}`;
};

export const reattributedClaim = (text: string, from: string, to: string): string => {
  const prefix = `${from.trim()} says: `;
  return claimText(to, text.startsWith(prefix) ? text.slice(prefix.length) : text);
};
