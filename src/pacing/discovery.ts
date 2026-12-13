import { PLAYER_REF, type Checkpoint, type NormalizedStory } from "@engine/index";
import { factKnown } from "@engine/codex";
import { discoveryFact } from "@engine/validate/discoveries";

export interface DiscoveryTurn {
  id: number;
  text: string;
}

const EFFORT_VERBS = ["search", "searches", "searching", "look", "looks", "looking", "examine", "examines", "examining", "inspect", "inspects", "inspecting",
  "investigate", "investigates", "investigating", "study", "studies", "studying", "check", "checks", "checking", "read", "reads", "reading", "ask", "asks",
  "asking", "question", "questions", "questioning", "listen", "listens", "listening", "follow", "follows", "following", "track", "tracks", "tracking",
  "dig", "digs", "digging", "open", "opens", "opening", "probe", "probes", "probing", "peer", "peers", "peering", "rummage", "rummages", "rummaging",
  "sniff", "sniffs", "trace", "traces", "tracing", "compare", "compares", "comparing", "test", "tests", "testing", "explore", "explores", "exploring"];

const EFFORT = new RegExp(`\\b(?:${EFFORT_VERBS.join("|")})\\b`, "i");

export const isEffort = (text: string): boolean => text.includes("?") || EFFORT.test(text);

export interface DiscoveryOffer {
  ref: string;
  text: string;
  index: number;
}

export function discoveryOffer(story: NormalizedStory | null, checkpoint: Checkpoint | null | undefined, values: Readonly<Record<string, unknown>>,
  turns: readonly DiscoveryTurn[]): DiscoveryOffer | null {
  const refs = checkpoint?.discoveries ?? [];
  if (!story || !refs.length) return null;
  const facts = refs.map((ref) => ({ ref, found: discoveryFact(story.codex, ref) }));
  const known = facts.filter(({ found }) => found && factKnown(found.page, found.entry, found.fact, values)).length;
  const index = facts.findIndex(({ found }) => found && !factKnown(found.page, found.entry, found.fact, values));
  const next = index >= 0 ? facts[index] : null;
  if (!next?.found) return null;
  return turns.filter((turn) => isEffort(turn.text)).length > known ? { ref: next.ref, text: next.found.fact.text, index } : null;
}

export const discoveryLine = (text: string): string =>
  `If ${PLAYER_REF}'s effort earns it, let them find this, and nothing beyond it: ${text.trim()}`;
