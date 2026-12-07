import { DEFAULT_AGENCY } from "@engine/index";
import { getSteeringHint } from "./steering";
import { HOLD_STEP_DOWN_READINGS, heldReadings, steppedHold, steppedHoldText } from "./holdStepDown";

const rows = (count: number, smoothed: number, from = 10) => Array.from({ length: count }, (_, index) => ({ messageId: from + index * 2, smoothed }));
const PEAK = 1;
const held = getSteeringHint(0.75, PEAK);

describe("plan 81.7: the hold note steps down after a long stay near the target", () => {
  it("is a hold near peak at a smoothed critical reading", () => {
    expect(held?.direction).toBe("hold");
    expect(held?.text).toContain("keep the tension near peak");
  });

  it("counts only the trailing readings near the target, after the checkpoint began", () => {
    expect(heldReadings([...rows(3, 0.3), ...rows(4, 0.75, 20)], -1, PEAK)).toBe(4);
    expect(heldReadings(rows(8, 0.75), 15, PEAK)).toBe(5);
    expect(heldReadings(rows(8, 0.5), -1, PEAK)).toBe(0);
  });

  it("steps down at the sixth reading near the target, never before", () => {
    if (!held) throw new Error("no hint");
    const before = steppedHold(held, rows(HOLD_STEP_DOWN_READINGS - 1, 0.75), { checkpointStartedMessageId: -1 }, PEAK, DEFAULT_AGENCY);
    expect(before).toBe(held);
    const after = steppedHold(held, rows(HOLD_STEP_DOWN_READINGS, 0.75), { checkpointStartedMessageId: -1 }, PEAK, DEFAULT_AGENCY);
    expect(after).toEqual({ direction: "hold", text: steppedHoldText(DEFAULT_AGENCY) });
    expect(after.text).not.toContain("peak");
    expect(after.text).toContain("one concrete development");
  });

  it("a new checkpoint starts the count again", () => {
    if (!held) throw new Error("no hint");
    expect(steppedHold(held, rows(10, 0.75), { checkpointStartedMessageId: 24 }, PEAK, DEFAULT_AGENCY)).toBe(held);
  });

  it("leaves escalate and ease notes alone", () => {
    const escalate = getSteeringHint(0.2, PEAK);
    const ease = getSteeringHint(0.9, 0.2);
    if (!escalate || !ease) throw new Error("no hint");
    expect(steppedHold(escalate, rows(10, 0.2), null, PEAK, DEFAULT_AGENCY)).toBe(escalate);
    expect(steppedHold(ease, rows(10, 0.9), null, 0.2, DEFAULT_AGENCY)).toBe(ease);
  });
});
