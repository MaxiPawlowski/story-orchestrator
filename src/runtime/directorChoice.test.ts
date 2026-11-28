import { readFileSync } from "fs";
import { join } from "path";
import { parseStoryOrThrow, relationshipKey, StoryEngine, type BoundaryLogEntry, type NormalizedStory } from "@engine/index";
import { TENSION_NUMERIC } from "@pacing/tension";
import { consequenceSources, planDirectorChoice, relationshipMoves, type ChoiceSources } from "./directorChoice";
import type { EffectRef } from "./recapPort";

const fixture = (name: string): Record<string, unknown> => JSON.parse(readFileSync(join(process.cwd(), "test/fixtures", `${name}.story.json`), "utf8"));

const raw = (): Record<string, unknown> => {
  const base = fixture("living-premise");
  return {
    ...base,
    roster: (base.roster as Array<Record<string, unknown>>).map((member) => (member.id === "harbourmaster"
      ? { ...member, relationships: [{ toward: "player", axes: ["trust"], range: [-5, 5] }, { toward: "keeper", axes: ["warmth"], range: [-5, 5] }] } : member)),
  };
};

const span = { messageId: 5, revision: "r1", span: [0, 8] as [number, number] };
const questEnd = (boundary: number, playerSpan = true): EffectRef => ({
  kind: "quest", id: "harbour", from: "active", to: "kept", boundary, messageId: boundary * 2, chapterId: null, visible: true, authored: true,
  causes: playerSpan ? [{ key: "boats_kept", value: true, playerSpan: span }] : [],
});

const sourcesWith = (patch: Partial<ChoiceSources> = {}): ChoiceSources => ({ log: [], refs: [], ledger: [], echoes: null, rumors: null, recordOn: true, tension: [], ...patch });

const engineAt = (story: NormalizedStory, writes: Array<Record<string, number>>) => {
  const engine = new StoryEngine({ now: () => 0 });
  engine.loadStory(story);
  let values: Record<string, number> = {};
  const stateLog = writes.map((write, index) => {
    const before = values;
    values = { ...values, ...write };
    return { boundary: index + 1, context: { lastMessageId: (index + 1) * 2 }, before: { blackboard: { values: before } }, after: { blackboard: { values } } } as unknown as BoundaryLogEntry;
  });
  const base = engine.serialize();
  const state = { ...base, boundary: writes.length, lastMessageId: writes.length * 2, blackboard: { ...base.blackboard, values: { ...base.blackboard.values, ...values } } };
  return { stateLog, serialize: () => state };
};

describe("v3.0 51 runtime sources", () => {
  const story = parseStoryOrThrow(raw()) as NormalizedStory;
  const trust = relationshipKey("harbourmaster", "player", "trust");
  const warmth = relationshipKey("harbourmaster", "keeper", "warmth");

  it("reads relationship moves since the last frontier, by card name, from the boundary log", () => {
    const engine = engineAt(story, [{ [trust]: 1 }, { [trust]: 3, [warmth]: -2 }, {}]);
    const state = engine.serialize();
    expect(relationshipMoves(story, engine.stateLog, state.blackboard.values, 1)).toEqual([
      { holder: "Maren", toward: "the player", axis: "trust", steps: 2 },
      { holder: "Maren", toward: "Ysolde", axis: "warmth", steps: -2 },
    ]);
    expect(relationshipMoves(story, engine.stateLog, state.blackboard.values, -1).map((move) => move.steps)).toEqual([3, -2]);
  });

  it("reads quest resolutions in range from the story record, with the player span as the cause; off when the record is off", () => {
    const rows = consequenceSources(story, sourcesWith({ refs: [questEnd(1), questEnd(4)] }), 2, 5);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ boundary: 4, id: "resolution:harbour", causes: [{ boundary: 4, ref: "boats_kept", playerSpan: span }] });
    expect(consequenceSources(story, sourcesWith({ refs: [questEnd(4)], recordOn: false }), 2, 5)).toEqual([]);
  });

  it("plans a choice: a player-caused resolution wins over a relationship move and the after-peak room", () => {
    const engine = engineAt(story, [{ [trust]: 0 }, { [trust]: 3 }, {}, {}]);
    const state = engine.serialize();
    const peak = TENSION_NUMERIC.critical;
    const tension = [{ messageId: 1, smoothed: peak }, { messageId: 2, smoothed: peak }, { messageId: 7, smoothed: 0 }];
    const choice = planDirectorChoice({
      story, state, frontierId: "liv_open", ids: { chatId: "c", storyId: "s" }, sources: sourcesWith({ refs: [questEnd(state.boundary)], log: engine.stateLog, tension }),
      unknownNames: [], scrub: (text) => text, prior: [],
    });
    expect(choice.candidates.map((candidate) => candidate.kind)).toEqual(["consequence", "relationship", "recover"]);
    expect(choice.chosen).toBe("w1");
    expect(choice.plannedAt).toBe(state.boundary);
    expect(choice.since).toBe(-1);
  });
});
