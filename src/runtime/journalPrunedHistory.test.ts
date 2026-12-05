import { parseStory, type BoundaryLogEntry, type EngineHistory, type EngineState } from "@engine/index";
import { pruneEngineHistory, type StoryDiffResult } from "@engine/storyDiff";
import { buildSessionJournal } from "./journal";

const story = () => {
  const parsed = parseStory({
    id: "lantern-walk",
    title: "Lantern Walk",
    description: "Two authored places and no generated beats.",
    qualities: [{ key: "lit", type: "bool", source: "extractor", rubric: "Whether the lantern is lit." }],
    roster: [],
    checkpoints: [
      { id: "porch", name: "Porch", objective: "Begin.", type: "anchor", start: true },
      { id: "orchard", name: "Orchard", objective: "Walk on.", type: "anchor" },
    ],
    transitions: [{ from: "porch", to: "orchard", priority: 1, gate: { q: "lit", op: "==", v: true } }],
  });
  if (Array.isArray(parsed)) throw new Error(parsed.map((error) => error.message).join("; "));
  return parsed;
};

const state = (activeCheckpointId: string, boundary: number, visitedPath: string[]): EngineState => ({
  activeCheckpointId, boundary, visitedPath, visitedAnchors: visitedPath.filter((id) => !id.startsWith("gen_")),
  blackboard: { values: { lit: true }, versions: { lit: 1 }, latched: {} },
  checkpointStartedBoundary: boundary, checkpointStartedAt: 0, checkpointStartedMessageId: boundary, lastMessageId: boundary * 2, chatLength: boundary * 2 + 1,
} as unknown as EngineState);

const entry = (boundary: number, from: string, to: string, path: string[]): BoundaryLogEntry => ({
  at: Date.parse("2026-12-05T10:00:00.000Z") + boundary * 1000,
  boundary,
  before: state(from, boundary - 1, path.slice(0, -1)),
  after: state(to, boundary, path),
  fired: { from, to, priority: 1, gate: { q: "lit", op: "==", v: true } },
  source: "gate",
  context: { lastMessageId: boundary * 2, chatLength: boundary * 2 + 1 },
  queue: { applied: [], discarded: [] },
  evaluated: null,
} as unknown as BoundaryLogEntry);

const history = (): EngineHistory => {
  const log = [entry(3, "porch", "gen_lamp_1", ["porch", "gen_lamp_1"]), entry(5, "gen_lamp_1", "orchard", ["porch", "gen_lamp_1", "orchard"])];
  return { from: { boundary: 2, messageId: 4 }, base: log[0].before, log };
};

const keep: StoryDiffResult = { classification: "compatible", entries: [], droppedQualityKeys: [], unlatchedQualityKeys: [], droppedVisitedAnchors: [], reanchorTo: null };

const transitions = (log: BoundaryLogEntry[]) => buildSessionJournal({ records: [], boundaryLog: log, audits: [], reconciliationEvents: [], payloadCaptures: [], talkDecisions: [] })
  .filter((event) => event.kind === "transition")
  .map((event) => `${event.at}|${event.summary}`);

describe("81.5c a kept story update does not rewrite journaled transitions", () => {
  it("the pruned history maps the gone generated beat to the start, so a summary built from the snapshots would change", () => {
    const pruned = pruneEngineHistory(history(), story(), keep);
    expect(pruned?.log.map((item) => `${item.before.activeCheckpointId}>${item.after.activeCheckpointId}`)).toEqual(["porch>porch", "porch>orchard"]);
  });

  it("names the fired transition, the same before and after the update", () => {
    const before = transitions(history().log);
    const after = transitions(pruneEngineHistory(history(), story(), keep)?.log ?? []);
    expect(before.map((row) => row.split("|")[1])).toEqual(["porch → gen_lamp_1", "gen_lamp_1 → orchard"]);
    expect(after).toEqual(before);
  });
});
