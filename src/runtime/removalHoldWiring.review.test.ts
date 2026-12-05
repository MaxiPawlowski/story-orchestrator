jest.mock("./settingsStore", () => ({ getGlobalSettings: jest.fn() }));
jest.mock("@services/STAPI", () => ({
  showChoicePopup: jest.fn(), showTextPopup: jest.fn(), registerHostMacro: jest.fn(), unregisterHostMacro: jest.fn(),
  getContext: jest.fn(() => ({ chat: [] })),
}));

import { parseStoryOrThrow, type PrimitiveValue, type StoryEngine } from "@engine/index";
import type { ParsedDelta } from "@extraction/index";
import { parseLedgerLine, type LedgerEntry } from "@memory/index";
import { MemoryCoordinator } from "./coordinators/memoryCoordinator";
import { extractorIntake } from "./extractorIntake";
import type { HeldReading } from "./heldJournal";
import { mintToken, tokenMatches, type RunContext, type RunOwnership } from "./runToken";
import { sanitizeGlobalSettings } from "./settingsModel";
import { loadTrialsKit } from "./trialsPort";
import { getGlobalSettings } from "./settingsStore";
import type { MemoryRuntimeState } from "./types";

beforeAll(async () => { await loadTrialsKit(); });

const story = parseStoryOrThrow({
  title: "Removal wiring", description: "",
  roster: [{ id: "odric", name: "Odric", relationships: [{ toward: "player", axes: ["trust"], range: [-3, 3] }] }],
  qualities: [{ key: "met", type: "bool", source: "extractor", rubric: "Met?" }],
  checkpoints: [{ id: "start", name: "Start", type: "anchor", start: true, objective: "Begin." }],
  transitions: [],
});
const trust = Object.keys(story.qualityByKey).find((key) => key.startsWith("rel_odric_player")) as string;

describe("v3.0 61 E2c/E2d wiring: the extractor intake holds a weak removal only with the switch on", () => {
  const run = (removals: boolean | undefined) => {
    (getGlobalSettings as jest.Mock).mockReturnValue(sanitizeGlobalSettings(removals === undefined ? undefined : { memory: { removalHold: removals } }));
    const enqueued: unknown[] = [];
    const held: Array<[string, HeldReading[]]> = [];
    const values: Record<string, PrimitiveValue> = { [trust]: 2, met: false };
    const engine = {
      serialize: () => ({ boundary: 3, blackboard: { values, versions: {} } }), stateLog: [], pendingWrites: [], enqueue: (entry: unknown) => { enqueued.push(entry); },
    } as unknown as StoryEngine;
    const intake = extractorIntake({
      story: () => story, engine: () => engine, chat: () => ({ chatWindow: () => ({ from: 0, to: 1, messages: [{ messageId: 1, text: "Traitor. You lied to me.", isUser: false, speaker: "Odric" }] }) }) as never,
      held: (summary, rows) => { held.push([summary, rows]); }, tension: (accepted) => ({ accepted, levels: [] }), judge: () => null,
      ownership: () => ({ mint: () => ({}), check: () => true }) as unknown as RunOwnership,
    });
    const readings: ParsedDelta[] = [
      { delta: { q: trust, v: 1, source: "extractor" }, evidence: "Traitor", messageId: 1 },
      { delta: { q: "met", v: true, source: "extractor" }, evidence: "Traitor", messageId: 1 },
    ];
    intake(readings, { from: 0, to: 1 }, "read");
    const keys = enqueued.flatMap((entry) => (entry as { deltas: Array<{ q: string }> }).deltas.map((delta) => delta.q));
    return { keys, removal: held.find(([summary]) => summary.includes("removal reading(s) held")) };
  };

  it("switch on: the one-word step down is held and journalled with its key; the addition goes through", () => {
    const on = run(true);
    expect(on.keys).toEqual(["met"]);
    expect(on.removal?.[1].map((row) => row.key)).toEqual([trust]);
  });

  it("switch off or absent (the shipped default): both readings go through, nothing is journalled as a removal", () => {
    for (const removals of [false, undefined]) {
      const off = run(removals);
      expect(off.keys).toEqual([trust, "met"]);
      expect(off.removal).toBeUndefined();
    }
    expect(sanitizeGlobalSettings(undefined).memory.removalHold).toBe(false);
  });
});

describe("v3.0 61 E2b wiring: the memory coordinator holds an unshown ledger flip only with the switch on and a window", () => {
  const harness = (removalHold: boolean) => {
    const context: RunContext = { chatId: "c", storyId: "s", storyHash: "h", sessionEpoch: 1, windowRevision: 0, lowestMutatedMessageId: null };
    const ownership: RunOwnership = { mint: (window = null) => mintToken(context, window), check: (token) => tokenMatches(context, token) };
    const journal = jest.fn();
    const hosts = {
      prompt: { setStoryExtensionPrompt: () => undefined, clearStoryExtensionPrompt: () => undefined },
      roster: { getActiveGroup: () => null, resolveGroupMemberId: () => null, chatRows: () => [], systemUserName: "SillyTavern System" },
      chat: { chatRows: () => [], lastMessageText: () => "", chatWindow: () => ({ messages: [{ text: "Odric limps into the tavern." }] }), chatId: () => "c" },
      injection: { getCharacterNameById: () => undefined, readInjectedPromptBlocks: () => [] },
    };
    const state = { boundary: 4, lastMessageId: 6, activeCheckpointId: "start", visitedPath: ["start"], visitedAnchors: ["start"], checkpointStartedBoundary: 0, blackboard: { values: {}, versions: {}, latched: {} } };
    let memory = {
      settings: { ...sanitizeGlobalSettings(undefined).memory, removalHold }, entries: [], epistemic: [], ledger: [], arcs: [], derived: [], conflicts: [], resolvedConflicts: [],
      pinnedOverflow: 0, wiWrites: {}, wiBook: null, canon: null,
    } as unknown as MemoryRuntimeState;
    const coordinator = new MemoryCoordinator({
      hosts, getStory: () => story, getState: () => state, getMemory: () => memory, setMemory: (next: MemoryRuntimeState) => { memory = next; }, journal,
      getFiredTransitions: () => [], getExpansionGateSources: () => [], enqueueExtractorDeltas: () => undefined, enqueueMechanical: () => undefined,
      ownership, judge: () => null, persist: async () => undefined, notify: () => undefined,
    } as never);
    const live = (field: string) => (memory.ledger as LedgerEntry[]).filter((entry) => entry.field === field).at(-1)?.value;
    return { coordinator, journal, live };
  };

  it("on: the unshown place change keeps the stored value; the shown one lands; journalled once", () => {
    const h = harness(true);
    h.coordinator.applyLedger(parseLedgerLine("[state:Odric:character] location=the old mill | injuries=a scraped knee"), 2, { from: 0, to: 2 });
    h.coordinator.applyLedger(parseLedgerLine("[state:Odric:character] location=the tavern | injuries=dead"), 4, { from: 3, to: 4 });
    expect([h.live("location"), h.live("injuries")]).toEqual(["the tavern", "a scraped knee"]);
    expect(h.journal).toHaveBeenCalledTimes(1);
  });

  it("off, or no window: every flip lands as before", () => {
    for (const [on, window] of [[false, { from: 3, to: 4 }], [true, undefined]] as const) {
      const h = harness(on);
      h.coordinator.applyLedger(parseLedgerLine("[state:Odric:character] location=the old mill"), 2, window);
      h.coordinator.applyLedger(parseLedgerLine("[state:Odric:character] location=the harbour"), 4, window);
      expect(h.live("location")).toBe("the harbour");
      expect(h.journal).not.toHaveBeenCalled();
    }
  });
});
