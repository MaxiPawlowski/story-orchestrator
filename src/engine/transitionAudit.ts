import type { ApplyQueueEntry, AppliedQueueEntry, QueueDrainResult } from "./applyQueue";
import type { BlackboardDelta } from "./blackboard";
import { earlyFireReasons, type AuditLeaf, type AuditPace, type LeafSource, type TransitionAudit } from "./earlyFire";
import { compareLeaf } from "./gates";
import type { GateLeaf, GateNode, NormalizedStory, NormalizedTransition, PrimitiveValue, Quality } from "./schema";

export interface AuditStep {
  boundary: number;
  before: Readonly<Record<string, PrimitiveValue>>;
  after: Readonly<Record<string, PrimitiveValue>>;
  queue: QueueDrainResult;
}

interface LoggedState {
  blackboard: { values: Readonly<Record<string, PrimitiveValue>> };
}

export interface AuditInput {
  story: NormalizedStory;
  fired: NormalizedTransition;
  boundary: number;
  checkpointStartedBoundary: number;
  log: ReadonlyArray<{ boundary: number; before: LoggedState; after: LoggedState; queue: QueueDrainResult }>;
  current: Omit<AuditStep, "boundary">;
}

interface Write {
  entry: ApplyQueueEntry;
  delta: BlackboardDelta;
  value: PrimitiveValue;
}

const contributing = (gate: GateNode, values: Readonly<Record<string, PrimitiveValue>>, positive = true, out: GateLeaf[] = []): GateLeaf[] => {
  if ("q" in gate) {
    if (compareLeaf(gate, values[gate.q]) === positive) out.push(gate);
  } else if ("all" in gate) gate.all.forEach((entry) => contributing(entry, values, positive, out));
  else if ("any" in gate) gate.any.forEach((entry) => contributing(entry, values, positive, out));
  else contributing(gate.not, values, !positive, out);
  return out;
};

const okWrites = (entries: readonly AppliedQueueEntry[], key: string): Write[] => entries.flatMap((entry) => entry.deltas.flatMap((delta, index) => {
  const outcome = entry.outcomes[index];
  return delta.q === key && outcome?.ok ? [{ entry, delta, value: outcome.value }] : [];
}));

const discardedWrites = (entries: readonly ApplyQueueEntry[], key: string): Write[] => entries.flatMap((entry) => entry.deltas
  .filter((delta) => delta.q === key).map((delta) => ({ entry, delta, value: delta.v })));

const writeSource = (write: Write): LeafSource => {
  if (write.delta.writer === "manual") return "author";
  if (write.entry.source === "reconciliation") return "reconciliation";
  return write.entry.source === "extractor" ? "read" : "code";
};

const isRead = (write: Write): boolean => write.delta.writer !== "manual" && write.entry.source !== "mechanical";

const changedSource = (quality: Quality | undefined): LeafSource => (quality?.roll ? "roll" : "code");

const stepsOf = (input: AuditInput): AuditStep[] => [
  ...input.log.map((entry) => ({ boundary: entry.boundary, before: entry.before.blackboard.values, after: entry.after.blackboard.values, queue: entry.queue })),
  { boundary: input.boundary, ...input.current },
];

const leafOf = (leaf: GateLeaf, steps: readonly AuditStep[], story: NormalizedStory, values: Readonly<Record<string, PrimitiveValue>>): AuditLeaf => {
  const value = values[leaf.q];
  const quality = story.qualityByKey[leaf.q];
  const newest = [...steps].reverse();
  let latest: { boundary: number; write: Write | null } | null = null;
  let since: number | null = null;
  const reads = new Set<string>();
  for (const step of newest) {
    const writes = okWrites(step.queue.applied, leaf.q);
    const changed = step.before[leaf.q] !== step.after[leaf.q];
    if (!latest && writes.length) latest = { boundary: step.boundary, write: writes[writes.length - 1] };
    else if (!latest && changed) latest = { boundary: step.boundary, write: null };
    [...writes, ...discardedWrites(step.queue.discarded, leaf.q)].filter((write) => write.value === value && isRead(write))
      .forEach((write) => reads.add(write.entry.origin ?? `${write.entry.source}@${step.boundary}`));
    if (changed && step.after[leaf.q] === value) {
      since = step.boundary;
      break;
    }
  }
  const write = latest?.write ?? null;
  const span = write?.delta.playerSpan;
  return {
    q: leaf.q, op: leaf.op, v: leaf.v, value,
    source: latest ? (write ? writeSource(write) : changedSource(quality)) : "start",
    boundary: latest?.boundary ?? null, since,
    ...(write?.entry.origin ? { origin: write.entry.origin } : {}),
    ...(reads.size ? { reads: [...reads].slice(0, 4) } : {}),
    ...(write?.entry.turnRange ? { range: { ...write.entry.turnRange } } : {}),
    ...(typeof write?.delta.evidenceAt === "number" ? { evidenceAt: write.delta.evidenceAt } : span ? { evidenceAt: span.messageId } : {}),
    ...(span || write?.delta.evidenceFromPlayer ? { player: true as const } : {}),
  };
};

const commitsValue = (quality: Quality | undefined, value: PrimitiveValue | undefined): boolean => {
  if (!quality || value === undefined) return false;
  const pattern = quality.commit_evidence;
  if (typeof pattern === "string") return true;
  return Boolean((pattern && pattern[String(value)]) || quality.player_action?.[String(value)]);
};

const paceOf = (story: NormalizedStory, transition: NormalizedTransition): AuditPace => {
  if (transition.urgent) return "urgent";
  return story.checkpointById[transition.from]?.min_turns !== undefined ? "min-turns" : null;
};

export function transitionAudit(input: AuditInput): TransitionAudit {
  const { story, fired, boundary } = input;
  const steps = stepsOf(input);
  const values = input.current.after;
  const leaves = contributing(fired.gate, values).map((leaf) => leafOf(leaf, steps, story, values));
  const playerAct = story.checkpointById[fired.from]?.agency?.objective_kind === "player_action"
    || leaves.some((leaf) => commitsValue(story.qualityByKey[leaf.q], leaf.value));
  const base = { boundary, from: fired.from, to: fired.to, inCheckpoint: boundary - input.checkpointStartedBoundary, pace: paceOf(story, fired), playerAct, leaves };
  return { ...base, early: earlyFireReasons(base) };
}
