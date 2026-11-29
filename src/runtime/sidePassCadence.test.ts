import { createStagecraft } from "./extras";
import { curatorQuiet, curatorReviewed } from "./sidePassCadence";
import { uncoveredNames } from "./loreUncovered";
import type { CuratorProposalRecord } from "@stagecraft/index";

const entry = (comment: string, keys: string[] = [], content = "") => ({ lorebook: "Lore", comment, keys, content, disabled: false });

describe("v3.0 38 R5: cadence for passes nobody uses", () => {
  const review = { ...createStagecraft(), settings: { ...createStagecraft().settings, acceptMode: "review" as const } };

  it("a review-mode chat with Author view off and nothing decided is quiet", () => {
    expect(curatorQuiet(review, false)).toBe(true);
    expect(curatorQuiet(review, true)).toBe(false);
    expect(curatorQuiet({ ...review, settings: { ...review.settings, acceptMode: "auto" } }, false)).toBe(false);
  });

  it("an author decision in this chat ends the quiet", () => {
    const accepted = { curator: "wi", ops: [{ op: { kind: "patch" }, status: "accepted" }] } as unknown as CuratorProposalRecord;
    const warden = { curator: "warden", ops: [{ op: { kind: "note" }, status: "accepted" }] } as unknown as CuratorProposalRecord;
    expect(curatorReviewed({ proposals: [warden] })).toBe(false);
    expect(curatorReviewed({ proposals: [accepted] })).toBe(true);
    expect(curatorQuiet({ ...review, declines: [{ key: "x" } as never] }, false)).toBe(false);
  });

  it("finds names two facts share that no entry and no cast member covers", () => {
    const facts = ["Oskar patched the ferry.", "The ferry belongs to Oskar.", "Mira saw Oskar.", "Garrick sold rope.", "Mira laughed."];
    expect(uncoveredNames(facts, [entry("The Delta", ["delta"])], ["Mira"])).toEqual(["oskar"]);
    expect(uncoveredNames(facts, [entry("Boatwright", ["Oskar"])], ["Mira"])).toEqual([]);
    expect(uncoveredNames(facts, [entry("Boats", [], "Oskar mends hulls.")], ["Mira"])).toEqual([]);
    expect(uncoveredNames(["The night fell.", "The rain came."], [], [])).toEqual([]);
  });
});
