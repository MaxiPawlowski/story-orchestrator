import type { Story, TensionLevel } from "@engine/index";

type ClimaxCode = "climax-without-check";

export const CLIMAX_CONSEQUENCES: Record<ClimaxCode, string> = {
  "climax-without-check": "The climax has no check, so a reply (often a companion's) writes how the fight or risk ends instead of the dice and the player's act.",
};

export interface ClimaxRun {
  draft: Story;
  push: (code: ClimaxCode, severity: "info", path: string, message: string) => void;
}

const CLIMAX_LEVELS: ReadonlySet<TensionLevel> = new Set(["critical", "peak"]);

export const checkClimaxDiagnostics = ({ draft, push }: ClimaxRun) => {
  draft.checkpoints.forEach((checkpoint, index) => {
    if (checkpoint.type !== "anchor" || !checkpoint.tension_target || !CLIMAX_LEVELS.has(checkpoint.tension_target)) return;
    if (checkpoint.checks?.length || checkpoint.agency?.objective_kind === "player_action") return;
    if (draft.transitions.some((transition) => transition.from === checkpoint.id && transition.check)) return;
    push("climax-without-check", "info", `checkpoints.${index}.checks`,
      `"${checkpoint.name}" is a climax (tension ${checkpoint.tension_target}) with no check and a world_pressure objective; `
        + "if a fight or a risk settles it, add a check (or a check on its exit) so the outcome is rolled and the act stays the player's");
  });
};
