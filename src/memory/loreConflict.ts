import { conflictWindow, type ConflictPair, type ConflictSide } from "./conflicts";
import { subjectTokens } from "./polarity";
import { isLive } from "./provenance";
import type { MemoryEntry } from "./types";

export const LORE_SUBJECT_FLOOR = 0.6;

export const factCoverage = (fact: string, lore: string): number => {
  const own = subjectTokens(fact);
  const other = subjectTokens(lore);
  return own.size ? [...own].filter((token) => other.has(token)).length / own.size : 0;
};

export interface LoreClaim {
  id: string;
  label: string;
  text: string;
}

export interface LoreCandidate {
  entry: MemoryEntry;
  lore: LoreClaim;
  overlap: number;
}

export type LoreVerdict = "agrees" | "contradicts" | "update" | "distinct";

export const loreClaimId = (book: string, uid: number): string => `lore:${book}#${String(uid)}`;

export function loreConflictCandidates(entries: readonly MemoryEntry[], lore: readonly LoreClaim[], floor = LORE_SUBJECT_FLOOR): LoreCandidate[] {
  return entries.filter((entry) => entry.tier === "facts" && isLive(entry) && !entry.supersededBy && !entry.locked).flatMap((entry) => lore
    .map((claim) => ({ entry, lore: claim, overlap: factCoverage(entry.text, claim.text) }))
    .filter((candidate) => candidate.overlap >= floor && candidate.entry.text.trim().toLowerCase() !== candidate.lore.text.trim().toLowerCase()));
}

export const loreConflictKey = (candidate: Pick<LoreCandidate, "entry" | "lore">): string => `${candidate.lore.id}>${candidate.entry.id}`;

export function loreConflictPair(candidate: LoreCandidate, at: string): ConflictPair {
  const lore: ConflictSide = { store: "lore", id: candidate.lore.id, label: candidate.lore.label ? `${candidate.lore.label}: ${candidate.lore.text}` : candidate.lore.text, standing: true };
  const fact: ConflictSide = {
    store: "memory", id: candidate.entry.id, label: candidate.entry.text, provenance: candidate.entry.provenance,
    ...(typeof candidate.entry.messageId === "number" ? { messageId: candidate.entry.messageId } : {}),
  };
  const sides: [ConflictSide, ConflictSide] = [lore, fact];
  return { key: loreConflictKey(candidate), sides, detectedAt: at, window: conflictWindow({ sides }) };
}

export function heldByLore(candidates: readonly LoreCandidate[], verdicts: ReadonlyMap<string, LoreVerdict> | null, at: string): ConflictPair[] {
  if (!verdicts) return [];
  return candidates.filter((candidate) => verdicts.get(loreConflictKey(candidate)) === "contradicts").map((candidate) => loreConflictPair(candidate, at));
}
