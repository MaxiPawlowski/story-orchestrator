import { READ_LAYOUT_TURNS, readLayoutRead } from "../../test/support/readLayoutFixture";
import { HEARSAY_RULE } from "@memory/contract";
import { loadCleanText } from "@memory/cleanContract";
import { EXPIRATION_FOR_ENTRY_TYPE, claimText, CLAIM_KNOWLEDGE_LINE, CLAIM_LINE_RULE, CLEAN_HEARSAY_RULE, CLEAN_NEIGHBOUR_RULE, MEMORY_RECAP_EXPIRATION, MEMORY_RECAP_TYPE } from "@memory/cleanContractText";
import { neighbourSet } from "@memory/neighbours";
import { parseMemoryLine } from "@memory/parse";
import { FACT_ENTRY_TYPES, type MemoryEntry } from "@memory/types";
import { establishedFacts } from "@runtime/continuity";
import { readMemoryOf } from "@runtime/readMemoryPort";
import { defaultMemorySettings, sanitizeGlobalSettings } from "@runtime/settingsModel";
import type { MemoryRuntimeState } from "@runtime/types";
import { attributeClaims, CLAIM_SPEAKER_UNKNOWN } from "./claimLines";
import { renderSharedReadPrompt } from "./contract";
import { offContracts } from "../../test/support/cleanContractFixture";
import { CLEAN_FOCUS, FOCUSED_PASSES, cleanKeepsLine, cleanPassPrompt, joinedPasses, keptLines } from "./focusedRead";
import type { ExtractionReply, ModelAsk, ModelCall } from "./modelRoute";
import { CLAIM_AS_FACT, parseSharedReadResponse } from "./parse";
import { readMemoryParts } from "./readMemory";
import { STEP_READ_REMINDER } from "./stepRead";

beforeAll(async () => { await loadCleanText(); });
import type { SharedReadContract } from "./types";

const CLEAN = { clean: true };
const memoryFlags = (extra: Record<string, boolean> = {}) => ({ entries: [], neighbours: false, keys: false, relations: false, acts: false, ...extra });
const on = (contract: SharedReadContract, extra: Record<string, boolean> = {}): SharedReadContract => ({ ...contract, readTags: { ...contract.readTags, clean: true, ...extra } });
const contractOf = (name: string) => {
  const found = offContracts().find((entry) => entry.name === name);
  if (!found) throw new Error(name);
  return found.contract;
};
const STORY = { qualityByKey: {} };
const line = (fields: string) => `MEMORY ${fields} text="Mara says the cellar floods every spring." evidence="the cellar floods"`;

describe("v3.0 69 parse: one durability signal, claim lines (memory.cleanContract)", () => {
  it("a claim line is session tier under every signal, needs speaker=, and is stored attributed", () => {
    for (const options of [CLEAN, { ...CLEAN, permanentFacts: true }, { ...CLEAN, durableField: true }, { ...CLEAN, permanentFacts: true, durableField: true }]) {
      const parsed = parseMemoryLine(line('type=claim speaker="Mara" importance=3 expiration=permanent durable=yes'), options).entry;
      expect(parsed?.tier).toBe("session_details");
      expect(parsed?.text).toBe("Mara says: the cellar floods every spring.");
      expect(parsed?.speaker).toBe("Mara");
    }
    expect(parseMemoryLine(line("type=claim importance=2"), CLEAN).reason).toBe("claim without speaker");
    expect(parseMemoryLine(line('type=claim speaker="Mara" importance=2 expiration=session')).reason).toBe("unknown memory type");
    expect(claimText("Ben", "Ben said: the bridge is out")).toBe("Ben says: the bridge is out");
  });

  it("type decides: expiration is derived from the type, a written one is ignored; durable= is not read", () => {
    const parsed = (fields: string) => parseMemoryLine(`MEMORY ${fields} text="The bridge is out for good." evidence="bridge"`, { ...CLEAN, durableField: true }).entry;
    expect(parsed("type=fact importance=2")).toMatchObject({ tier: "facts", expiration: "permanent" });
    expect(parsed("type=scene importance=1 expiration=permanent")).toMatchObject({ tier: "session_details", expiration: "scene" });
    expect(parsed("type=detail importance=1 durable=yes")).toMatchObject({ tier: "session_details", expiration: "session" });
    expect(parsed("type=revelation importance=2 expiration=permanent")).toMatchObject({ tier: "session_details", expiration: "session" });
    for (const type of FACT_ENTRY_TYPES) expect(EXPIRATION_FOR_ENTRY_TYPE[type]).toBe("permanent");
  });

  it("expiration decides: facts iff permanent (promotes and demotes); expiration stays required", () => {
    const options = { ...CLEAN, permanentFacts: true };
    const parsed = (fields: string) => parseMemoryLine(`MEMORY ${fields} text="The bridge is out for good." evidence="bridge"`, options);
    expect(parsed("type=detail importance=1 expiration=permanent").entry?.tier).toBe("facts");
    expect(parsed("type=fact importance=1 expiration=session").entry?.tier).toBe("session_details");
    expect(parsed("type=fact importance=1").reason).toBe("invalid expiration");
  });

  it("FACT still parses under the clean contract; a FACT written as a claim is refused, not filed as a fact", () => {
    const raw = 'FACT importance=2 text="Max holds the key." evidence="key"\nFACT importance=2 type=claim text="Mara says the cellar floods." evidence="floods"';
    const parsed = parseSharedReadResponse(raw, STORY, {}, CLEAN);
    expect(parsed.facts.map((fact) => fact.text)).toEqual(["Max holds the key."]);
    expect(parsed.rejected.map((row) => row.reason)).toEqual([CLAIM_AS_FACT]);
    expect(parseSharedReadResponse(raw, STORY, {}).facts).toHaveLength(2);
  });
});

describe("v3.0 69 contract: rendered text under the switch", () => {
  it("C drops FACT, the expiration clause, revelation/development and the duplicate claim rule; adds the claim line and the recap last", () => {
    const prompt = renderSharedReadPrompt(on(contractOf("0-classic-flags")));
    expect(prompt).not.toContain("FACT importance=");
    expect(prompt).not.toContain("expiration=<scene");
    expect(prompt).not.toMatch(/- (revelation|development):/);
    expect(prompt).toContain(CLAIM_LINE_RULE);
    expect(prompt).toContain(CLAIM_KNOWLEDGE_LINE);
    expect(prompt).not.toContain("record only that they said it");
    expect(neighbourSet([{ id: "m1", text: "Oren keeps the toll box.", tier: "facts" } as never], true)?.section).toContain(CLEAN_NEIGHBOUR_RULE);
    expect(CLEAN_NEIGHBOUR_RULE).not.toContain("FACT");
    expect(prompt.endsWith(`${MEMORY_RECAP_TYPE.join("\n")}\nOutput:`)).toBe(true);
  });

  it("C+P asks expiration with the recall-later question and its own recap", () => {
    const prompt = renderSharedReadPrompt(on(contractOf("1-stable-first-plain"), { permanent: true }));
    expect(prompt).toContain("expiration=<scene|session|permanent>");
    expect(prompt).toContain("expiration decides where it is kept");
    expect(prompt.endsWith(`${MEMORY_RECAP_EXPIRATION.join("\n")}\nOutput:`)).toBe(true);
  });

  it("the step reminder stays the last line before Output:, byte for byte; the recap goes right before it", () => {
    const off = renderSharedReadPrompt(contractOf("0-classic-step"));
    const prompt = renderSharedReadPrompt(on(contractOf("0-classic-step")));
    expect(off.endsWith(`\n${STEP_READ_REMINDER}\nOutput:`)).toBe(true);
    expect(prompt.endsWith(`\n${MEMORY_RECAP_TYPE.join("\n")}\n${STEP_READ_REMINDER}\nOutput:`)).toBe(true);
  });

  it("hearsay loses its dead phrase only under the switch; recall line 4 drops FACT", () => {
    expect(renderSharedReadPrompt(on(contractOf("0-classic-hearsay")))).toContain(CLEAN_HEARSAY_RULE);
    expect(renderSharedReadPrompt(contractOf("0-classic-hearsay"))).toContain(HEARSAY_RULE);
    expect(renderSharedReadPrompt(on(contractOf("0-classic-recall")))).toContain("4. Write a memory line only for what the transcript shows");
  });

  it("the switch reaches only full reads, suppresses durable=, and is off by default", () => {
    const window = { from: 0, to: 0, messages: [] };
    expect(readMemoryParts(memoryFlags({ clean: true, durable: true }), window, [], {}).contract.readTags).toEqual({ clean: true });
    expect(readMemoryParts(memoryFlags({ clean: true }), window, [], { deltasOnly: true }).contract.readTags).toBeUndefined();
    expect(defaultMemorySettings().cleanContract).toBe(false);
    expect(sanitizeGlobalSettings({ memory: { cleanContract: "yes" } }).memory.cleanContract).toBe(false);
    const state = (cleanContract: boolean) => () => ({ entries: [], settings: { ...defaultMemorySettings(), cleanContract } }) as unknown as MemoryRuntimeState;
    expect(readMemoryOf(state(true), (entries) => entries)?.clean).toBe(true);
    expect(readMemoryOf(state(false), (entries) => entries)).not.toHaveProperty("clean");
  });
});

describe("v3.0 69 K4a under the clean contract: per-pass tails, arm-aware filters", () => {
  let base = "";
  let head = "";
  beforeAll(() => {
    base = renderSharedReadPrompt(on(contractOf("0-classic-step")));
    head = base.slice(0, base.indexOf(MEMORY_RECAP_TYPE[0]) - 1);
  });

  it("deltas = step reminder + its line; knowledge = its line; memory = recap + its line; the head is shared", () => {
    expect(cleanPassPrompt(base, "deltas")).toBe(`${head}\n${STEP_READ_REMINDER}\n${CLEAN_FOCUS.deltas}\nOutput:`);
    expect(cleanPassPrompt(base, "knowledge")).toBe(`${head}\n${CLEAN_FOCUS.knowledge}\nOutput:`);
    expect(cleanPassPrompt(base, "memory")).toBe(`${head}\n${MEMORY_RECAP_TYPE.join("\n")}\n${CLEAN_FOCUS.memory}\nOutput:`);
    const noStep = renderSharedReadPrompt(on(contractOf("0-classic-plain")));
    expect(cleanPassPrompt(noStep, "deltas").endsWith(`\n\n${CLEAN_FOCUS.deltas}\nOutput:`)).toBe(true);
    expect(FOCUSED_PASSES.every((pass) => !cleanPassPrompt(base, pass).includes("ATTRIBUTION:"))).toBe(true);
  });

  it("deltas keeps DELTA only, memory keeps MEMORY (claims included), SCENE, arc and promise lines; raw -> joined -> parsed agree", () => {
    expect(cleanKeepsLine("deltas", 'FACT importance=2 text="x" evidence="y"')).toBe(false);
    expect(cleanKeepsLine("deltas", 'DELTA q=x value=1 evidence="y"')).toBe(true);
    expect(cleanKeepsLine("memory", line('type=claim speaker="Mara" importance=2'))).toBe(true);
    expect(cleanKeepsLine("memory", "[promised] m=Mara")).toBe(true);
    expect(cleanKeepsLine("memory", "[knows] Mara | x")).toBe(false);
    const replies = [
      { pass: "deltas" as const, text: 'DELTA q=gate_open value=true evidence="the gate is still open"\nFACT importance=2 text="Gate open." evidence="gate"' },
      { pass: "knowledge" as const, text: "[knows] Mara | the gate is open\nMEMORY type=fact importance=2 text=\"stray\" evidence=\"x\"" },
      { pass: "memory" as const, text: `${line('type=claim speaker="Mara" importance=2')}\nSCENE_NONE\nFACT importance=2 text="habit" evidence="x"` },
    ];
    const joined = joinedPasses(replies, true);
    expect(joined.split("\n")).toEqual([...keptLines("deltas", replies[0].text, true), ...keptLines("knowledge", replies[1].text, true), ...keptLines("memory", replies[2].text, true)]);
    const parsed = parseSharedReadResponse(joined, STORY, {}, CLEAN);
    expect(parsed.facts).toHaveLength(0);
    expect(parsed.memory.map((row) => row.type)).toEqual(["claim"]);
    expect(parsed.epistemic).toHaveLength(1);
  });

  it("the product read runs the three per-pass prompts and records dropped lines per pass", async () => {
    const prompts: string[] = [];
    const model: ModelCall = async (prompt: string, _ask: ModelAsk): Promise<ExtractionReply> => {
      prompts.push(prompt);
      return { text: 'FACT importance=2 text="habit" evidence="x"\nSCENE_NONE', finish: "stop" };
    };
    const { audit } = await readLayoutRead(READ_LAYOUT_TURNS[0], { model, readMemory: memoryFlags({ focused: true, clean: true }) });
    expect(prompts).toEqual(FOCUSED_PASSES.map((pass) => cleanPassPrompt(audit.prompt, pass)));
    expect(audit.focusedPasses?.map((pass) => pass.dropped)).toEqual([2, 2, 1]);
  });
});

describe("v3.0 69 claim attribution against the transcript", () => {
  const window = { from: 0, to: 1, messages: [
    { index: 0, messageId: 0, speaker: "Mara", text: "Father says the cellar floods every spring.", isUser: false },
    { index: 1, messageId: 1, speaker: "Rin", text: "I nod.", isUser: true },
  ] };
  const roster = [{ id: "mara", name: "Mara" }, { id: "oren", name: "Oren" }] as never;
  const claim = (speaker: string, evidence: string) => parseMemoryLine(`MEMORY type=claim speaker="${speaker}" importance=2 text="${speaker} says the cellar floods." evidence="${evidence}"`, CLEAN).entry as never;

  it("the evidence line's speaker wins over speaker=; else speaker= if the transcript or roster knows it; else refused", () => {
    const result = attributeClaims([claim("Oren", "the cellar floods every spring"), claim("oren", "not in the window"), claim("Ghost", "nowhere")], window, roster);
    expect(result.lines.map((row) => [row.speaker, row.text])).toEqual([["Mara", "Mara says: the cellar floods."], ["Oren", "Oren says: the cellar floods."]]);
    expect(result.rejected.map((row) => row.reason)).toEqual([CLAIM_SPEAKER_UNKNOWN]);
  });

  it("the full read stores the attributed text and refuses an unknown speaker in its audit", async () => {
    const answer = `MEMORY type=claim speaker="Nobody" importance=2 text="Nobody says the toll doubled." evidence="no such words"\n${'MEMORY type=claim speaker="Rin" importance=2 text="the gate is open" evidence="the gate is still open"'}\nSCENE_NONE`;
    const model: ModelCall = async () => ({ text: answer, finish: "stop" });
    const read = await readLayoutRead(READ_LAYOUT_TURNS[0], { model, readMemory: memoryFlags({ clean: true }) });
    expect(read.memory.map((row) => row.text)).toEqual(["Mara says: the gate is open"]);
    expect(read.audit.rejected.map((row) => row.reason)).toContain(CLAIM_SPEAKER_UNKNOWN);
  });

  it("the warden never holds a reply to a claim row, pinned or not", () => {
    const row = (id: string, type: string, extra: Record<string, unknown> = {}) => ({ id, tier: "session_details", text: id, type, importance: 2, expiration: "session",
      entities: [], confidence: 1, activationTriggers: [], evidence: id, createdAt: 1, messageId: 1, recallCount: 0, pinned: true, ...extra }) as unknown as MemoryEntry;
    expect(establishedFacts([row("claim-row", "claim"), row("detail-row", "detail")], []).map((fact) => fact.id)).toEqual(["detail-row"]);
  });
});
