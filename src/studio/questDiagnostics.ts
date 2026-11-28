import { gateKeys, isPressureKey, type GateNode, type Quest, type Story } from "@engine/index";
import { consequenceWriteConflicts } from "./questMatrix";

type QuestCode = "consequence-write-conflict" | "quest-label-long" | "quest-reads-unlatched-flag" | "pressure-fails-untaken-quest";

export const QUEST_LABEL_SOFT_MAX = 40;

export const QUEST_CONSEQUENCES: Record<QuestCode, string> = {
  "consequence-write-conflict": "When both quests close in the same reply, only one value is written: the quest whose id sorts first wins, whatever order they were written in.",
  "quest-label-long": "A long ending or consequence label wraps in the Journal and the recap; players read it at a glance.",
  "quest-reads-unlatched-flag": "A later, quieter read can flip this yes/no back before the quest closes, so the quest can slip back or close another way.",
  "pressure-fails-untaken-quest": "The world moving on can then close a quest the player never took up, which reads as a failure the player never chose.",
};

export interface QuestRun {
  draft: Story;
  push: (code: QuestCode, severity: "warning", path: string, message: string) => void;
}

const LIFECYCLE_GATES = ["offered_when", "visible_when", "done_when", "failed_when"] as const;

const questGates = (quest: Quest): Array<[string, GateNode]> => [
  ...LIFECYCLE_GATES.flatMap((field): Array<[string, GateNode]> => (quest[field] ? [[field, quest[field] as GateNode]] : [])),
  ...(quest.resolutions ?? []).flatMap((resolution, at): Array<[string, GateNode]> => [
    ...(resolution.when ? [[`resolutions.${at}.when`, resolution.when] as [string, GateNode]] : []),
    ...(resolution.consequences ?? []).flatMap((consequence, slot): Array<[string, GateNode]> =>
      (consequence.when ? [[`resolutions.${at}.consequences.${slot}.when`, consequence.when]] : [])),
  ]),
];

const unlatchedFlags = (draft: Story) => new Set(draft.qualities
  .filter((quality) => quality.type === "bool" && quality.source === "extractor" && !quality.latching).map((quality) => quality.key));

const checkUnlatchedReads = ({ draft, push }: QuestRun) => {
  const flags = unlatchedFlags(draft);
  (draft.quests ?? []).forEach((quest, index) => {
    const seen = new Map<string, string[]>();
    questGates(quest).forEach(([field, gate]) => gateKeys(gate).filter((key) => flags.has(key)).forEach((key) => seen.set(key, [...(seen.get(key) ?? []), field])));
    seen.forEach((fields, key) => push("quest-reads-unlatched-flag", "warning", `quests.${index}.${fields[0]}`,
      `quest '${quest.id}' reads '${key}' (${fields.join(", ")}), a yes/no read that is not latching: true`));
  });
};

const checkUntakenPressure = ({ draft, push }: QuestRun) => (draft.quests ?? []).forEach((quest, index) => (quest.resolutions ?? []).forEach((resolution, at) => {
  const from = Array.isArray(resolution.from) ? resolution.from : resolution.from ? [resolution.from] : ["active"];
  const read = resolution.when && from.includes("offered") ? gateKeys(resolution.when).find(isPressureKey) : undefined;
  if (read) push("pressure-fails-untaken-quest", "warning", `quests.${index}.resolutions.${at}.when`,
    `quest '${quest.id}' can close as '${resolution.id}' from offered on ${read}: an untaken quest should lapse neutrally, not end because the world moved on`);
}));

export const checkQuestDiagnostics = ({ draft, push }: QuestRun) => {
  checkUnlatchedReads({ draft, push });
  checkUntakenPressure({ draft, push });
  (draft.quests ?? []).forEach((quest, index) => (quest.resolutions ?? []).forEach((resolution, at) => {
    const path = `quests.${index}.resolutions.${at}`;
    const labels: Array<[string, string | undefined]> = [[`${path}.label`, resolution.label],
      ...(resolution.consequences ?? []).map((consequence, slot): [string, string | undefined] => [`${path}.consequences.${slot}.label`, consequence.label])];
    labels.forEach(([where, label]) => {
      if (label && label.length > QUEST_LABEL_SOFT_MAX) push("quest-label-long", "warning", where, `“${label}” is ${label.length} characters; keep labels to ${QUEST_LABEL_SOFT_MAX}`);
    });
  }));
  consequenceWriteConflicts(draft).forEach(({ key, quests }) =>
    push("consequence-write-conflict", "warning", "quests", `${quests.map((id) => `'${id}'`).join(" and ")} can each write a value to ${key}`));
};
