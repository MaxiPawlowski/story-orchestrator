import { earlyFireRate, type AuditLeaf, type BoundaryLogEntry, type EarlyFireRate, type EarlyFireReason, type NormalizedStory, type TransitionAudit } from "@engine/index";
import type { SharedReadAudit } from "@extraction/index";
import { qualityLabel } from "./gateReadout";

export const QUOTE_LIMIT = 240;

export const EARLY_FIRE_TEXT: Record<EarlyFireReason, string> = {
  "early-in-checkpoint": "fired in the first boundaries of its checkpoint, with no min_turns or urgent pace authored",
  "single-read": "one read in the firing boundary met every leaf of the gate",
  "no-player-evidence": "the gate asks for a player act, but no leaf's evidence is a line the player wrote",
  "roll-decided": "a seeded roll decided it, with no played evidence leaf beside it",
};

export interface AuditLeafView extends AuditLeaf {
  label: string;
  quote?: string;
}

export interface TransitionAuditRow {
  boundary: number;
  messageId: number;
  from: string;
  to: string;
  inCheckpoint: number;
  pace: TransitionAudit["pace"];
  early: EarlyFireReason[];
  leaves: AuditLeafView[];
}

export interface TransitionAuditView {
  rows: TransitionAuditRow[];
  rate: EarlyFireRate;
}

const clip = (text: string): string => (text.length > QUOTE_LIMIT ? `${text.slice(0, QUOTE_LIMIT - 1)}…` : text);

const quoteOf = (leaf: AuditLeaf, audits: readonly SharedReadAudit[]): string | undefined => {
  if (!leaf.origin) return undefined;
  const read = audits.find((audit) => audit.id === leaf.origin);
  const evidence = read?.acceptedDeltas.find((entry) => entry.delta.q === leaf.q && entry.delta.v === leaf.value)?.evidence;
  return evidence ? clip(evidence) : undefined;
};

const nameOf = (story: NormalizedStory, id: string): string => story.checkpointById[id]?.name ?? id;

export function transitionAuditView(story: NormalizedStory, log: readonly BoundaryLogEntry[], audits: readonly SharedReadAudit[]): TransitionAuditView | null {
  const fired = log.filter((entry): entry is BoundaryLogEntry & { audit: TransitionAudit } => Boolean(entry.audit));
  if (!fired.length) return null;
  const rows = fired.map(({ audit, context }) => ({
    boundary: audit.boundary, messageId: context.lastMessageId, from: nameOf(story, audit.from), to: nameOf(story, audit.to), inCheckpoint: audit.inCheckpoint,
    pace: audit.pace, early: [...audit.early],
    leaves: audit.leaves.map((leaf) => {
      const quote = quoteOf(leaf, audits);
      return { ...leaf, label: qualityLabel(story, leaf.q), ...(quote ? { quote } : {}) };
    }),
  }));
  return { rows, rate: earlyFireRate(fired.map((entry) => entry.audit)) };
}
