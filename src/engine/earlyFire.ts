type LeafValue = string | number | boolean;

export const EARLY_FIRE_BOUNDARIES = 2;
export const EARLY_FIRE_REASONS = ["early-in-checkpoint", "single-read", "no-player-evidence", "roll-decided"] as const;
export type EarlyFireReason = (typeof EARLY_FIRE_REASONS)[number];

export const LEAF_SOURCES = ["read", "reconciliation", "author", "code", "roll", "start"] as const;
export type LeafSource = (typeof LEAF_SOURCES)[number];

export interface AuditLeaf {
  q: string;
  op: string;
  v: LeafValue | LeafValue[];
  value: LeafValue | undefined;
  source: LeafSource;
  boundary: number | null;
  since: number | null;
  origin?: string;
  reads?: string[];
  range?: { from: number; to: number };
  evidenceAt?: number;
  player?: true;
}

export type AuditPace = "urgent" | "min-turns" | null;

export interface EarlyFireInput {
  boundary: number;
  inCheckpoint: number;
  pace: AuditPace;
  playerAct: boolean;
  leaves: readonly AuditLeaf[];
}

export interface TransitionAudit extends EarlyFireInput {
  from: string;
  to: string;
  leaves: AuditLeaf[];
  early: EarlyFireReason[];
}

const READ_SOURCES: ReadonlySet<LeafSource> = new Set(["read", "reconciliation"]);

export const isEvidenceLeaf = (leaf: AuditLeaf): boolean => READ_SOURCES.has(leaf.source) || leaf.source === "author";

export const isSettledLeaf = (leaf: AuditLeaf, boundary: number): boolean => leaf.source === "author" || leaf.player === true
  || leaf.since === null || leaf.since < boundary || (leaf.reads?.length ?? 0) >= 2;

const freshFromOneRead = (leaf: AuditLeaf, boundary: number): boolean => READ_SOURCES.has(leaf.source) && leaf.boundary === boundary
  && leaf.since === boundary && (leaf.reads?.length ?? 1) <= 1;

const singleRead = (input: EarlyFireInput): boolean => {
  const evidence = input.leaves.filter(isEvidenceLeaf);
  if (evidence.length < 2 || !evidence.every((leaf) => freshFromOneRead(leaf, input.boundary))) return false;
  return new Set(evidence.map((leaf) => leaf.origin ?? "")).size === 1;
};

export function earlyFireReasons(input: EarlyFireInput): EarlyFireReason[] {
  const evidence = input.leaves.filter(isEvidenceLeaf);
  const reasons: EarlyFireReason[] = [];
  if (input.pace === null && input.inCheckpoint <= EARLY_FIRE_BOUNDARIES) reasons.push("early-in-checkpoint");
  if (singleRead(input)) reasons.push("single-read");
  if (input.playerAct && !input.leaves.some((leaf) => leaf.player === true || leaf.source === "author")) reasons.push("no-player-evidence");
  if (input.leaves.some((leaf) => leaf.source === "roll") && !evidence.some((leaf) => isSettledLeaf(leaf, input.boundary))) reasons.push("roll-decided");
  return reasons;
}

export interface EarlyFireRate {
  fired: number;
  early: number;
  reasons: Record<EarlyFireReason, number>;
}

export function earlyFireRate(audits: readonly Pick<TransitionAudit, "early">[]): EarlyFireRate {
  const reasons = Object.fromEntries(EARLY_FIRE_REASONS.map((reason) => [reason, 0])) as Record<EarlyFireReason, number>;
  audits.forEach((audit) => audit.early.forEach((reason) => { reasons[reason] += 1; }));
  return { fired: audits.length, early: audits.filter((audit) => audit.early.length > 0).length, reasons };
}
