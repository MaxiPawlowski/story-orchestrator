import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PLAYER_ATTEMPTS_CLAUSE, objectiveClause } from "@engine/index";
import type { SharedReadAudit } from "@extraction/index";
import { executeSlashCommands, getActiveGroup, startGroupVoiceAt } from "@services/STAPI";
import { GUIDANCE_PREAMBLE } from "@pacing/guidance";
import { RuntimeManager } from "./runtimeManager";
import { BLOB_VERSION } from "./persistence";
import { defaultInlineSettings } from "./settingsModel";
import { setGlobalSettings } from "./settingsStore";
import { defaultChatElements, defaultPresenceSettings } from "./displayToggles";
import { control } from "../../test/findings/ledger";
import { carriesInto, INJECTION_REGISTRY, type InjectionSpec } from "@constants/injectionRegistry";
import { GenerationLifecycle } from "./generationLifecycle";

const mockExtensionPrompts: Record<string, { value: string; depth: number }> = {};
const mockLorebooks: Record<string, Record<string, boolean>> = {};
const mockSwitchEntries = (lorebook: string, comments: string | string[], enabled: boolean) => {
  [comments].flat().forEach((comment) => { if (mockLorebooks[lorebook] && comment in mockLorebooks[lorebook]) mockLorebooks[lorebook][comment] = enabled; });
  return true;
};
const mockSwitchHook: { side: "enable" | "disable"; run: () => void } [] = [];
const mockSwitchPlan = (lorebook: string, plan: { enable?: string[]; disable?: string[] }) => {
  const hook = mockSwitchHook.findIndex((entry) => plan[entry.side]?.length);
  if (hook >= 0) mockSwitchHook.splice(hook, 1)[0].run();
  mockSwitchEntries(lorebook, plan.disable ?? [], false);
  mockSwitchEntries(lorebook, plan.enable ?? [], true);
  return { ok: true, changed: true };
};
const mockPopupCloses = { count: 0 };
const mockContext = {
  chat: [] as Array<{ mes: string; name?: string; is_user?: boolean }>,
  chatId: "chat-a" as string | undefined,
  groupId: "g-test" as string | null,
  chatMetadata: {} as Record<string, unknown>,
  extensionSettings: {} as Record<string, Record<string, unknown>>,
  saveMetadata: jest.fn(async () => undefined),
  saveMetadataDebounced: jest.fn(),
  saveSettingsDebounced: jest.fn(),
};

jest.mock("@services/STAPI", () => {
  const getActiveGroupMock = jest.fn((): { members: string[]; disabled_members?: string[] } | null => null);
  const resolveGroupMemberIdMock = (identifier: string) => {
    const group = getActiveGroupMock();
    const search = identifier.trim().toLowerCase();
    if (!group || !search) return null;
    const byAvatar = group.members.find((member) => member.toLowerCase() === search);
    if (byAvatar) return byAvatar;
    const found = group.members.find((member) => member.replace(/\.[a-z0-9]+$/i, "").toLowerCase() === search);
    return found ?? null;
  };
  return {
    getContext: () => mockContext,
    readLoreBindings: () => ({ global: [], chat: null, persona: null, characters: [] }),
    watchHostChatMove: () => () => undefined,
    guardHostStream: () => ({ halt: () => false, release: () => undefined }),
    groupMemberPosition: () => ({ ok: true, position: 0 }),
    saveOpenChat: async () => { await (mockContext).saveMetadata?.(); return { ok: true as const, chatId: "" }; },
    setStoryExtensionPrompt: (key: string, text: string, depth: number) => { mockExtensionPrompts[key] = { value: text, depth }; },
    clearStoryExtensionPrompt: (key: string) => { delete mockExtensionPrompts[key]; },
    applyCharacterAN: jest.fn(async () => undefined),
    clearCharacterAN: jest.fn(async () => undefined),
    applyTextGenPresetRuntime: jest.fn(),
    findTextGenPreset: jest.fn(() => null),
    setWIEntriesState: jest.fn(async (lorebook: string, plan: { enable?: string[]; disable?: string[] }) => mockSwitchPlan(lorebook, plan)),
    lorebookExists: (name: string) => Boolean(mockLorebooks[name]),
    upsertWIEntry: jest.fn(async () => "created"),
    ensureLorebook: jest.fn(async (name: string) => ({ name, created: false })),
    loadLorebook: jest.fn(async () => ({ name: "mirror", entries: {} })),
    bindChatLorebook: jest.fn(() => ({ bound: false, previous: null })),
    countTokens: jest.fn(async (text: string) => Math.ceil((text?.length ?? 0) / 4)),
    readProfileContextLimit: () => ({ value: 32768, source: "preset" }),
    vectorInsert: jest.fn(async () => undefined),
    vectorQuery: jest.fn(async () => []),
    vectorPurge: jest.fn(async () => undefined),
    DEFAULT_VECTOR_SOURCE: "transformers",
    executeSlashCommands: jest.fn(async () => true),
    postOwnComment: jest.fn(async (text: string) => {
      const stapi = jest.requireMock("@services/STAPI") as { executeSlashCommands: (command: string, options: unknown) => Promise<unknown> };
      const { quoteSlashArg } = jest.requireActual("@utils/string") as { quoteSlashArg: (value: string) => string };
      return (await stapi.executeSlashCommands(`/comment compact=true raw=false ${quoteSlashArg(text)}`, { silent: true })) ? { ok: true, marked: 1 } : { ok: false, reason: "refused" };
    }),
    startGroupVoiceAt: jest.fn(async () => ({ ok: true })),
    isHostGenerating: () => false,
    setGroupMembersDisabled: jest.fn(async () => ({ ok: true, group: "g1" })),
    // v2.3 plan 06: the settings gate and the save evidence. The observation answers "a save went out
    // and was accepted" unless a test says otherwise, because that is the ordinary case every test
    // written before the seam existed assumed.
    settingsAreLoaded: () => true,
    saveSettingsSoon: () => ({ ok: true, queued: true }),
    settingsReady: async () => {},
    observeNextSave: jest.fn(async () => ({ requested: true, status: 200, ok: true, timedOut: false })),
    readServerBoundary: async () => null,
    applyPreset: jest.fn(() => ({ ok: true, name: "P" })),
    presetBackend: () => "textgenerationwebui",
    readAppliedPreset: () => null,
    getActiveGroup: getActiveGroupMock,
    resolveGroupMemberId: resolveGroupMemberIdMock,
    getCharacterNameById: (id: number) => (id === 0 ? "Mara" : id === 1 ? "Kael" : id === 2 ? "Narrator" : undefined),
    readInjectedPromptBlocks: () => Object.entries(mockExtensionPrompts)
      .filter(([key, entry]) => key.startsWith("story_") && entry.value.trim())
      .map(([key, entry]) => ({ key, depth: entry.depth, role: 0, value: entry.value })),
    readExtensionPromptBlocks: () => ({ own: Object.entries(mockExtensionPrompts)
      .filter(([key, entry]) => key.startsWith("story_") && entry.value.trim())
      .map(([key, entry]) => ({ key, depth: entry.depth, role: 0, value: entry.value, position: 1, hasFilter: false })), foreign: [] }),
    showTextPopup: jest.fn(() => ({ close: () => { mockPopupCloses.count += 1; } })),
  };
});

const story = {
  title: "Runtime Pacing Test",
  description: "Runtime pacing regression fixture.",
  arc_template: "rising",
  qualities: [],
  checkpoints: [
    { id: "start", name: "Start", objective: "Start.", type: "anchor", start: true },
    { id: "end", name: "End", objective: "End.", type: "anchor" },
  ],
  transitions: [],
  roster: [],
};

const tensionAudit = (level: "stirring" | "critical", value: number, messageId = 0): SharedReadAudit => ({
  id: `audit-${level}`,
  createdAt: "2026-07-05T00:00:00.000Z",
  priority: 0,
  reason: "test",
  contractHash: "hash",
  scope: ["tension_current"],
  window: { from: messageId, to: messageId },
  prompt: "prompt",
  rawResponse: "raw",
  acceptedDeltas: [{ delta: { q: "tension_current", v: value, source: "extractor" }, evidence: "evidence", rawLevel: level }],
  rejected: [],
});

const resetHost = () => {
  mockSwitchHook.length = 0;
  mockContext.chat = [];
  mockContext.chatMetadata = {};
  mockContext.extensionSettings = {};
  // A chat is open in these tests: an unnamed chat is a state the runtime must not write to.
  mockContext.chatId = "chat-a";
  mockContext.groupId = "g-test";
  Object.keys(mockExtensionPrompts).forEach((key) => { delete mockExtensionPrompts[key]; });
  Object.keys(mockLorebooks).forEach((key) => { delete mockLorebooks[key]; });
  (getActiveGroup as jest.Mock).mockReturnValue(null);
};

const gatedStory = (id: string, start: Record<string, unknown>, next?: Record<string, unknown>) => ({
  id,
  title: id,
  description: "Checkpoint world info fixture.",
  qualities: [{ key: "go", type: "bool", source: "extractor", rubric: "Did they set off?" }],
  checkpoints: [
    { id: "start", name: "Start", objective: "Start.", type: "anchor", start: true, effects: { world_info: start } },
    ...(next ? [{ id: "next", name: "Next", objective: "Next.", type: "anchor", effects: { world_info: next } }] : []),
  ],
  transitions: next ? [{ from: "start", to: "next", gate: { q: "go", op: "==", v: true }, priority: 0 }] : [],
  roster: [],
});
const storyA = gatedStory("wi-a", { enable: [{ lorebook: "Shared", comments: ["A start"] }] }, { enable: [{ lorebook: "Shared", comments: ["A next"] }], disable: [{ lorebook: "Shared", comments: ["A start"] }] });
const storyB = gatedStory("wi-b", { enable: [{ lorebook: "Shared", comments: ["B start"] }] });
const selectNothing = () => { (mockContext.chatMetadata.story_orchestrator as { selectedStoryId: string | null }).selectedStoryId = null; };

describe("RuntimeManager pacing", () => {
  beforeEach(() => resetHost());

  it("T0-2: holds an extracted rank the evidence does not ground, before it reaches the apply queue", async () => {
    const ranks = ["E-rank", "D-rank", "C-rank"].map((label, index) => ({ value: index + 1, label }));
    const ranked = { ...story, id: "ranked", qualities: [{ key: "party_rank", type: "int", source: "extractor", monotonic: true, read_as: "rating", criteria: { levels: ranks }, rubric: "Rank?" }] };
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(ranked));
    const read = (v: number, evidence: string, id: string) => ({ ...tensionAudit("stirring", 0.25), id, acceptedDeltas: [{ delta: { q: "party_rank", v, source: "extractor" as const }, evidence }] });
    await manager.applyExtractionAudit(read(0, "You're all F-rank.", "f-rank"), []);
    mockContext.chat = [{ mes: "You're all F-rank." }];
    await manager.commitBoundary();
    expect(manager.getSnapshot().blackboard.party_rank).toBe(0);
    await manager.applyExtractionAudit(read(2, "The Ash Lanterns just took a D-rank posting.", "d-rank"), []);
    mockContext.chat = [{ mes: "You're all F-rank." }, { mes: "The Ash Lanterns just took a D-rank posting." }];
    await manager.commitBoundary();
    expect(manager.getSnapshot().blackboard.party_rank).toBe(0);
    expect(manager.getSessionJournal().some((event) => /rating reading/.test(event.summary))).toBe(true);
  });

  it("starts a bound group's story in a fresh chat and leaves populated chats unselected", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify({ ...story, id: "adolion-saga" }));
    mockContext.extensionSettings["story-orchestrator"].groupStories = { "group-a": "adolion-saga" };
    mockContext.chatId = "chat-b";
    mockContext.groupId = "group-a";
    mockContext.chatMetadata = {};
    await manager.loadSelectedFromChat();
    expect(manager.getSnapshot().storyId).toBe("adolion-saga");
    expect((mockContext.chatMetadata.story_orchestrator as { selectedStoryId: string }).selectedStoryId).toBe("adolion-saga");

    mockContext.chatId = "chat-c";
    mockContext.chatMetadata = {};
    mockContext.chat = [{ mes: "Already playing" }];
    await manager.loadSelectedFromChat();
    expect(manager.getSnapshot().storyId).toBeNull();
  });

  it("refuses image cues while the runtime belongs to another chat or the selected story changed", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify({ ...story, id: "image-story" }));
    expect(manager.ownsImageChat("chat-a")).toBe(true);
    mockContext.chatId = "chat-b";
    expect(manager.ownsImageChat("chat-b")).toBe(false);
    mockContext.chatId = "chat-a";
    (mockContext.chatMetadata.story_orchestrator as { selectedStoryId: string }).selectedStoryId = "other-story";
    expect(manager.ownsImageChat("chat-a")).toBe(false);
  });

  it("clears the pacing prompt when no story is selected", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    await manager.applyExtractionAudit(tensionAudit("critical", 0.75), []);
    mockContext.chat = [{ mes: "danger" }];
    await manager.commitBoundary();
    expect(mockExtensionPrompts.story_orchestrator_pacing?.value).toContain("Pacing:");

    const metadata = mockContext.chatMetadata.story_orchestrator as { selectedStoryId: string | null };
    metadata.selectedStoryId = null;
    await manager.loadSelectedFromChat();

    expect(mockExtensionPrompts.story_orchestrator_pacing).toBeUndefined();
  });

  it("does not expose tension or steering until the extraction delta reaches a boundary", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));

    await manager.applyExtractionAudit(tensionAudit("critical", 0.75), []);

    expect(manager.getSnapshot().tension.smoothed).toBeNull();
    expect(mockExtensionPrompts.story_orchestrator_pacing).toBeUndefined();

    mockContext.chat = [{ mes: "danger" }];
    await manager.commitBoundary();

    expect(manager.getSnapshot().tension.smoothed).toBe(0.75);
    expect(mockExtensionPrompts.story_orchestrator_pacing?.value).toContain("Pacing:");
  });

  it("rewinds committed tension and clears steering on rollback", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    await manager.applyExtractionAudit(tensionAudit("critical", 0.75), []);
    mockContext.chat = [{ mes: "danger" }];
    await manager.commitBoundary();

    expect(manager.getSnapshot().tension.smoothed).toBe(0.75);

    await manager.rollbackFromMessage(0);

    expect(manager.getSnapshot().tension.smoothed).toBeNull();
    expect(mockExtensionPrompts.story_orchestrator_pacing).toBeUndefined();
  });

  it("prefers the active checkpoint tension_target over the arc shape", async () => {
    const manager = new RuntimeManager();
    const targeted = { ...story, checkpoints: [{ ...story.checkpoints[0], tension_target: "peak" }, story.checkpoints[1]] };
    await manager.importStory(JSON.stringify(targeted));
    await manager.applyExtractionAudit(tensionAudit("stirring", 0.25), []);
    mockContext.chat = [{ mes: "quiet camp" }];
    await manager.commitBoundary();

    const snapshot = manager.getSnapshot();
    expect(snapshot.tension.expected).toBe(1);
    expect(snapshot.tension.hint?.direction).toBe("escalate");
    expect(mockExtensionPrompts.story_orchestrator_pacing?.value).toContain("peak");
  });

  it("falls back to the arc template when the checkpoint has no tension_target: path progress by default, anchors with pacing.pathArc off", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    await manager.applyExtractionAudit(tensionAudit("stirring", 0.25), []);
    mockContext.chat = [{ mes: "quiet camp" }];
    await manager.commitBoundary();

    expect(manager.getSnapshot().tension.expected).toBe(0);
    setGlobalSettings({ pacing: { pathArc: false } });
    try {
      expect(manager.getSnapshot().tension.expected).toBe(0.5);
    } finally {
      setGlobalSettings({ pacing: { pathArc: true } });
    }
  });
});

describe("RuntimeManager checkpoint guidance (v2.4 plan 01, D7)", () => {
  beforeEach(() => resetHost());

  const WANDER = "Let the player wander toward the job board at their own pace.";
  const SPHINX = "The sphinx blocks the only way in.";
  const guided = (startGuidance?: string) => ({
    id: "guided",
    title: "Guided",
    description: "Checkpoint guidance fixture.",
    qualities: [{ key: "go", type: "bool", source: "extractor", rubric: "Did they set off?" }],
    checkpoints: [
      { id: "start", name: "Start", objective: "Start.", type: "anchor", start: true, ...(startGuidance ? { guidance: startGuidance } : {}) },
      { id: "sphinx", name: "Sphinx", objective: "Pass the sphinx.", type: "anchor", guidance: SPHINX },
      { id: "plain", name: "Plain", objective: "Walk on.", type: "anchor", guidance: "   " },
    ],
    transitions: [{ from: "start", to: "sphinx", gate: { q: "go", op: "==", v: true }, priority: 0 }],
    roster: [],
    objective_block: "off",
  });
  const block = () => mockExtensionPrompts.story_orchestrator_guidance;

  it("v2.4 plan 06 T16a: adds the objective line where a checkpoint authors no note, and not where it does", async () => {
    const story = { ...guided(WANDER), objective_block: undefined } as Record<string, unknown> & Omit<ReturnType<typeof guided>, "objective_block">;
    story.checkpoints[1] = { ...story.checkpoints[1], effects: { author_note: "The sphinx speaks in riddles." } } as typeof story.checkpoints[1] & { effects: unknown };
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    expect(block()?.value).toBe(`${GUIDANCE_PREAMBLE}\n${WANDER}\nObjective: Start. ${objectiveClause("world_pressure")}`);
    await manager.activateCheckpoint("sphinx");
    expect(block()).toEqual({ value: `${GUIDANCE_PREAMBLE}\n${SPHINX}`, depth: 4 });
    await manager.activateCheckpoint("plain");
    expect(block()?.value).toBe(`${GUIDANCE_PREAMBLE}\nObjective: Walk on. ${objectiveClause("world_pressure")}`);
  });
  const goAudit = (): SharedReadAudit => ({ ...tensionAudit("stirring", 0), id: "audit-go", scope: ["go"], acceptedDeltas: [{ delta: { q: "go", v: true, source: "extractor" }, evidence: "they set off" }] });

  it("sets the active checkpoint's guidance on load and on activate, at depth 4, owned by the config tab", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(guided(WANDER)));
    expect(block()).toEqual({ value: `${GUIDANCE_PREAMBLE}\n${WANDER}`, depth: 4 });

    await manager.activateCheckpoint("sphinx");
    expect(block()).toEqual({ value: `${GUIDANCE_PREAMBLE}\n${SPHINX}`, depth: 4 });
    expect(manager.getSnapshot().nextTurn.find((row) => row.key === "story_orchestrator_guidance")).toMatchObject({ label: "Checkpoint guidance", owner: "runtime/coordinators/pacingCoordinator", ownerTab: "config", depth: 4 });
  });

  it("carries the opt-in attempts clause in the block while its checkpoint is active, alone when there is no guidance (v2.4 plan 04)", async () => {
    const story = guided(WANDER);
    story.checkpoints[0] = { ...story.checkpoints[0], agency: { player_attempts_only: true } } as typeof story.checkpoints[0] & { agency: unknown };
    story.checkpoints[2] = { ...story.checkpoints[2], agency: { player_attempts_only: true } } as typeof story.checkpoints[2] & { agency: unknown };
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    expect(block()).toEqual({ value: `${GUIDANCE_PREAMBLE}\n${WANDER}\n${PLAYER_ATTEMPTS_CLAUSE}`, depth: 4 });
    await manager.activateCheckpoint("plain");
    expect(block()).toEqual({ value: PLAYER_ATTEMPTS_CLAUSE, depth: 4 });
    await manager.activateCheckpoint("sphinx");
    expect(block()).toEqual({ value: `${GUIDANCE_PREAMBLE}\n${SPHINX}`, depth: 4 });
  });

  it("clears the block on a checkpoint whose guidance is empty", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(guided(WANDER)));
    await manager.activateCheckpoint("plain");
    expect(block()).toBeUndefined();
  });

  it("clears the block when no story is selected", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(guided(WANDER)));
    expect(block()?.value).toContain(WANDER);
    selectNothing();
    await manager.loadSelectedFromChat();
    expect(manager.getStory()).toBeNull();
    expect(block()).toBeUndefined();
  });

  it("swaps the block on a rollback to a guidance-less checkpoint", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(guided()));
    expect(block()).toBeUndefined();
    await manager.applyExtractionAudit(goAudit(), []);
    mockContext.chat = [{ mes: "they set off" }];
    await manager.commitBoundary();
    expect(manager.getEngineState()?.activeCheckpointId).toBe("sphinx");
    expect(block()?.value).toContain(SPHINX);

    await manager.rollbackFromMessage(0);
    expect(manager.getEngineState()?.activeCheckpointId).toBe("start");
    expect(block()).toBeUndefined();
  });

  it("withholds the block for an impersonate or quiet run and restores it when the run ends", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(guided(WANDER)));
    for (const type of ["impersonate", "quiet"]) {
      manager.onGenerationStarted(type, false);
      expect(block()).toBeUndefined();
      manager.clearPrivateInjection();
      expect(block()?.value).toContain(WANDER);
    }
    manager.onGenerationStarted("normal", false);
    expect(block()?.value).toContain(WANDER);
  });

  it("v2.8 69 K9: a withholding run clears exactly the set blocks its registry entry declares withhold, and keeps the rest", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(guided(WANDER)));
    const specOf = (key: string) => (Object.values(INJECTION_REGISTRY) as InjectionSpec[]).find((spec) => spec.key === key);
    for (const type of ["quiet", "impersonate"]) {
      manager.onGenerationStarted("normal", false);
      const before = Object.keys(mockExtensionPrompts).filter((key) => specOf(key));
      expect(before).toContain(INJECTION_REGISTRY.checkpointGuidance.key);
      manager.onGenerationStarted(type, false);
      const kept = before.filter((key) => key in mockExtensionPrompts);
      expect(kept).toEqual(before.filter((key) => carriesInto(specOf(key)!, type)));
      manager.clearPrivateInjection();
    }
  });

  it("review 2026-10-16 #5: every declared block seeded, a withholding start clears every manager-owned withhold block and keeps every keep block", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(guided(WANDER)));
    const wiringOwned = new Set<string>([INJECTION_REGISTRY.awayNotice.key, INJECTION_REGISTRY.previously.key, INJECTION_REGISTRY.checkOutcome.key, INJECTION_REGISTRY.swipeContrast.key]);
    const specs = Object.values(INJECTION_REGISTRY) as InjectionSpec[];
    for (const type of ["quiet", "impersonate"]) {
      manager.onGenerationStarted("normal", false);
      for (const spec of specs) mockExtensionPrompts[spec.key] ??= { value: `seeded ${spec.key}`, depth: spec.depth };
      manager.onGenerationStarted(type, false);
      const present = specs.filter((spec) => !wiringOwned.has(spec.key) && spec.key in mockExtensionPrompts).map((spec) => spec.key).sort();
      expect(present).toEqual(specs.filter((spec) => !wiringOwned.has(spec.key) && carriesInto(spec, type)).map((spec) => spec.key).sort());
      manager.clearPrivateInjection();
    }
  });

  it("v2.8 69 K9: a quiet run nested inside a loud one withholds while it runs and the loud run's blocks come back when it ends", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(guided(WANDER)));
    const lifecycle = new GenerationLifecycle(() => true);
    const drive = (intents: ReturnType<GenerationLifecycle["started"]>) => intents.forEach((intent) => {
      if (intent.kind === "opened" || (intent.kind === "nested" && intent.withholds)) manager.onGenerationStarted(intent.type, false);
      if (intent.kind === "reapply" || intent.kind === "closed") manager.clearPrivateInjection();
    });
    drive(lifecycle.started(["normal", {}, false], 4));
    expect(block()?.value).toContain(WANDER);
    drive(lifecycle.started(["quiet", {}, false], 4));
    expect(block()).toBeUndefined();
    expect(manager.turnBlocksHeld()).toBe(true);
    drive(lifecycle.ended([]));
    expect(block()?.value).toContain(WANDER);
    expect(manager.turnBlocksHeld()).toBe(false);
  });

  it("v2.8 69 K9: a withholding run that returns before sending is released by the next loud run (no stale hold)", async () => {
    for (const type of ["quiet", "impersonate"]) {
      const manager = new RuntimeManager();
      await manager.importStory(JSON.stringify(guided(WANDER)));
      const lifecycle = new GenerationLifecycle(() => true);
      const drive = (intents: ReturnType<GenerationLifecycle["started"]>) => intents.forEach((intent) => {
        if (intent.kind === "opened" || (intent.kind === "nested" && intent.withholds)) manager.onGenerationStarted(intent.type, false);
        if (intent.kind === "reapply" || intent.kind === "closed") manager.clearPrivateInjection();
      });
      drive(lifecycle.started([type, {}, false], 4, 1000));
      expect(block()).toBeUndefined();
      expect(manager.turnBlocksHeld()).toBe(true);
      drive(lifecycle.started(["normal", {}, false], 4, 1500));
      expect(manager.turnBlocksHeld()).toBe(false);
      expect(block()?.value).toContain(WANDER);
      expect(lifecycle.snapshot().outermost?.type).toBe("normal");
    }
  });

  it("v2.8 69 K9: a raw generation emits no lifecycle event, so nothing is withheld or released", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(guided(WANDER)));
    const lifecycle = new GenerationLifecycle(() => true);
    const before = JSON.stringify(mockExtensionPrompts);
    expect(lifecycle.snapshot().outermost).toBeNull();
    expect(lifecycle.ended([])).toEqual([]);
    expect(JSON.stringify(mockExtensionPrompts)).toBe(before);
    expect(manager.turnBlocksHeld()).toBe(false);
  });

  it("B10: the hold is readable by the other turn blocks and announced to subscribers on take and release", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(guided(WANDER)));
    const seen: boolean[] = [];
    const off = manager.subscribe(() => seen.push(manager.turnBlocksHeld()));
    manager.onGenerationStarted("impersonate", false);
    expect(manager.turnBlocksHeld()).toBe(true);
    manager.clearPrivateInjection();
    expect(manager.turnBlocksHeld()).toBe(false);
    off();
    expect(seen).toEqual(expect.arrayContaining([true, false]));
  });

  it("carries a merged generated checkpoint's guidance once the story enters it", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(readFileSync(join(__dirname, "..", "..", "test", "fixtures", "generated-fork.story.json"), "utf-8"));
    await manager.applyExtractionAudit({ ...goAudit(), id: "audit-key", scope: ["key_found"], acceptedDeltas: [{ delta: { q: "key_found", v: true, source: "extractor" }, evidence: "the key" }] }, []);
    expect(await manager.runExpansionNow(readFileSync(join(__dirname, "..", "..", "test", "goldens", "generation", "generated-fork.played.response.txt"), "utf-8"))).toBe(true);
    expect(block()?.value).toMatch(/\nObjective: /);
    mockContext.chat = [{ mes: "found it" }];
    await manager.commitBoundary();
    const generated = manager.getStory()?.checkpointById.gen_fork_stub_1;
    expect(manager.getEngineState()?.activeCheckpointId).toBe("gen_fork_stub_1");
    expect(generated?.guidance).toBeTruthy();
    expect(generated?.effects).toBeUndefined();
    expect(block()).toEqual({ value: `${GUIDANCE_PREAMBLE}\n${generated?.guidance}\nObjective: ${generated?.objective.trim()} ${objectiveClause("world_pressure")}`, depth: 4 });
  });
});

describe("RuntimeManager memory hydrate", () => {
  beforeEach(() => resetHost());

  it("clears a stuck backfill.running flag on reload so a new backlog can start", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    const storyId = manager.getSnapshot().storyId as string;

    const blob = mockContext.chatMetadata.story_orchestrator as { stories: Record<string, { extras: { memory: { backfill: unknown } } }> };
    blob.stories[storyId].extras.memory.backfill = { running: true, processed: 1, total: 3, lastError: null };

    await manager.selectStory(storyId, "hydrate");
    expect(manager.getSnapshot().memory.backfill).toMatchObject({ running: false, processed: 1, total: 3 });
  });
});

const sceneStory = {
  title: "Scene Detection Test",
  description: "Scene detection regression fixture.",
  qualities: [
    { key: "location", type: "enum", values: ["hall", "vault"], source: "extractor", rubric: "Where is the party now?" },
  ],
  checkpoints: [
    {
      id: "start",
      name: "Start",
      objective: "Start.",
      type: "anchor",
      start: true,
      effects: { npc_replies: [{ trigger: "sceneBreak", member: "Narrator", kind: "scripted", text: "The scene shifts." }] },
    },
  ],
  transitions: [],
  roster: [],
};

const sceneBreakAudit = (): SharedReadAudit => ({
  id: "audit-scene",
  createdAt: "2026-07-05T00:00:00.000Z",
  priority: 0,
  reason: "scene:location",
  contractHash: "hash",
  scope: [],
  window: { from: 0, to: 3 },
  prompt: "prompt",
  rawResponse: "raw",
  acceptedDeltas: [],
  rejected: [],
  sceneBreak: { at: 3, reason: "location" },
});

describe("RuntimeManager scene detection", () => {
  beforeEach(() => {
    resetHost();
    delete globalThis.storyOrchestratorDebugSceneSummaryResponse;
  });

  it("returns null before any story is loaded", () => {
    const manager = new RuntimeManager();
    expect(manager.detectSceneBreak()).toBeNull();
  });

  it("detects a location-quality change once a known baseline is established", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(sceneStory));
    mockContext.chat = [{ mes: "They talk in the hall." }];
    await manager.setQuality("location", "hall");

    expect(manager.detectSceneBreak()?.hit).toBe(false);

    await manager.setQuality("location", "vault");
    const hit = manager.detectSceneBreak();
    expect(hit?.hit).toBe(true);
    expect(hit?.reason).toBe("location");
  });

  it("notifies scene-break listeners only when the audit confirms a break", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(sceneStory));
    const heard: SharedReadAudit[] = [];
    manager.onSceneBreakConfirmed((audit) => heard.push(audit));

    await manager.applyExtractionAudit({ ...sceneBreakAudit(), sceneBreak: undefined }, []);
    expect(heard).toHaveLength(0);

    await manager.applyExtractionAudit(sceneBreakAudit(), []);
    expect(heard).toHaveLength(1);
  });

  it("hands the memorize backlog's collector through to the scene-break listeners", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(sceneStory));
    const heard: unknown[] = [];
    manager.onSceneBreakConfirmed((_audit, collect) => heard.push(collect));
    const collect: unknown[] = [];
    const extraction = (manager as unknown as { extraction: { applyAudit: (...args: unknown[]) => Promise<void> } }).extraction;
    await extraction.applyAudit(sceneBreakAudit(), [], [], [], [], [], null, collect);
    await manager.applyExtractionAudit(sceneBreakAudit(), []);
    expect(heard).toEqual([collect, undefined]);
  });

  it("runs the scene-break pass: adds a scene summary, expires scene-scoped entries, and fires the sceneBreak reply", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(sceneStory));
    await manager.applyExtractionAudit({ ...sceneBreakAudit(), sceneBreak: undefined }, [], [
      { tier: "session_details", type: "scene", importance: 1, expiration: "scene", entities: [], text: "Old scene detail worth keeping temporarily.", evidence: "quote" },
    ]);
    expect(manager.getSnapshot().memory.entries.some((entry) => entry.expiration === "scene")).toBe(true);

    globalThis.storyOrchestratorDebugSceneSummaryResponse = "They lingered in the hall, tension building before the vault door.";
    const audit = sceneBreakAudit();
    await manager.runSceneBreakPass(audit);

    const snapshot = manager.getSnapshot();
    expect(snapshot.memory.entries.some((entry) => entry.expiration === "scene")).toBe(false);
    expect(snapshot.memory.entries.some((entry) => entry.tier === "scene_history" && entry.text === globalThis.storyOrchestratorDebugSceneSummaryResponse)).toBe(true);
    expect(snapshot.memory.sceneCount).toBe(1);
    expect(executeSlashCommands).toHaveBeenCalledWith(expect.stringContaining("The scene shifts."), expect.anything());
    expect(snapshot.memory.entries.find((entry) => entry.tier === "scene_history")?.provenance?.pass).toBe("scene-summary");
  });

  it("stores the answer, not the reasoning, and writes no summary when the model only reasoned", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(sceneStory));

    globalThis.storyOrchestratorDebugSceneSummaryResponse = "<think>\nThe hall scene ends here.\n</think>\nThey lingered in the hall.";
    await manager.runSceneBreakPass(sceneBreakAudit());
    globalThis.storyOrchestratorDebugSceneSummaryResponse = "<think>\nThe vault scene is about to";
    await manager.runSceneBreakPass({ ...sceneBreakAudit(), id: "audit-scene-2", window: { from: 3, to: 4 }, sceneBreak: { at: 5, reason: "location" } });

    const scenes = manager.getSnapshot().memory.entries.filter((entry) => entry.tier === "scene_history");
    expect(scenes.map((entry) => entry.text)).toEqual(["They lingered in the hall."]);
    expect(manager.getSnapshot().memory.sceneCount).toBe(2);
  });

  it("does not store a scene summary the model looped on (v2.4 plan 03 D6)", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(sceneStory));

    globalThis.storyOrchestratorDebugSceneSummaryResponse = Array.from({ length: 5 }, () => "They lingered in the hall.").join("\n");
    await manager.runSceneBreakPass(sceneBreakAudit());
    globalThis.storyOrchestratorDebugSceneSummaryResponse = "They left the hall for the vault.";
    await manager.runSceneBreakPass({ ...sceneBreakAudit(), id: "audit-scene-2", window: { from: 3, to: 4 }, sceneBreak: { at: 5, reason: "location" } });

    const scenes = manager.getSnapshot().memory.entries.filter((entry) => entry.tier === "scene_history");
    expect(scenes.map((entry) => entry.text)).toEqual(["They left the hall for the vault."]);
  });

  it("caps the sceneBreak reply at maxTriggers per checkpoint, not per break (T1-1)", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(sceneStory));
    (executeSlashCommands as jest.Mock).mockClear();

    globalThis.storyOrchestratorDebugSceneSummaryResponse = "First scene summary.";
    await manager.runSceneBreakPass(sceneBreakAudit());
    globalThis.storyOrchestratorDebugSceneSummaryResponse = "Second scene summary.";
    await manager.runSceneBreakPass({ ...sceneBreakAudit(), id: "audit-scene-2", window: { from: 3, to: 4 }, sceneBreak: { at: 5, reason: "location" } });

    const shiftCalls = (executeSlashCommands as jest.Mock).mock.calls.filter(([command]) => typeof command === "string" && command.includes("The scene shifts."));
    expect(shiftCalls).toHaveLength(1);
    expect(manager.getSnapshot().memory.sceneCount).toBe(2);
  });
});

describe("RuntimeManager short-term rolling compaction", () => {
  const chatOf = (count: number) => Array.from({ length: count }, (_, index) => ({ name: index % 2 ? "Arin" : "Max", mes: `Message ${index} of the long scene.` }));

  beforeEach(() => {
    resetHost();
    delete globalThis.storyOrchestratorDebugShortTermResponse;
  });

  it("compacts once enough messages accumulate, then holds until the watermark is passed again", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(sceneStory));
    mockContext.chat = chatOf(6);
    expect(manager.shouldCompactShortTerm(5)).toBe(false);

    mockContext.chat = chatOf(13);
    expect(manager.shouldCompactShortTerm(12)).toBe(true);
    globalThis.storyOrchestratorDebugShortTermResponse = "The party searched the ruins for hours.";
    await manager.runShortTermCompaction();

    const entries = manager.getSnapshot().memory.entries.filter((entry) => entry.tier === "short_term");
    expect(entries).toHaveLength(1);
    expect(entries[0].text).toBe("The party searched the ruins for hours.");
    expect(manager.shouldCompactShortTerm(12)).toBe(false);
  });

  it("replaces the previous rolling entry instead of appending", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(sceneStory));
    mockContext.chat = chatOf(13);
    globalThis.storyOrchestratorDebugShortTermResponse = "The first rolling summary.";
    await manager.runShortTermCompaction();
    mockContext.chat = chatOf(26);
    globalThis.storyOrchestratorDebugShortTermResponse = "The second rolling summary.";
    await manager.runShortTermCompaction();

    const entries = manager.getSnapshot().memory.entries.filter((entry) => entry.tier === "short_term");
    expect(entries).toHaveLength(1);
    expect(entries[0].text).toBe("The second rolling summary.");
  });

  it("recompacts over the same window (write-log coverage must not block the rolling replace)", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(sceneStory));
    mockContext.chat = chatOf(13);
    globalThis.storyOrchestratorDebugShortTermResponse = "The first pass here.";
    await manager.runShortTermCompaction();
    (manager as unknown as { extras: { memory: { shortTermSummaryEnd: number } } }).extras.memory.shortTermSummaryEnd = -1;
    globalThis.storyOrchestratorDebugShortTermResponse = "Second pass over the same window.";
    await manager.runShortTermCompaction();

    const entries = manager.getSnapshot().memory.entries.filter((entry) => entry.tier === "short_term");
    expect(entries).toHaveLength(1);
    expect(entries[0].text).toBe("Second pass over the same window.");
  });

  it("leaves a pinned rolling summary untouched", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(sceneStory));
    mockContext.chat = chatOf(13);
    globalThis.storyOrchestratorDebugShortTermResponse = "The pinned rolling summary.";
    await manager.runShortTermCompaction();
    const id = manager.getSnapshot().memory.entries.find((entry) => entry.tier === "short_term")?.id ?? "";
    manager.setMemoryPinned(id, true);

    mockContext.chat = chatOf(26);
    globalThis.storyOrchestratorDebugShortTermResponse = "Should not land.";
    await manager.runShortTermCompaction();

    const entries = manager.getSnapshot().memory.entries.filter((entry) => entry.tier === "short_term");
    expect(entries).toHaveLength(1);
    expect(entries[0].text).toBe("The pinned rolling summary.");
  });
});

const castStory = {
  title: "Cast Injection Test",
  description: "Cast + injection regression fixture.",
  qualities: [],
  checkpoints: [{ id: "start", name: "Start", objective: "Start.", type: "anchor", start: true }],
  transitions: [],
  roster: [{ id: "mara", name: "Mara" }, { id: "kael", name: "Kael" }],
};

const memoryAudit = (): SharedReadAudit => ({
  id: "a1",
  createdAt: "2026-07-05T00:00:00.000Z",
  priority: 0,
  reason: "manual",
  contractHash: "h",
  scope: [],
  window: { from: 0, to: 0 },
  prompt: "p",
  rawResponse: "r",
  acceptedDeltas: [],
  rejected: [],
});

describe("RuntimeManager memory injection and cast", () => {
  beforeEach(() => resetHost());

  it("resolves enabled roster ids from the active group, excluding disabled members", async () => {
    (getActiveGroup as jest.Mock).mockReturnValue({ members: ["mara.png", "kael.png"], disabled_members: ["kael.png"] });
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    expect(manager.getEnabledCharacterIds()).toEqual(["mara"]);
  });

  it("injects shared facts at rest and each character's own facts only into that character's draft (memory.rowAudience)", async () => {
    (getActiveGroup as jest.Mock).mockReturnValue({ members: ["mara.png", "kael.png"], disabled_members: [] });
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    mockContext.chat = [{ name: "Mara", mes: "Hello there.", is_user: false }];

    await manager.applyExtractionAudit(memoryAudit(), [], [
      { tier: "facts", type: "fact", importance: 2, expiration: "permanent", entities: [], text: "Shared fact for everyone.", evidence: "quote" },
      { tier: "facts", type: "relationship", importance: 2, expiration: "permanent", entities: [], characterId: "mara", text: "Mara-only relationship fact.", evidence: "quote" },
      { tier: "facts", type: "relationship", importance: 2, expiration: "permanent", entities: [], characterId: "kael", text: "Kael-only relationship fact.", evidence: "quote" },
    ]);

    const factsPrompt = mockExtensionPrompts.story_orchestrator_memory_facts?.value ?? "";
    expect(factsPrompt).toContain("Shared fact for everyone.");
    expect(factsPrompt).not.toContain("Mara-only relationship fact.");
    expect(factsPrompt).not.toContain("Kael-only relationship fact.");
    expect(mockExtensionPrompts.story_orchestrator_memory_scene_history).toBeUndefined();

    manager.onMemberDrafted(0);
    const mara = mockExtensionPrompts.story_orchestrator_memory_facts?.value ?? "";
    expect(mara).toContain("Mara-only relationship fact.");
    expect(mara).not.toContain("Kael-only relationship fact.");
    manager.onMemberDrafted(1);
    const kael = mockExtensionPrompts.story_orchestrator_memory_facts?.value ?? "";
    expect(kael).toContain("Kael-only relationship fact.");
    expect(kael).not.toContain("Mara-only relationship fact.");
  });

  it("with memory.rowAudience off, the resting facts keep the active speaker's own facts (the shipped facts-only rule)", async () => {
    (getActiveGroup as jest.Mock).mockReturnValue({ members: ["mara.png", "kael.png"], disabled_members: [] });
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    manager.setMemorySettings({ rowAudience: false });
    mockContext.chat = [{ name: "Mara", mes: "Hello there.", is_user: false }];
    await manager.applyExtractionAudit(memoryAudit(), [], [
      { tier: "facts", type: "relationship", importance: 2, expiration: "permanent", entities: [], characterId: "mara", text: "Mara-only relationship fact.", evidence: "quote" },
      { tier: "facts", type: "relationship", importance: 2, expiration: "permanent", entities: [], characterId: "kael", text: "Kael-only relationship fact.", evidence: "quote" },
    ]);
    const factsPrompt = mockExtensionPrompts.story_orchestrator_memory_facts?.value ?? "";
    expect(factsPrompt).toContain("Mara-only relationship fact.");
    expect(factsPrompt).not.toContain("Kael-only relationship fact.");
  });

  it("stops injecting a character's facts once they are disabled from the cast", async () => {
    (getActiveGroup as jest.Mock).mockReturnValue({ members: ["mara.png"], disabled_members: [] });
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    mockContext.chat = [{ name: "Mara", mes: "Hello there.", is_user: false }];
    await manager.applyExtractionAudit(memoryAudit(), [], [
      { tier: "facts", type: "fact", importance: 2, expiration: "permanent", entities: [], characterId: "mara", text: "Mara-only fact.", evidence: "quote" },
    ]);
    manager.onMemberDrafted(0);
    expect(mockExtensionPrompts.story_orchestrator_memory_facts?.value).toContain("Mara-only fact.");
    manager.clearPrivateInjection();

    (getActiveGroup as jest.Mock).mockReturnValue({ members: ["mara.png"], disabled_members: ["mara.png"] });
    await manager.commitBoundary();
    expect(mockExtensionPrompts.story_orchestrator_memory_facts).toBeUndefined();
  });

  it("opens and resolves story arcs through the shared-read audit", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    await manager.applyExtractionAudit(memoryAudit(), [], [], [
      { kind: "open", text: "Mira swore revenge on the merchant and has not acted yet." },
      { kind: "open", text: "The identity of the granary arsonist is still unknown to all." },
    ]);
    expect(manager.getArcs().filter((arc) => arc.status === "open")).toHaveLength(2);
    expect(manager.getOpenArcs()).toContain("Mira swore revenge on the merchant and has not acted yet.");

    await manager.applyExtractionAudit(memoryAudit(), [], [], [
      { kind: "resolved", text: "Mira finally took her revenge on the merchant at the market." },
    ]);
    const arcs = manager.getArcs();
    expect(arcs.find((arc) => arc.text.startsWith("Mira"))?.status).toBe("resolved");
    expect(arcs.filter((arc) => arc.status === "open")).toHaveLength(1);
  });

  it("writes per-subject epistemic entries from a shared-read audit", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    await manager.applyExtractionAudit(memoryAudit(), [], [], [], [
      { tag: "knows", subject: "Kael", content: "he took the gem" },
      { tag: "hiding", subject: "Kael", hiddenFrom: "Mara", content: "the theft" },
      { tag: "believes", subject: "Mara", content: "nothing was taken" },
    ]);
    const epistemic = manager.getSnapshot().memory.epistemic;
    expect(epistemic).toHaveLength(3);
    expect(epistemic.filter((entry) => entry.subject === "Kael")).toHaveLength(2);
  });

  it("drops an extracted state line for a ledger-bound field (blackboard is the single writer)", async () => {
    const boundStory = {
      ...castStory,
      qualities: [{ key: "kael_location", type: "string", source: "extractor", rubric: "Where Kael is.", ledger_binding: { entity: "Kael", field: "location" } }],
    };
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(boundStory));
    await manager.applyExtractionAudit(memoryAudit(), [], [], [], [], [
      { entity: "Kael", entityType: "character", field: "location", value: "dungeon" },
      { entity: "Kael", entityType: "character", field: "mood", value: "grim" },
    ]);
    const ledger = manager.getSnapshot().memory.ledger;
    expect(ledger).toHaveLength(1);
    expect(ledger[0].field).toBe("mood");
  });

  it("swaps in each drafted member's own private epistemic block, hiding others' knowledge", async () => {
    (getActiveGroup as jest.Mock).mockReturnValue({ members: ["mara.png", "kael.png"], disabled_members: [] });
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    mockContext.chat = [{ name: "Mara", mes: "We should talk.", is_user: false }];
    await manager.applyExtractionAudit(memoryAudit(), [], [], [], [
      { tag: "knows", subject: "Kael", content: "he took the gem" },
      { tag: "hiding", subject: "Kael", hiddenFrom: "Mara", content: "the theft" },
      { tag: "believes", subject: "Mara", content: "nothing was taken" },
    ]);

    manager.onMemberDrafted(1);
    const kaelBlock = mockExtensionPrompts.story_orchestrator_epistemic?.value ?? "";
    expect(kaelBlock).toContain("You know: he took the gem");
    expect(kaelBlock).toContain("You are concealing from Mara: the theft");
    expect(kaelBlock).not.toContain("nothing was taken");

    manager.onMemberDrafted(0);
    const maraBlock = mockExtensionPrompts.story_orchestrator_epistemic?.value ?? "";
    expect(maraBlock).toContain("You believe: nothing was taken");
    expect(maraBlock).not.toContain("the theft");
  });

  it("clears the private epistemic block for a non-roster drafted member instead of leaking the prior one's", async () => {
    (getActiveGroup as jest.Mock).mockReturnValue({ members: ["mara.png", "kael.png"], disabled_members: [] });
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    mockContext.chat = [{ name: "Mara", mes: "We should talk.", is_user: false }];
    await manager.applyExtractionAudit(memoryAudit(), [], [], [], [
      { tag: "knows", subject: "Kael", content: "he took the gem" },
      { tag: "hiding", subject: "Kael", hiddenFrom: "Mara", content: "the theft" },
    ]);

    manager.onMemberDrafted(1);
    expect(mockExtensionPrompts.story_orchestrator_epistemic?.value ?? "").toContain("the theft");

    manager.onMemberDrafted(2);
    expect(mockExtensionPrompts.story_orchestrator_epistemic?.value ?? "").toBe("");
  });

  it("leaves no private knowledge in a group's prompt between drafts, or for impersonate and quiet generations", async () => {
    (getActiveGroup as jest.Mock).mockReturnValue({ members: ["mara.png", "kael.png"], disabled_members: [] });
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    mockContext.chat = [{ name: "Kael", mes: "Nothing to see.", is_user: false }];
    await manager.applyExtractionAudit(memoryAudit(), [], [], [], [{ tag: "hiding", subject: "Kael", hiddenFrom: "Mara", content: "the theft" }]);
    expect(mockExtensionPrompts.story_orchestrator_epistemic?.value ?? "").toBe("");

    manager.onMemberDrafted(1);
    expect(mockExtensionPrompts.story_orchestrator_epistemic?.value ?? "").toContain("the theft");
    manager.onGenerationStarted("normal");
    expect(mockExtensionPrompts.story_orchestrator_epistemic?.value ?? "").toContain("the theft");
    manager.clearPrivateInjection();
    expect(mockExtensionPrompts.story_orchestrator_epistemic?.value ?? "").toBe("");

    for (const type of ["impersonate", "quiet"]) {
      manager.onMemberDrafted(1);
      manager.onGenerationStarted(type);
      expect(mockExtensionPrompts.story_orchestrator_epistemic?.value ?? "").toBe("");
    }
  });

  it("v2.7 plan 03: the group's resting block never carries a member's private knowledge, and impersonate keeps it empty", async () => {
    (getActiveGroup as jest.Mock).mockReturnValue({ members: ["kael.png", "mara.png"], disabled_members: [] });
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    mockContext.chat = [{ name: "Kael", mes: "Nothing to see.", is_user: false }];
    await manager.applyExtractionAudit(memoryAudit(), [], [], [], [{ tag: "hiding", subject: "Kael", hiddenFrom: "Mara", content: "the theft" }]);
    manager.clearPrivateInjection();
    expect(mockExtensionPrompts.story_orchestrator_epistemic?.value ?? "").not.toContain("the theft");
    manager.onGenerationStarted("impersonate");
    expect(mockExtensionPrompts.story_orchestrator_epistemic?.value ?? "").toBe("");
  });

  it("injects the state-ledger grounding block", async () => {
    (getActiveGroup as jest.Mock).mockReturnValue({ members: ["mara.png"], disabled_members: [] });
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    await manager.applyExtractionAudit(memoryAudit(), [], [], [], [], [
      { entity: "Kael", entityType: "character", field: "location", value: "the dungeon" },
    ]);
    expect(mockExtensionPrompts.story_orchestrator_ledger?.value).toContain("Kael: location=the dungeon");
  });

  it("runs the P2 pass adding knowledge and retiring a superseded false belief on reveal", async () => {
    delete globalThis.storyOrchestratorDebugEpistemicResponse;
    delete globalThis.storyOrchestratorDebugLedgerResponse;
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    manager.setMemorySettings({ removalEvidence: false });
    await manager.applyExtractionAudit(memoryAudit(), [], [], [], [
      { tag: "believes", subject: "Mara", content: "nothing was taken from the vault" },
    ]);
    globalThis.storyOrchestratorDebugEpistemicResponse = "[knows] Mara | Kael took the gem\n[retire] 1";
    globalThis.storyOrchestratorDebugLedgerResponse = "[state:Kael:character] location=dungeon | mood=grim";
    const changed = await manager.runEpistemicLedgerPass({ ...memoryAudit(), sceneBreak: { at: 0, reason: "divider" } });
    expect(changed).toBe(true);
    const epistemic = manager.getSnapshot().memory.epistemic;
    expect(epistemic.find((entry) => entry.tag === "believes")?.supersededBy).toBeTruthy();
    expect(epistemic.some((entry) => entry.tag === "knows" && entry.subject === "Mara")).toBe(true);
    expect(manager.getSnapshot().memory.ledger.find((row) => row.field === "location")?.value).toBe("dungeon");
    delete globalThis.storyOrchestratorDebugEpistemicResponse;
    delete globalThis.storyOrchestratorDebugLedgerResponse;
  });

  it("v3.0 61 E2a: a retire needs words copied from the scene; a bare or invented one is held and the row kept", async () => {
    delete globalThis.storyOrchestratorDebugEpistemicResponse;
    delete globalThis.storyOrchestratorDebugLedgerResponse;
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    await manager.applyExtractionAudit(memoryAudit(), [], [], [], [
      { tag: "hiding", subject: "Kael", hiddenFrom: "Mara", content: "that he took the gem" },
    ]);
    mockContext.chat = [{ name: "Kael", mes: "Fine. I took the gem from the vault myself.", is_user: false }];
    globalThis.storyOrchestratorDebugLedgerResponse = "NONE";
    const hiding = () => manager.getSnapshot().memory.epistemic.find((entry) => entry.tag === "hiding");
    globalThis.storyOrchestratorDebugEpistemicResponse = "[retire] 1";
    await manager.runEpistemicLedgerPass({ ...memoryAudit(), sceneBreak: { at: 0, reason: "divider" } });
    expect(hiding()?.supersededBy).toBeFalsy();
    globalThis.storyOrchestratorDebugEpistemicResponse = "[retire] 1 | \"Kael told Mara everything\"";
    await manager.runEpistemicLedgerPass({ ...memoryAudit(), sceneBreak: { at: 0, reason: "divider" } });
    expect(hiding()?.supersededBy).toBeFalsy();
    globalThis.storyOrchestratorDebugEpistemicResponse = "[retire] 1 | \"I took the gem from the vault\"";
    await manager.runEpistemicLedgerPass({ ...memoryAudit(), sceneBreak: { at: 0, reason: "divider" } });
    expect(hiding()?.supersededBy).toBeTruthy();
    delete globalThis.storyOrchestratorDebugEpistemicResponse;
    delete globalThis.storyOrchestratorDebugLedgerResponse;
  });

  it("skips epistemic and ledger writes when the capability profile is off", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    manager.setMemorySettings({ epistemicLedgerCapable: false });
    await manager.applyExtractionAudit(memoryAudit(), [], [], [], [
      { tag: "knows", subject: "Kael", content: "he took the gem" },
    ], [
      { entity: "Kael", entityType: "character", field: "mood", value: "grim" },
    ]);
    expect(manager.getSnapshot().memory.epistemic).toHaveLength(0);
    expect(manager.getSnapshot().memory.ledger).toHaveLength(0);
  });

  it("clears all memory injection prompts when no story is loaded", async () => {
    (getActiveGroup as jest.Mock).mockReturnValue({ members: ["mara.png"], disabled_members: [] });
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    mockContext.chat = [{ name: "Mara", mes: "Hello there.", is_user: false }];
    await manager.applyExtractionAudit(memoryAudit(), [], [
      { tier: "facts", type: "fact", importance: 2, expiration: "permanent", entities: [], text: "A shared fact.", evidence: "quote" },
    ]);
    expect(mockExtensionPrompts.story_orchestrator_memory_facts).toBeDefined();

    const metadata = mockContext.chatMetadata.story_orchestrator as { selectedStoryId: string | null };
    metadata.selectedStoryId = null;
    await manager.loadSelectedFromChat();

    expect(mockExtensionPrompts.story_orchestrator_memory_facts).toBeUndefined();
  });

  it("stops injecting and skips memory writes when memory is disabled", async () => {
    (getActiveGroup as jest.Mock).mockReturnValue({ members: ["mara.png"], disabled_members: [] });
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(castStory));
    mockContext.chat = [{ name: "Mara", mes: "Hello there.", is_user: false }];
    await manager.applyExtractionAudit(memoryAudit(), [], [
      { tier: "facts", type: "fact", importance: 2, expiration: "permanent", entities: [], text: "A shared fact.", evidence: "quote" },
    ]);
    expect(mockExtensionPrompts.story_orchestrator_memory_facts).toBeDefined();

    manager.setMemorySettings({ enabled: false });
    expect(mockExtensionPrompts.story_orchestrator_memory_facts).toBeUndefined();

    await manager.applyExtractionAudit({ ...memoryAudit(), window: { from: 5, to: 9 } }, [], [
      { tier: "facts", type: "fact", importance: 2, expiration: "permanent", entities: [], text: "Should not be stored.", evidence: "quote" },
    ]);
    expect(manager.getSnapshot().memory.entries.some((entry) => entry.text === "Should not be stored.")).toBe(false);
  });
});

const backlogStory = {
  title: "Memorize Backlog Test",
  description: "Memorize backlog regression fixture.",
  qualities: [
    { key: "player_has_key", type: "bool", source: "extractor", latching: true, rubric: "Did the player obtain the key?" },
  ],
  checkpoints: [{ id: "start", name: "Start", objective: "Start.", type: "anchor", start: true }],
  transitions: [],
  roster: [],
};

describe("RuntimeManager memorize backlog", () => {
  beforeEach(() => {
    resetHost();
    delete globalThis.storyOrchestratorDebugExtractionResponse;
  });

  it("does nothing when no story is loaded", async () => {
    const manager = new RuntimeManager();
    expect(await manager.runMemorizeBacklog()).toBe(false);
  });

  it("backfills memory tiers across windowed reads and applies the final full-scope blackboard read", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(backlogStory));
    // The read's evidence has to be a span of the window it was given (plan 02's R6 screening), so
    // the phrase the mocked response quotes is in the transcript.
    mockContext.chat = Array.from({ length: 10 }, (_, index) => ({ mes: index === 4 ? "Max took the key from the table." : `Message ${index}.` }));
    globalThis.storyOrchestratorDebugExtractionResponse = [
      "DELTA q=player_has_key value=true evidence=\"took the key\"",
      "MEMORY type=fact importance=2 expiration=permanent text=\"The player found a brass key.\" evidence=\"took the key\"",
    ].join("\n");

    const ok = await manager.runMemorizeBacklog(8);
    expect(ok).toBe(true);

    const snapshot = manager.getSnapshot();
    expect(snapshot.memory.backfill).toEqual({ running: false, processed: 3, total: 3, lastError: null, covered: expect.any(Array) });
    expect(snapshot.memory.entries.filter((entry) => entry.text === "The player found a brass key.").length).toBeGreaterThanOrEqual(2);
    expect(snapshot.blackboard.player_has_key).toBe(true);
  });

  it("records a backfill error without leaving it stuck running", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(backlogStory));
    mockContext.chat = [{ mes: "Only one message." }];
    globalThis.storyOrchestratorDebugExtractionResponse = undefined;

    const ok = await manager.runMemorizeBacklog(8);
    expect(ok).toBe(false);
    expect(manager.getSnapshot().memory.backfill?.running).toBe(false);
    expect(manager.getSnapshot().memory.backfill?.lastError).toBeTruthy();
  });

  it("refuses to start a second backfill while one is already running", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(backlogStory));
    mockContext.chat = Array.from({ length: 8 }, (_, index) => ({ mes: `Message ${index}.` }));
    globalThis.storyOrchestratorDebugExtractionResponse = "NO_DELTA";

    const first = manager.runMemorizeBacklog(8);
    const second = await manager.runMemorizeBacklog(8);
    expect(second).toBe(false);
    expect(await first).toBe(true);
  });
});

describe("RuntimeManager manual memory controls", () => {
  beforeEach(() => resetHost());

  it("pins and unpins an entry so it survives rollback either side of the toggle", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    await manager.applyExtractionAudit(memoryAudit(), [], [
      { tier: "facts", type: "fact", importance: 2, expiration: "permanent", entities: [], text: "A pinnable fact.", evidence: "quote" },
    ]);
    const id = manager.getSnapshot().memory.entries[0].id;

    await manager.setMemoryPinned(id, true);
    expect(manager.getSnapshot().memory.entries.find((entry) => entry.id === id)?.pinned).toBe(true);

    await manager.setMemoryPinned(id, false);
    expect(manager.getSnapshot().memory.entries.find((entry) => entry.id === id)?.pinned).toBe(false);
  });

  it("excludes an entry and never re-admits matching content from a later read", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    await manager.applyExtractionAudit(memoryAudit(), [], [
      { tier: "facts", type: "fact", importance: 2, expiration: "permanent", entities: [], text: "An excludable fact.", evidence: "quote" },
    ]);
    const id = manager.getSnapshot().memory.entries[0].id;

    await manager.excludeMemoryEntry(id);
    expect(manager.getSnapshot().memory.entries).toHaveLength(0);
    expect(manager.getSnapshot().memory.excluded.length).toBeGreaterThan(0);

    await manager.applyExtractionAudit({ ...memoryAudit(), window: { from: 5, to: 9 } }, [], [
      { tier: "facts", type: "fact", importance: 2, expiration: "permanent", entities: [], text: "An excludable fact.", evidence: "quote" },
    ]);
    expect(manager.getSnapshot().memory.entries).toHaveLength(0);
  });

  it("edits an entry's text in place", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    await manager.applyExtractionAudit(memoryAudit(), [], [
      { tier: "facts", type: "fact", importance: 2, expiration: "permanent", entities: [], text: "Old text.", evidence: "quote" },
    ]);
    const id = manager.getSnapshot().memory.entries[0].id;

    await manager.editMemoryEntry(id, "Corrected text.");
    expect(manager.getSnapshot().memory.entries.find((entry) => entry.id === id)?.text).toBe("Corrected text.");
  });
});

const bridgeStory = {
  title: "Bridge Test",
  description: "Arc bridge regression fixture.",
  qualities: [],
  checkpoints: [
    { id: "start", name: "Start", objective: "Start.", type: "anchor", start: true },
    { id: "reveal", name: "Reveal", objective: "The truth comes out.", type: "anchor", convergence_threshold: 2 },
  ],
  transitions: [
    { from: "start", to: "reveal", priority: 1, gate: { q: "progress_toward_reveal", op: ">=", v: 2 } },
  ],
  roster: [],
  arc_bridges: [{ arcMatch: "granary", anchor: "reveal", amount: 2 }],
};

describe("RuntimeManager arc bridge and canon", () => {
  beforeEach(() => resetHost());
  afterEach(() => {
    delete globalThis.storyOrchestratorDebugArcSummaryResponse;
    delete globalThis.storyOrchestratorDebugCanonResponse;
  });

  it("applies a declared arc bridge increment on resolution, opening the anchor gate", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(bridgeStory));
    await manager.applyExtractionAudit(memoryAudit(), [], [], [{ kind: "open", text: "The identity of the granary arsonist is still unknown to all." }]);
    await manager.applyExtractionAudit(memoryAudit(), [], [], [{ kind: "resolved", text: "The granary arsonist is now known to all." }]);
    await manager.commitBoundary();

    const state = manager.getEngineState();
    expect(state?.blackboard.values.progress_toward_reveal).toBe(2);
    expect(state?.activeCheckpointId).toBe("reveal");
    expect(manager.getArcs().find((arc) => arc.status === "resolved")?.bridgeApplied).toBe(true);
  });

  it("recovers a bridge increment whose pending queue was dropped by a reload", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(bridgeStory));
    const storyId = manager.getSnapshot().storyId as string;
    await manager.applyExtractionAudit(memoryAudit(), [], [], [{ kind: "open", text: "The identity of the granary arsonist is still unknown to all." }]);
    await manager.applyExtractionAudit(memoryAudit(), [], [], [{ kind: "resolved", text: "The granary arsonist is now known to all." }]);
    expect(manager.getArcs().find((arc) => arc.status === "resolved")?.bridgeApplied).toBeFalsy();

    await manager.selectStory(storyId, "hydrate");
    expect(manager.getEngineState()?.blackboard.values.progress_toward_reveal ?? 0).not.toBe(2);

    await manager.commitBoundary();
    expect(manager.getEngineState()?.blackboard.values.progress_toward_reveal).toBe(2);
    expect(manager.getEngineState()?.activeCheckpointId).toBe("reveal");
    expect(manager.getArcs().find((arc) => arc.status === "resolved")?.bridgeApplied).toBe(true);

    await manager.commitBoundary();
    expect(manager.getEngineState()?.blackboard.values.progress_toward_reveal).toBe(2);
  });

  it("summarizes a resolved arc and derives canon, caching by input hash", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(bridgeStory));
    await manager.applyExtractionAudit(memoryAudit(), [], [], [{ kind: "open", text: "The identity of the granary arsonist is still unknown to all." }]);
    await manager.applyExtractionAudit(memoryAudit(), [], [], [{ kind: "resolved", text: "The granary arsonist is now known to all." }]);
    const resolved = manager.getArcs().find((arc) => arc.status === "resolved");
    if (!resolved) throw new Error("expected a resolved arc");

    expect(typeof manager.getCanon()).toBe("string");

    globalThis.storyOrchestratorDebugArcSummaryResponse = "The granary arsonist was unmasked as the steward, ending the mystery.";
    globalThis.storyOrchestratorDebugCanonResponse = "happened | The granary mystery was solved. [r1]";
    await manager.runArcSummaryPass([resolved.id]);

    expect(manager.getArcs().find((arc) => arc.status === "resolved")?.summary).toContain("unmasked as the steward");
    expect(manager.getCanon()).toContain("granary mystery was solved");

    globalThis.storyOrchestratorDebugCanonResponse = "fact | Different canon text. [r1]";
    expect(await manager.regenerateCanon()).toBe(false);
    expect(manager.getCanon()).toContain("granary mystery was solved");
    expect(await manager.regenerateCanon(true)).toBe(true);
    expect(manager.getCanon()).toBe("ESTABLISHED FACTS:\nDifferent canon text.");
  });

  // v2.3 plan 05: the canon is prose, so its sentences cannot carry envelopes of their own. What a
  // reader can check is what it was BUILT from — recorded as it stood at the moment of synthesis —
  // and a decided conflict or a rollback marks the whole text stale rather than leaving it in play.
  it("records what the canon was built from, and holds a stale canon out of play", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(bridgeStory));
    await manager.applyExtractionAudit(memoryAudit(), [], [], [{ kind: "open", text: "The identity of the granary arsonist is still unknown to all." }]);
    await manager.applyExtractionAudit(memoryAudit(), [], [], [{ kind: "resolved", text: "The granary arsonist is now known to all." }]);
    const resolved = manager.getArcs().find((arc) => arc.status === "resolved");
    if (!resolved) throw new Error("expected a resolved arc");
    globalThis.storyOrchestratorDebugArcSummaryResponse = "The steward was unmasked.";
    globalThis.storyOrchestratorDebugCanonResponse = "happened | The steward was unmasked. [r1]";
    await manager.runArcSummaryPass([resolved.id]);

    const canon = manager.getSnapshot().memory.canon;
    expect(canon?.sources?.map((source) => source.id)).toContain(resolved.id);
    expect(canon?.stale).toBe(false);

    const prose = () => manager.getSnapshot().narrative.sections.find((section) => section.id === "story")?.lines ?? [];
    expect(prose()).toEqual(["The steward was unmasked."]);
    manager.getSnapshot().memory.canon!.stale = true;
    expect(prose()).toEqual([]);
    expect(manager.getSnapshot().memory.canon?.text).toContain("steward was unmasked");
    expect(manager.getCanon()).not.toContain("steward was unmasked");
  });

  it("re-derives canon after the story moves on, and shows the player only its history", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(bridgeStory));
    await manager.applyExtractionAudit(memoryAudit(), [], [], [{ kind: "open", text: "The identity of the granary arsonist is still unknown to all." }]);
    await manager.applyExtractionAudit(memoryAudit(), [], [], [{ kind: "resolved", text: "The granary arsonist is now known to all." }]);
    const resolved = manager.getArcs().find((arc) => arc.status === "resolved");
    if (!resolved) throw new Error("expected a resolved arc");
    globalThis.storyOrchestratorDebugArcSummaryResponse = "The steward was unmasked.";
    globalThis.storyOrchestratorDebugCanonResponse = "happened | The steward was unmasked. [r1]\nstate | The village waits for the reveal. [r1]";
    await manager.runArcSummaryPass([resolved.id]);
    expect(await manager.regenerateCanon()).toBe(false);

    await manager.commitBoundary();
    expect(manager.getEngineState()?.activeCheckpointId).toBe("reveal");
    globalThis.storyOrchestratorDebugCanonResponse = "happened | The steward was unmasked and confessed. [r1]\nstate | The reveal is under way. [r1]";
    expect(await manager.regenerateCanon()).toBe(true);
    expect(manager.getCanon()).toContain("The reveal is under way.");
    const story = manager.getSnapshot().narrative.sections.find((section) => section.id === "story");
    expect(story?.lines).toEqual(["The steward was unmasked and confessed."]);
  });

  it("clears derived canon on a rollback that changes the resolved-arc set", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(bridgeStory));
    await manager.applyExtractionAudit({ ...memoryAudit(), window: { from: 0, to: 0 } }, [], [], [{ kind: "open", text: "The identity of the granary arsonist is still unknown to all." }]);
    await manager.applyExtractionAudit({ ...memoryAudit(), window: { from: 0, to: 0 } }, [], [], [{ kind: "resolved", text: "The granary arsonist is now known to all." }]);
    const resolved = manager.getArcs().find((arc) => arc.status === "resolved");
    if (!resolved) throw new Error("expected a resolved arc");

    globalThis.storyOrchestratorDebugArcSummaryResponse = "The mystery closed.";
    globalThis.storyOrchestratorDebugCanonResponse = "happened | The mystery was solved. [r1]";
    await manager.runArcSummaryPass([resolved.id]);
    expect(manager.getSnapshot().memory.canon?.text).toContain("solved");

    mockContext.chat = [{ mes: "m0" }];
    await manager.commitBoundary();
    await manager.rollbackFromMessage(0);

    expect(manager.getSnapshot().memory.canon).toBeNull();
    expect(manager.getArcs().some((arc) => arc.status === "resolved")).toBe(false);
  });
});

const copilotDraft = {
  title: "Copilot Draft",
  description: "",
  qualities: [{ key: "has_key", type: "bool", source: "extractor", rubric: "Does the crew have the vault key?" }],
  checkpoints: [{ id: "start", name: "Start", objective: "Case the vault.", type: "anchor", start: true }],
  transitions: [],
  roster: [],
};

const driverStory = {
  title: "Driver Test",
  description: "Driver context fixture.",
  qualities: [{ key: "has_key", type: "bool", source: "extractor", rubric: "Does the crew have the vault key?" }],
  checkpoints: [
    { id: "start", name: "Start", objective: "Find the key.", type: "anchor", start: true },
    { id: "vault", name: "Vault", objective: "Open the vault.", type: "anchor", convergence_threshold: 1 },
  ],
  transitions: [
    { from: "start", to: "vault", priority: 0, gate: { q: "has_key", op: "==", v: true }, effects: { progress: { anchor: "vault", amount: 1 } } },
  ],
  roster: [],
};

describe("RuntimeManager copilot seam", () => {
  beforeEach(() => resetHost());

  it("defaults copilot enabled and toggles the setting", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    expect(manager.getSnapshot().copilot.enabled).toBe(true);

    manager.setCopilotSettings({ enabled: false });
    expect(manager.getSnapshot().copilot.enabled).toBe(false);
  });

  it("returns an ok proposal for a valid debug response", async () => {
    const manager = new RuntimeManager();
    const debugResponse = JSON.stringify({ summary: "q", ops: [{ kind: "addQuality", quality: { key: "trust", type: "int", source: "extractor", rubric: "How much trust?" } }] });
    const result = await manager.runCopilotStage({ draft: copilotDraft as Parameters<RuntimeManager["runCopilotStage"]>[0]["draft"], stage: "qualities", message: "", history: [] }, debugResponse);
    expect(result.status).toBe("ok");
    expect(result.proposal.ops).toHaveLength(1);
    expect(result.preview.errors).toEqual([]);
  });

  it("builds a driver context with unmet gates and upcoming anchors", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(driverStory));
    const context = manager.getDriverContext();
    expect(context?.activeCheckpointId).toBe("start");
    expect(context?.unmetGates.some((gate) => gate.includes("has_key"))).toBe(true);
    expect(context?.upcomingAnchors.some((anchor) => anchor.id === "vault")).toBe(true);
  });

  it("returns driver suggestions from a debug response", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(driverStory));
    const suggestions = await manager.runCopilotSuggest(JSON.stringify({ suggestions: [{ title: "Find the key", rationale: "has_key is false" }] }));
    expect(suggestions).toEqual([{ title: "Find the key", rationale: "has_key is false" }]);
  });

  it("sets a nudge extension prompt and clears it", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(driverStory));

    manager.setCopilotNudge("Escalate the standoff.");
    expect(mockExtensionPrompts.story_copilot_nudge?.value).toBe("Escalate the standoff.");

    manager.clearCopilotNudge();
    expect(mockExtensionPrompts.story_copilot_nudge).toBeUndefined();
  });

  it("suppresses nudges and clears an active one when copilot is disabled", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(driverStory));

    manager.setCopilotNudge("Steer harder.");
    expect(mockExtensionPrompts.story_copilot_nudge?.value).toBe("Steer harder.");

    manager.setCopilotSettings({ enabled: false });
    expect(mockExtensionPrompts.story_copilot_nudge).toBeUndefined();

    manager.setCopilotNudge("Ignored while off.");
    expect(mockExtensionPrompts.story_copilot_nudge).toBeUndefined();
  });
});

describe("RuntimeManager plan-13 surfacing", () => {
  beforeEach(() => resetHost());

  const gatedStory = {
    ...story,
    title: "Surfacing Test",
    qualities: [{ key: "has_key", type: "bool", source: "extractor", latching: true, rubric: "Key?" }],
    transitions: [{ from: "start", to: "end", priority: 1, gate: { q: "has_key", op: "==", v: true } }],
  };

  it("renders possible transitions with gate text and target name", async () => {
    const manager = new RuntimeManager();
    expect(manager.getPossibleTransitions()).toEqual([]);
    await manager.importStory(JSON.stringify(gatedStory));
    expect(manager.getPossibleTransitions()).toEqual(["→ End when has_key == true"]);
  });

  it("keeps only the last five payload captures, newest first", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(gatedStory));
    mockExtensionPrompts.story_orchestrator_pacing = { value: "Pacing: hold.", depth: 2 };
    for (let index = 1; index <= 7; index += 1) manager.capturePayload(`reason-${index}`);
    const captures = manager.getPayloadCaptures();
    expect(captures).toHaveLength(5);
    expect(captures[0].reason).toBe("reason-7");
    expect(captures[4].reason).toBe("reason-3");
    expect(captures[0].blocks.map((block) => block.key)).toContain("story_orchestrator_pacing");
  });

  it("detects an away recap on hydrate after a long gap and none after a short one", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(gatedStory));
    const metadata = mockContext.chatMetadata.story_orchestrator as { stories: Record<string, { extras: { lastSessionAt: string | null } }> };
    const storyId = Object.keys(metadata.stories)[0];

    metadata.stories[storyId].extras.lastSessionAt = new Date(Date.now() - 9 * 60 * 60 * 1000).toISOString();
    await manager.selectStory(storyId, "hydrate");
    const recap = manager.getAwayRecap();
    expect(recap).not.toBeNull();
    expect(recap?.lines[0]).toContain("Surfacing Test");
    expect(recap?.lines[0]).not.toContain("Current scene");

    metadata.stories[storyId].extras.lastSessionAt = new Date().toISOString();
    await manager.selectStory(storyId, "hydrate");
    expect(manager.getAwayRecap()).toBeNull();
  });

  it("showAwayRecap consumes the pending recap once", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(gatedStory));
    const metadata = mockContext.chatMetadata.story_orchestrator as { stories: Record<string, { extras: { lastSessionAt: string | null } }> };
    const storyId = Object.keys(metadata.stories)[0];
    metadata.stories[storyId].extras.lastSessionAt = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await manager.selectStory(storyId, "hydrate");
    expect(await manager.showAwayRecap()).toBe(true);
    expect(manager.getAwayRecap()).toBeNull();
    expect(await manager.showAwayRecap()).toBe(false);
  });

  // S3 (v2.3 plan 03): the recap is a host modal, so an open one makes the whole document inert to
  // a pointer. It described the chat it was computed for and outlived it, blocking the next chat.
  const openRecap = async (manager: RuntimeManager) => {
    mockContext.chatId = "chat-a";
    await manager.importStory(JSON.stringify(gatedStory));
    const metadata = mockContext.chatMetadata.story_orchestrator as { selectedStoryId: string | null; stories: Record<string, { extras: { lastSessionAt: string | null } }> };
    const storyId = Object.keys(metadata.stories)[0];
    metadata.stories[storyId].extras.lastSessionAt = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await manager.selectStory(storyId, "hydrate");
    await manager.showAwayRecap();
    return metadata;
  };

  it("takes an open recap down when another chat loads a story", async () => {
    const manager = new RuntimeManager();
    const metadata = await openRecap(manager);
    const before = mockPopupCloses.count;
    mockContext.chatId = "chat-b";
    await manager.selectStory(Object.keys(metadata.stories)[0], "hydrate");
    expect(mockPopupCloses.count).toBe(before + 1);
  });

  it("takes an open recap down when another chat has no story to load", async () => {
    const manager = new RuntimeManager();
    const metadata = await openRecap(manager);
    const before = mockPopupCloses.count;
    mockContext.chatId = "chat-b";
    metadata.selectedStoryId = null;
    await manager.loadSelectedFromChat();
    expect(mockPopupCloses.count).toBe(before + 1);
  });

  // J4 caught this the other way round: dismissing on every load took the recap down on a page
  // reload and nothing put it back, because the first load's save stamps lastSessionAt.
  it("leaves an open recap up when the same chat reloads", async () => {
    const manager = new RuntimeManager();
    const metadata = await openRecap(manager);
    const before = mockPopupCloses.count;
    metadata.stories[Object.keys(metadata.stories)[0]].extras.lastSessionAt = new Date().toISOString();
    await manager.selectStory(Object.keys(metadata.stories)[0], "hydrate");
    expect(mockPopupCloses.count).toBe(before);
  });
});

describe("RuntimeManager transition announcements and pending deltas", () => {
  beforeEach(() => resetHost());

  const gatedStory = {
    ...story,
    title: "Announce Test",
    qualities: [{ key: "has_key", type: "bool", source: "extractor", latching: true, rubric: "Key?" }],
    transitions: [{ from: "start", to: "end", priority: 1, gate: { q: "has_key", op: "==", v: true } }],
  };

  const keyAudit = (): SharedReadAudit => ({
    id: "audit-key",
    createdAt: "2026-07-05T00:00:00.000Z",
    priority: 0,
    reason: "test",
    contractHash: "hash",
    scope: ["has_key"],
    window: { from: 0, to: 0 },
    prompt: "prompt",
    rawResponse: "raw",
    acceptedDeltas: [{ delta: { q: "has_key", v: true, source: "extractor" }, evidence: "found the key" }],
    rejected: [],
  });

  it("posts a compact comment to chat when a transition fires", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(gatedStory));
    manager.setUiSettings({ announceTransitions: true });
    (executeSlashCommands as jest.Mock).mockClear();
    await manager.setQuality("has_key", "true");
    expect((executeSlashCommands as jest.Mock).mock.calls.filter(([command]) => String(command).startsWith("/comment"))).toHaveLength(0);
    await manager.postNotes("normal", false);
    const commentCalls = (executeSlashCommands as jest.Mock).mock.calls.filter(([command]) => typeof command === "string" && command.startsWith("/comment"));
    expect(commentCalls).toHaveLength(1);
    expect(commentCalls[0][0]).toContain("compact=true");
    expect(commentCalls[0][0]).toContain("End");
  });

  it("v2.5 C7: posts the transition note before the onEnter NPC reply it announces", async () => {
    const manager = new RuntimeManager();
    const replying = { ...gatedStory, checkpoints: gatedStory.checkpoints.map((checkpoint) => checkpoint.id === "end" ? { ...checkpoint, effects: { npc_replies: [{ trigger: "onEnter", member: "Corin", kind: "llm" }] } } : checkpoint) };
    await manager.importStory(JSON.stringify(replying));
    manager.setUiSettings({ announceTransitions: true });
    (executeSlashCommands as jest.Mock).mockClear();
    const order: string[] = [];
    (executeSlashCommands as jest.Mock).mockImplementation(async (command: string) => { if (command.startsWith("/comment")) order.push("/comment"); return true; });
    (startGroupVoiceAt as jest.Mock).mockImplementation(async () => { order.push("voice"); return { ok: true }; });
    await manager.setQuality("has_key", "true");
    (executeSlashCommands as jest.Mock).mockImplementation(async () => true);
    expect(order).toEqual(["/comment", "voice"]);
  });

  it("stays silent when announcements are disabled", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(gatedStory));
    manager.setUiSettings({ announceTransitions: false });
    (executeSlashCommands as jest.Mock).mockClear();
    await manager.setQuality("has_key", "true");
    const commentCalls = (executeSlashCommands as jest.Mock).mock.calls.filter(([command]) => typeof command === "string" && command.startsWith("/comment"));
    expect(commentCalls).toHaveLength(0);
    expect(manager.getSnapshot().activeCheckpointId).toBe("end");
  });

  it("does not announce boundaries without a fired transition", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(gatedStory));
    (executeSlashCommands as jest.Mock).mockClear();
    mockContext.chat = [{ mes: "nothing decisive" }];
    await manager.commitBoundary();
    const commentCalls = (executeSlashCommands as jest.Mock).mock.calls.filter(([command]) => typeof command === "string" && command.startsWith("/comment"));
    expect(commentCalls).toHaveLength(0);
  });

  it("exposes accepted-but-unapplied deltas until the next boundary", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(gatedStory));
    mockContext.chat = [{ mes: "I search the vault.", is_user: true }];
    await manager.applyExtractionAudit(keyAudit(), []);
    expect(manager.getSnapshot().pendingDeltas).toEqual([{ quality: "has_key", value: true, source: "extractor" }]);
    mockContext.chat = [{ mes: "found it" }];
    await manager.commitBoundary();
    expect(manager.getSnapshot().pendingDeltas).toEqual([]);
    expect(manager.getSnapshot().activeCheckpointId).toBe("end");
  });

  it("defaults ui settings on hydrate and persists overrides", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(gatedStory));
    expect(manager.getSnapshot().ui).toEqual({ authorView: false, announceTransitions: false, hudEnabled: true, yourMove: true, compactThoughts: true, inChat: defaultChatElements(), briefing: true, briefingDraft: true, playerSetup: true, inline: defaultInlineSettings(), presence: defaultPresenceSettings() });
    manager.setUiSettings({ authorView: true });
    const metadata = mockContext.chatMetadata.story_orchestrator as { stories: Record<string, { extras: { ui?: { authorView?: boolean } } }> };
    const storyId = Object.keys(metadata.stories)[0];
    delete metadata.stories[storyId].extras.ui;
    await manager.selectStory(storyId, "hydrate");
    expect(manager.getSnapshot().ui.authorView).toBe(false);
  });
});

describe("RuntimeManager checkpoint world info", () => {
  beforeEach(() => {
    resetHost();
    mockLorebooks.Shared = { "A start": false, "A next": true, "B start": true, "Always": true };
  });

  it("rebuilds the playing story's entries from its path and releases the story a chat leaves", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(storyA));
    expect(mockLorebooks.Shared).toEqual({ "A start": true, "A next": false, "B start": true, "Always": true });
    await manager.activateCheckpoint("next");
    expect(mockLorebooks.Shared).toMatchObject({ "A start": false, "A next": true });

    await manager.importStory(JSON.stringify(storyB));
    expect(mockLorebooks.Shared).toEqual({ "A start": false, "A next": false, "B start": true, "Always": true });

    selectNothing();
    await manager.loadSelectedFromChat();
    expect(mockLorebooks.Shared).toEqual({ "A start": false, "A next": false, "B start": false, "Always": true });
  });

  it("clears what a story left on when ST closed mid-story, before any chat plays it again", async () => {
    await new RuntimeManager().importStory(JSON.stringify(storyA));
    mockLorebooks.Shared["A next"] = true;
    selectNothing();
    await new RuntimeManager().loadSelectedFromChat();
    expect(mockLorebooks.Shared).toEqual({ "A start": false, "A next": false, "B start": true, "Always": true });
  });

  it("restores the entries of the checkpoint a rollback returns to", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(storyA));
    mockContext.chat = [{ mes: "one" }];
    await manager.commitBoundary();
    mockContext.chat = [{ mes: "one" }, { mes: "they set off" }];
    await manager.setQuality("go", "true");
    expect(manager.getSnapshot().activeCheckpointId).toBe("next");
    expect(mockLorebooks.Shared).toMatchObject({ "A start": false, "A next": true });
    await manager.rollbackFromMessage(1);
    expect(manager.getSnapshot().activeCheckpointId).toBe("start");
    expect(mockLorebooks.Shared).toMatchObject({ "A start": true, "A next": false });
  });
});

// v2.3 plan 03: the manager is what supplies ownership to every coordinator, so the identity it
// reports has to move when the world moves. The coordinator-level contract (R1) proves the check;
// these prove the manager feeds it the truth.
describe("RuntimeManager run ownership", () => {
  beforeEach(() => resetHost());

  it("reports the chat and story in-flight work belongs to", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    (mockContext as { chatId?: string }).chatId = 'chat-a';
    const context = manager.getRunContext();
    expect(context.chatId).toBe('chat-a');
    // The identity in-flight work is checked against must be the story this chat actually plays,
    // so it has to agree with the snapshot the UI reads.
    expect(context.storyId).toBe(manager.getSnapshot().storyId);
    expect(context.storyId).not.toBeNull();

    // Opening another chat changes what in-flight work is checked against, which is the whole
    // point: two chats at the same message index used to compare equal.
    (mockContext as { chatId?: string }).chatId = 'chat-b';
    expect(manager.getRunContext().chatId).toBe('chat-b');
  });

  it("bumps the epoch when the story is cleared, so work from before it is stale", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    const before = manager.getRunContext().sessionEpoch;
    selectNothing();
    await manager.loadSelectedFromChat();
    expect(manager.getRunContext().sessionEpoch).toBeGreaterThan(before);
    expect(manager.getRunContext().storyId).toBeNull();
  });

  it("bumps the epoch on a story load", async () => {
    const manager = new RuntimeManager();
    const before = manager.getRunContext().sessionEpoch;
    await manager.importStory(JSON.stringify(story));
    expect(manager.getRunContext().sessionEpoch).toBeGreaterThan(before);
  });

  it("records WHERE the transcript was edited, not just that it was", async () => {
    // A read over [0, 7] must survive a reply appended at 9 and die on an edit at 5, so the
    // position is what matters — a bare counter cannot tell those apart.
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    expect(manager.getRunContext().lowestMutatedMessageId).toBeNull();

    await manager.rollbackFromMessage(9);
    expect(manager.getRunContext().lowestMutatedMessageId).toBe(9);
    const afterFirst = manager.getRunContext().windowRevision;

    await manager.rollbackFromMessage(5);
    expect(manager.getRunContext().lowestMutatedMessageId).toBe(5);
    expect(manager.getRunContext().windowRevision).toBeGreaterThan(afterFirst);

    // A later edit does not raise the low-water mark: the earliest damage is what bounds validity.
    await manager.rollbackFromMessage(8);
    expect(manager.getRunContext().lowestMutatedMessageId).toBe(5);
  });

  it("clears the mutation low-water mark when the epoch moves", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    await manager.rollbackFromMessage(3);
    expect(manager.getRunContext().lowestMutatedMessageId).toBe(3);
    selectNothing();
    await manager.loadSelectedFromChat();
    expect(manager.getRunContext().lowestMutatedMessageId).toBeNull();
    expect(manager.getRunContext().windowRevision).toBe(0);
  });
});

type AsyncBoundaryProbe = {
  effects: {
    applyCheckpoint: jest.Mock<Promise<undefined>>;
    announceTransition: jest.Mock<Promise<undefined>>;
    fireNpcReplies: jest.Mock<Promise<undefined>>;
  };
  stagecraft: { applyAccepted: jest.Mock<Promise<undefined>> };
  pacing: {
    applyCommitted: jest.Mock<void>;
    clearPending: jest.Mock<void>;
    updateSteering: jest.Mock<void>;
  };
  expansion: { revalidateInserted: jest.Mock<void> };
  memory: {
    enqueueArcBridges: jest.Mock<unknown[]>;
    markBridgesApplied: jest.Mock<void>;
    updateInjection: jest.Mock<void>;
  };
  engine: { commitBoundary: jest.Mock };
  persist: jest.Mock<Promise<undefined>>;
};

function asyncGate() {
  let finish!: (value: undefined) => void;
  const promise = new Promise<undefined>((done) => { finish = done; });
  return { promise, resolve: () => finish(undefined) };
}

async function settleAsync() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

async function boundaryHarness() {
  const manager = new RuntimeManager();
  await manager.importStory(JSON.stringify(story));
  const probe = manager as unknown as AsyncBoundaryProbe;
  const result = { fired: true, activeCheckpointId: "start", effects: {}, context: { lastMessageId: 0, chatLength: 1 } };
  probe.effects.applyCheckpoint = jest.fn(async () => undefined);
  probe.effects.announceTransition = jest.fn(async () => undefined);
  probe.effects.fireNpcReplies = jest.fn(async () => undefined);
  probe.stagecraft.applyAccepted = jest.fn(async () => undefined);
  probe.pacing.applyCommitted = jest.fn();
  probe.pacing.clearPending = jest.fn();
  probe.pacing.updateSteering = jest.fn();
  probe.expansion.revalidateInserted = jest.fn();
  probe.memory.enqueueArcBridges = jest.fn(() => []);
  probe.memory.markBridgesApplied = jest.fn();
  probe.memory.updateInjection = jest.fn();
  probe.engine.commitBoundary = jest.fn(() => result);
  probe.persist = jest.fn(async () => undefined);
  const notify = jest.spyOn(manager, "notify").mockImplementation(() => undefined);
  const boundary = jest.fn();
  manager.onBoundary(boundary);
  return { manager, probe, result, notify, boundary };
}

describe("RuntimeManager async boundary ownership", () => {
  beforeEach(() => resetHost());

  control("afterSpeak persists and notifies when its world stays current", async () => {
    const h = await boundaryHarness();
    const gate = asyncGate();
    h.probe.effects.fireNpcReplies.mockImplementationOnce(() => gate.promise);

    const pending = h.manager.fireAfterSpeak();
    gate.resolve();
    await pending;

    expect(h.probe.persist).toHaveBeenCalledTimes(1);
    expect(h.notify).toHaveBeenCalledTimes(1);
  });

  control("afterSpeak writes nothing after its world lapses", async () => {
    const h = await boundaryHarness();
    const gate = asyncGate();
    h.probe.effects.fireNpcReplies.mockImplementationOnce(() => gate.promise);

    const pending = h.manager.fireAfterSpeak();
    h.manager.invalidateRuns();
    gate.resolve();
    await pending;

    expect(h.probe.persist).not.toHaveBeenCalled();
    expect(h.notify).not.toHaveBeenCalled();
  });

  control("a same-world boundary reaches every post-await write", async () => {
    const h = await boundaryHarness();

    expect(await h.manager.commitBoundary()).toBe(h.result);
    expect(h.probe.effects.applyCheckpoint).toHaveBeenCalledTimes(1);
    expect(h.probe.stagecraft.applyAccepted).toHaveBeenCalledTimes(1);
    expect(h.probe.pacing.applyCommitted).toHaveBeenCalledTimes(1);
    expect(h.probe.memory.updateInjection).toHaveBeenCalledTimes(1);
    expect(h.probe.persist).toHaveBeenCalledTimes(1);
    expect(h.probe.effects.announceTransition).toHaveBeenCalledTimes(1);
    expect(h.boundary).toHaveBeenCalledTimes(1);
    expect(h.notify).toHaveBeenCalledTimes(1);
  });

  it("hands the announcement whether this boundary's chat is the open one, so an unposted note is journaled (L2 J1.7)", async () => {
    const h = await boundaryHarness();
    await h.manager.commitBoundary();
    expect(h.probe.effects.announceTransition).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), true);
    (h.manager as unknown as { owner: { ownsOpenChat: () => boolean } }).owner.ownsOpenChat = () => false;
    await h.manager.commitBoundary();
    expect(h.probe.effects.announceTransition).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), false);
  });

  control("a boundary that lapses during checkpoint effects stops before stagecraft", async () => {
    const h = await boundaryHarness();
    const gate = asyncGate();
    h.probe.effects.applyCheckpoint.mockImplementationOnce(() => gate.promise);

    const pending = h.manager.commitBoundary();
    h.manager.invalidateRuns();
    gate.resolve();
    expect(await pending).toBeNull();

    expect(h.probe.stagecraft.applyAccepted).not.toHaveBeenCalled();
    expect(h.probe.persist).not.toHaveBeenCalled();
    expect(h.notify).not.toHaveBeenCalled();
  });

  control("a boundary that lapses during stagecraft stops before runtime state writes", async () => {
    const h = await boundaryHarness();
    const gate = asyncGate();
    h.probe.stagecraft.applyAccepted.mockImplementationOnce(() => gate.promise);

    const pending = h.manager.commitBoundary();
    await settleAsync();
    expect(h.probe.stagecraft.applyAccepted).toHaveBeenCalledTimes(1);
    h.manager.invalidateRuns();
    gate.resolve();
    expect(await pending).toBeNull();

    expect(h.probe.pacing.applyCommitted).not.toHaveBeenCalled();
    expect(h.probe.persist).not.toHaveBeenCalled();
    expect(h.notify).not.toHaveBeenCalled();
  });

  control("a boundary that lapses during persistence stops before observers, after the announcement it already posted", async () => {
    const h = await boundaryHarness();
    const gate = asyncGate();
    h.probe.persist.mockImplementationOnce(() => gate.promise);

    const pending = h.manager.commitBoundary();
    await settleAsync();
    expect(h.probe.persist).toHaveBeenCalledTimes(1);
    h.manager.invalidateRuns();
    gate.resolve();
    expect(await pending).toBeNull();

    expect(h.probe.effects.announceTransition).toHaveBeenCalledTimes(1);
    expect(h.boundary).not.toHaveBeenCalled();
    expect(h.notify).not.toHaveBeenCalled();
  });

  control("a boundary that lapses during announcement stops before checkpoint effects and observers", async () => {
    const h = await boundaryHarness();
    const gate = asyncGate();
    h.probe.effects.announceTransition.mockImplementationOnce(() => gate.promise);

    const pending = h.manager.commitBoundary();
    await settleAsync();
    expect(h.probe.effects.announceTransition).toHaveBeenCalledTimes(1);
    h.manager.invalidateRuns();
    gate.resolve();
    expect(await pending).toBeNull();

    expect(h.probe.effects.applyCheckpoint).not.toHaveBeenCalled();
    expect(h.probe.persist).not.toHaveBeenCalled();
    expect(h.boundary).not.toHaveBeenCalled();
    expect(h.notify).not.toHaveBeenCalled();
  });
});

describe("V4: a boundary committed for an earlier reply", () => {
  beforeEach(() => resetHost());

  it("is pinned to that reply's message, not to the end of the chat", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    mockContext.chat = [{ mes: "a" }, { mes: "b" }, { mes: "c" }, { mes: "d" }];
    await manager.commitBoundary(1);
    expect(manager.getEngineState()?.lastMessageId).toBe(1);
    await manager.commitBoundary(9);
    expect(manager.getEngineState()?.lastMessageId).toBe(3);
  });

  it("control: without a message it reads the end of the chat", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    mockContext.chat = [{ mes: "a" }, { mes: "b" }, { mes: "c" }];
    await manager.commitBoundary();
    expect(manager.getEngineState()?.lastMessageId).toBe(2);
  });
});

describe("V5: opening a chat whose saved state is stamped for another chat", () => {
  beforeEach(() => resetHost());

  it("journals the mismatch and leaves the stored state untouched", async () => {
    const foreign = { version: BLOB_VERSION, chatId: "chat-elsewhere", selectedStoryId: "s1", stories: {} };
    mockContext.chatMetadata = { story_orchestrator: foreign };
    const manager = new RuntimeManager();
    await manager.loadSelectedFromChat();
    expect(JSON.stringify(manager.getSessionJournal())).toContain("blob-chat-mismatch: stamped for chat-elsewhere");
    expect(mockContext.chatMetadata.story_orchestrator).toBe(foreign);
  });
});

describe("SP5 follow-up 3: the session journal belongs to the open chat", () => {
  beforeEach(() => resetHost());

  it("a chat with no story shows an empty journal, not the previous chat's", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    await manager.flagMoment("flagged in chat A");
    expect(JSON.stringify(manager.getSessionJournal())).toContain("flagged in chat A");
    mockContext.chatId = "chat-b";
    mockContext.chatMetadata = {};
    await manager.loadSelectedFromChat();
    expect(manager.getSnapshot().storyId).toBeNull();
    expect(manager.getSessionJournal()).toEqual([]);
  });

  it("a note about the open chat lands in its own journal, without the previous chat's", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    await manager.flagMoment("flagged in chat A");
    mockContext.chatId = "chat-b";
    mockContext.chatMetadata = { story_orchestrator: { version: BLOB_VERSION, chatId: "chat-elsewhere", selectedStoryId: "s1", stories: {} } };
    await manager.loadSelectedFromChat();
    const journal = JSON.stringify(manager.getSessionJournal());
    expect(journal).toContain("blob-chat-mismatch: stamped for chat-elsewhere");
    expect(journal).not.toContain("flagged in chat A");
  });
});

describe("V3: an exit that a newer load overtakes leaves the newer load alone", () => {
  beforeEach(() => resetHost());

  it("a story imported while the exit restore runs keeps its fresh state", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    const internals = manager as unknown as { selectionDeps: { clearStory: (status: string) => Promise<void> }; extras: { lastAppliedCheckpointId: string | null } };
    const clearing = internals.selectionDeps.clearStory("No story selected for this chat");
    const importing = manager.importStory(JSON.stringify(story));
    await Promise.all([clearing, importing]);
    expect(manager.getSnapshot().storyId).not.toBeNull();
    expect(manager.getSnapshot().status).not.toBe("No story selected for this chat");
    expect(internals.extras.lastAppliedCheckpointId).not.toBeNull();
  });

  it("control: an exit nothing overtakes clears the story", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    const internals = manager as unknown as { selectionDeps: { clearStory: (status: string) => Promise<void> } };
    await internals.selectionDeps.clearStory("No story selected for this chat");
    expect(manager.getSnapshot().storyId).toBeNull();
    expect(manager.getSnapshot().status).toBe("No story selected for this chat");
  });
});

describe("V3: a superseded load or activation stops before its tail", () => {
  beforeEach(() => {
    resetHost();
    mockLorebooks.Shared = { "A start": false, "A next": true, "B start": false, "Always": true };
  });

  it("an activation overtaken mid-staging reports nothing and stamps nothing", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(storyA));
    mockSwitchHook.push({ side: "disable", run: () => (manager as unknown as { invalidateRuns: () => void }).invalidateRuns() });
    expect(await manager.activateCheckpoint("next")).toBe(false);
    expect(manager.getSnapshot().status).not.toBe("Now at Next");
  });

  it("a load overtaken during its staging does not release the lore of the world that replaced it", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(storyA));
    expect(mockLorebooks.Shared["A start"]).toBe(true);
    mockSwitchHook.push({ side: "enable", run: () => (manager as unknown as { invalidateRuns: () => void }).invalidateRuns() });
    await manager.importStory(JSON.stringify(storyB));
    expect(mockLorebooks.Shared["A start"]).toBe(true);
    expect(manager.getSnapshot().status).not.toBe("Started wi-b");
  });

  it("a hot swap overtaken during its staging does not go on to stamp the chat", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(storyA));
    const internals = manager as unknown as { loaded: unknown; swapStory: (loaded: unknown, state: null, reanchored: boolean) => Promise<void>; invalidateRuns: () => void };
    const before = manager.getSnapshot().status;
    mockSwitchHook.push({ side: "disable", run: () => internals.invalidateRuns() });
    await internals.swapStory(internals.loaded, null, false);
    expect(manager.getSnapshot().status).toBe(before);
  });

  it("control: an unmoved load releases the story it left", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(storyA));
    await manager.importStory(JSON.stringify(storyB));
    expect(mockLorebooks.Shared["A start"]).toBe(false);
    expect(manager.getSnapshot().status).toBe("Started wi-b");
  });
});

describe("RuntimeManager: an expansion merged between boundaries (L4)", () => {
  beforeEach(() => resetHost());

  const forkStory = () => readFileSync(join(__dirname, "..", "..", "test", "fixtures", "generated-fork.story.json"), "utf-8");
  const forkGolden = () => readFileSync(join(__dirname, "..", "..", "test", "goldens", "generation", "generated-fork.played.response.txt"), "utf-8");
  const keyAudit = (): SharedReadAudit => ({ ...tensionAudit("stirring", 0), id: "audit-key", scope: ["key_found"], acceptedDeltas: [{ delta: { q: "key_found", v: true, source: "extractor" }, evidence: "the key" }] });

  it("keeps the extraction delta the next boundary was going to commit", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(forkStory());
    await manager.applyExtractionAudit(keyAudit(), []);
    expect(await manager.runExpansionNow(forkGolden())).toBe(true);
    expect(manager.getEngineState()?.activeCheckpointId).toBe("start");
    mockContext.chat = [{ mes: "found it" }];
    const result = await manager.commitBoundary();
    expect(result?.queue.applied).toHaveLength(1);
    expect(manager.getEngineState()?.blackboard.values.key_found).toBe(true);
    expect(manager.getEngineState()?.activeCheckpointId).toBe("gen_fork_stub_1");
  });
});

describe("RuntimeManager: a tail delete with nothing to undo (L2 J6.3)", () => {
  beforeEach(() => resetHost());

  it("leaves the engine inside the chat, not past it", async () => {
    const manager = new RuntimeManager();
    await manager.importStory(JSON.stringify(story));
    mockContext.chat = Array.from({ length: 8 }, (_, index) => ({ mes: `m${index}` }));
    await manager.commitBoundary();
    expect(manager.getEngineState()?.lastMessageId).toBe(7);
    mockContext.chat = [{ mes: "m0" }];
    await manager.rollbackFromMessage(1);
    expect(manager.getEngineState()).toMatchObject({ lastMessageId: 0, chatLength: 1 });
  });
});
