export interface ForcedRef {
  world: string;
  uid: number;
}

export type ForcedPick = ForcedRef & { comment: string };

export function createLoreForced() {
  let picks: ForcedPick[] = [];
  let all: ForcedRef[] = [];
  return {
    started(dryRun: boolean | undefined) {
      if (dryRun) return;
      picks = [];
      all = [];
    },
    selected(next: ForcedPick[]) {
      picks = next;
      all = next;
    },
    pinned(next: readonly ForcedRef[]) {
      all = [...picks, ...next];
    },
    picks: (): ForcedPick[] => picks,
    all: (): ForcedRef[] => all,
  };
}

export type LoreForced = ReturnType<typeof createLoreForced>;
