import { parseStoryOrThrow, type Story } from "@engine/index";
import { DIAGNOSTIC_CONSEQUENCES, runDiagnostics } from "./diagnostics";
import { diagnosticTarget } from "./diagnosticTarget";
import { DIAGNOSTIC_GUIDE_TOPIC } from "@copilot/guideTopics";

const bool = (key: string, extra: Record<string, unknown> = {}) => ({ key, type: "bool", source: "extractor", rubric: `Whether ${key} is true.`, ...extra });
const is = (key: string) => ({ q: key, op: "==", v: true });

const draft = (quest: Record<string, unknown>): Story => ({
  title: "Latch lab", description: "Synthetic.",
  roster: [{ id: "miller", name: "Miller" }],
  qualities: [bool("asked", { latching: true }), bool("taken", { latching: true }), bool("freed"), bool("fled", { latching: true }), bool("violent"),
    { key: "paid", type: "bool", source: "code", rubric: "Paid." }, { key: "coins", type: "int", source: "extractor", rubric: "Coins." }],
  checkpoints: [{ id: "start", name: "Start", type: "anchor", start: true, objective: "Begin." }],
  transitions: [],
  quests: [{ id: "rescue", title: "The miller's son", kind: "side", offered_when: is("asked"), visible_when: is("taken"), steps: [], ...quest }],
} as unknown as Story);

const latchRows = (story: Story) => runDiagnostics(story).filter((row) => row.code === "quest-reads-unlatched-flag");

describe("quest-reads-unlatched-flag (48 diagnosis): a quest gate reading a yes/no read that does not latch", () => {
  test("warns on a resolution, a consequence and a lifecycle gate, once per quest and key, at the first gate, with a Go to target", () => {
    const story = draft({
      offered_when: { all: [is("asked"), is("violent")] },
      resolutions: [
        { id: "freed", label: "Brought the boy home", when: is("freed"), consequences: [{ id: "blood", when: is("violent"), label: "Bloodshed" }] },
        { id: "abandoned", label: "Left him", when: is("fled") },
      ],
      precedence: ["abandoned", "freed"],
    });
    const rows = latchRows(story);
    expect(rows.map((row) => [row.path, row.severity])).toEqual([["quests.0.offered_when", "warning"], ["quests.0.resolutions.0.when", "warning"]]);
    expect(rows[0].message).toContain("'violent'");
    expect(rows[0].message).toContain("resolutions.0.consequences.0.when");
    expect(rows[1].message).toContain("'freed'");
    expect(rows[0].consequence).toBe(DIAGNOSTIC_CONSEQUENCES["quest-reads-unlatched-flag"]);
    expect(rows[0].consequence).toMatch(/flip/);
    expect(diagnosticTarget(story, rows[1].path)).toEqual({ tab: "game", anchor: "quest-rescue-resolutions" });
    expect(DIAGNOSTIC_GUIDE_TOPIC["quest-reads-unlatched-flag"]).toBe("quest-resolutions");
  });

  test("stays quiet for latching, code and non-bool reads, and the story still loads: a warning, never a refusal", () => {
    const story = draft({ done_when: { all: [is("fled"), is("paid"), { q: "coins", op: ">=", v: 3 }] } });
    expect(latchRows(story)).toEqual([]);
    const warned = draft({ done_when: is("freed") });
    expect(latchRows(warned).map((row) => row.path)).toEqual(["quests.0.done_when"]);
    expect(() => parseStoryOrThrow(warned)).not.toThrow();
  });
});
