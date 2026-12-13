import type { BackdropTime, BackdropWeather } from "@engine/backdropSchema";
import { OUTDOOR_ONLY, type PrepVariant } from "./style";

const EXTENSION = /\.(?:png|jpe?g|webp|gif|bmp)$/i;

export const backgroundStem = (name: string): string => name.trim().replace(EXTENSION, "");

export const preparedFileName = (name: string): string => `${backgroundStem(name)}.png`;

export const variantFileName = (name: string, variant: PrepVariant): string => `${backgroundStem(name)}__${variant}.png`;

export const weatherVariant = (weather: BackdropWeather | null | undefined): PrepVariant | null =>
  weather === "rain" || weather === "storm" ? "rain" : weather === "snow" ? "snow" : weather === "fog" ? "fog" : null;

export const timeVariant = (time: BackdropTime | null | undefined): PrepVariant | null =>
  time === "night" ? "night" : time === "dusk" || time === "dawn" ? "dusk" : null;

export const variantFor = (state: { weather: BackdropWeather | null; timeOfDay: BackdropTime | null; indoor?: boolean }): PrepVariant | null => {
  const weather = state.indoor === true ? null : weatherVariant(state.weather);
  return weather ?? timeVariant(state.timeOfDay);
};

export const allowedIndoors = (variant: PrepVariant): boolean => !OUTDOOR_ONLY.has(variant);

export const pickPreparedBackground = (name: string, state: Parameters<typeof variantFor>[0], available: ReadonlySet<string>): string => {
  const variant = variantFor(state);
  const file = variant ? variantFileName(name, variant) : null;
  return file && available.has(file.toLowerCase()) ? file : name;
};

const safe = (text: string): string => text.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "x";

export const focusFileName = (storyId: string, page: string, entry: string, fact: string): string => `so-focus-${safe(storyId)}-${page}-${safe(entry)}-${safe(fact)}.png`;

export const focusUrl = (storyId: string, page: string, entry: string, fact: string): string => `/user/images/so-focus/${encodeURIComponent(focusFileName(storyId, page, entry, fact))}`;
