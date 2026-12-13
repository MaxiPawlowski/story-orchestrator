import { isRecord } from "@utils/guards";

export const SIDE_PASS_SWITCHES = ["loreBudget", "directorSkip", "innerWait", "sideSlot", "cadence", "judgeLanes", "stallBackoff"] as const;

export type SidePassSwitch = (typeof SIDE_PASS_SWITCHES)[number];

export type SidePassSettings = Record<SidePassSwitch, boolean>;

export const sanitizeSidePassSettings = (value: unknown): SidePassSettings =>
  Object.fromEntries(SIDE_PASS_SWITCHES.map((key) => [key, !(isRecord(value) && value[key] === false)])) as SidePassSettings;

export const defaultSidePassSettings = (): SidePassSettings => sanitizeSidePassSettings(null);
