import type { StagecraftRuntimeState } from "./talkStagecraftTypes";

export const LIVING_LOCAL_REFUSALS = 2;

export const pausedAfterRefusals = (cap: number, journal: (summary: string, note: string) => void) => {
  let noted: string | null = null;
  return (frontierId: string, proposals: ReadonlyArray<{ status: string; frontierId: string }>): boolean => {
    const refused = proposals.filter((proposal) => proposal.status === "failed" && proposal.frontierId === frontierId).length;
    if (refused >= cap && noted !== frontierId) {
      noted = frontierId;
      journal("living director paused here", `${frontierId}: ${refused} drafts refused on a local route; it tries again at the next frontier`);
    }
    return refused >= cap;
  };
};

export const curatorReviewed = (state: Pick<StagecraftRuntimeState, "proposals" | "declines">): boolean =>
  (state.declines?.length ?? 0) > 0
  || state.proposals.some((record) => record.curator !== "warden" && record.ops.some((entry) => entry.status === "accepted" || entry.status === "applied"));

export const curatorQuiet = (state: Pick<StagecraftRuntimeState, "settings" | "proposals" | "declines">, authorView: boolean): boolean =>
  state.settings.acceptMode === "review" && !authorView && !curatorReviewed(state);
