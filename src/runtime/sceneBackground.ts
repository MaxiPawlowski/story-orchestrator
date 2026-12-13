import { sceneBackground, type Checkpoint, type EntryValue, type NormalizedStory, type PrimitiveValue } from "@engine/index";
import { applyBackground, listBackgrounds } from "@services/STAPI";
import { preparedSceneName } from "../image/prep/scenePick";
import { couldNot, type WriteResult } from "@utils/writeResult";
import { holdsBackground } from "./castEffect";
import type { EffectLedgerRow } from "./effectTypes";
import type { RunGuard } from "./runToken";

export type SceneValues = Readonly<Record<string, PrimitiveValue>>;
export type SceneEntry = EntryValue;

export const SCENE_MOVED = "the background was not applied: the chat moved before it was written";

export interface SceneBackgroundInput {
  story: NormalizedStory;
  checkpoint: Checkpoint;
  values: SceneValues;
  entry: EntryValue;
  run?: Pick<RunGuard, "stillOwns">;
  read: () => Record<string, unknown> | null;
  rows: readonly EffectLedgerRow[];
  ledger: (change: { before: Record<string, unknown> | null; after: { name: string } }, apply: () => Promise<WriteResult<object>>) => Promise<WriteResult<object>>;
  available?: () => ReadonlySet<string>;
}

const installedBackgrounds = (): ReadonlySet<string> => new Set(typeof listBackgrounds === "function" ? listBackgrounds().map((entry) => entry.toLowerCase()) : []);

const lastWritten = (rows: readonly EffectLedgerRow[]): unknown => [...rows].reverse().find((row) => row.effect === "background")?.after?.name;

export const applySceneBackground = async (input: SceneBackgroundInput): Promise<void> => {
  const authored = sceneBackground(input.story, input.checkpoint, input.values, input.entry)?.name;
  const name = authored ? preparedSceneName(input, authored, (input.available ?? installedBackgrounds)()) : undefined;
  if (!name || (input.run && lastWritten(input.rows) === name)) return;
  const before = input.read();
  if (holdsBackground(before, name)) return;
  await input.ledger({ before, after: { name } }, async () => (input.run?.stillOwns() === false ? couldNot(SCENE_MOVED) : applyBackground(name)));
};
