import { READ_LAYOUT_TURNS, readLayoutRead } from "../../test/support/readLayoutFixture";
import { ATTRIBUTION_RULE, FOCUS_LINES, FOCUSED_PASSES, askFocused, keepsLine, withFocus } from "./focusedRead";
import { readMemoryParts } from "./readMemory";
import { readMemoryOf } from "@runtime/readMemoryPort";
import { defaultMemorySettings, sanitizeGlobalSettings } from "@runtime/settingsModel";
import type { ExtractionReply, ModelAsk, ModelCall } from "./modelRoute";
import type { MemoryRuntimeState } from "@runtime/types";

const ANSWERS: Record<string, string> = {
  deltas: 'DELTA q=gate_open value=true evidence="Father, the gate is still open, they can cross."\nFACT importance=2 text="The north gate is open." evidence="the gate is still open"\n[knows] Mara | the gate is open',
  knowledge: '[intends] Oren | collect the toll before dusk\nFACT importance=1 text="stray" evidence="Two more coins"',
  memory: 'MEMORY type=event importance=2 expiration=session text="Rin paid two coins." evidence="I hand him two coins."\nSCENE_NONE\n[arc] Rin owes the rest of the toll\nDELTA q=mood value="wary" evidence="Two more coins, or you swim."',
};

const passOf = (prompt: string) => FOCUSED_PASSES.find((pass) => prompt.includes(FOCUS_LINES[pass][0])) ?? "base";

const recording = (answers: Record<string, string> = ANSWERS, finish: ExtractionReply["finish"] = "stop") => {
  const prompts: string[] = [];
  const model: ModelCall = async (prompt: string, _ask: ModelAsk) => {
    prompts.push(prompt);
    return { text: answers[passOf(prompt)] ?? "NO_DELTA", finish };
  };
  return { prompts, model };
};

const memoryFlags = (focused: boolean) => ({ entries: [], neighbours: false, keys: false, relations: false, acts: false, ...(focused ? { focused: true } : {}) });

describe("v3.0 66 K4: three focused passes over one prompt head (memory.focusedPasses, off by default)", () => {
  const [turn] = READ_LAYOUT_TURNS;

  it("off: one call, the shipped prompt; on: three calls whose head is that same prompt, each with its focus before Output:", async () => {
    const off = recording();
    const offRead = await readLayoutRead(turn, { model: off.model, readMemory: memoryFlags(false) });
    const on = recording();
    const onRead = await readLayoutRead(turn, { model: on.model, readMemory: memoryFlags(true) });
    expect(off.prompts).toHaveLength(1);
    expect(on.prompts).toEqual(FOCUSED_PASSES.map((pass) => withFocus(off.prompts[0], pass)));
    expect(onRead.audit.prompt).toBe(off.prompts[0]);
    for (const [at, pass] of FOCUSED_PASSES.entries()) expect(on.prompts[at].endsWith(`${FOCUS_LINES[pass].join("\n")}\nOutput:`)).toBe(true);
    expect(offRead.audit.focusedPasses).toBeUndefined();
    expect(onRead.audit.focusedPasses?.map((pass) => pass.pass)).toEqual([...FOCUSED_PASSES]);
  });

  it("each pass keeps only its own line kinds; the joined answer is what the read parses", async () => {
    const on = recording();
    const { audit, facts, memory, epistemic, arcs } = await readLayoutRead(turn, { model: on.model, readMemory: memoryFlags(true) });
    expect(audit.rawResponse.split("\n")).toEqual([
      'DELTA q=gate_open value=true evidence="Father, the gate is still open, they can cross."',
      'FACT importance=2 text="The north gate is open." evidence="the gate is still open"',
      "[intends] Oren | collect the toll before dusk",
      'MEMORY type=event importance=2 expiration=session text="Rin paid two coins." evidence="I hand him two coins."',
      "SCENE_NONE",
      "[arc] Rin owes the rest of the toll",
    ]);
    expect(audit.acceptedDeltas.map((delta) => delta.delta.q)).toEqual(["gate_open"]);
    expect(facts.map((fact) => fact.text)).toEqual(["The north gate is open."]);
    expect(memory.map((line) => line.text)).toEqual(["Rin paid two coins."]);
    expect(epistemic.map((line) => line.tag)).toEqual(["intends"]);
    expect(arcs).toHaveLength(1);
  });

  it("the attribution rule rides the passes that write FACT and MEMORY lines, never the shared head", () => {
    expect(FOCUS_LINES.deltas).toContain(ATTRIBUTION_RULE);
    expect(FOCUS_LINES.memory).toContain(ATTRIBUTION_RULE);
    expect(FOCUS_LINES.knowledge).not.toContain(ATTRIBUTION_RULE);
    expect(keepsLine("deltas", "MEMORY type=event")).toBe(false);
    expect(keepsLine("memory", "[knows] Mara: x")).toBe(false);
    expect(keepsLine("memory", "[promised] m=Mara")).toBe(true);
  });

  it("a truncated pass makes the whole read truncated, and the read asks all three passes again", async () => {
    const on = recording(ANSWERS, "length");
    const { audit } = await readLayoutRead(turn, { model: on.model, readMemory: memoryFlags(true) });
    expect(on.prompts).toHaveLength(6);
    expect(audit.rejected.some((row) => row.reason === "truncated response")).toBe(true);
    expect((await askFocused(recording().model, "x\nOutput:", { role: "read", pass: "read" })).finish).toBe("stop");
  });

  it("a deltas-only read stays one call; the tag is set only for a full read and only from the setting", async () => {
    const on = recording();
    await readLayoutRead(turn, { model: on.model, readMemory: memoryFlags(true), deltasOnly: true });
    expect(on.prompts).toHaveLength(1);
    const window = { from: 0, to: 0, messages: [] };
    expect(readMemoryParts(memoryFlags(true), window, [], {}).contract.readTags).toEqual({ focused: true });
    expect(readMemoryParts(memoryFlags(true), window, [], { deltasOnly: true }).contract.readTags).toBeUndefined();
    expect(defaultMemorySettings().focusedPasses).toBe(false);
    expect(sanitizeGlobalSettings({ memory: { focusedPasses: "yes" } }).memory.focusedPasses).toBe(false);
    const state = (focusedPasses: boolean) => () => ({ entries: [], settings: { ...defaultMemorySettings(), focusedPasses } }) as unknown as MemoryRuntimeState;
    expect(readMemoryOf(state(true), (entries) => entries)?.focused).toBe(true);
    expect(readMemoryOf(state(false), (entries) => entries)).not.toHaveProperty("focused");
    expect(readMemoryParts({ ...memoryFlags(false), permanent: true }, window, [], {}).contract.readTags).toEqual({ permanent: true });
    expect(defaultMemorySettings().permanentFacts).toBe(false);
  });
});
