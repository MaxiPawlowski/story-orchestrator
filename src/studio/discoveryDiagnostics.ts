import { checkpointWorldInfo, readWorldInfoEffect, type Story } from "@engine/index";
import { discoveryFact } from "@engine/validate/discoveries";

type DiscoveryCode = "discovery-in-open-lore";

export const DISCOVERY_CONSEQUENCES: Record<DiscoveryCode, string> = {
  "discovery-in-open-lore": "The fact's lore is in the prompt from the start of the beat, so the narrator can hand it over before the player has earned it.",
};

export const DISCOVERY_COVERAGE = 0.6;

export interface DiscoveryLoreEntry {
  comment: string;
  content?: string;
}

export interface DiscoveryRun {
  draft: Story;
  context: { loreEntries?: (lorebook: string) => readonly DiscoveryLoreEntry[] | null };
  push: (code: DiscoveryCode, severity: "warning", path: string, message: string) => void;
}

const fold = (text: string) => text.trim().toLowerCase();

const words = (text: string): Set<string> => new Set(fold(text).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 4));

export const factCovered = (fact: string, entry: string): boolean => {
  const own = words(fact);
  const other = words(entry);
  return own.size > 0 && [...own].filter((word) => other.has(word)).length / own.size >= DISCOVERY_COVERAGE;
};

export const checkDiscoveryLore = ({ draft, context, push }: DiscoveryRun) => {
  if (!context.loreEntries) return;
  const held = new Set((Array.isArray(draft.lore_while) ? draft.lore_while : []).flatMap((row) => readWorldInfoEffect(row?.world_info).enable)
    .flatMap((ref) => ref.comments.map((comment) => `${fold(ref.lorebook)}|${fold(comment)}`)));
  draft.checkpoints.forEach((checkpoint, index) => {
    const open = checkpointWorldInfo(checkpoint).enable.flatMap((ref) => ref.comments.filter((comment) => !held.has(`${fold(ref.lorebook)}|${fold(comment)}`))
      .map((comment) => ({ book: ref.lorebook, comment })));
    (checkpoint.discoveries ?? []).forEach((ref, at) => {
      const fact = discoveryFact(draft.codex, ref)?.fact;
      if (!fact) return;
      const hit = open.find(({ book, comment }) => factCovered(fact.text, context.loreEntries?.(book)?.find((entry) => fold(entry.comment) === fold(comment))?.content ?? ""));
      if (hit) push("discovery-in-open-lore", "warning", `checkpoints.${index}.discoveries.${at}`,
        `'${ref}' is written in '${hit.comment}' (${hit.book}), which this beat switches on with no lore_while; gate that entry on the earlier fact's latch so it is found, not told`);
    });
  });
};
