import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { offContracts, VARIANTS } from "../../test/support/cleanContractFixture";
import { hashContract, renderPlayerOnlyReask, renderSharedReadPrompt } from "./contract";
import { FOCUSED_PASSES, withFocus } from "./focusedRead";
import { loadCleanText } from "@memory/cleanContract";

beforeAll(async () => { await loadCleanText(); });

const GOLDEN = resolve(__dirname, "../../test/goldens/read-prompt/clean-off.json");

const rendered = () => offContracts().map(({ name, contract }) => ({
  name,
  prompt: renderSharedReadPrompt(contract),
  hash: hashContract(contract),
  reask: renderPlayerOnlyReask(contract, ["DELTA q=gate_open value=true evidence=\"x\""]),
  passes: FOCUSED_PASSES.map((pass) => withFocus(renderSharedReadPrompt(contract), pass)),
}));

describe("v3.0 69: memory.cleanContract off renders the master read prompt byte for byte", () => {
  it("every layout, memory flag, hearsay, step, deltas-only, re-ask and focused-pass prompt matches the golden captured on master a872e062c", () => {
    if (process.env.SO_CLEAN_OFF_WRITE === "1") writeFileSync(GOLDEN, `${JSON.stringify(rendered(), null, 1)}\n`);
    expect(existsSync(GOLDEN)).toBe(true);
    const golden = JSON.parse(readFileSync(GOLDEN, "utf-8")) as ReturnType<typeof rendered>;
    expect(golden).toHaveLength(2 * 2 * VARIANTS.length);
    expect(rendered()).toEqual(golden);
  });

  it("deltas-only reads do not change with the switch on", () => {
    for (const { contract } of offContracts().filter(({ name }) => name.endsWith("deltas-only"))) {
      const on = { ...contract, readTags: { ...contract.readTags, clean: true } };
      expect(renderSharedReadPrompt(on)).toBe(renderSharedReadPrompt(contract));
    }
  });
});
