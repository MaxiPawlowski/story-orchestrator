import { READ_LAYOUT_TURNS, readLayoutRead } from "../../test/support/readLayoutFixture";
import { recallLines } from "./contract";
import { FOCUSED_PASSES, FOCUS_LINES, withFocus } from "./focusedRead";
import { readMemoryParts } from "./readMemory";
import { fixtureReadMemory, readMemoryFlags } from "./fixtureRun";
import { readMemoryOf } from "@runtime/readMemoryPort";
import { defaultMemorySettings, sanitizeGlobalSettings } from "@runtime/settingsModel";
import type { ModelAsk, ModelCall } from "./modelRoute";
import type { MemoryRuntimeState } from "@runtime/types";

const recording = () => {
  const prompts: string[] = [];
  const model: ModelCall = async (prompt: string, _ask: ModelAsk) => { prompts.push(prompt); return { text: "NO_DELTA", finish: "stop" }; };
  return { prompts, model };
};

const flags = (extra: Record<string, boolean> = {}) => ({ entries: [], neighbours: false, keys: false, relations: false, acts: false, ...extra });

describe("v3.0 64 D4: rules recalled after the transcript (memory.constraintRecall, a live-suite arm, off by default)", () => {
  const [turn] = READ_LAYOUT_TURNS;

  it("off: the shipped prompt byte for byte; on: the same prompt with the four recall lines between the transcript and Output:", async () => {
    const off = recording();
    await readLayoutRead(turn, { model: off.model, readMemory: flags() });
    const on = recording();
    await readLayoutRead(turn, { model: on.model, readMemory: flags({ recall: true }) });
    const block = recallLines(false).join("\n");
    expect(on.prompts[0]).not.toBe(off.prompts[0]);
    expect(on.prompts[0].replace(`${block}\n`, "")).toBe(off.prompts[0]);
    expect(on.prompts[0].indexOf("Transcript:")).toBeLessThan(on.prompts[0].indexOf(block));
    expect(on.prompts[0].endsWith(`${block}\nOutput:`)).toBe(true);
  });

  it("with K4a focused passes each pass keeps the recall, its focus lines after it", async () => {
    const on = recording();
    await readLayoutRead(turn, { model: on.model, readMemory: flags({ recall: true, focused: true }) });
    const base = recording();
    await readLayoutRead(turn, { model: base.model, readMemory: flags({ recall: true }) });
    expect(on.prompts).toEqual(FOCUSED_PASSES.map((pass) => withFocus(base.prompts[0], pass)));
    for (const [at, pass] of FOCUSED_PASSES.entries()) expect(on.prompts[at].indexOf(recallLines(false)[0])).toBeLessThan(on.prompts[at].indexOf(FOCUS_LINES[pass][0]));
  });

  it("a deltas-only read gets the deltas wording; the tag comes only from the setting and reaches the live suite's fixture read", () => {
    expect(recallLines(true)[4]).toBe("4. If nothing changed, output NO_DELTA.");
    const window = { from: 0, to: 0, messages: [] };
    expect(readMemoryParts(flags({ recall: true }), window, [], { deltasOnly: true }).contract.readTags).toEqual({ recall: true });
    expect(defaultMemorySettings().constraintRecall).toBe(false);
    expect(sanitizeGlobalSettings({ memory: { constraintRecall: "yes" } }).memory.constraintRecall).toBe(false);
    const state = (constraintRecall: boolean) => () => ({ entries: [], settings: { ...defaultMemorySettings(), constraintRecall } }) as unknown as MemoryRuntimeState;
    expect(readMemoryOf(state(true), (entries) => entries)?.recall).toBe(true);
    expect(readMemoryOf(state(false), (entries) => entries)).not.toHaveProperty("recall");
    expect(fixtureReadMemory(readMemoryFlags(readMemoryOf(state(true), (entries) => entries)))?.recall).toBe(true);
  });
});
