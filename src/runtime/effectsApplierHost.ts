import { PARTY_LOCATION_KEY, type EngineState, type EntryValue, type NormalizedStory, type TalkControl } from "@engine/index";
import { getContext } from "@services/STAPI";
import { lastReplyAsksPlayer, latestSend, speechRows } from "@talk/index";
import { playerTurnIds } from "./agencyRecovery";
import { EffectsApplier, type EffectApplierDeps } from "./effectsApplier";
import { readEffectTarget, restoreCastFlags, restoreEffectTarget } from "./effectHost";
import { speakerNames } from "./roster";
import type { RunOwnership } from "./runToken";
import { traceMethods } from "./tracedWork";

export type { EffectsApplier };

export interface EffectsApplierView {
  getStory(): NormalizedStory | null;
  getActiveTalkControl(): TalkControl | null;
  getEngineState(): EngineState | null;
  checkpointEntryValue(key: string): EntryValue;
}

const chatRows = (): unknown[] => (Array.isArray(getContext().chat) ? getContext().chat : []);

export const entryKey = (state: Pick<EngineState, "activeCheckpointId" | "checkpointStartedMessageId"> | null): string =>
  (state ? `${state.activeCheckpointId}@${state.checkpointStartedMessageId}` : "");

export interface EffectsApplierHost extends Pick<EffectApplierDeps, "persist" | "unsaved" | "journal" | "roll" | "direct" | "speech"> {
  view: EffectsApplierView;
}

const TRACED_EFFECTS = ["applyCheckpoint", "applyEarnedEffects", "fireActiveReplies", "fireNpcReplies", "restoreFor", "releaseWorldInfo"] as const;

export const hostEffectsApplier = (ownership: RunOwnership, { view, ...deps }: EffectsApplierHost): EffectsApplier => traceMethods(new EffectsApplier(ownership, {
  reads: { read: readEffectTarget }, restore: restoreEffectTarget, restoreCast: restoreCastFlags, ...deps,
  speakerNames: (name) => speakerNames(view.getStory(), name),
  activeCheckpointId: () => view.getEngineState()?.activeCheckpointId ?? null,
  placeEntry: () => view.checkpointEntryValue(PARTY_LOCATION_KEY),
  scope: () => {
    const state = view.getEngineState();
    return { entryStart: state?.checkpointStartedMessageId ?? -1, send: latestSend(speechRows(chatRows())), playerTurns: playerTurnIds(chatRows()), entry: entryKey(state) };
  },
  awaitsPlayer: () => lastReplyAsksPlayer(view.getStory()?.roster ?? [], view.getActiveTalkControl(), getContext().chat ?? [], String(getContext().name1 ?? "")),
}), "effect", TRACED_EFFECTS);
