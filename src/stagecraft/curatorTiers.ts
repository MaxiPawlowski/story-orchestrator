import { applyCuratorPatch, previewCuratorOp } from "./proposal";
import { viewForOp } from "./scope";
import type { CuratorEntryView, CuratorOpRecord, CuratorPlan, StagecraftAcceptMode, WiCuratorOp } from "./types";

const MARKER = /\{\{\/\/\s*so:(?:(auto|protect|end)\s*|(created)\b[^}]*)\}\}/gi;

const kindOf = (match: RegExpMatchArray) => (match[1] ?? match[2] ?? "").toLowerCase();

interface Region {
  start: number;
  end: number;
}

export interface EntryMarks {
  spans: Array<Region & { text: string }>;
  markers: Region[];
  kinds: string[];
}

const markersIn = (text: string) => [...text.matchAll(new RegExp(MARKER.source, "gi"))];

export function entryMarks(content: string): EntryMarks {
  const spans: EntryMarks["spans"] = [];
  const markers: Region[] = [];
  const kinds: string[] = [];
  let open: number | null = null;
  for (const match of markersIn(content)) {
    const kind = kindOf(match);
    const start = match.index ?? 0;
    const end = start + match[0].length;
    markers.push({ start, end });
    kinds.push(kind);
    if (kind === "protect" && open === null) open = start;
    if (kind === "end" && open !== null) {
      spans.push({ start: open, end, text: content.slice(open, end) });
      open = null;
    }
  }
  if (open !== null) spans.push({ start: open, end: content.length, text: content.slice(open) });
  return { spans, markers, kinds };
}

const overlaps = (left: Region, right: Region) => left.start < right.end && left.end > right.start;

const countKinds = (kinds: string[]) => kinds.reduce((counts, kind) => counts.set(kind, (counts.get(kind) ?? 0) + 1), new Map<string, number>());

const addsMarker = (before: string[], after: string[]) => {
  const had = countKinds(before);
  return [...countKinds(after)].some(([kind, count]) => count > (had.get(kind) ?? 0));
};

const patchRegion = (content: string, anchor: string): Region | null => {
  const probe = "\u0000";
  const patched = applyCuratorPatch(content, anchor, probe);
  if (!patched.ok) return null;
  const start = patched.content.indexOf(probe);
  return { start, end: start + content.length - (patched.content.length - probe.length) };
};

export const PROTECTED_REFUSAL = "touches protected text";
export const MARKER_REFUSAL = "adds a curator marker";

export function protectedRefusal(op: WiCuratorOp, content: string): string | null {
  if (op.kind === "enable") return null;
  if (op.kind === "create") return markersIn(op.text).length ? `"${op.comment}": the new entry ${MARKER_REFUSAL}` : null;
  const marks = entryMarks(content);
  if (op.kind === "disable") return marks.spans.length ? `"${op.comment}" ${PROTECTED_REFUSAL}, so it may not be switched off` : null;
  if (op.kind === "rewrite") {
    if (addsMarker(marks.kinds, markersIn(op.text).map(kindOf))) return `"${op.comment}": the rewrite ${MARKER_REFUSAL}`;
    return marks.spans.every((span) => op.text.includes(span.text)) ? null : `"${op.comment}": the rewrite ${PROTECTED_REFUSAL}`;
  }
  if (markersIn(op.replace).length) return `"${op.comment}": the patch ${MARKER_REFUSAL}`;
  const region = patchRegion(content, op.anchor);
  if (!region) return null;
  const touched = [...marks.spans, ...marks.markers].some((span) => overlaps(region, span));
  return touched ? `"${op.comment}": the patch ${PROTECTED_REFUSAL}` : null;
}

export function refuseProtected(plan: CuratorPlan, entries: CuratorEntryView[]): CuratorPlan {
  const records: CuratorOpRecord[] = [];
  const dropped = [...plan.dropped];
  const refused = [...(plan.refused ?? [])];
  for (const record of plan.records) {
    const op = record.op as WiCuratorOp;
    const entry = viewForOp(entries, op);
    const probe = op.kind === "patch" && record.fuzzy ? { ...op, anchor: record.fuzzy.anchor } : op;
    const refusal = entry ? protectedRefusal(probe, entry.content) : null;
    if (refusal) {
      dropped.push(`${op.kind}: ${refusal}`);
      refused.push(op);
    } else {
      records.push(record);
    }
  }
  return { records, dropped, refused };
}

export const DESTRUCTIVE_SHARE = 0.5;

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];

export function removedShare(before: string, after: string): number {
  const was = wordsOf(before);
  if (!was.length) return 0;
  const left = new Map<string, number>();
  for (const word of wordsOf(after)) left.set(word, (left.get(word) ?? 0) + 1);
  const removed = was.filter((word) => {
    const count = left.get(word) ?? 0;
    if (count > 0) left.set(word, count - 1);
    return count === 0;
  }).length;
  return removed / was.length;
}

export const isDestructiveRewrite = (before: string, after: string): boolean => removedShare(before, after) > DESTRUCTIVE_SHARE;

const heldShare = (op: WiCuratorOp, entry: CuratorEntryView): number | null => {
  if (op.kind !== "rewrite" && op.kind !== "patch") return null;
  const after = previewCuratorOp(op, entry).content;
  return after !== undefined && isDestructiveRewrite(entry.content, after) ? removedShare(entry.content, after) : null;
};

export function routeByMode(records: CuratorOpRecord[], entries: CuratorEntryView[], mode: StagecraftAcceptMode): CuratorOpRecord[] {
  return records.map((record) => {
    const op = record.op as WiCuratorOp;
    const entry = op.kind === "create" ? undefined : viewForOp(entries, op);
    if (mode !== "auto" || !entry) return record;
    const held = heldShare(op, entry);
    if (held === null) return { ...record, status: "accepted" as const };
    const note = `held for review: it removes ${Math.round(held * 100)}% of this entry's words`;
    return { ...record, message: [record.message, `(${note})`].filter(Boolean).join(" ") };
  });
}
