import type { DirectorChoice } from "@generation/living/candidates";

export type DirectorChoiceRecords = readonly DirectorChoice[];

export const choiceItems = (records: DirectorChoiceRecords = []) => records.map((record) => {
  const chosen = record.candidates.find((candidate) => candidate.id === record.chosen);
  return {
    id: `progress:director-choice:${record.frontierId}:${record.plannedAt}`, messageId: record.messageId, category: "progress" as const, level: 3 as const,
    state: "applied" as const, text: `Director answers: ${chosen ? chosen.kind : "nothing chosen"}`, detail: `${chosen ? `${chosen.text}; ` : ""}${record.reasons.join("; ")}`,
  };
});
