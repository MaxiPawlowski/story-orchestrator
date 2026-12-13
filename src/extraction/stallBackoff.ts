import type { GateNode } from "@engine/index";
import { reconciliationKeySet, type ReconcileFilter } from "./reconcile";
import type { ReconciliationDescriptor } from "./types";

export const STALL_BACKOFF = [3, 6, 12] as const;

export type StallAttempt = Pick<ReconciliationDescriptor, "boundary" | "checkpointId" | "targetedKeys" | "gateValues">;

const gateKeys = (gate: GateNode, keys: Set<string>) => {
  if ("q" in gate) keys.add(gate.q);
  if ("all" in gate) gate.all.forEach((entry) => gateKeys(entry, keys));
  if ("any" in gate) gate.any.forEach((entry) => gateKeys(entry, keys));
  if ("not" in gate) gateKeys(gate.not, keys);
};

export const stallBackedOff = (attempts: readonly StallAttempt[], at: StallAttempt, since: number): boolean => {
  const wanted = reconciliationKeySet(at.targetedKeys);
  let run = 0;
  let last = 0;
  for (let index = attempts.length - 1; index >= 0; index--) {
    const attempt = attempts[index];
    if (attempt.boundary >= at.boundary) continue;
    if (attempt.boundary <= since || attempt.checkpointId !== at.checkpointId || attempt.gateValues !== at.gateValues
      || reconciliationKeySet(attempt.targetedKeys) !== wanted) break;
    last ||= attempt.boundary;
    run++;
  }
  return run > 0 && at.boundary - last < STALL_BACKOFF[Math.min(run, STALL_BACKOFF.length) - 1];
};

export interface StallBackoffSource {
  getEffectiveSettings: () => { sidePass: { stallBackoff: boolean } };
  getSnapshot: () => { extraction: { reconciliationEvents: readonly StallAttempt[] } };
}

export const stallBackoffFilter = (attempts: readonly StallAttempt[]): ReconcileFilter => (descriptor, story, state) => {
  const keys = new Set<string>();
  for (const transition of story.outgoingByCheckpoint[state.activeCheckpointId] ?? []) gateKeys(transition.gate, keys);
  const gateValues = JSON.stringify([...keys].sort().map((key) => state.blackboard.values[key] ?? null));
  const at = { ...descriptor, gateValues };
  return stallBackedOff(attempts, at, state.checkpointStartedBoundary) ? null : at;
};

export const stallBackoff = (source: StallBackoffSource): ReconcileFilter | undefined =>
  (source.getEffectiveSettings().sidePass.stallBackoff ? stallBackoffFilter(source.getSnapshot().extraction.reconciliationEvents) : undefined);
