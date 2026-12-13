import { isValidationErrorList, parseStory, type Story } from "@engine/index";
import { setDiscoveries } from "../../studio/mutations";
import type { OpDescription } from "../index";

export type DiscoveryAgentOp = { kind: "setDiscoveries"; id: string; discoveries: string[] };

export const DISCOVERY_AGENT_KINDS: readonly DiscoveryAgentOp["kind"][] = ["setDiscoveries"];

export const DISCOVERY_EDIT_TOOLS = {
  setDiscoveries: {
    backedBy: "setDiscoveries" as const,
    doc: "Replace a beat's ordered discoveries: 1-6 codex facts (people:<entry>.<fact> or places:<entry>.<fact>) the player earns one at a time by effort "
      + "(a question or an investigation). Each fact keeps its own known_when as the proof it was found. An empty list removes them.",
    args: {
      id: { type: "string" as const, required: true, doc: "checkpoint id" },
      discoveries: { type: "array" as const, required: true, doc: "ordered codex fact refs, first found first" },
    },
  },
};

type DiscoveryCall = { ok: true; op: DiscoveryAgentOp } | { ok: false; message: string };

export const readDiscoveryCall = (args: Record<string, unknown>): DiscoveryCall => {
  const id = String(args.id ?? "").trim();
  if (!id) return { ok: false, message: "setDiscoveries.id: a checkpoint id" };
  const list = Array.isArray(args.discoveries) ? args.discoveries : [];
  if (list.some((ref) => typeof ref !== "string")) return { ok: false, message: "setDiscoveries.discoveries: a list of fact refs such as people:keeper.debt" };
  return { ok: true, op: { kind: "setDiscoveries", id, discoveries: (list as string[]).map((ref) => ref.trim()).filter(Boolean) } };
};

export const applyDiscoveryOp = (draft: Story, op: DiscoveryAgentOp): Story => setDiscoveries(draft, op.id, op.discoveries);

export const describeDiscoveryOp = (op: DiscoveryAgentOp): OpDescription => ({
  action: "update",
  entity: `checkpoints.${op.id}.discoveries`,
  label: op.discoveries.length ? `Discoveries at ${op.id}: ${op.discoveries.join(" > ")}` : `Clear the discoveries at ${op.id}`,
});

const errorLines = (story: Story): string[] => {
  const parsed = parseStory(story);
  return isValidationErrorList(parsed) ? parsed.map(({ path, message }) => [path, message].join(": ")) : [];
};

export const discoveryOpProblem = (draft: Story, op: DiscoveryAgentOp): string | null => {
  if (!draft.checkpoints.some((checkpoint) => checkpoint.id === op.id)) return `'${op.id}' is not a checkpoint`;
  const before = new Set(errorLines(draft));
  const added = errorLines(applyDiscoveryOp(draft, op)).filter((line) => !before.has(line));
  return added.length ? added.join("; ") : null;
};
