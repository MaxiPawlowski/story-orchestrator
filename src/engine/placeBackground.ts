import { PARTY_LOCATION_KEY, type BackgroundEffect, type Checkpoint, type PrimitiveValue, type Story } from "./schema";

export type EntryValue = { known: true; value: PrimitiveValue | undefined } | { known: false };

type Values = Readonly<Record<string, PrimitiveValue>>;

export const placeBackgroundFor = (story: Pick<Story, "place_backgrounds">, values: Values): BackgroundEffect | undefined => {
  const place = values[PARTY_LOCATION_KEY];
  return typeof place === "string" ? story.place_backgrounds?.[place] : undefined;
};

export const sceneBackground = (story: Pick<Story, "place_backgrounds">, checkpoint: Pick<Checkpoint, "effects">, values: Values, entry: EntryValue): BackgroundEffect | undefined => {
  const authored = checkpoint.effects?.background;
  const place = placeBackgroundFor(story, values);
  if (!place || !authored) return place ?? authored;
  return entry.known && entry.value === values[PARTY_LOCATION_KEY] ? authored : place;
};
