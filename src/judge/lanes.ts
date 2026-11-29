export const JUDGE_LANES = ["path", "background"] as const;

export type JudgeLane = (typeof JUDGE_LANES)[number];

export const JUDGE_PATH_USES: readonly string[] = ["director", "lore", "warden", "wardenLore", "pictureCue"];

export const judgeLaneOf = (use: string | undefined): JudgeLane => (use !== undefined && JUDGE_PATH_USES.includes(use) ? "path" : "background");

export const laneReserve = (capacity: number): number => (capacity >= 2 ? 1 : 0);
