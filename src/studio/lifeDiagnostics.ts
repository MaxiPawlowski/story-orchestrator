import type { Story, TimedEffects } from "@engine/index";

type LifeCode = "agenda-pace-no-chapters" | "transition-time-doubled";

export const LIFE_CONSEQUENCES: Record<LifeCode, string> = {
  "agenda-pace-no-chapters": "The story cannot load: this plan waits for a new chapter, and the story has none, so it would move once and never again.",
  "transition-time-doubled": "Arriving this way moves the clock twice: once for the way in, then again for the beat itself.",
};

export interface LifeRun {
  draft: Story;
  push: (code: LifeCode, severity: "blocking" | "warning", path: string, message: string) => void;
}

export const checkTransitionTime = ({ draft, push }: LifeRun) => {
  draft.transitions.forEach((transition, index) => {
    if (!transition.effects?.time) return;
    const target = draft.checkpoints.find((checkpoint) => checkpoint.id === transition.to);
    if (!(target?.effects as TimedEffects | undefined)?.time) return;
    push("transition-time-doubled", "warning", `transitions.${index}.effects.time`,
      `${transition.from} -> ${transition.to} moves story time and '${transition.to}' moves it again on entry; keep one, usually the transition's`);
  });
};

export const checkAgendaPace = ({ draft, push }: LifeRun) => {
  if (draft.chapters?.length) return;
  draft.roster.forEach((member, at) => (member.agenda ?? []).forEach((agenda, index) => {
    if (agenda.pace !== "per_chapter") return;
    push("agenda-pace-no-chapters", "blocking", `roster.${at}.agenda.${index}.pace`,
      `agenda '${agenda.id}' of '${member.id}' paces per_chapter in a story without chapters; use per_n_boundaries with every, or add chapters`);
  }));
};
