import { PARTY_LOCATION_KEY, type BackgroundEffect, type Quality, type ValidationError } from "../schema";
import { isRecord } from "@utils/guards";
import { addError } from "./common";
import { readBackground } from "./checkpoints";

export const readPlaceBackgrounds = (value: unknown, errors: ValidationError[]): Record<string, BackgroundEffect> | undefined => {
  if (value === undefined) return undefined;
  if (!isRecord(value)) {
    addError(errors, "place_backgrounds", "place_backgrounds must be an object { \"<location value>\": \"<background file>\" }");
    return undefined;
  }
  const places: Record<string, BackgroundEffect> = {};
  for (const [place, entry] of Object.entries(value)) {
    const background = readBackground(entry, `place_backgrounds.${place}`, errors);
    if (background) places[place] = background;
  }
  return Object.keys(places).length ? places : undefined;
};

export const checkPlaceBackgrounds = (places: Record<string, BackgroundEffect> | undefined, qualityByKey: Record<string, Quality>, errors: ValidationError[]): void => {
  const keys = Object.keys(places ?? {});
  if (!keys.length) return;
  const location = qualityByKey[PARTY_LOCATION_KEY];
  if (!location) return addError(errors, "place_backgrounds", `place_backgrounds maps values of the "${PARTY_LOCATION_KEY}" quality, which this story does not declare`);
  const values = location.values ?? [];
  if (!values.length) return;
  for (const place of keys.filter((key) => !values.includes(key))) {
    addError(errors, `place_backgrounds.${place}`, `"${place}" is not a value of the "${PARTY_LOCATION_KEY}" quality (${values.join(", ")})`);
  }
};
