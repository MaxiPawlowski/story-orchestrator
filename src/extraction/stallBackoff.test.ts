import * as fs from "node:fs";
import * as path from "node:path";
import { parseStoryOrThrow, type EngineState } from "@engine/index";
import { planReconciliation } from "./reconcile";
import { stallBackedOff, stallBackoff, stallBackoffFilter, type StallAttempt } from "./stallBackoff";

const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "test/fixtures/extractor.story.json"), "utf8"));
const story = parseStoryOrThrow(raw);
const empty = () => ({ from: 0, to: 0, messages: [] });
const at = (boundary: number, values: Record<string, unknown> = {}) => ({
  activeCheckpointId: "start", boundary, checkpointStartedBoundary: 0, checkpointStartedMessageId: 0, lastMessageId: boundary * 2,
  blackboard: { values, versions: {}, latched: {} }, visitedAnchors: [],
}) as unknown as EngineState;

const firstDue = (): number => {
  for (let boundary = 1; boundary < 40; boundary++) if (planReconciliation(story, at(boundary), 1, empty)) return boundary;
  throw new Error("no stall boundary");
};

const runPlans = (until: number, values: (boundary: number) => Record<string, unknown> = () => ({})) => {
  const attempts: StallAttempt[] = [];
  const planned: number[] = [];
  for (let boundary = 1; boundary <= until; boundary++) {
    const plan = planReconciliation(story, at(boundary, values(boundary)), 1, empty, stallBackoffFilter(attempts));
    if (!plan) continue;
    attempts.push(plan.descriptor);
    planned.push(boundary);
  }
  return planned;
};

describe("stall re-check back-off (plan 80.3)", () => {
  it("without attempts plans every 3 boundaries as before", () => {
    const first = firstDue();
    const plain = [first, first + 3, first + 6, first + 9].map((boundary) => Boolean(planReconciliation(story, at(boundary), 1, empty)));
    expect(plain).toEqual([true, true, true, true]);
  });

  it("waits 3, then 6, then 12 boundaries for the same unmet keys", () => {
    const first = firstDue();
    expect(runPlans(first + 45)).toEqual([first, first + 3, first + 9, first + 21, first + 33, first + 45]);
  });

  it("starts over when a gate value moves", () => {
    const first = firstDue();
    const moved = first + 12;
    const planned = runPlans(first + 24, (boundary) => (boundary >= moved ? { player_has_key: false } : {}));
    expect(planned.slice(0, 3)).toEqual([first, first + 3, first + 9]);
    expect(planned).toContain(moved);
    expect(planned[planned.indexOf(moved) + 1]).toBe(moved + 3);
  });

  it("ignores attempts a rollback left ahead of the boundary and attempts from another checkpoint", () => {
    const base: StallAttempt = { boundary: 9, checkpointId: "start", targetedKeys: ["b", "a"], gateValues: "[]" };
    expect(stallBackedOff([base], { ...base, boundary: 12, targetedKeys: ["a", "b"] }, 0)).toBe(false);
    expect(stallBackedOff([base, { ...base, boundary: 12 }], { ...base, boundary: 15 }, 0)).toBe(true);
    expect(stallBackedOff([base, { ...base, boundary: 12 }, { ...base, boundary: 30 }], { ...base, boundary: 15 }, 0)).toBe(true);
    expect(stallBackedOff([base, { ...base, boundary: 12, checkpointId: "elsewhere" }], { ...base, boundary: 15 }, 0)).toBe(false);
    expect(stallBackedOff([base, { ...base, boundary: 12 }], { ...base, boundary: 15 }, 10)).toBe(false);
    expect(stallBackedOff([base, { ...base, boundary: 12, targetedKeys: ["a"] }], { ...base, boundary: 15 }, 0)).toBe(false);
  });

  it("reads the switch and the recorded attempts from the manager", () => {
    const source = (on: boolean) => ({ getEffectiveSettings: () => ({ sidePass: { stallBackoff: on } }), getSnapshot: () => ({ extraction: { reconciliationEvents: [] } }) });
    expect(stallBackoff(source(false))).toBeUndefined();
    expect(typeof stallBackoff(source(true))).toBe("function");
  });

  it("records the gate values on the descriptor", () => {
    const plan = planReconciliation(story, at(firstDue(), { player_has_key: false }), 1, empty, stallBackoffFilter([]));
    expect(plan?.descriptor.gateValues).toBe("[false]");
  });
});
