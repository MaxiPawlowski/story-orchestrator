import { worldInfoModule } from "./modules";

export const newLoreEntryTemplate = (): Record<string, unknown> => structuredClone(worldInfoModule.newWorldInfoEntryTemplate ?? {});
