import { textModel } from "../../../test/support/modelCall";
import { parseStoryOrThrow, type EngineState } from "@engine/index";
import { CURATOR_SECRET_REFUSAL, type CuratorProposalRecord } from "@stagecraft/index";
import type { HostScannableEntry } from "@services/STAPI";
import { StagecraftCoordinator, type StagecraftCoordinatorDeps } from "./stagecraftCoordinator";
import { createStagecraft } from "../extras";
import { applyLoreOverlay, OVERLAY_UID_BASE } from "../loreOverlay";
import { mintToken, tokenMatches, type RunContext, type RunToken } from "../runToken";
import type { StagecraftRuntimeState } from "../types";

const MILL = "The mill wheel turns.";
const WELL = "The well is dry. {{// so:protect}}Never refill it.{{// so:end}}";

const book = {
  entries: {
    1: { uid: 1, comment: "The mill", content: MILL, key: ["mill"], disable: false },
    2: { uid: 2, comment: "The well", content: WELL, key: ["well"], disable: false },
  },
};

const fileWriters = {
  updateWIEntryByUid: jest.fn(), restoreWIEntryAt: jest.fn(), createWIEntry: jest.fn(), deleteWIEntryAt: jest.fn(), readWIEntry: jest.fn(), readWIEntryAt: jest.fn(),
};
const curatorHost = { ...fileWriters, loadLorebook: jest.fn(async (name: string) => (name === "Vale Lore" ? book : null)) };

const story = () => parseStoryOrThrow({
  id: "overlay-fixture",
  title: "Vale",
  description: "Two playthroughs.",
  qualities: [{ key: "left", type: "bool", source: "extractor", rubric: "Left the vale?" }],
  checkpoints: [{ id: "cp1", name: "The vale", objective: "Look around", type: "anchor", start: true }],
  transitions: [],
  roster: [],
  stagecraft: { lorebooks: ["Vale Lore"] },
});

const engineState = { activeCheckpointId: "cp1", boundary: 10, lastMessageId: 20, blackboard: { values: {}, versions: {}, latched: {} }, visitedAnchors: ["cp1"] } as unknown as EngineState;

const chat = (chatId: string, options: { secret?: (text: string) => boolean; model?: jest.Mock } = {}) => {
  let state: StagecraftRuntimeState = { ...createStagecraft(), settings: { ...createStagecraft().settings, curatorEnabled: true, acceptMode: "auto" } };
  const model = options.model ?? jest.fn(async () => "NONE");
  const context = (): RunContext => ({ chatId, storyId: "overlay-fixture", storyHash: "h1", sessionEpoch: 1, windowRevision: 0, lowestMutatedMessageId: null });
  const coordinator = new StagecraftCoordinator({
    hosts: { prompt: { setStoryExtensionPrompt: jest.fn(), clearStoryExtensionPrompt: jest.fn() }, chat: { chatRows: () => [] }, player: { getPlayerName: () => "Wren" }, curator: curatorHost } as never,
    getStory: story,
    getState: () => engineState,
    getStagecraft: () => state,
    setStagecraft: (next) => { state = next; },
    model: textModel(model),
    getCanon: () => "",
    getOpenArcs: () => [],
    ...(options.secret ? { restatesSecret: options.secret } : {}),
    journal: () => undefined,
    persist: async () => undefined,
    notify: () => undefined,
    ownership: { mint: () => mintToken(context()), check: (token: RunToken) => tokenMatches(context(), token) },
    overlay: { rows: () => state.overlay ?? [], setRows: (overlay) => { state = { ...state, overlay }; } },
  } as StagecraftCoordinatorDeps);
  const curate = async (response: string) => {
    model.mockResolvedValueOnce(response);
    const outcome = await coordinator.runCuratorPass();
    await coordinator.applyAccepted();
    return outcome.record;
  };
  const scope = async () => Object.fromEntries((await coordinator.readScope()).map((view) => [view.comment, view.content]));
  return { coordinator, curate, scope, state: () => state, plant: (record: CuratorProposalRecord) => { state = { ...state, proposals: [record] }; } };
};

const scanOf = (rows: StagecraftRuntimeState["overlay"]) => {
  const global: HostScannableEntry[] = Object.values(book.entries).map((entry) => ({ ...entry, world: "Vale Lore" }));
  applyLoreOverlay([global, [], [], []], rows ?? []);
  return Object.fromEntries(global.map((entry) => [entry.comment ?? "", entry.content]));
};

const plantCreate = (): CuratorProposalRecord => ({
  id: "wi-create", curator: "wi", at: "2026-12-05T10:00:00.000Z", boundary: 10, messageId: 20, checkpointId: "cp1", reason: "curator", summary: "A new place.", mode: "auto", dropped: [],
  ops: [{ op: { kind: "create", lorebook: "Vale Lore", comment: "The ferry inn", keys: ["ferry inn"], text: "A low inn by the ferry." }, status: "accepted" }],
  provenance: { source: "curator", messageId: 20, boundary: 10, pass: "wi-curator:test", inputs: [], validity: "live" },
});

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  for (const writer of Object.values(fileWriters)) expect(writer).not.toHaveBeenCalled();
  expect(book.entries[1].content).toBe(MILL);
  expect(book.entries[2].content).toBe(WELL);
});

describe("v3.0 77: curator writes are a per-chat overlay, never the shared book", () => {
  it("two chats of one story: one chat's patch reaches its own scope and scans only", async () => {
    const first = chat("chat-a");
    const second = chat("chat-b");
    await first.curate("[rewrite] The mill || The mill burned down in the night.");
    expect(first.state().overlay).toEqual([expect.objectContaining({ lorebook: "Vale Lore", uid: 1, content: "The mill burned down in the night." })]);
    expect((await first.scope())["The mill"]).toBe("The mill burned down in the night.");
    expect((await second.scope())["The mill"]).toBe(MILL);
    expect(scanOf(first.state().overlay)["The mill"]).toBe("The mill burned down in the night.");
    expect(scanOf(second.state().overlay)["The mill"]).toBe(MILL);
    await second.curate("[rewrite] The mill || The mill was sold to a stranger.");
    expect(scanOf(first.state().overlay)["The mill"]).toBe("The mill burned down in the night.");
    expect(scanOf(second.state().overlay)["The mill"]).toBe("The mill was sold to a stranger.");
  });

  it("a rollback past the write drops the chat's row, so the authored text is back", async () => {
    const run = chat("chat-a");
    await run.curate("[rewrite] The mill || The mill burned down in the night.");
    expect(await run.coordinator.revertAppliedSince(20)).toBe(1);
    expect(run.state().overlay ?? []).toEqual([]);
    expect((await run.scope())["The mill"]).toBe(MILL);
  });

  it("a protected span is never rewritten, in the overlay either", async () => {
    const run = chat("chat-a");
    await run.curate("[rewrite] The well || The well overflows.");
    expect(run.state().overlay ?? []).toEqual([]);
    expect((await run.scope())["The well"]).toBe(WELL);
  });

  it("a change that restates a held secret is refused at apply time and leaves the overlay empty", async () => {
    const run = chat("chat-a", { secret: (text) => text.includes("burned") });
    await run.curate("[rewrite] The mill || The mill burned down in the night.");
    expect(run.state().proposals.at(-1)?.ops[0]).toMatchObject({ status: "failed", message: CURATOR_SECRET_REFUSAL });
    expect(run.state().overlay ?? []).toEqual([]);
  });

  it("a create is an overlay entry of its own chat, scanned there only, and a rollback removes it", async () => {
    const first = chat("chat-a");
    const second = chat("chat-b");
    first.plant(plantCreate());
    expect(await first.coordinator.applyAccepted()).toBe(1);
    expect(first.state().overlay).toEqual([expect.objectContaining({ uid: OVERLAY_UID_BASE, comment: "The ferry inn", created: true })]);
    expect((await first.scope())["The ferry inn"]).toBe("A low inn by the ferry.");
    expect((await second.scope())["The ferry inn"]).toBeUndefined();
    expect(scanOf(first.state().overlay)["The ferry inn"]).toBe("A low inn by the ferry.");
    expect(scanOf(second.state().overlay)["The ferry inn"]).toBeUndefined();
    expect(await first.coordinator.revertAppliedSince(20)).toBe(1);
    expect(first.state().overlay).toEqual([]);
  });
});
