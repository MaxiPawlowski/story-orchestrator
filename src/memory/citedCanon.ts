import type { DerivedRecord } from "./derived";
import { isLive } from "./provenance";
import { hashMemoryText } from "./stores";
import type { ArcEntry, MemoryEntry } from "./types";

export type CanonPart = "happened" | "state" | "fact";

export const CANON_PARTS: readonly CanonPart[] = ["happened", "state", "fact"];

export const CANON_PART_LABELS: Record<CanonPart, string> = { happened: "WHAT HAS HAPPENED", state: "CURRENT STATE", fact: "ESTABLISHED FACTS" };

export interface CanonStatement {
  part: CanonPart;
  text: string;
  cites: string[];
}

export interface CitedCanon {
  statements: CanonStatement[];
  rows: Record<string, string>;
  basis: string;
}

export interface StoredCanon {
  text: string;
  inputHash: string;
  updatedAt: string;
  checkpointId?: string;
  stale?: boolean;
  cited?: CitedCanon;
}

export interface CanonRow {
  id: string;
  text: string;
}

export const CANON_STATEMENTS_BASE = 8;
export const CANON_STATEMENTS_PER_CHAPTER = 2;
export const CANON_STATEMENTS_MAX = 16;

export const canonStatementCount = (sealedChapters: number): number =>
  Math.min(CANON_STATEMENTS_MAX, CANON_STATEMENTS_BASE + CANON_STATEMENTS_PER_CHAPTER * Math.max(0, Math.floor(sealedChapters)));

export const canonRowHash = (text: string): string => hashMemoryText(text);

export const canonPickHash = (canon: StoredCanon | null | undefined): string =>
  canon?.cited ? hashMemoryText(canon.cited.statements.map((statement) => `${statement.part}|${statement.text}|${statement.cites.join(",")}`).join("\n")) : "";

export function renderCanon(statements: readonly CanonStatement[], parts: readonly CanonPart[] = CANON_PARTS): string {
  return parts.flatMap((part) => {
    const lines = statements.filter((statement) => statement.part === part).map((statement) => statement.text);
    return lines.length ? [`${CANON_PART_LABELS[part]}:`, ...lines] : [];
  }).join("\n");
}

export const renderHistory = (statements: readonly CanonStatement[]): string =>
  statements.filter((statement) => statement.part === "happened").map((statement) => statement.text).join("\n");

export type CitedRowCheck = (id: string, hash: string) => boolean;

export const visibleStatements = (cited: CitedCanon, allowed: CitedRowCheck): CanonStatement[] =>
  cited.statements.filter((statement) => statement.cites.length > 0 && statement.cites.every((id) => {
    const hash = cited.rows[id];
    return hash !== undefined && allowed(id, hash);
  }));

export function rowCheck(rows: readonly CanonRow[]): CitedRowCheck {
  const shown = new Map(rows.map((row) => [row.id, canonRowHash(row.text)]));
  return (id, hash) => shown.get(id) === hash;
}

export function liveRowCheck(entries: readonly MemoryEntry[], arcs: readonly ArcEntry[], lines: (text: string) => string): CitedRowCheck {
  const shown = new Map<string, string>();
  entries.filter((entry) => isLive(entry) && !entry.supersededBy).forEach((entry) => shown.set(entry.id, canonRowHash(entry.text)));
  arcs.filter((arc) => arc.status === "resolved" && arc.summary).forEach((arc) => shown.set(arc.id, canonRowHash(lines(arc.summary ?? ""))));
  return (id, hash) => shown.get(id) === hash;
}

export function pruneCanon<C extends StoredCanon>(canon: C, removed: ReadonlySet<string>): C | null {
  if (!canon.cited || !removed.size) return canon;
  const statements = canon.cited.statements.filter((statement) => !statement.cites.some((id) => removed.has(id)));
  if (statements.length === canon.cited.statements.length) return canon;
  if (!statements.length) return null;
  const cited = new Set(statements.flatMap((statement) => statement.cites));
  const rows = Object.fromEntries(Object.entries(canon.cited.rows).filter(([id]) => cited.has(id)));
  return { ...canon, text: renderCanon(statements), cited: { ...canon.cited, statements, rows } };
}

export function reverseCitedCanon<C extends StoredCanon>(canon: C, dropped: readonly DerivedRecord[], removed: ReadonlySet<string>, messageId: number): C | null {
  const point = Math.max(0, Math.floor(messageId));
  const first = dropped.find((record) => record.kind === "canon" && record.messageId >= point);
  const base = first ? (first.previousCanon ?? null) as C | null : canon;
  return base ? pruneCanon(base, removed) : null;
}
