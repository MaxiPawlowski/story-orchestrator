import type { AgencyPolicy, EngineState } from "@engine/index";
import { DEFAULT_PACING_DRIFT_THRESHOLD } from "@constants/defaults";
import { NOTHING_NEW_CLAUSE, playerClause, type SteeringHint } from "./steering";

export const HOLD_STEP_DOWN_READINGS = 6;

export interface HeldReading {
  messageId: number;
  smoothed: number;
}

export const heldReadings = (history: readonly HeldReading[], since: number, expected: number, threshold = DEFAULT_PACING_DRIFT_THRESHOLD): number => {
  let count = 0;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const row = history[index];
    if (row.messageId <= since || Math.abs(expected - row.smoothed) > threshold) break;
    count += 1;
  }
  return count;
};

export const steppedHoldText = (policy: AgencyPolicy): string =>
  "Pacing: the scene has held this pressure for a while; let it stand without restating or raising it, and move the scene with one concrete development: "
  + `someone acts, something arrives, or something comes out. ${NOTHING_NEW_CLAUSE}${playerClause(policy)}`;

export const steppedHold = (
  hint: SteeringHint, history: readonly HeldReading[], state: Pick<EngineState, "checkpointStartedMessageId"> | null, expected: number | null, policy: AgencyPolicy,
): SteeringHint =>
  (hint.direction === "hold" && expected !== null && heldReadings(history, state?.checkpointStartedMessageId ?? -1, expected) >= HOLD_STEP_DOWN_READINGS
    ? { direction: "hold", text: steppedHoldText(policy) }
    : hint);
