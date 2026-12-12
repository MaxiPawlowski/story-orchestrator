import { scoreAll, scoreEntry, STICKY_RECALL_BONUS, STICKY_RECALL_TURNS, stickyBonus, type ScoreContext } from "./score";
import type { MemoryEntry } from "./types";

const entry = (id: string, usedAt?: MemoryEntry["usedAt"]) => ({
  id, tier: "facts", text: `the lantern ${id}`, type: "fact", importance: 2, expiration: "permanent", entities: [], confidence: 1, activationTriggers: [],
  evidence: "e", createdAt: 0, recallCount: 0, ...(usedAt ? { usedAt } : {}),
}) as unknown as MemoryEntry;

const ctx = (patch: Partial<ScoreContext> = {}): ScoreContext => ({ boundary: 20, turnText: "", turnEntities: [], useRecency: true, ...patch });

describe("v3.0 47 D2: sticky recall inside a scene", () => {
  it("a memory used in this scene within the last turns gets the bonus; one used before the scene break or too long ago does not", () => {
    const sticky = { sceneFrom: 30 };
    expect(stickyBonus(entry("a", [{ messageId: 31, boundary: 18 }]), ctx({ sticky }))).toBe(STICKY_RECALL_BONUS);
    expect(stickyBonus(entry("b", [{ messageId: 29, boundary: 19 }]), ctx({ sticky }))).toBe(0);
    expect(stickyBonus(entry("c", [{ messageId: 40, boundary: 20 - STICKY_RECALL_TURNS - 1 }]), ctx({ sticky }))).toBe(0);
    expect(stickyBonus(entry("d"), ctx({ sticky }))).toBe(0);
  });

  it("off (no sticky context) scores exactly as before", () => {
    const used = entry("a", [{ messageId: 31, boundary: 18 }]);
    expect(stickyBonus(used, ctx())).toBe(0);
    expect(scoreEntry(used, ctx({ sticky: { sceneFrom: 30 } })) - scoreEntry(used, ctx())).toBeCloseTo(STICKY_RECALL_BONUS);
  });

  it("lifts a used memory over an otherwise equal one in a normalised pick, and changes only order", () => {
    const used = entry("used", [{ messageId: 31, boundary: 19 }]);
    const other = entry("other", [{ messageId: 10, boundary: 19 }]);
    const on = scoreAll([used, other], ctx({ sticky: { sceneFrom: 30 }, normalise: true }));
    const off = scoreAll([used, other], ctx({ normalise: true }));
    expect((on.get("used") ?? 0) - (on.get("other") ?? 0)).toBeGreaterThan((off.get("used") ?? 0) - (off.get("other") ?? 0));
    expect([...on.keys()]).toEqual([...off.keys()]);
  });
});
