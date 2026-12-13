import { checkpointWorldInfo, gateKeys, PARTY_LOCATION_KEY, type Story } from "@engine/index";

type ApproachCode = "arrival-without-approach-lore";

export const APPROACH_CONSEQUENCES: Record<ApproachCode, string> = {
  "arrival-without-approach-lore": "The place's lore reaches the narrator only after the arrival exit fires, so the reply that walks the party in is written without it.",
};

export interface ApproachRun {
  draft: Story;
  push: (code: ApproachCode, severity: "info", path: string, message: string) => void;
}

export const checkApproachDiagnostics = ({ draft, push }: ApproachRun) => {
  draft.checkpoints.forEach((checkpoint, index) => {
    if (checkpoint.type !== "anchor" || checkpoint.approach_lore?.length) return;
    if (!checkpointWorldInfo(checkpoint).enable.length) return;
    const arrival = draft.transitions.some((transition) => transition.to === checkpoint.id && gateKeys(transition.gate).includes(PARTY_LOCATION_KEY));
    if (!arrival) return;
    push("arrival-without-approach-lore", "info", `checkpoints.${index}.approach_lore`,
      `"${checkpoint.name}" is entered on a ${PARTY_LOCATION_KEY} read and switches lore on, but lists no approach_lore; `
        + "list the setting entries the narrator should have one step early (never a secret one)");
  });
};
