jest.mock("@services/STAPI", () => ({
  showChoicePopup: jest.fn(), showTextPopup: jest.fn(), registerHostMacro: jest.fn(), unregisterHostMacro: jest.fn(),
  getContext: jest.fn(() => ({ chat: [] })),
}));

import { parseStoryOrThrow } from "@engine/index";
import type { EpistemicEntry, MemoryEntry } from "@memory/index";
import { K2_HEADER, K2C_HEADER } from "@memory/summaryPrivacy";
import { MemoryCoordinator } from "./coordinators/memoryCoordinator";
import { mintToken, tokenMatches, type RunContext, type RunOwnership } from "./runToken";
import { sanitizeGlobalSettings } from "./settingsModel";
import { loadTrialsKit } from "./trialsPort";
import type { MemoryRuntimeState } from "./types";

beforeAll(async () => { await loadTrialsKit(); });

const CAST: Array<[string, string]> = [["narrator", "Narrator"], ["wren", "Wren"], ["oskar", "Oskar"], ["tilde", "Tilde"]];
const NAMES = CAST.map(([, name]) => name);
const SECRET = /tunnel|cistern/i;
const story = parseStoryOrThrow({
  id: "summary-privacy", title: "Summary privacy", description: "",
  qualities: [{ key: "done", type: "bool", source: "extractor", rubric: "Done?" }],
  checkpoints: [{ id: "a", name: "A", objective: "", type: "anchor", start: true }],
  transitions: [],
  roster: CAST.map(([id, name]) => ({ id, name })),
});

const CHAT = [
  { messageId: 1, speaker: "Wren", text: "(quietly, so Oskar cannot hear) Tilde, there is a smugglers' tunnel under the old cistern. Keep it between us." },
  { messageId: 2, speaker: "Tilde", text: "I will. Not a word." },
  { messageId: 3, speaker: "Oskar", text: "What are you two whispering about? Let's get to the market." },
];
const SUMMARY = "Wren told Tilde about a smugglers' tunnel under the old cistern. The three of them set off for the market together.";
const PRIVATE_LINE = "[hiding] Wren from Oskar | there is a smugglers' tunnel under the old cistern";
const KEPT = "The three of them set off for the market together.";

const HIDING = { id: "h-wren", subject: "Wren", tag: "hiding", hiddenFrom: "Oskar", content: "that a smugglers' tunnel runs under the old cistern", messageId: 1, createdAt: 1,
  provenance: { source: "extractor", messageId: 1, boundary: 1, pass: "epistemic", validity: "live" } } as unknown as EpistemicEntry;

const summaryRow = (tier: "short_term" | "scene_history"): MemoryEntry => ({
  id: `sum-${tier}`, tier, text: SUMMARY, messageId: 3, createdAt: 3, type: "scene", importance: 2, expiration: tier === "short_term" ? "session" : "permanent",
  entities: [], confidence: 1, activationTriggers: [], evidence: "", recallCount: 0,
  provenance: { source: "extractor", messageId: 3, boundary: 1, pass: tier === "short_term" ? "short-term-compaction" : "scene-summary", validity: "live" },
}) as unknown as MemoryEntry;

type Answer = (prompt: string) => string;

function harness(on: boolean, answer: Answer, epistemic: EpistemicEntry[] = []) {
  const context: RunContext = { chatId: "chat-p", storyId: "summary-privacy", storyHash: "h", sessionEpoch: 1, windowRevision: 0, lowestMutatedMessageId: null };
  const ownership: RunOwnership = { mint: (window = null) => mintToken(context, window), check: (token) => tokenMatches(context, token) };
  const writes = new Map<string, string>();
  const prompts: string[] = [];
  const journal = jest.fn();
  const hosts = {
    prompt: { setStoryExtensionPrompt: (key: string, value: string) => { writes.set(key, value); }, clearStoryExtensionPrompt: (key: string) => { writes.delete(key); } },
    roster: { getActiveGroup: () => ({ id: "g", members: NAMES.map((name) => `${name}.png`), disabled_members: [] }), resolveGroupMemberId: (name: string) => `${name}.png`, chatRows: () => [], systemUserName: "SillyTavern System" },
    chat: { chatRows: () => [], lastMessageText: () => "", chatWindow: (from: number, to: number) => ({ from, to, messages: CHAT.filter((row) => row.messageId >= from && row.messageId <= to) }), chatId: () => "chat-p" },
    injection: { getCharacterNameById: (index: number) => CAST[index]?.[1], readInjectedPromptBlocks: () => [] },
    tokens: { countTokens: async (text: string) => Math.ceil(text.length / 4) },
  };
  const state = { boundary: 4, lastMessageId: 3, activeCheckpointId: "a", visitedPath: ["a"], visitedAnchors: ["a"], checkpointStartedBoundary: 0, blackboard: { values: {}, versions: {}, latched: {} } };
  let memory = {
    settings: { ...sanitizeGlobalSettings(undefined).memory, tellingCheck: on }, entries: [], epistemic, ledger: [], arcs: [], derived: [], conflicts: [], resolvedConflicts: [],
    pinnedOverflow: 0, wiWrites: {}, wiBook: null, canon: null, sceneCount: 0, writeLog: [], excluded: [],
  } as unknown as MemoryRuntimeState;
  const model = async (prompt: string) => { prompts.push(prompt); return { text: answer(prompt), finish: "stop" }; };
  const coordinator = new MemoryCoordinator({
    hosts, getStory: () => story, getState: () => state, getMemory: () => memory, setMemory: (next: MemoryRuntimeState) => { memory = next; }, journal, model,
    getFiredTransitions: () => [], getExpansionGateSources: () => [], enqueueExtractorDeltas: () => undefined, enqueueMechanical: () => undefined,
    ownership, judge: () => null, persist: async () => undefined, notify: () => undefined,
  } as never);
  const prompt = () => [...writes.values()].join("\n");
  const draft = (rosterId: string) => { coordinator.injector.onMemberDrafted(CAST.findIndex(([id]) => id === rosterId)); return prompt(); };
  const stored = () => memory.entries.filter((entry) => entry.tier === "short_term" || entry.tier === "scene_history").map((entry) => entry.text).join("\n");
  return { coordinator, prompts, journal, draft, prompt, stored };
}

const privacyThenClean: Answer = (prompt) => (prompt.startsWith(K2C_HEADER) ? PRIVATE_LINE : prompt.startsWith(K2_HEADER) ? KEPT : "");

const write = async (h: ReturnType<typeof harness>, tier: "short_term" | "scene_history") => {
  if (tier === "short_term") await h.coordinator.replaceShortTerm(summaryRow(tier), { from: 1, to: 3 });
  else await h.coordinator.addSceneSummary(summaryRow(tier), { from: 1, to: 3 });
  h.coordinator.updateInjection();
};

describe("v3.0 66 K2c: a privacy read at the summary write (memory.tellingCheck)", () => {
  it("ships off", () => {
    expect(sanitizeGlobalSettings(undefined).memory.tellingCheck).toBe(false);
  });

  for (const tier of ["short_term", "scene_history"] as const) {
    it(`${tier}: negative control: off, a private telling no knowledge row holds reaches the kept-out member and the resting prompt`, async () => {
      const h = harness(false, () => { throw new Error("no model call when off"); });
      await write(h, tier);
      expect(h.stored()).toMatch(SECRET);
      expect(h.draft("oskar")).toMatch(SECRET);
      expect(h.prompts).toEqual([]);
    });

    it(`${tier}: on, the privacy read lists the telling, the re-ask removes it, and no member or the resting prompt gets it; the rest is kept`, async () => {
      const h = harness(true, privacyThenClean);
      await write(h, tier);
      expect(h.stored()).toBe(KEPT);
      for (const [id] of CAST) expect(h.draft(id)).not.toMatch(SECRET);
      expect(h.prompt()).not.toMatch(SECRET);
      expect(h.prompts.map((text) => text.split("\n")[0])).toEqual([K2C_HEADER, K2_HEADER]);
      expect(h.prompts[0]).toContain("[1] Wren:");
      expect(h.journal).toHaveBeenCalledWith("summary privacy check: reasked", expect.stringContaining("1 private telling(s) read"));
    });
  }

  it("a re-ask that still restates drops the restating sentence; a clean summary costs one call and is stored unchanged", async () => {
    const stubborn = harness(true, (prompt) => (prompt.startsWith(K2C_HEADER) ? PRIVATE_LINE : SUMMARY));
    await write(stubborn, "short_term");
    expect(stubborn.stored()).toBe(KEPT);
    const clean = harness(true, (prompt) => (prompt.startsWith(K2C_HEADER) ? "NONE" : "unused"));
    const plain = { ...summaryRow("short_term"), text: KEPT };
    await clean.coordinator.replaceShortTerm(plain, { from: 1, to: 3 });
    expect(clean.stored()).toBe(KEPT);
    expect(clean.prompts).toHaveLength(1);
  });

  it("a failed privacy read still gates on the held knowledge rows (the K2 list), never stores the restatement", async () => {
    const h = harness(true, (prompt) => { if (prompt.startsWith(K2C_HEADER)) throw new Error("backend down"); return KEPT; }, [HIDING]);
    await write(h, "short_term");
    expect(h.stored()).toBe(KEPT);
    expect(h.draft("oskar")).not.toMatch(SECRET);
    expect(h.journal).toHaveBeenCalledWith("summary privacy check: reasked", expect.stringContaining("no private telling(s) read"));
  });
});
