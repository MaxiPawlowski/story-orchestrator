import { readFileSync } from "fs";
import { join } from "path";
import { parseStoryOrThrow } from "./validate";
import { simulateQuest } from "./questSimulation";
import { Blackboard } from "./blackboard";
import { applyQuestResolutions } from "./quests";
import { questClosedKey, questConsequenceKey, type PrimitiveValue } from "./schema";

const STORY = parseStoryOrThrow(JSON.parse(readFileSync(join(process.cwd(), "test/scenarios/v30-48-resolutions.story.json"), "utf8")) as Record<string, unknown>);
const taken = { asked: true, taken: true };
const close = (values: Record<string, boolean>) => simulateQuest(STORY, "rescue", { ...taken, ...values });

const play = (reads: Array<Record<string, PrimitiveValue>>) => {
  const board = new Blackboard(STORY);
  reads.forEach((read, at) => {
    for (const [q, v] of Object.entries(read)) board.applyDelta({ q, v, source: "extractor" });
    applyQuestResolutions(STORY, board, at + 1);
  });
  return board.entries();
};

describe("v30-48 resolutions fixture", () => {
  it("every one-way fact latches, so a quieter later read cannot overturn it", () => {
    const facts = ["asked", "taken", "freed", "paid_ransom", "fled", "violent"];
    expect(facts.filter((key) => STORY.qualityByKey[key]?.latching !== true)).toEqual([]);
  });

  it("a later read saying no force keeps the force already read, so the method clause applies", () => {
    const values = play([{ asked: true, taken: true }, { violent: true }, { freed: true, violent: false }]);
    expect(values[questClosedKey("rescue")]).toBe("freed");
    expect(typeof values[questConsequenceKey("rescue", "freed", "blood")]).toBe("number");
  });

  it("walking away after taking the quest closes abandoned even when the agreement reads false", () => {
    const values = play([{ asked: true, taken: true }, { taken: false, fled: true }]);
    expect(values[questClosedKey("rescue")]).toBe("abandoned");
  });

  it("a ransom that also frees the boy closes ransomed", () => {
    expect(close({ paid_ransom: true, freed: true })?.resolution).toBe("ransomed");
  });

  it("freeing by force closes freed with the method clause", () => {
    const outcome = close({ freed: true, violent: true });
    expect(outcome?.resolution).toBe("freed");
    expect(outcome?.consequences.filter((consequence) => consequence.applied).map((consequence) => consequence.id).sort()).toEqual(["blood", "thanks"]);
  });

  it("walking away wins over everything else", () => {
    expect(close({ fled: true, freed: true, paid_ransom: true })?.resolution).toBe("abandoned");
  });
});
