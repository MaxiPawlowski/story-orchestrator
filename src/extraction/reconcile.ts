import { compareLeaf, evaluateGate, isOpenStretch, readsWorldEvidence, type GateNode, type NormalizedStory, type PrimitiveValue, type Quality } from "@engine/index";
import type { ChatWindowReader, ReconciliationDescriptor, SharedReadWindow } from "./types";
import type { ExtractionScheduler } from "./scheduler";

const collectUnmet = (gate: GateNode, story: NormalizedStory, values: Record<string, unknown>, keys: Set<string>) => {
  if ("q" in gate) {
    const quality = story.qualityByKey[gate.q];
    if (quality?.source === "extractor") keys.add(gate.q);
    return;
  }
  if ("all" in gate) gate.all.forEach((entry) => collectUnmet(entry, story, values, keys));
  if ("any" in gate) gate.any.forEach((entry) => collectUnmet(entry, story, values, keys));
  if ("not" in gate) collectUnmet(gate.not, story, values, keys);
};

const gateMatches = (gate: GateNode, values: Record<string, unknown>): boolean =>
  evaluateGate(gate, { get: (key: string) => values[key] as PrimitiveValue | undefined });

export type ReconcileState = {
  activeCheckpointId: string;
  boundary: number;
  checkpointStartedBoundary: number;
  checkpointStartedMessageId: number;
  lastMessageId: number;
  blackboard: { values: Record<string, unknown> };
};

export interface ReconciliationPlan {
  descriptor: ReconciliationDescriptor;
  reason: string;
  window: SharedReadWindow;
  leaves: Array<{ q: string; rubric: string; type: Quality["type"]; op: string; v: PrimitiveValue | PrimitiveValue[]; world?: boolean }>;
}

const collectUnmetLeaves = (gate: GateNode, story: NormalizedStory, values: Record<string, unknown>, out: ReconciliationPlan["leaves"]) => {
  if ("q" in gate) {
    const quality = story.qualityByKey[gate.q];
    if (quality?.source === "extractor" && !compareLeaf(
      gate,
      values[gate.q] as PrimitiveValue | undefined,
    ) && !out.some((leaf) => leaf.q === gate.q && JSON.stringify(leaf.v) === JSON.stringify(gate.v) && leaf.op === gate.op)) out.push({
      q: gate.q,
      rubric: quality.rubric,
      type: quality.type,
      op: gate.op,
      v: gate.v,
      ...(readsWorldEvidence(quality) ? { world: true } : {})
    });
    return;
  }
  if ("all" in gate) gate.all.forEach((entry) => collectUnmetLeaves(entry, story, values, out));
  if ("any" in gate) gate.any.forEach((entry) => collectUnmetLeaves(entry, story, values, out));
};

export const RECONCILE_WINDOW_CHARS = 32_000;

export function newestWindow(window: SharedReadWindow, chars: number = RECONCILE_WINDOW_CHARS): SharedReadWindow {
  let used = 0;
  let start = window.messages.length;
  while (start > 0 && (start === window.messages.length || used + window.messages[start - 1].text.length <= chars)) {
    used += window.messages[start - 1].text.length;
    start -= 1;
  }
  if (start === 0) return window;
  const messages = window.messages.slice(start);
  const from = messages[0].index;
  const ooc = window.ooc?.filter((id) => id >= from);
  return { from, to: window.to, messages, ...(window.form ? { form: window.form } : {}), ...(ooc?.length ? { ooc } : {}) };
}

// The stall, planned but not scheduled, so a judge pre-check can decide first.
export type ReconcileFilter = (descriptor: ReconciliationDescriptor, story: NormalizedStory, state: ReconcileState) => ReconciliationDescriptor | null;

export function planReconciliation(
  story: NormalizedStory | null, state: ReconcileState | null, multiplier: number, readWindow: ChatWindowReader, filter?: ReconcileFilter,
): ReconciliationPlan | null {
  if (!story || !state) return null;
  const checkpoint = story.checkpointById[state.activeCheckpointId];
  if (isOpenStretch(checkpoint)) return null;
  const target =Math.max(Math.ceil((checkpoint?.target_turn_length ?? 4) * multiplier), 6);
  const turns = state.boundary - state.checkpointStartedBoundary;
  if (turns < target || (turns - target) % 3 !== 0) return null;
  const unmet = new Set<string>();
  for (const transition of story.outgoingByCheckpoint[state.activeCheckpointId] ?? []) {
    if (!gateMatches(transition.gate, state.blackboard.values)) {
      collectUnmet(transition.gate, story, state.blackboard.values, unmet);
    }
  }
  if (!unmet.size) return null;
  const base = { checkpointId: state.activeCheckpointId, boundary: state.boundary, targetedKeys: [...unmet] };
  const descriptor = filter ? filter(base, story, state) : base;
  if (!descriptor) return null;
  const leaves: ReconciliationPlan["leaves"] = [];
  for (const transition of story.outgoingByCheckpoint[state.activeCheckpointId] ?? []) {
    if (!gateMatches(transition.gate, state.blackboard.values)) collectUnmetLeaves(transition.gate, story, state.blackboard.values, leaves);
  }
  return {
    descriptor,
    reason: `reconcile:${[...unmet].join(",")}`,
    window: newestWindow(readWindow(Math.max(0, state.checkpointStartedMessageId + 1), state.lastMessageId)),
    leaves,
  };
}

export function maybeScheduleReconciliation(
  story: NormalizedStory | null, state: ReconcileState | null, multiplier: number, scheduler: ExtractionScheduler, readWindow: ChatWindowReader,
): ReconciliationDescriptor | null {
  const plan = planReconciliation(story, state, multiplier, readWindow);
  if (!plan) return null;
  scheduler.schedule({ priority: 0, reason: plan.reason, window: plan.window });
  return plan.descriptor;
}

// A read scheduled for a reconciliation carries the keys it was created for in
// its reason, so the log can resolve the request the answer actually belongs to: the first
// *unresolved* event is a different set of keys as soon as two stalls overlap.
export const reconciliationTargets = (reason: string): string[] =>
  reason.startsWith("reconcile:") ? reason.slice("reconcile:".length).split(",").filter(Boolean) : [];

/** `planReconciliation` lists the same leaves in the same order, but identity here is the set. */
export const reconciliationKeySet = (keys: string[]): string => [...keys].sort().join("\u0000");
