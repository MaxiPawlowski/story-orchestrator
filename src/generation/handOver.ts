import { GENERATED_CHECKPOINT_PREFIX, isLivingId, PARTY_LOCATION_KEY, PLAYER_TURNS_KEY, type GateNode, type Story } from "@engine/index";
import type { ExpansionCacheEntry } from "./types";
import { LIVING_BEAT_TURNS, LIVING_BRANCH_LATE_TURNS, LIVING_BRANCH_PREFIX, LIVING_STUB_SUFFIX } from "./living/types";

const turnsGate = (turns: number): GateNode => ({ q: PLAYER_TURNS_KEY, op: ">=", v: turns });

type HandOverEntry = Pick<ExpansionCacheEntry, "stubId" | "targetAnchorId" | "sourceCheckpointId">;

const authoredWay = (id: string) => !isLivingId(id) && !id.startsWith(GENERATED_CHECKPOINT_PREFIX);

export const anchorEntryGate = (raw: Story, entry: HandOverEntry): GateNode | null => {
  const inbound = raw.transitions.filter((transition) => transition.to === entry.targetAnchorId && transition.from !== entry.targetAnchorId && authoredWay(transition.from));
  const own = inbound.filter((transition) => transition.from === entry.sourceCheckpointId);
  const gates = (own.length ? own : inbound).map((transition) => transition.gate);
  if (!gates.length) return null;
  return gates.length === 1 ? gates[0] : { any: gates };
};

const anchorPlaceGate = (raw: Story, entry: HandOverEntry): GateNode | null => {
  const place = raw.checkpoints.find((checkpoint) => checkpoint.id === entry.targetAnchorId)?.state_snapshot?.[PARTY_LOCATION_KEY];
  const places = raw.qualities.find((quality) => quality.key === PARTY_LOCATION_KEY)?.values ?? [];
  return typeof place === "string" && places.includes(place) ? { q: PARTY_LOCATION_KEY, op: "==", v: place } : null;
};

export const handOverGate = (raw: Story, entry: HandOverEntry): GateNode => {
  const branch = entry.stubId.startsWith(LIVING_BRANCH_PREFIX) && entry.stubId.endsWith(LIVING_STUB_SUFFIX);
  const conditions = branch ? [anchorPlaceGate(raw, entry), anchorEntryGate(raw, entry)].filter((gate): gate is GateNode => Boolean(gate)) : [];
  if (!conditions.length) return turnsGate(LIVING_BEAT_TURNS);
  return { any: [{ all: [turnsGate(LIVING_BEAT_TURNS), ...conditions] }, turnsGate(LIVING_BRANCH_LATE_TURNS)] };
};
