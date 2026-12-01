jest.mock("@services/STAPI", () => ({
  settingsAreLoaded: () => true,
  settingsReady: async () => {},
}));

import { StoryEngine, type EngineState, type NormalizedStory, type Story } from "@engine/index";
import { mergeExpansions } from "@generation/merge";
import { heldOnArrival } from "@generation/revalidate";
import type { ExpansionCacheEntry, ExpansionRuntimeState, GeneratedBeat } from "@generation/types";
import { ExpansionCoordinator, HELD_ATTEMPTS } from "./expansionCoordinator";
import { testOwnership } from "../../../test/findings/testOwnership";

const RAW: Story = {
  id: "c-entry-held",
  title: "Held",
  description: "74 C-entry case 1 shape: a chain generated early, its first beat gated on a value the player sets before entering it.",
  qualities: [
    { key: "ledger_open", type: "bool", source: "extractor", rubric: "Ledger open?" },
    { key: "route", type: "string", source: "extractor", rubric: "Which route?" },
    { key: "set_out", type: "bool", source: "extractor", rubric: "Set out?" },
  ],
  checkpoints: [
    { id: "hall", name: "Hall", objective: "Choose.", type: "anchor", start: true },
    { id: "way", name: "Way", objective: "Bridge.", type: "intermediate" },
    { id: "road", name: "Road", objective: "Travel.", type: "anchor" },
  ],
  transitions: [
    { from: "hall", to: "way", priority: 0, gate: { q: "ledger_open", op: "==", v: true } },
    { from: "way", to: "road", priority: 1, gate: { q: "progress_toward_road", op: ">=", v: 1 } },
  ],
  roster: [],
} as unknown as Story;

const KEY = "hall->way->road";
const outcome = (q: string, v: string | boolean, progress = false) => ({ label: "go", gate: { q, op: "==", v }, deltas: [{ q, v }], ...(progress ? { progress: { anchor: "road", amount: 1 } } : {}) });
const beat = (q: string, v: string | boolean, progress = false) => ({ objective: "Go on.", guidance: "Go.", tension_target: "tense", outcomes: [outcome(q, v, progress)] }) as unknown as GeneratedBeat;

const entry = (patch: Partial<ExpansionCacheEntry> = {}): ExpansionCacheEntry => ({
  key: KEY, kind: "chain", status: "inserted", contract: 2, sourceCheckpointId: "hall", stubId: "way", targetAnchorId: "road",
  basis: {}, blackboardVersionSum: 0, beats: [beat("route", "north", true), beat("set_out", true)], needsReview: false, verdicts: [],
  codeCheck: { ok: true, issues: [], progressTotal: 1 }, insertedCheckpointIds: ["gen_way_1", "gen_way_2"], lastError: null, attempts: 1,
  origin: "active", updatedAt: "", ...patch,
}) as unknown as ExpansionCacheEntry;

const harness = (seed: ExpansionCacheEntry = entry()) => {
  const engine = new StoryEngine({ now: () => 1000 });
  const expansion: ExpansionRuntimeState = { entries: { [KEY]: seed }, scheduler: { queueDepth: 0, inFlight: false, lastError: null } };
  let story: NormalizedStory = mergeExpansions(RAW, expansion.entries);
  engine.loadStory(story);
  const coordinator = new ExpansionCoordinator({ hosts: { player: { getPlayerName: () => "Max" } }, ownership: testOwnership(),
    getStory: () => story,
    getStoryRaw: () => RAW,
    getState: () => engine.serialize() as EngineState,
    getExpansion: () => expansion,
    model: async () => ({ text: "", finish: "stop" }),
    getCanon: () => "",
    getFactTexts: () => [],
    replaceStory: (next: NormalizedStory) => { story = next; engine.replaceGraph(next); },
    setStatus: () => undefined,
    persist: async () => undefined,
    notify: () => undefined,
  } as never);
  let message = 0;
  const commit = (deltas: Array<{ q: string; v: boolean | string }>) => {
    coordinator.revalidateInserted();
    engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas });
    message += 2;
    const result = engine.commitBoundary({ lastMessageId: message, chatLength: message + 1, lastPlayerMessageId: message - 1 });
    coordinator.revalidateInserted();
    return result;
  };
  return { engine, expansion, coordinator, commit, story: () => story };
};

describe("74 C-entry D2: a generated beat whose gate already holds before the chain is entered is refused at apply time", () => {
  it("control (the defect): unchecked, the chain is entered and its first beat passes one boundary later on the old value", () => {
    const engine = new StoryEngine({ now: () => 1000 });
    engine.loadStory(mergeExpansions(RAW, { [KEY]: entry() }));
    engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: [{ q: "route", v: "north" }] });
    engine.commitBoundary({ lastMessageId: 2, chatLength: 3, lastPlayerMessageId: 1 });
    engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: [{ q: "ledger_open", v: true }] });
    expect(engine.commitBoundary({ lastMessageId: 4, chatLength: 5, lastPlayerMessageId: 3 }).activeCheckpointId).toBe("gen_way_1");
    expect(engine.commitBoundary({ lastMessageId: 6, chatLength: 7, lastPlayerMessageId: 5 }).activeCheckpointId).toBe("gen_way_2");
  });

  it("names the beat whose gate holds against the blackboard plus the entry gate's pins", () => {
    const story = mergeExpansions(RAW, { [KEY]: entry() });
    expect(heldOnArrival(story, entry(), { route: "north" })).toEqual([
      "beat 1 outcome 'go' gate route == \"north\" already holds when the beat starts, so the beat would pass without being played",
    ]);
    expect(heldOnArrival(story, entry({ beats: [beat("route", "north", true), beat("ledger_open", true)] }), {})).toEqual([
      "beat 2 outcome 'go' gate ledger_open == true already holds when the beat starts, so the beat would pass without being played",
    ]);
  });

  it("control: nothing is held while no beat gate holds yet, or for an encounter pool", () => {
    const story = mergeExpansions(RAW, { [KEY]: entry() });
    expect(heldOnArrival(story, entry(), { route: "south" })).toEqual([]);
    expect(heldOnArrival(story, entry({ kind: "encounters" }), { route: "north" })).toEqual([]);
  });

  it("stales the chain the boundary its first beat's gate comes true, so the player enters the stub, not a beat that passes unplayed", () => {
    const h = harness();
    expect(h.commit([{ q: "route", v: "north" }]).activeCheckpointId).toBe("hall");
    expect(h.expansion.entries[KEY]).toMatchObject({ status: "stale", staledAt: { from: "inserted", held: true } });
    expect(h.expansion.entries[KEY].lastError).toContain("beat 1 outcome 'go' gate route == \"north\" already holds");
    expect(h.story().checkpointById.gen_way_1).toBeUndefined();
    expect(h.commit([{ q: "ledger_open", v: true }]).activeCheckpointId).toBe("way");
  });

  it("control: a chain whose gates do not hold stays inserted and is entered as before", () => {
    const h = harness();
    expect(h.commit([{ q: "route", v: "south" }]).activeCheckpointId).toBe("hall");
    expect(h.expansion.entries[KEY].status).toBe("inserted");
    expect(h.commit([{ q: "ledger_open", v: true }]).activeCheckpointId).toBe("gen_way_1");
  });

  it("control: a chain already played is not staled once its own beats made their gates true", () => {
    const h = harness();
    expect(h.commit([{ q: "ledger_open", v: true }]).activeCheckpointId).toBe("gen_way_1");
    expect(h.commit([{ q: "route", v: "north" }]).activeCheckpointId).toBe("gen_way_2");
    expect(h.commit([{ q: "set_out", v: true }]).activeCheckpointId).toBe("road");
    h.commit([]);
    expect(h.expansion.entries[KEY].status).toBe("inserted");
  });

  it("a chain staled as held is written again on the next boundary at its source, up to the attempt cap", () => {
    const h = harness();
    h.commit([{ q: "route", v: "north" }]);
    const schedule = jest.fn();
    h.coordinator.scheduleForActive(schedule);
    expect(schedule).toHaveBeenCalledWith("expand:way", expect.any(Function));
    expect(h.expansion.entries[KEY]).toMatchObject({ status: "queued", attempts: 1 });
  });

  it("control: a chain staled for drift is not re-queued, and a held one at the cap is not either", () => {
    const drift = harness(entry({ status: "stale", staledAt: { boundary: 0, from: "inserted" } }));
    const schedule = jest.fn();
    drift.coordinator.scheduleForActive(schedule);
    expect(schedule).not.toHaveBeenCalled();
    const capped = harness(entry({ status: "stale", attempts: HELD_ATTEMPTS, staledAt: { boundary: 0, from: "inserted", held: true } }));
    capped.coordinator.scheduleForActive(schedule);
    expect(schedule).not.toHaveBeenCalled();
    expect(capped.expansion.entries[KEY].status).toBe("stale");
  });

  it("a rollback before the boundary that staled it restores the chain, and replay stales it again", () => {
    const h = harness();
    h.commit([{ q: "route", v: "north" }]);
    expect(h.coordinator.restoreStaledAfter(0)).toBe(1);
    expect(h.expansion.entries[KEY].status).toBe("inserted");
    h.coordinator.revalidateInserted();
    expect(h.expansion.entries[KEY]).toMatchObject({ status: "stale", staledAt: { held: true } });
  });
});
