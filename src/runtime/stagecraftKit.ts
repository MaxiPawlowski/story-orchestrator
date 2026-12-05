import type { StagecraftRuntimeState } from "./types";
import type { CuratorProposalRecord } from "@stagecraft/index";
import type { StagecraftCoordinatorDeps } from "./coordinators/stagecraftCoordinator";
import { CuratorWriter, createdEntryOf } from "./curatorWriter";
import { LoreCreator } from "./loreCreator";
import { overlayHost } from "./loreOverlay";
import type { CuratorWiHost } from "./hostPorts";

export interface StagecraftKit {
  writer: CuratorWriter;
  host: CuratorWiHost;
  creator: LoreCreator;
  createdEntryOf: typeof createdEntryOf;
}

export interface StagecraftSlice {
  state: () => StagecraftRuntimeState;
  patch: (next: Partial<StagecraftRuntimeState>) => void;
  updateOps: (id: string, update: (record: CuratorProposalRecord) => CuratorProposalRecord) => void;
  save: () => Promise<void>;
  uniqueId: (base: string) => string;
}

export const stagecraftKit = (deps: StagecraftCoordinatorDeps, slice: StagecraftSlice): StagecraftKit => {
  const host = deps.overlay ? overlayHost(deps.hosts.curator, deps.overlay) : deps.hosts.curator;
  return {
    writer: new CuratorWriter({
      getStory: () => deps.getStory(), state: slice.state, patch: slice.patch, updateOps: slice.updateOps, save: slice.save,
      journal: (summary) => deps.journal(summary), ownership: () => deps.ownership, host: () => host, ...(deps.chatOwner ? { owner: deps.chatOwner } : {}),
    }),
    creator: new LoreCreator({
      getStory: deps.getStory, getState: deps.getState, state: slice.state, patch: slice.patch, save: slice.save, journal: deps.journal, ownership: () => deps.ownership,
      model: deps.model, getCanon: deps.getCanon, getOpenArcs: deps.getOpenArcs, host: () => host, uniqueId: slice.uniqueId, ...(deps.lore ? { lore: deps.lore } : {}),
    }),
    host,
    createdEntryOf,
  };
};
