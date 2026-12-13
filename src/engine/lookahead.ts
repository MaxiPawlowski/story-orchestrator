import { compareLeaf, evaluateGate } from "./gates";
import { movesParty, PARTY_LOCATION_KEY, readsWorldEvidence, type GateNode, type NormalizedStory, type NormalizedTransition, type PrimitiveValue, type Quality } from "./schema";
import { openStretch } from "./stretch";

export interface UnmetLeaf {
  q: string;
  rubric: string;
  type: Quality["type"];
  op: string;
  v: PrimitiveValue | PrimitiveValue[];
  world?: true;
}

type Values = Readonly<Record<string, unknown>>;

const valueOf = (values: Values, key: string) => values[key] as PrimitiveValue | undefined;

export const collectUnmetLeaves = (gate: GateNode, story: Pick<NormalizedStory, "qualityByKey">, values: Values, out: UnmetLeaf[] = []): UnmetLeaf[] => {
  if ("q" in gate) {
    const quality = story.qualityByKey[gate.q];
    const seen = out.some((leaf) => leaf.q === gate.q && JSON.stringify(leaf.v) === JSON.stringify(gate.v) && leaf.op === gate.op);
    if (quality?.source === "extractor" && !compareLeaf(gate, valueOf(values, gate.q)) && !seen) {
      out.push({ q: gate.q, rubric: quality.rubric, type: quality.type, op: gate.op, v: gate.v, ...(readsWorldEvidence(quality) ? { world: true as const } : {}) });
    }
    return out;
  }
  if ("all" in gate) gate.all.forEach((entry) => collectUnmetLeaves(entry, story, values, out));
  if ("any" in gate) gate.any.forEach((entry) => collectUnmetLeaves(entry, story, values, out));
  return out;
};

const metLeaves = (gate: GateNode, story: Pick<NormalizedStory, "qualityByKey">, values: Values): number => {
  if ("q" in gate) return story.qualityByKey[gate.q]?.source === "extractor" && compareLeaf(gate, valueOf(values, gate.q)) ? 1 : 0;
  if ("all" in gate) return gate.all.reduce((sum, entry) => sum + metLeaves(entry, story, values), 0);
  if ("any" in gate) return gate.any.reduce((sum, entry) => sum + metLeaves(entry, story, values), 0);
  return 0;
};

export type NearReason = "leaves" | "stretch" | "heading" | "pending";

export interface NearExit {
  from: string;
  to: string;
  toName: string;
  priority: number;
  urgent: boolean;
  reasons: NearReason[];
  met: number;
  unmet: UnmetLeaf[];
  party: UnmetLeaf[];
}

export interface Heading {
  id: string;
  p: number;
  hops: number;
}

export interface LookaheadInput {
  active: string;
  pendingTo?: string | null;
  heading?: readonly Heading[] | null;
  minHeadingP?: number;
}

export const isPartyLeaf = (story: Pick<NormalizedStory, "qualityByKey">, leaf: Pick<UnmetLeaf, "q">): boolean => {
  const quality = story.qualityByKey[leaf.q];
  return leaf.q === PARTY_LOCATION_KEY || (quality ? movesParty(quality) : false);
};

const publicName = (story: NormalizedStory, id: string): string => {
  const target = story.checkpointById[id];
  return ((target?.player_name ?? target?.name) ?? "").trim();
};

const nearReasons = (story: NormalizedStory, transition: NormalizedTransition, met: number, unmet: number, input: LookaheadInput): NearReason[] => {
  const arrive = openStretch(story.checkpointById[input.active])?.arrive_when;
  const heading = (input.heading ?? []).some((entry) => entry.id === transition.to && entry.hops === 1 && entry.p >= (input.minHeadingP ?? 1));
  return [
    ...(met >= 1 && unmet <= 1 ? ["leaves" as const] : []),
    ...(arrive && JSON.stringify(arrive) === JSON.stringify(transition.gate) ? ["stretch" as const] : []),
    ...(heading ? ["heading" as const] : []),
    ...(input.pendingTo === transition.to ? ["pending" as const] : []),
  ];
};

export const nearExits = (story: NormalizedStory | null, values: Values, input: LookaheadInput): NearExit[] => {
  if (!story || !story.checkpointById[input.active]) return [];
  const reader = { get: (key: string) => valueOf(values, key) };
  return (story.outgoingByCheckpoint[input.active] ?? []).flatMap((transition) => {
    const pending = input.pendingTo === transition.to;
    if (!pending && evaluateGate(transition.gate, reader)) return [];
    const unmet = collectUnmetLeaves(transition.gate, story, values);
    const met = metLeaves(transition.gate, story, values);
    const reasons = nearReasons(story, transition, met, unmet.length, input);
    if (!reasons.length) return [];
    return [{
      from: transition.from, to: transition.to, toName: publicName(story, transition.to), priority: transition.priority, urgent: transition.urgent === true,
      reasons, met, unmet, party: unmet.filter((leaf) => isPartyLeaf(story, leaf)),
    }];
  });
};

export const approachLoreEffects = (story: NormalizedStory | null, exits: readonly NearExit[]): Array<{ enable: Array<{ lorebook: string; comments: string[] }> }> => {
  if (!story) return [];
  const targets = [...new Set(exits.map((exit) => exit.to))];
  return targets.flatMap((id) => {
    const refs = story.checkpointById[id]?.approach_lore ?? [];
    return refs.length ? [{ enable: refs }] : [];
  });
};

export const holdTarget = (exits: readonly NearExit[]): NearExit | null =>
  exits.find((exit) => !exit.urgent && exit.toName !== "") ?? null;
