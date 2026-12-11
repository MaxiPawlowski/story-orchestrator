jest.mock("@services/STAPI", () => ({
  showChoicePopup: jest.fn(), showTextPopup: jest.fn(), registerHostMacro: jest.fn(), unregisterHostMacro: jest.fn(),
  getContext: jest.fn(() => ({ chat: [] })),
}));

import { parseStoryOrThrow } from "@engine/index";
import type { EpistemicEntry, ParsedEpistemicSignal } from "@memory/index";
import { TOLD_RETIRED } from "@memory/told";
import { MemoryCoordinator } from "./coordinators/memoryCoordinator";
import { mintToken, tokenMatches, type RunContext, type RunOwnership } from "./runToken";
import { sanitizeGlobalSettings } from "./settingsModel";
import { loadTrialsKit } from "./trialsPort";
import type { MemoryRuntimeState } from "./types";

beforeAll(async () => { await loadTrialsKit(); });

const story = parseStoryOrThrow({
  title: "Told wiring", description: "",
  roster: [{ id: "wren", name: "Wren" }, { id: "oren", name: "Oren Vale" }],
  qualities: [{ key: "met", type: "bool", source: "extractor", rubric: "Met?" }],
  checkpoints: [{ id: "start", name: "Start", type: "anchor", start: true, objective: "Begin." }],
  transitions: [],
});

const SECRET = "The reasons she was thrown out of the hill clan.";
const hiding = {
  id: "hide", subject: "Wren", tag: "hiding", hiddenFrom: "Oren Vale", content: SECRET, createdAt: 1, messageId: 2,
  provenance: { source: "extractor", messageId: 2, boundary: 1, pass: "epistemic:hiding", validity: "live" },
} as EpistemicEntry;
const told: ParsedEpistemicSignal = { tag: "knows", subject: "Oren", content: "Wren was thrown out of the hill clan, and the reasons." };

const harness = (toldRetires: boolean) => {
  const context: RunContext = { chatId: "c", storyId: "s", storyHash: "h", sessionEpoch: 1, windowRevision: 0, lowestMutatedMessageId: null };
  const ownership: RunOwnership = { mint: (window = null) => mintToken(context, window), check: (token) => tokenMatches(context, token) };
  const journal = jest.fn();
  const hosts = {
    prompt: { setStoryExtensionPrompt: () => undefined, clearStoryExtensionPrompt: () => undefined },
    roster: { getActiveGroup: () => null, resolveGroupMemberId: () => null, chatRows: () => [], systemUserName: "SillyTavern System" },
    chat: { chatRows: () => [], lastMessageText: () => "", chatWindow: () => ({ messages: [] }), chatId: () => "c" },
    injection: { getCharacterNameById: () => undefined, readInjectedPromptBlocks: () => [] },
  };
  const state = { boundary: 4, lastMessageId: 6, activeCheckpointId: "start", visitedPath: ["start"], visitedAnchors: ["start"], checkpointStartedBoundary: 0, blackboard: { values: {}, versions: {}, latched: {} } };
  let memory = {
    settings: { ...sanitizeGlobalSettings(undefined).memory, toldRetires }, entries: [], epistemic: [hiding], ledger: [], arcs: [], derived: [], conflicts: [], resolvedConflicts: [],
    pinnedOverflow: 0, wiWrites: {}, wiBook: null, canon: null,
  } as unknown as MemoryRuntimeState;
  const coordinator = new MemoryCoordinator({
    hosts, getStory: () => story, getState: () => state, getMemory: () => memory, setMemory: (next: MemoryRuntimeState) => { memory = next; }, journal,
    getFiredTransitions: () => [], getExpansionGateSources: () => [], enqueueExtractorDeltas: () => undefined, enqueueMechanical: () => undefined,
    ownership, judge: () => null, persist: async () => undefined, notify: () => undefined,
  } as never);
  const retired = () => memory.epistemic.filter((entry) => entry.id === "hide" && entry.supersededBy).length;
  return { coordinator, journal, retired };
};

describe("v3.0 84 batch B: a told-aloud retirement leaves an author journal marker", () => {
  it("on: the hiding row retires and the journal names one retirement", () => {
    const h = harness(true);
    h.coordinator.applyEpistemic([told], 6);
    expect(h.retired()).toBe(1);
    expect(h.journal).toHaveBeenCalledTimes(1);
    expect(h.journal).toHaveBeenCalledWith(`1 ${TOLD_RETIRED}`, expect.stringContaining("Wren hiding from Oren Vale"));
  });

  it("on, nothing told: no retirement, no marker; off (the shipped default): the row stays, no marker", () => {
    const quiet = harness(true);
    quiet.coordinator.applyEpistemic([{ tag: "knows", subject: "Oren", content: "The road north is washed out by rain." }], 6);
    expect([quiet.retired(), quiet.journal.mock.calls.length]).toEqual([0, 0]);
    const off = harness(false);
    off.coordinator.applyEpistemic([told], 6);
    expect([off.retired(), off.journal.mock.calls.length]).toEqual([0, 0]);
    expect(sanitizeGlobalSettings(undefined).memory.toldRetires).toBe(false);
  });
});

describe("plan 85 A1: the read that tells a secret does not re-hold it", () => {
  const read: ParsedEpistemicSignal[] = [
    told,
    { tag: "hiding", subject: "Wren", hiddenFrom: "everyone", content: SECRET },
    { tag: "hiding", subject: "Wren", hiddenFrom: "Oren Vale", content: SECRET },
  ];
  const fresh = (h: ReturnType<typeof harness>) => h.coordinator.getEpistemic().filter((entry) => entry.id !== "hide" && entry.tag === "hiding");

  it("on: the told row retires and neither fresh hiding row is added", () => {
    const h = harness(true);
    h.coordinator.applyEpistemic(read, 6);
    expect([h.retired(), fresh(h).length]).toEqual([1, 0]);
  });

  it("off: the everyone row is kept as written (the whole cast knows it here; the other duplicates the stored row)", () => {
    const h = harness(false);
    h.coordinator.applyEpistemic(read, 6);
    expect(fresh(h).map((entry) => entry.hiddenFrom).sort()).toEqual(["everyone"]);
  });
});
