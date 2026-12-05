import { installHandOver } from "@generation/merge";

type TrialsKit = typeof import("./trialsKit");

let kit: TrialsKit | null = null;

export const trialsKit = (): TrialsKit | null => kit;

export const loadTrialsKit = async (): Promise<TrialsKit> => {
  if (!kit) {
    kit = await import("./trialsKit");
    installHandOver(kit.handOverGate);
  }
  return kit;
};
