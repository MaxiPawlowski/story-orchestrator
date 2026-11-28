import { isNoteOp, type CuratorEntryView, type CuratorOp, type CuratorOpRecord, type WiCuratorOp } from "./types";
import { declineKey, declineTarget, entryDeclineKey, sameDeclineTarget } from "./proposal";
import { viewForOp } from "./scope";

export const DECLINE_MEMORY_BOUNDARIES = 32;
export const DECLINE_MEMORY_LIMIT = 24;

export interface CuratorDecline {
  key: string;
  op: WiCuratorOp;
  boundary: number;
  entry?: string;
  uid?: number;
}

const entrySignature = (entry: { content: string; disabled: boolean }): string =>
  `${entry.disabled ? "off" : "on"}:${entry.content.replace(/\s+/g, " ").trim()}`;

const unexpired = (declines: CuratorDecline[], boundary: number) =>
  declines.filter((decline) => boundary - decline.boundary < DECLINE_MEMORY_BOUNDARIES);

export const rememberDecline = (declines: CuratorDecline[], entry: CuratorOpRecord, boundary: number): CuratorDecline[] => {
  if (isNoteOp(entry.op)) return declines;
  const uid = entry.before?.uid ?? entry.op.uid;
  const target = declineTarget(entry.op, { uid });
  const decline: CuratorDecline = {
    key: entryDeclineKey(target), op: entry.op, boundary, ...(entry.before ? { entry: entrySignature(entry.before) } : {}), ...(uid !== undefined ? { uid } : {}),
  };
  return [...unexpired(declines, boundary).filter((kept) => !sameDeclineTarget(targetOf(kept), target)), decline].slice(-DECLINE_MEMORY_LIMIT);
};

const targetOf = (decline: CuratorDecline) => declineTarget(decline.op, { uid: decline.uid });

export const forgetDecline = (declines: CuratorDecline[], op: CuratorOp): CuratorDecline[] => {
  if (isNoteOp(op)) return declines;
  const target = declineTarget(op);
  return declines.some((decline) => sameDeclineTarget(targetOf(decline), target)) ? declines.filter((decline) => !sameDeclineTarget(targetOf(decline), target)) : declines;
};

const heldOp = (decline: CuratorDecline): WiCuratorOp => (decline.uid !== undefined && decline.op.uid === undefined ? { ...decline.op, uid: decline.uid } : decline.op);

export const standingDeclines = (declines: CuratorDecline[], entries: CuratorEntryView[], boundary: number): WiCuratorOp[] =>
  unexpired(declines, boundary).filter((decline) => {
    const view = viewForOp(entries, heldOp(decline));
    if (!view) return false;
    return decline.entry === undefined || entrySignature(view) === decline.entry;
  }).map(heldOp);

export const mergeDeclined = (...lists: WiCuratorOp[][]): WiCuratorOp[] => {
  const seen = new Set<string>();
  return lists.flat().filter((op) => {
    const key = declineKey(op);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const sanitizeDeclines = (value: unknown): CuratorDecline[] =>
  Array.isArray(value)
    ? value.filter((decline): decline is CuratorDecline => Boolean(decline) && typeof decline.key === "string" && typeof decline.boundary === "number"
        && Boolean(decline.op) && typeof decline.op.kind === "string" && decline.op.kind !== "note").slice(-DECLINE_MEMORY_LIMIT)
    : [];
