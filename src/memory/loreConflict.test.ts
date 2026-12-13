import { heldByLore, loreClaimId, loreConflictCandidates, loreConflictKey, provenance, type LoreVerdict, type MemoryEntry } from "@memory/index";

const entry = (id: string, text: string, extra: Partial<MemoryEntry> = {}): MemoryEntry => ({
  id, tier: "facts", text, type: "fact", importance: 3, expiration: "permanent", entities: [], confidence: 1, activationTriggers: [],
  evidence: "", createdAt: 1, recallCount: 0, messageId: 4, provenance: provenance({ source: "extractor", messageId: 4, boundary: 1, pass: "shared-read" }), ...extra,
});

const LORE = [{ id: loreClaimId("Valley", 3), label: "Millford", text: "Millford is ruled by Mayor Tull Harrow, who rules from the stone hall." }];

describe("v3.0 88 A4a: lore as a conflict side (no judge = nothing held)", () => {
  it("pre-filters facts by how much of its subject an entry covers; locked, other-tier and identical rows never pair", () => {
    const rows = [entry("f1", "Elder Vosk rules Millford from the stone hall."), entry("f2", "The river is cold."), entry("f3", "Elder Vosk rules Millford.", { locked: true }),
      entry("f4", "Elder Vosk rules Millford from the stone hall.", { tier: "session_details" })];
    expect(loreConflictCandidates(rows, LORE).map((candidate) => candidate.entry.id)).toEqual(["f1"]);
  });

  it("holds only a contradicts verdict, with the lore side standing; without a decider nothing is held", () => {
    const candidates = loreConflictCandidates([entry("f1", "Elder Vosk rules Millford from the stone hall.")], LORE);
    expect(heldByLore(candidates, null, "t")).toEqual([]);
    const verdicts = new Map<string, LoreVerdict>([[loreConflictKey(candidates[0]), "contradicts"]]);
    const [pair] = heldByLore(candidates, verdicts, "t");
    expect(pair.key).toBe("lore:Valley#3>f1");
    expect(pair.sides.map((side) => [side.store, side.standing ?? false])).toEqual([["lore", true], ["memory", false]]);
    expect(pair.window).toEqual({ from: 4, to: 4 });
    expect(heldByLore(candidates, new Map([[loreConflictKey(candidates[0]), "agrees" as LoreVerdict]]), "t")).toEqual([]);
  });
});
