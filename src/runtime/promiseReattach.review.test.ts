jest.mock("@services/STAPI", () => ({ registerHostMacro: jest.fn(), unregisterHostMacro: jest.fn(), getContext: () => ({ chat: [] }) }));

import { readFileSync } from "fs";
import { join } from "path";
import { parseStoryOrThrow, type NormalizedStory } from "@engine/index";
import { EPISTEMIC_INJECTION_KEY } from "@constants/defaults";
import type { EpistemicEntry, MemoryEntry } from "@memory/index";
import type { SharedReadAudit } from "@extraction/index";
import { windowOf } from "@extraction/chatRows";
import { firstVisible, type CompactRow } from "./compactHistory";
import { MemoryInjector } from "./memoryInjector";
import { createPromisePort, installPromisePortImpl } from "./promisePort";
import { PROMISE_PORT_IMPL } from "./promisePortImpl";
import { promisesSlice } from "./promiseSnapshot";
import type { MemoryRuntimeState, RuntimeExtras } from "./types";
import type { InjectorHosts } from "./hostPorts";

installPromisePortImpl(PROMISE_PORT_IMPL);

const STORY: NormalizedStory = parseStoryOrThrow(JSON.parse(readFileSync(join(process.cwd(), "test/fixtures/character-life.story.json"), "utf8")));
const CAST = ["Arin", "DM Narrator"];
const PROMISE = "Arin, I promise I'll pay your debt to the smuggler.";
const SUMMARY = "Rin and Arin talked about old troubles and walked to the harbour.";

const raw = (name: string, mes: string, isUser = false) => ({ name, mes, is_user: isUser, is_system: false, extra: {} });

const hiding = (content: string): EpistemicEntry => ({
  id: "e1", subject: "DM Narrator", tag: "hiding", hiddenFrom: "Arin", content, createdAt: 1, messageId: 1,
  provenance: { source: "extractor", messageId: 1, boundary: 1, pass: "epistemic", validity: "live" },
} as unknown as EpistemicEntry);

const shortTerm = (text: string): MemoryEntry => ({
  id: "st1", tier: "short_term", text, type: "scene", importance: 2, expiration: "session", entities: [], confidence: 1, activationTriggers: [], evidence: "", createdAt: 1,
  messageId: 6, recallCount: 0, provenance: { source: "extractor", messageId: 6, boundary: 4, pass: "short-term-compaction", validity: "live" },
} as unknown as MemoryEntry);

function harness(options: { visibleFrom?: number | null; summary?: string; epistemic?: EpistemicEntry[] } = {}) {
  const chat = [raw("Arin", "Will you help me with the smuggler?"), raw("Rin", PROMISE, true), raw("Arin", "Thank you."),
    ...Array.from({ length: 6 }, (_, at) => raw(at % 2 ? "Rin" : "Arin", "We walk on along the shore.", at % 2 === 1))];
  const memory = {
    settings: { enabled: true, epistemicLedgerCapable: true, promises: true, injectionDepths: { facts: 4, session_details: 3, short_term: 2, scene_history: 6 },
      tierTokenBudgets: { facts: 5000, session_details: 5000, short_term: 5000, scene_history: 5000 } },
    entries: [shortTerm(options.summary ?? SUMMARY)], epistemic: options.epistemic ?? [], ledger: [], arcs: [], derived: [], pinnedOverflow: 0,
  } as unknown as MemoryRuntimeState;
  const extras = { memory } as unknown as RuntimeExtras;
  const blocks = new Map<string, string>();
  const state = { boundary: 5, lastMessageId: chat.length - 1, activeCheckpointId: "start", blackboard: { values: {}, versions: {} } };
  const port = createPromisePort({
    getStory: () => STORY, getState: () => state as never, extras: () => extras, chatId: () => "chat-1", storyId: () => "life",
    chatWindow: (from, to) => windowOf(chat, from, to), chatRows: () => chat, historyFloor: () => 0, playerName: () => "Rin",
    journal: () => undefined, refresh: () => undefined, visibleFrom: () => options.visibleFrom ?? null,
  });
  const hosts = {
    prompt: { setStoryExtensionPrompt: (key: string, value: string) => { blocks.set(key, value); }, clearStoryExtensionPrompt: (key: string) => { blocks.delete(key); } },
    roster: { getActiveGroup: () => ({ id: "g", members: [], disabled_members: [] }), resolveGroupMemberId: (name: string) => `${name}.png`, chatRows: () => [], systemUserName: "SillyTavern System" },
    chat: { chatRows: () => chat, lastMessageText: () => "", chatWindow: () => ({ messages: [] }) },
    injection: { getCharacterNameById: (index: number) => CAST[index], readInjectedPromptBlocks: () => [] },
  } as unknown as InjectorHosts;
  const injector = new MemoryInjector({
    getStory: () => STORY, getState: () => state as never, memory: () => memory, enabled: () => true, capable: () => true, ledgerBindings: () => [],
    setPinnedOverflow: () => undefined, beatFor: () => "", hosts: () => hosts,
  });
  injector.addPrivateSource((rosterId) => port.reminder(rosterId));
  port.apply({ window: { from: 0, to: chat.length - 1 }, rejected: [], promiseLines: [`[promised] Arin | m=1 | "${PROMISE}"`] } as unknown as SharedReadAudit, []);
  const draft = (name: string) => { injector.update(); injector.onMemberDrafted(CAST.indexOf(name)); return blocks.get(EPISTEMIC_INJECTION_KEY) ?? ""; };
  const resting = () => { injector.update(); return blocks.get(EPISTEMIC_INJECTION_KEY) ?? ""; };
  return { port, extras, memory, draft, resting, blocks };
}

const LINE = `Rin promised you: "${PROMISE}". You may bring it up if it fits.`;

describe("v3.0 61 E4: a promise the summary dropped goes back to the promisee's private block only", () => {
  it("planted control: compacted away and missing from the summary, the promisee's block carries the reminder", () => {
    expect(harness({ visibleFrom: null }).draft("Arin")).not.toContain("promised you");
    expect(harness({ visibleFrom: 5 }).draft("Arin")).toContain(LINE);
  });

  it("the summary keeping the quote (curly apostrophe) means nothing is re-attached", () => {
    expect(harness({ visibleFrom: 5, summary: `${SUMMARY} Rin said: "Arin, I promise I’ll pay your debt to the smuggler."` }).draft("Arin")).not.toContain("promised you");
  });

  it("other members' prompts and the resting block are identical with and without the re-attach", () => {
    const off = harness({ visibleFrom: null });
    const on = harness({ visibleFrom: 5 });
    expect(on.draft("DM Narrator")).toBe(off.draft("DM Narrator"));
    expect(on.resting()).toBe(off.resting());
    expect(on.draft("DM Narrator")).not.toContain("debt to the smuggler");
    expect(on.resting()).not.toContain("debt to the smuggler");
    const shared = (h: ReturnType<typeof harness>) => [...h.blocks.entries()].filter(([key]) => key !== EPISTEMIC_INJECTION_KEY);
    on.draft("Arin");
    off.draft("Arin");
    expect(shared(on)).toEqual(shared(off));
  });

  it("writes nothing: the summary, the memory store and the player's list are unchanged", () => {
    const on = harness({ visibleFrom: 5 });
    const before = JSON.stringify(on.memory);
    const promisesBefore = JSON.stringify(on.extras.promises);
    on.draft("Arin");
    expect(JSON.stringify(on.memory)).toBe(before);
    expect(JSON.stringify(on.extras.promises)).toBe(promisesBefore);
    expect(promisesSlice(STORY, on.extras, {})).toEqual(promisesSlice(STORY, harness({ visibleFrom: null }).extras, {}));
  });

  it("goes through the promisee's held-secret filter", () => {
    expect(harness({ visibleFrom: 5, epistemic: [hiding("pay your debt to the smuggler")] }).draft("Arin")).not.toContain("pay your debt to the smuggler");
  });
});

describe("v3.0 61 E4: the first message still in the prompt", () => {
  const rowsOf = (length: number) => {
    const live = Array.from({ length }, () => ({ extra: {} as Record<string | symbol, unknown> }));
    const rows: CompactRow[] = live.map((entry, index) => ({ mes: `m${index}`, extra: entry.extra }));
    return { live, rows };
  };
  it("is the smallest live id not compacted or folded; withheld passes report nothing", () => {
    const { live, rows } = rowsOf(6);
    expect(firstVisible(rows, "normal", live)).toBe(0);
    rows[0] = { ...rows[0], extra: { ...(rows[0].extra as object), [Symbol.for("ignore")]: true } };
    rows[1] = { ...rows[1], extra: { ...(rows[1].extra as object), [Symbol.for("ignore")]: true } };
    expect(firstVisible(rows, "normal", live)).toBe(2);
    expect(firstVisible(rows, "quiet", live)).toBeUndefined();
    expect(firstVisible([], "normal", [])).toBeNull();
  });
});
