import type { HostScannableEntry } from "@services/STAPI";
import { newLoreEntryTemplate } from "@services/stHost/loreTemplate";
import type { LoreOverlayRow } from "@stagecraft/overlayRow";
import { applyLoreOverlay } from "./loreOverlay";

export const applyChatLoreOverlay = (arrays: HostScannableEntry[][], rows: LoreOverlayRow[]) => applyLoreOverlay(arrays, rows, newLoreEntryTemplate());
