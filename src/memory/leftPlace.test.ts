import { buildMemoryInjection } from "./inject";
import { leftPlaceIds } from "./inWindow";
import { movedAt } from "../runtime/scenePlace";
import type { MemoryEntry, MemoryTier } from "./types";

const entry = (overrides: Partial<MemoryEntry>): MemoryEntry => ({
  id: "x", tier: "session_details", text: "text", type: "scene", importance: 2, expiration: "session", entities: [], confidence: 1,
  activationTriggers: [], evidence: "e", createdAt: 0, recallCount: 0,
  provenance: { source: "extractor", messageId: 0, boundary: 0, pass: "shared-read", validity: "live" }, ...overrides,
});

const budgets: Record<MemoryTier, number> = { facts: 1000, session_details: 1000, short_term: 1000, scene_history: 1000 };

describe("v3.0 76.6: scene details from before the last move leave the prompt", () => {
  it("holds back only unpinned, undecided, non-permanent session scene rows made before the move", () => {
    const rows = [
      entry({ id: "counter", messageId: 14 }),
      entry({ id: "gate", messageId: 60 }),
      entry({ id: "rated-scene", messageId: 14, expiration: "scene" }),
      entry({ id: "lasting", messageId: 14, expiration: "permanent" }),
      entry({ id: "pinned", messageId: 14, pinned: true }),
      entry({ id: "decided", messageId: 14, locked: true }),
      entry({ id: "detail", messageId: 14, type: "detail" }),
      entry({ id: "fact", tier: "facts", type: "fact", messageId: 14 }),
      entry({ id: "unplaced" }),
    ];
    expect([...leftPlaceIds(rows, 40)].sort()).toEqual(["counter", "rated-scene"]);
    expect(leftPlaceIds(rows, null).size).toBe(0);
  });

  it("a held-back row gets its own fate and leaves the block", () => {
    const rows = [entry({ id: "counter", text: "The party stands at the guild counter.", messageId: 14 }), entry({ id: "gate", text: "Rain on the gate.", messageId: 60 })];
    const built = buildMemoryInjection(rows, null, { tokenBudgets: budgets, scoreContext: { boundary: 0, turnText: "", turnEntities: [] }, leftPlace: leftPlaceIds(rows, 40) });
    expect(built.fates).toEqual({ counter: "left-place", gate: "injected" });
    expect(built.blocks.session_details).toBe("Rain on the gate.");
  });

  it("the move is the newest place row after the first; a rollback past it brings the rows back", () => {
    expect(movedAt(undefined)).toBeNull();
    expect(movedAt({ rows: [{ at: 0, value: "hall", by: "first" }] })).toBeNull();
    expect(movedAt({ rows: [{ at: 0, value: "hall", by: "first" }, { at: 40, value: "road", by: "agree" }, { at: 70, value: "gate", by: "break" }] })).toBe(70);
  });
});
