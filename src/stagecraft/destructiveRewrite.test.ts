import { DESTRUCTIVE_SHARE, isDestructiveRewrite, removedShare } from "./curatorTiers";
import { routeByMode } from "./curatorTiers";
import type { CuratorEntryView, CuratorOpRecord } from "./types";

const ten = "The ferry crosses at dawn and the old ferryman Oskar keeps the toll.";
const words = ten.split(" ");
const keep = (count: number) => words.slice(0, count).join(" ");
const entry: CuratorEntryView = { lorebook: "Story Lore", comment: "The Ferry", keys: ["ferry"], content: ten, disabled: false, uid: 3 };
const rewrite = (text: string): CuratorOpRecord => ({ op: { kind: "rewrite", lorebook: "Story Lore", comment: "The Ferry", text }, status: "pending", message: "Rewrite \"The Ferry\"" });

describe("v2.8 11 H9b: destructive-rewrite guard in auto mode", () => {
  it("measures the share of the entry's words a change removes", () => {
    expect(words).toHaveLength(13);
    expect(removedShare(ten, ten)).toBe(0);
    expect(removedShare(ten, "")).toBe(1);
    expect(removedShare(ten, `${ten} A bell hangs at the landing.`)).toBe(0);
    expect(removedShare("", "anything")).toBe(0);
    expect(removedShare("a a a b", "a b")).toBe(0.5);
  });

  it("floor: 60 % removed and 100 % removed wait for review, 10 % applies on its own", () => {
    const sixty = keep(5);
    const tenPercent = `${keep(12)} toll-keeper.`;
    expect(removedShare(ten, sixty)).toBeGreaterThan(0.6);
    expect(removedShare(ten, tenPercent)).toBeLessThanOrEqual(0.1);
    expect(isDestructiveRewrite(ten, sixty)).toBe(true);
    expect(isDestructiveRewrite(ten, "Gone.")).toBe(true);
    expect(isDestructiveRewrite(ten, tenPercent)).toBe(false);
    const routed = routeByMode([rewrite(sixty), rewrite("Gone."), rewrite(tenPercent)], [entry], "auto");
    expect(routed.map((record) => record.status)).toEqual(["pending", "pending", "accepted"]);
    expect(routed[0].message).toMatch(/held for review: it removes \d+% of this entry's words/);
    expect(routed[2].message).toBe("Rewrite \"The Ferry\"");
  });

  it("exactly half removed still applies: the guard is more than half", () => {
    expect(DESTRUCTIVE_SHARE).toBe(0.5);
    expect(isDestructiveRewrite("one two three four", "one two")).toBe(false);
    expect(isDestructiveRewrite("one two three four", "one")).toBe(true);
  });

  it("a patch that cuts most of the entry is held too; switching on or off is not a rewrite", () => {
    const patch: CuratorOpRecord = { op: { kind: "patch", lorebook: "Story Lore", comment: "The Ferry", anchor: "The ferry || the toll", replace: "Closed." }, status: "pending" };
    const disable: CuratorOpRecord = { op: { kind: "disable", lorebook: "Story Lore", comment: "The Ferry" }, status: "pending" };
    expect(routeByMode([patch, disable], [entry], "auto").map((record) => record.status)).toEqual(["pending", "accepted"]);
  });

  it("review mode is unchanged and no message is added there", () => {
    const routed = routeByMode([rewrite("Gone.")], [entry], "review");
    expect(routed[0]).toEqual(rewrite("Gone."));
  });
});
