import { isValidationErrorList, parseStory, type Story } from "@engine/index";
import { isRecord } from "@utils/guards";
import { nearestKey } from "@utils/levenshtein";
import { applySituation, type SituationPatch } from "../../studio/mutations";
import { SITUATION_IDS, SITUATIONS, buildSituation, isSituation, type SituationId } from "../situations";
import type { OpDescription } from "../index";

export type SituationAgentOp = { kind: "applySituation"; recipe: SituationId; cast: Record<string, string>; seed: SituationPatch };

export const SITUATION_AGENT_KINDS: readonly SituationAgentOp["kind"][] = ["applySituation"];

export const SITUATION_TOOL_NAMES: ReadonlySet<string> = new Set(["readSituation", "applySituation"]);

export const SITUATIONS_OFF = "situation recipes are switched off (Settings, Authoring, Situation recipes in the wizard); author the quest with setQuests instead";

export const SITUATION_READ_TOOLS = {
  readSituation: {
    family: "read" as const,
    doc: "A situation recipe for a quest: stakeholders, the pressure if ignored, 2-4 endings with their cost, aftermath and closing evidence. No recipe lists them.",
    args: { recipe: { type: "string" as const, required: false, doc: "a situation recipe id" } },
  },
};

export const SITUATION_EDIT_TOOLS = {
  applySituation: {
    backedBy: "applySituation" as const,
    doc: "Add one situation recipe as a quest with its qualities (invented example content: rename it to the story's own afterwards with setQuests). "
      + "Keeps qualities that already exist; replaces a quest of the same id.",
    args: {
      recipe: { type: "string" as const, required: true, doc: "a situation recipe id from readSituation" },
      quest: { type: "string" as const, required: false, doc: "quest id (slug); its keys take it as prefix" },
      cast: { type: "object" as const, required: false, doc: "{slot: roster id} for the recipe's stakeholders; giver becomes the quest's giver" },
    },
  },
};

const QUEST_ID = /^[a-z][a-z0-9-]{0,47}$/;

type SituationCall = { ok: true; op: SituationAgentOp } | { ok: false; message: string };

export const readSituationCall = (args: Record<string, unknown>): SituationCall => {
  const recipe = String(args.recipe ?? "").trim().toLowerCase();
  if (!isSituation(recipe)) {
    const near = recipe ? nearestKey(recipe, SITUATION_IDS) : null;
    return { ok: false, message: `applySituation.recipe: no situation recipe "${recipe}"${near ? ` (did you mean "${near}"?)` : ""}; readSituation lists them` };
  }
  const quest = args.quest === undefined ? undefined : String(args.quest).trim();
  if (quest !== undefined && !QUEST_ID.test(quest)) return { ok: false, message: "applySituation.quest: a lowercase slug such as mill-boy" };
  const cast = isRecord(args.cast) ? args.cast : {};
  const slots = SITUATIONS[recipe].slots.map((slot) => slot.id);
  const unknown = Object.keys(cast).filter((slot) => !slots.includes(slot));
  if (unknown.length) return { ok: false, message: `applySituation.cast: unknown slot ${unknown.join(", ")}; this recipe's slots are ${slots.join(", ")}` };
  const loose = Object.entries(cast).filter(([, id]) => typeof id !== "string").map(([slot]) => slot);
  if (loose.length) return { ok: false, message: `applySituation.cast: ${loose.join(", ")} needs a roster id` };
  const named = Object.fromEntries(Object.entries(cast as Record<string, string>).map(([slot, id]) => [slot, id.trim()]).filter(([, id]) => id));
  const seed = buildSituation(recipe, { ...(quest ? { quest } : {}), cast: named });
  return { ok: true, op: { kind: "applySituation", recipe, cast: named, seed: { qualities: seed.qualities, quest: seed.quest } } };
};

export const applySituationOp = (draft: Story, op: SituationAgentOp): Story => applySituation(draft, op.seed);

export const describeSituationOp = (op: SituationAgentOp): OpDescription => ({
  action: "update",
  entity: `quests.${op.seed.quest.id}`,
  label: `Situation ${SITUATIONS[op.recipe].title}: quest "${op.seed.quest.title}" with ${op.seed.quest.resolutions?.length ?? 0} endings`,
});

const errorLines = (story: Story): string[] => {
  const parsed = parseStory(story);
  return isValidationErrorList(parsed) ? parsed.map(({ path, message }) => [path, message].join(": ")) : [];
};

export const situationOpProblem = (draft: Story, op: SituationAgentOp): string | null => {
  const strangers = Object.values(op.cast).filter((id) => !draft.roster.some((member) => member.id === id));
  if (strangers.length) return `${strangers.map((id) => `'${id}'`).join(", ")} is not a cast member; readStory lists the roster ids`;
  const before = new Set(errorLines(draft));
  const added = errorLines(applySituationOp(draft, op)).filter((line) => !before.has(line));
  return added.length ? added.join("; ") : null;
};
