import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { isValidationErrorList, parseStory, type NormalizedStory, type Story } from "@engine/index";
import { simulateQuest } from "@engine/questSimulation";
import { newStoryDraft } from "../studio/draft";
import { applySituation } from "../studio/mutations";
import { runDiagnostics } from "../studio/diagnostics";
import { TOPIC_CHARS } from "./knowledge/topics";
import {
  SITUATION_IDS, SITUATIONS, buildSituation, readSituation, renderSituation, situationFixture, situationIndex, type SituationId,
} from "./situations";

const fresh = (): Story => ({ ...newStoryDraft(), title: "Recipe lab", description: "A fresh draft.", checkpoints: [{ id: "start", name: "Start", objective: "Begin.", type: "anchor", start: true }] });

const parsed = (story: Story): NormalizedStory => {
  const result = parseStory(story);
  if (isValidationErrorList(result)) throw new Error(result.map((error) => `${error.path}: ${error.message}`).join("; "));
  return result;
};

const FIXTURE = (id: SituationId) => join(process.cwd(), "test/fixtures", `situation-${id}.story.json`);

describe("v3.0 55: situation recipes", () => {
  it("ships the six recipes, each with 2-4 resolutions, stakeholder slots, a pressure and a hook and cost per resolution", () => {
    expect(SITUATION_IDS).toEqual(["competing-claimants", "contested-truth", "costly-rescue", "negotiation", "promise-under-pressure", "expiring-opportunity"]);
    SITUATION_IDS.forEach((id) => {
      const recipe = SITUATIONS[id];
      expect(recipe.resolutions.length).toBeGreaterThanOrEqual(2);
      expect(recipe.resolutions.length).toBeLessThanOrEqual(4);
      expect(recipe.slots.length).toBeGreaterThan(0);
      expect(recipe.pressure.length).toBeGreaterThan(20);
      recipe.resolutions.forEach((resolution) => {
        expect(resolution.cost.length).toBeGreaterThan(10);
        expect(resolution.evidence.length).toBeGreaterThan(10);
        expect(resolution.label.length).toBeLessThanOrEqual(40);
      });
    });
  });

  it.each(SITUATION_IDS)("%s validates clean on a fresh draft, with no blocking diagnostic", (id) => {
    const story = applySituation(fresh(), buildSituation(id));
    const normalized = parsed(story);
    expect(normalized.quests?.map((quest) => quest.id)).toEqual([SITUATIONS[id].prefix.replace(/_/g, "-")]);
    expect(runDiagnostics(story).filter((diagnostic) => diagnostic.severity === "blocking")).toEqual([]);
  });

  it.each(SITUATION_IDS)("%s: every resolution is reachable by simulateQuest from its own evidence", (id) => {
    const seed = buildSituation(id);
    const story = parsed(applySituation(fresh(), seed));
    seed.walks.forEach((walk) => {
      const outcome = simulateQuest(story, seed.quest.id, walk.values);
      expect(outcome?.resolution).toBe(walk.resolution);
      expect(outcome?.player.status).toBe(seed.quest.resolutions?.find((resolution) => resolution.id === walk.resolution)?.label);
    });
    expect(seed.walks.map((walk) => walk.resolution).sort()).toEqual((seed.quest.resolutions ?? []).map((resolution) => resolution.id).sort());
  });

  it("names its quest and keys from the quest id, so two copies of one recipe live side by side", () => {
    const first = buildSituation("costly-rescue", { quest: "mill-boy" });
    const second = buildSituation("costly-rescue", { quest: "lost-ferry" });
    expect(first.quest.id).toBe("mill-boy");
    expect(first.qualities.filter((quality) => quality.key !== "message_count").every((quality) => quality.key.startsWith("mill_boy_"))).toBe(true);
    const story = applySituation(applySituation(fresh(), first), second);
    expect(parsed(story).quests?.map((quest) => quest.id)).toEqual(["mill-boy", "lost-ferry"]);
  });

  it("resolves stakeholder slots to cast ids: the giver becomes the quest's giver, the rest go to the author note", () => {
    const withCast = { ...fresh(), roster: [{ id: "ines", name: "Ines" }, { id: "tobin", name: "Tobin" }] };
    const seed = buildSituation("promise-under-pressure", { cast: { giver: "ines", pressure: "tobin" } });
    expect(seed.quest).toMatchObject({ giver: "ines", promise: true });
    expect(seed.quest.author_note).toContain("tobin");
    expect(parsed(applySituation(withCast, seed)).quests?.[0].giver).toBe("ines");
    expect(buildSituation("promise-under-pressure").quest.promise).toBeUndefined();
  });

  it("applySituation keeps an existing quality and replaces a quest of the same id", () => {
    const seed = buildSituation("negotiation");
    const once = applySituation(fresh(), seed);
    const twice = applySituation(once, seed);
    expect(twice.qualities).toEqual(once.qualities);
    expect(twice.quests).toEqual(once.quests);
  });

  it("renders each recipe within the knowledge cap, and readSituation refuses an unknown one with a did-you-mean", () => {
    SITUATION_IDS.forEach((id) => expect(renderSituation(id).length).toBeLessThanOrEqual(TOPIC_CHARS));
    expect(readSituation("negotiaton")).toContain('did you mean "negotiation"?');
    expect(readSituation(undefined)).toBe(`Situation recipes: ${situationIndex()}. Read one by id, then applySituation.`);
    expect(readSituation(" Negotiation ")).toBe(renderSituation("negotiation"));
  });

  it.each(SITUATION_IDS)("%s: the public fixture is the recipe on a fresh draft", (id) => {
    expect(existsSync(FIXTURE(id))).toBe(true);
    expect(JSON.parse(readFileSync(FIXTURE(id), "utf8"))).toEqual(situationFixture(id));
  });
});
