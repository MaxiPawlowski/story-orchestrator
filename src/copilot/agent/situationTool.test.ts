import { isValidationErrorList, parseStory, type Story } from "@engine/index";
import { emptyEnvironment } from "@wizard/index";
import { defaultGlobalSettings, sanitizeGlobalSettings } from "@runtime/settingsModel";
import { applyDraftOp, approvePlan, executeReply, newAgentSession, type StepMeta } from "./loop";
import { agentContext } from "./testing";
import { checkToolCall, AGENT_TOOLS } from "./tools";
import { runReadTool } from "./readTools";
import { renderRecipe } from "./recipes";
import { SITUATIONS_OFF } from "./situationOps";
import { emptyLookup, type AgentSession } from "./types";
import { ALL_AUDIENCES, PLAYER_AUDIENCES, TOPIC_CHARS, findTopic, knowledgeTopics } from "../knowledge/index";
import { SITUATION_IDS, renderSituation } from "../situations";

const AT = "2026-11-27T12:00:00.000Z";
const META: StepMeta = { route: "local", firstTryValid: true, repaired: false, at: AT };

const draft = (): Story => ({
  title: "Harbour", description: "A harbour town.",
  qualities: [], checkpoints: [{ id: "dock", name: "Dock", objective: "Arrive.", type: "anchor", start: true }], transitions: [],
  roster: [{ id: "arin", name: "Arin" }, { id: "bel", name: "Bel" }],
});

const running = (): AgentSession => approvePlan({ ...newAgentSession("quest", "review", {}, AT), plan: ["quest"], status: "awaiting-plan" }, ["quest"], AT);
const run = (tool: string, args: Record<string, unknown>, on?: boolean) =>
  executeReply(running(), { kind: "call", call: { tool, args } }, { ...agentContext(draft(), emptyEnvironment()), ...(on === undefined ? {} : { situationRecipes: on }) }, META).session.steps[0];

describe("v3.0 55: the wizard's situation recipe tools", () => {
  it("readSituation lists the six with no id and renders one by id", () => {
    expect(AGENT_TOOLS.readSituation.family).toBe("read");
    expect(runReadTool("readSituation", {}, draft(), emptyLookup())).toContain("competing-claimants (Competing claimants)");
    expect(runReadTool("readSituation", { recipe: "costly-rescue" }, draft(), emptyLookup())).toBe(renderSituation("costly-rescue"));
  });

  it("applySituation is an edit backed by the applySituation mutation, reviewed like any edit, and the applied draft validates", () => {
    expect(AGENT_TOOLS.applySituation).toMatchObject({ family: "edit", backedBy: "applySituation" });
    const step = run("applySituation", { recipe: "negotiation", quest: "ford-terms", cast: { giver: "arin", side_a: "bel" } });
    expect(step.status).toBe("pending");
    const next = applyDraftOp(draft(), step.op as never);
    expect(next.quests?.[0]).toMatchObject({ id: "ford-terms", giver: "arin" });
    expect(next.qualities.map((quality) => quality.key)).toContain("ford_terms_deal");
    expect(isValidationErrorList(parseStory(next))).toBe(false);
  });

  it("refuses an unknown recipe, an unknown slot, a bad quest id and a stakeholder outside the cast", () => {
    expect(checkToolCall({ tool: "applySituation", args: { recipe: "negotation" } })).toEqual({ ok: false, message: expect.stringContaining('did you mean "negotiation"?') });
    expect(checkToolCall({ tool: "applySituation", args: { recipe: "negotiation", cast: { judge: "arin" } } })).toEqual({ ok: false, message: expect.stringContaining("unknown slot judge") });
    expect(checkToolCall({ tool: "applySituation", args: { recipe: "negotiation", quest: "Ford Terms" } })).toEqual({ ok: false, message: expect.stringContaining("lowercase slug") });
    const stranger = run("applySituation", { recipe: "negotiation", cast: { giver: "ghost" } });
    expect(stranger.status).toBe("refused");
    expect(stranger.observation).toContain("'ghost' is not a cast member");
  });

  it("with the switch off both tools are refused, and nothing is applied", () => {
    expect(run("readSituation", {}, false)).toMatchObject({ status: "refused", observation: `Refused: ${SITUATIONS_OFF}` });
    expect(run("applySituation", { recipe: "negotiation" }, false)).toMatchObject({ status: "refused", observation: `Refused: ${SITUATIONS_OFF}` });
    expect(run("applySituation", { recipe: "negotiation" }, true).status).toBe("pending");
  });

  it("the quest-line recipe offers the situation recipes as optional starting points", () => {
    const text = renderRecipe("quest-line");
    expect(text).toContain("readSituation (if needed)");
    expect(text).toContain("applySituation (if needed)");
    expect(text).toContain("never a quota");
  });

  it("the switch is on by default and an off value survives sanitizing", () => {
    expect(defaultGlobalSettings().copilot.situationRecipes).toBe(true);
    expect(sanitizeGlobalSettings({ copilot: { situationRecipes: false } }).copilot.situationRecipes).toBe(false);
  });
});

describe("v3.0 55: situation recipes in the knowledge base", () => {
  it("one author topic per recipe, within the cap, never a player topic", () => {
    const topics = knowledgeTopics().filter((topic) => topic.family === "recipe");
    expect(topics.map((topic) => topic.id)).toEqual(SITUATION_IDS.map((id) => `recipe/${id}`));
    expect(topics.filter((topic) => topic.text.length > TOPIC_CHARS || topic.audience !== "author")).toEqual([]);
    expect(findTopic("recipe/negotiation", ALL_AUDIENCES)?.text).toBe(renderSituation("negotiation"));
    expect(findTopic("recipe/negotiation", PLAYER_AUDIENCES)).toBeNull();
  });
});
