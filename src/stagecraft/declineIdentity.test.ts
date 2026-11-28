import { DECLINE_MEMORY_BOUNDARIES, rememberDecline, standingDeclines } from "./declines";
import { planCuratorProposal } from "./proposal";
import type { CuratorEntryView, CuratorOpRecord, WiCuratorOp } from "./types";

const ferry: CuratorEntryView = { lorebook: "Story Lore", comment: "The Ferry", keys: ["ferry"], content: "The ferry crosses at dawn. Oskar keeps the toll.", disabled: false, uid: 7 };
const mill: CuratorEntryView = { lorebook: "Story Lore", comment: "The Mill", keys: ["mill"], content: "The mill grinds rye.", disabled: false, uid: 8 };
const entries = [ferry, mill];
const record = (op: WiCuratorOp, before: CuratorEntryView = ferry): CuratorOpRecord => ({ op, status: "rejected", before: { content: before.content, disabled: before.disabled, uid: before.uid } });
const declined: WiCuratorOp = { kind: "rewrite", lorebook: "Story Lore", comment: "The Ferry", text: "The ferry no longer runs; Oskar left." };
const plan = (ops: WiCuratorOp[], at: number, list = entries, declines = rememberDecline([], record(declined), 10)) => {
  const standing = standingDeclines(declines, list, at);
  return planCuratorProposal({ ops, dropped: [], summary: "" }, list, { mode: "review", declined: standing, standing });
};

const reworded: WiCuratorOp[] = [
  { kind: "rewrite", lorebook: "Story Lore", comment: "The Ferry", text: "Oskar has gone and the ferry has stopped." },
  { kind: "rewrite", lorebook: "story lore", comment: "the ferry", text: "No ferry crosses now." },
  { kind: "rewrite", lorebook: "Story Lore", comment: "The Ferry", uid: 7, text: "The river crossing is closed since Oskar went away." },
  { kind: "patch", lorebook: "Story Lore", comment: "The Ferry", anchor: "The ferry crosses at dawn.", replace: "The ferry stopped running." },
  { kind: "rewrite", lorebook: "Story Lore", comment: "Renamed Ferry", uid: 7, text: "Oskar left; the ferry is idle." },
];

describe("v2.8 11 H16b: a standing decline is keyed by the entry, not the op's text", () => {
  it.each(reworded.map((op, index) => [index + 1, op] as const))("floor: reworded re-proposal %i of 5 is refused", (_index, op) => {
    const renamed = op.comment === "Renamed Ferry" ? [{ ...ferry, comment: "Renamed Ferry" }, mill] : entries;
    const declines = rememberDecline([], record(declined, renamed[0]), 10);
    const result = plan([op], 12, renamed, declines);
    expect(result.records).toEqual([]);
    expect(result.dropped.join(" ")).toMatch(/declined earlier/);
  });

  it("another entry, or another kind of change on the same entry, is not refused", () => {
    const millEdit: WiCuratorOp = { kind: "rewrite", lorebook: "Story Lore", comment: "The Mill", text: "The mill grinds rye and barley." };
    const off: WiCuratorOp = { kind: "disable", lorebook: "Story Lore", comment: "The Ferry" };
    expect(plan([millEdit, off], 12).records.map((entry) => entry.op.kind)).toEqual(["rewrite", "disable"]);
  });

  it("floor: an entry changed since the decline lifts it (1/1)", () => {
    const changed = [{ ...ferry, content: "The ferry crosses at noon now. Oskar keeps the toll." }, mill];
    expect(plan([reworded[0]], 12, changed).records).toHaveLength(1);
  });

  it("floor: the decline lapses after the declared window (1/1)", () => {
    expect(plan([reworded[0]], 10 + DECLINE_MEMORY_BOUNDARIES - 1).records).toEqual([]);
    expect(plan([reworded[0]], 10 + DECLINE_MEMORY_BOUNDARIES).records).toHaveLength(1);
  });

  it("a second decline on the same entry replaces the first instead of stacking", () => {
    const twice = rememberDecline(rememberDecline([], record(declined), 10), record(reworded[0]), 11);
    expect(twice).toHaveLength(1);
    expect(twice[0].boundary).toBe(11);
  });
});
