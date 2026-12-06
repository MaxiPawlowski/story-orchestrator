/**
 * @jest-environment jsdom
 */
// v2.4 plan 01 T6: the wiring in runtime/index.ts, driven through the REAL startRuntime. Every block
// that belongs to "this reply" (the drafted member's private block, the nudge, the warden note) used
// to be cleared on every GENERATION_ENDED/STOPPED, including a nested quiet run's and another
// extension's `{source}` emit. They now follow the outermost loud generation.

const mockWired = new Map<string, (...args: unknown[]) => unknown>();
const mockScans: { activated?: (entries: unknown[]) => void } = {};

jest.mock("@services/STAPI", () => ({
  listConnectionProfiles: () => [],
  settingsAreLoaded: () => true,
  observeSamplerPayloads: () => () => undefined,
  installScanGating: () => ({ reassert: () => undefined, ordered: false, dispose: () => undefined, scans: () => 0 }),
  onGroupEdited: () => () => undefined,
  onLorebookListChanged: () => () => undefined,
  installStoryLoreScan: () => ({ reassert: () => undefined, ordered: false, dispose: () => undefined }),
  loadScanLorebook: async () => null,
  listGlobalLorebooks: () => [],
  deactivateGlobalLorebook: async () => ({ ok: true, name: "" }),
  observeWorldInfoScanDone: () => () => undefined,
  readWorldInfoBudgetCap: () => null,
  observeWorldInfoScans: (observers: { activated?: (entries: unknown[]) => void }) => {
    mockScans.activated = observers.activated;
    return { reassert: () => undefined, ordered: false, dispose: () => { mockScans.activated = undefined; } };
  },
  loadedEntries: () => [],
  readProfileContextLimit: () => ({ value: 8192, source: "default", reason: "no memory model profile is selected" }),
  countTokens: async (text: string) => Math.ceil(text.length / 4),
  settingsReady: async () => {},
  observeNextSave: async () => ({ requested: true, status: 200, ok: true, timedOut: false }),
  readServerBoundary: async () => null,
  getContext: () => ({ chat: [{}, {}, {}, {}], chatId: "chat-a", extensionSettings: {}, chatMetadata: {}, characters: [], groups: [] }),
  registerHostMacro: () => {},
  unregisterHostMacro: () => {},
  startSaveWatcherSurface: () => () => {},
  watchPendingWorldSaves: () => () => {},
  loadHostOverrides: async () => ({ installHostOverrides: () => [] }),
  installDraftGuard: () => () => {},
  subscribeToHostEventFirst: () => ({ off: () => {}, place: () => {} }),
  subscribeToHostEvents: (entries: Array<{ eventName: string; handler: (...args: unknown[]) => unknown }>) => {
    if (!entries.some((entry) => entry.eventName === "GROUP_MEMBER_DRAFTED")) return () => {};
    for (const entry of entries) mockWired.set(entry.eventName, entry.handler);
    return () => mockWired.clear();
  },
  judgeTransport: async () => ({ model: null, answers: null }),
  judgeStatus: async () => null,
  getPlayerName: () => "Max",
  getActiveGroup: () => null,
  getActiveCharacterId: () => null,
  getCharacterNameById: () => null,
  getScannableEntries: async () => [],
  forceActivateEntries: async () => true,
  setStoryExtensionPrompt: () => {},
  clearStoryExtensionPrompt: () => {},
  executeSlashCommands: async () => ({ pipe: "" }),
  willAddUserMessage: () => false,
  readInjectedPromptBlocks: () => [],
  readExtensionPromptBlocks: () => ({ own: [], foreign: [] }),
  readPromptBudget: () => ({ ok: false, reason: "no host in this test" }),
  readPromptBuckets: () => ({ ok: false, reason: "no host in this test" }),
  readReasoningTags: () => [],
  rearmHostMacros: () => 0,
  showTextPopup: async () => undefined,
  noteHostSettingsLoaded: () => {},
}));

import { runtimeManager } from "./runtimeManager";

const emit = async (name: string, ...args: unknown[]) => { await mockWired.get(name)?.(...args); };

describe("runtime/index.ts generation wiring (v2.4 plan 01 T6)", () => {
  let spies: Record<string, jest.SpyInstance>;

  beforeEach(async () => {
    await (await import("./lorePort")).loadLoreKit();
    await (await import("./wiringPort")).loadWiringKit();
    const { startRuntime } = await import("./index");
    startRuntime();
    spies = {
      started: jest.spyOn(runtimeManager, "onGenerationStarted").mockImplementation(() => {}),
      capture: jest.spyOn(runtimeManager, "capturePayload").mockImplementation(() => null as never),
      clear: jest.spyOn(runtimeManager, "clearPrivateInjection").mockImplementation(() => {}),
      nudge: jest.spyOn(runtimeManager, "clearCopilotNudge").mockImplementation(() => {}),
      drafted: jest.spyOn(runtimeManager, "onMemberDrafted").mockImplementation(() => {}),
      commit: jest.spyOn(runtimeManager, "commitContinuityNote").mockImplementation(() => {}),
    };
  });

  afterEach(async () => {
    const { stopRuntime } = await import("./index");
    stopRuntime();
    jest.restoreAllMocks();
  });

  it("a nested quiet run's ENDED re-applies the drafted member's block instead of clearing it; the render closes", async () => {
    await emit("GENERATION_STARTED", "normal", {}, false);
    expect(spies.started).toHaveBeenCalledTimes(1);
    expect(spies.capture).toHaveBeenCalledTimes(1);
    await emit("GROUP_MEMBER_DRAFTED", 2);
    expect(spies.drafted).toHaveBeenCalledTimes(1);
    await emit("GENERATION_STARTED", "quiet", { force_chid: 2 }, false);
    expect(spies.started).toHaveBeenLastCalledWith("quiet");
    expect(spies.capture).toHaveBeenCalledTimes(1);
    await emit("GENERATION_ENDED", 4);
    expect(spies.clear).toHaveBeenCalledTimes(1);
    expect(spies.nudge).not.toHaveBeenCalled();
    expect(spies.commit).not.toHaveBeenCalled();
    expect(spies.drafted).toHaveBeenCalledTimes(2);
    expect(spies.drafted).toHaveBeenLastCalledWith(2);
    expect(spies.clear.mock.invocationCallOrder[0]).toBeLessThan(spies.drafted.mock.invocationCallOrder[1]);
    await emit("MESSAGE_RECEIVED", 4, "normal");
    expect(spies.clear).toHaveBeenCalledTimes(2);
    expect(spies.nudge).toHaveBeenCalledTimes(1);
    expect(spies.commit).toHaveBeenCalledWith(true, 4);
  });

  it("another extension's {source} STARTED/ENDED/STOPPED touch nothing", async () => {
    await emit("GENERATION_STARTED", "normal", {}, false);
    const payload = { source: "guided-generations" };
    await emit("GENERATION_STARTED", payload);
    await emit("GENERATION_ENDED", payload);
    await emit("GENERATION_STOPPED", payload);
    expect(spies.started).toHaveBeenCalledTimes(1);
    expect(spies.clear).not.toHaveBeenCalled();
    expect(spies.commit).not.toHaveBeenCalled();
  });

  it("v2.4 plan 05 T12: a loud generation's scans fill one evidence slot, tagged by the innermost run, settled by the render", async () => {
    await emit("GENERATION_STARTED", "normal", {}, false);
    mockScans.activated?.([{ world: "Ruins", uid: 1, comment: "CP1 Road" }]);
    await emit("GENERATION_STARTED", "quiet", { force_chid: 2 }, false);
    mockScans.activated?.([{ world: "Lore", uid: 4, comment: "NPC - Ellie" }]);
    await emit("GENERATION_ENDED", 4);
    expect(globalThis.storyOrchestratorLoreEvidence?.slotsForChat()).toEqual([]);
    await emit("MESSAGE_RECEIVED", 4, "normal");
    const last = globalThis.storyOrchestratorLoreEvidence?.view(null, null).last;
    expect(last?.rendered).toBe(true);
    expect(last?.scanCount).toBe(2);
    expect(last?.nestedScans).toBe(1);
  });

  it("control: a quiet outermost opens no slot, so its scans are not a reply's evidence", async () => {
    await emit("GENERATION_STARTED", "quiet", {}, false);
    mockScans.activated?.([{ world: "Lore", uid: 4, comment: "NPC - Ellie" }]);
    await emit("GENERATION_ENDED", 4);
    expect(globalThis.storyOrchestratorLoreEvidence?.slotsForChat()).toEqual([]);
  });

  it("v2.5 batch 2 J8.10: after a group quiet (e.g. Summarize) the next loud generation is opened, not nested, so its blocks are set", async () => {
    await emit("GENERATION_STARTED", "quiet", { quiet_prompt: "Summarize" }, false);
    await emit("GROUP_MEMBER_DRAFTED", 3);
    await emit("GENERATION_STARTED", "quiet", { quiet_prompt: "Summarize" }, false);
    await emit("GENERATION_ENDED", 4);
    await emit("GROUP_WRAPPER_FINISHED", { selected_group: "g1", type: "quiet" });
    spies.started.mockClear();
    await emit("GENERATION_STARTED", "normal", {}, false);
    expect(spies.started).toHaveBeenCalledWith("normal");
  });

  it("STOPPED closes the outermost without spending the note", async () => {
    await emit("GENERATION_STARTED", "normal", {}, false);
    await emit("GENERATION_STOPPED");
    expect(spies.clear).toHaveBeenCalledTimes(1);
    expect(spies.commit).toHaveBeenCalledWith(false, undefined);
    expect(spies.nudge).not.toHaveBeenCalled();
  });

  it("harvest 2026-11-08: the author nudge waits through an ENDED with no reply and is spent by the reply that renders", async () => {
    await emit("GENERATION_STARTED", "normal", {}, false);
    await emit("GENERATION_ENDED", 4);
    expect(spies.clear).toHaveBeenCalledTimes(1);
    expect(spies.nudge).not.toHaveBeenCalled();
    await emit("GENERATION_STARTED", "normal", {}, false);
    await emit("MESSAGE_RECEIVED", 4, "normal");
    expect(spies.nudge).toHaveBeenCalledTimes(1);
  });
});
