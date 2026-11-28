import { SITUATION_IDS, SITUATIONS, renderSituation } from "../situations";
import type { KnowledgeTopic } from "./types";

export const SITUATION_SINCE = "v3.0 55";

export const recipeTopics = (): KnowledgeTopic[] => SITUATION_IDS.map((id) => ({
  id: `recipe/${id}`,
  family: "recipe",
  title: `Situation recipe: ${SITUATIONS[id].title}`,
  text: renderSituation(id),
  audience: "author",
  source: `src/copilot/situationRecipes.ts (${id}); docs/authoring/story-guide.md (situation-recipes)`,
  since: SITUATION_SINCE,
  showMe: { kind: "studio", target: "situation-recipes" },
}));
