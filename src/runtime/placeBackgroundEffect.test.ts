const host = { background: "", chatId: "chat-a", calls: [] as string[] };

jest.mock("@services/STAPI", () => ({
  settingsAreLoaded: () => true,
  settingsReady: async () => {},
  observeNextSave: async () => ({ requested: true, status: 200, ok: true, timedOut: false }),
  readServerBoundary: async () => null,
  disableWIEntry: async () => ({ ok: true, changed: true }),
  enableWIEntry: async () => ({ ok: true, changed: true }),
  getContext: () => ({ groupId: "g-test", chat: [], chatId: host.chatId, extensionSettings: {}, chatMetadata: {}, characters: [] }),
  applyBackground: async (name: string) => { host.calls.push(name); host.background = name; return { ok: true, changed: true, from: "", to: name }; },
  samplerApi: () => "chat",
  readSamplerPreset: () => null,
  lorebookExists: () => true,
  executeSlashCommands: async () => ({ pipe: "" }),
  getActiveGroup: () => ({ id: "g1", disabled_members: [] }),
  resolveGroupMemberId: (name: string) => name,
  setGroupMembersDisabled: async () => ({ ok: true, group: "g1" }),
}));

import { parseStoryOrThrow, type EntryValue } from "@engine/index";
import { EffectsApplier } from "./effectsApplier";
import { SCENE_MOVED } from "./sceneBackground";
import type { RuntimeExtras, RuntimeSnapshot } from "./types";
import { testOwnership } from "../../test/findings/testOwnership";

const story = parseStoryOrThrow({
  id: "trail", title: "Trail", description: "",
  qualities: [{ key: "location", type: "enum", values: ["road", "forest", "camp"], source: "extractor", rubric: "Where is the party?" }],
  checkpoints: [
    { id: "travel", name: "Travel", objective: "", type: "anchor", start: true, effects: { background: "wagons.jpg" } },
    { id: "rest", name: "Rest", objective: "", type: "anchor" },
  ],
  transitions: [{ from: "travel", to: "rest", priority: 1, gate: { q: "location", op: "==", v: "camp" } }],
  roster: [],
  place_backgrounds: { road: "road day.jpg", forest: "forest path.jpg" },
});

const extras = () => ({
  requirements: { ready: false }, firedNpcReplies: {}, firedNpcRepliesAt: {}, lastSelfInjectionMessageId: null, lastAppliedCheckpointId: null,
  updatedAt: "x", ui: { announceTransitions: false }, effects: { ledger: [], cast: [] },
}) as unknown as RuntimeExtras;

const applier = (entry: EntryValue, persist: () => Promise<void> = async () => {}) => new EffectsApplier(testOwnership(), {
  reads: { read: (target) => (target.kind === "background" ? { name: host.background } : null) },
  persist,
  placeEntry: () => entry,
});

const scope = (boundary: number, messageId: number) => ({ checkpointId: "travel", boundary, messageId });
const owned = { stillOwns: () => true };
const at = (location: string) => ({ blackboard: { location } }) as unknown as RuntimeSnapshot;

beforeEach(() => {
  host.background = "";
  host.chatId = "chat-a";
  host.calls = [];
});

describe("place backgrounds at the host edge (playtest C23)", () => {
  it("a boundary that moves the party to a mapped place switches the background once, through the ledger", async () => {
    const effects = applier({ known: true, value: "road" });
    const state = extras();
    await effects.sceneBackground(story, story.checkpointById.travel, state, { location: "forest" }, scope(4, 9), owned);
    await effects.sceneBackground(story, story.checkpointById.travel, state, { location: "forest" }, scope(5, 11), owned);
    expect(host.calls).toEqual(["forest path.jpg"]);
    expect(state.effects.ledger).toEqual([expect.objectContaining({
      effect: "background", target: { kind: "background" }, before: { name: "" }, after: { name: "forest path.jpg" }, checkpointId: "travel", boundary: 4, messageId: 9, status: "applied",
    })]);
  });

  it("a boundary that does not change the place leaves a background switched by hand alone", async () => {
    const effects = applier({ known: true, value: "road" });
    const state = extras();
    await effects.sceneBackground(story, story.checkpointById.travel, state, { location: "forest" }, scope(4, 9), owned);
    host.background = "chosen by hand.jpg";
    await effects.sceneBackground(story, story.checkpointById.travel, state, { location: "forest" }, scope(5, 11), owned);
    expect(host.calls).toEqual(["forest path.jpg"]);
    await effects.sceneBackground(story, story.checkpointById.travel, state, { location: "road" }, scope(6, 13), owned);
    expect(host.calls).toEqual(["forest path.jpg", "wagons.jpg"]);
  });

  it("walking back to where the beat began brings the beat's own background back", async () => {
    host.background = "forest path.jpg";
    await applier({ known: true, value: "road" }).sceneBackground(story, story.checkpointById.travel, extras(), { location: "road" }, scope(6, 13), owned);
    expect(host.calls).toEqual(["wagons.jpg"]);
  });

  it("an unmapped place or no open chat writes nothing to the host", async () => {
    const state = extras();
    await applier({ known: true, value: "road" }).sceneBackground(story, story.checkpointById.rest, state, { location: "camp" }, scope(1, 1), owned);
    expect(state.effects.ledger).toEqual([]);
    host.chatId = "";
    await applier({ known: true, value: "road" }).sceneBackground(story, story.checkpointById.travel, state, { location: "forest" }, scope(1, 1), owned);
    expect(host.calls).toEqual([]);
    expect(state.effects.ledger).toEqual([]);
  });

  it("a chat that moves during the write-ahead save gets no background, and the row says why", async () => {
    let owns = true;
    const state = extras();
    await applier({ known: true, value: "road" }, async () => { owns = false; })
      .sceneBackground(story, story.checkpointById.travel, state, { location: "forest" }, scope(2, 3), { stillOwns: () => owns });
    expect(host.calls).toEqual([]);
    expect(state.effects.ledger).toEqual([expect.objectContaining({ status: "failed", reason: SCENE_MOVED })]);
  });

  it("control: a run that still owns the chat after the save writes", async () => {
    await applier({ known: true, value: "road" }, async () => {})
      .sceneBackground(story, story.checkpointById.travel, extras(), { location: "forest" }, scope(2, 3), { stillOwns: () => true });
    expect(host.calls).toEqual(["forest path.jpg"]);
  });

  it("reopening the chat shows the background for where the party is, not only the beat's", async () => {
    const state = extras();
    await applier({ known: true, value: "road" }).applyCheckpoint(story, story.checkpointById.travel, state, at("forest"), "hydrate", ["travel"]);
    expect(host.calls).toEqual(["forest path.jpg"]);
    await applier({ known: true, value: "road" }).applyCheckpoint(story, story.checkpointById.travel, state, at("road"), "hydrate", ["travel"]);
    expect(host.calls).toEqual(["forest path.jpg", "wagons.jpg"]);
  });
});
