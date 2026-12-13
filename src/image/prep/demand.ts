import type { BackdropEffect } from "@engine/backdropSchema";
import type { BackgroundEffect, Story } from "@engine/schema";
import { CODEX_PAGES } from "@engine/codexSchema";
import { indoorFrom, weatherFrom } from "@backdrop/select";
import { fnv1a } from "@utils/fnv";
import { PREP_STYLE_REV, PREP_VARIANTS, alreadyShows, focusPrompt, placePrompt, variantInstruction, type PrepVariant } from "./style";
import { allowedIndoors, backgroundStem, focusFileName, preparedFileName, timeVariant, variantFileName, weatherVariant } from "./variant";

export { focusFileName };

export type PrepFlow = "place" | "variant" | "focus";

export interface PrepItem {
  id: string;
  flow: PrepFlow;
  file: string;
  prompt: string;
  key: string;
  base?: string;
  baseFile?: string;
  variant?: PrepVariant;
  label: string;
}

export interface PrepModels {
  diffusion: string;
  encoder: string;
  vae: string;
}

export type DemandStory = Pick<Story, "id" | "place_backgrounds" | "checkpoints" | "backdrop_defaults" | "clock" | "codex" | "qualities">;

const asBackground = (value: BackgroundEffect | string | undefined): BackgroundEffect | undefined =>
  (typeof value === "string" ? (value.trim() ? { name: value.trim() } : undefined) : value?.name ? value : undefined);

const keyOf = (parts: Record<string, unknown>): string => fnv1a(JSON.stringify(parts)) + fnv1a(JSON.stringify(parts).split("").reverse().join(""));

const preparable = (story: DemandStory): Map<string, { name: string; prompt: string; indoor: boolean | undefined }> => {
  const places = new Map<string, { name: string; prompt: string; indoor: boolean | undefined }>();
  const add = (raw: BackgroundEffect | string | undefined, backdrop: BackdropEffect | undefined) => {
    const background = asBackground(raw);
    if (!background?.prompt) return;
    const stem = backgroundStem(background.name).toLowerCase();
    const seen = places.get(stem);
    const indoor = backdrop?.indoor ?? seen?.indoor ?? indoorFrom(background.name);
    places.set(stem, { name: background.name, prompt: seen?.prompt ?? background.prompt, indoor });
  };
  for (const checkpoint of story.checkpoints) add(checkpoint.effects?.background, checkpoint.effects?.backdrop ?? story.backdrop_defaults);
  for (const background of Object.values(story.place_backgrounds ?? {})) add(background, story.backdrop_defaults);
  return places;
};

const installedPlaces = (story: DemandStory, installed: ReadonlyMap<string, string>): Array<{ name: string; file: string; indoor: boolean | undefined }> => {
  const places = new Map<string, { name: string; file: string; indoor: boolean | undefined }>();
  const add = (raw: BackgroundEffect | string | undefined, backdrop: BackdropEffect | undefined) => {
    const background = asBackground(raw);
    if (!background || background.prompt) return;
    const stem = backgroundStem(background.name).toLowerCase();
    const file = installed.get(stem);
    if (!file || stem.includes("__")) return;
    const seen = places.get(stem);
    places.set(stem, { name: background.name, file, indoor: backdrop?.indoor ?? seen?.indoor ?? indoorFrom(background.name) });
  };
  for (const checkpoint of story.checkpoints) add(checkpoint.effects?.background, checkpoint.effects?.backdrop ?? story.backdrop_defaults);
  for (const background of Object.values(story.place_backgrounds ?? {})) add(background, story.backdrop_defaults);
  return [...places.values()];
};

export const installedIndex = (files: readonly string[]): Map<string, string> => new Map(files.map((file) => [backgroundStem(file).toLowerCase(), file]));

export const reachableVariants = (story: DemandStory): Set<PrepVariant> => {
  const found = new Set<PrepVariant>();
  const effects = [story.backdrop_defaults, ...story.checkpoints.map((checkpoint) => checkpoint.effects?.backdrop)];
  for (const effect of effects) {
    const time = timeVariant(effect?.time);
    const weather = weatherVariant(effect?.weather);
    if (time) found.add(time);
    if (weather) found.add(weather);
  }
  if (story.clock) { found.add("night"); found.add("dusk"); }
  const weatherQuality = story.qualities.find((quality) => quality.key === "weather");
  for (const value of weatherQuality?.values ?? []) {
    const weather = weatherVariant(weatherFrom(value));
    if (weather) found.add(weather);
  }
  return found;
};

export const buildDemand = (story: DemandStory, models: PrepModels, installed: ReadonlyMap<string, string> = new Map()): PrepItem[] => {
  const items: PrepItem[] = [];
  const variants = reachableVariants(story);
  for (const place of preparable(story).values()) {
    const prompt = placePrompt(place.prompt);
    const baseKey = keyOf({ rev: PREP_STYLE_REV, flow: "place", prompt, models });
    const baseId = `place:${backgroundStem(place.name).toLowerCase()}`;
    items.push({ id: baseId, flow: "place", file: preparedFileName(place.name), prompt, key: baseKey, label: backgroundStem(place.name) });
    for (const variant of PREP_VARIANTS) {
      if (!variants.has(variant) || (place.indoor === true && !allowedIndoors(variant)) || alreadyShows(place.name, variant)) continue;
      const instruction = variantInstruction(variant);
      items.push({ id: `${baseId}:${variant}`, flow: "variant", file: variantFileName(place.name, variant), prompt: instruction, base: baseId, variant,
        key: keyOf({ rev: PREP_STYLE_REV, flow: "variant", instruction, base: baseKey, models }), label: `${backgroundStem(place.name)} (${variant})` });
    }
  }
  const existing = installedPlaces(story, installed);
  for (const variant of PREP_VARIANTS) {
    if (!variants.has(variant)) continue;
    for (const place of existing) {
      if ((place.indoor === true && !allowedIndoors(variant)) || alreadyShows(place.name, variant)) continue;
      const instruction = variantInstruction(variant);
      const stem = backgroundStem(place.name);
      items.push({ id: `installed:${stem.toLowerCase()}:${variant}`, flow: "variant", file: variantFileName(place.name, variant), prompt: instruction,
        base: `installed:${stem.toLowerCase()}`, baseFile: place.file, variant, key: keyOf({ rev: PREP_STYLE_REV, flow: "variant", instruction, baseFile: place.file, models }),
        label: `${stem} (${variant})` });
    }
  }
  for (const page of CODEX_PAGES) {
    for (const entry of story.codex?.[page] ?? []) {
      for (const fact of entry.facts) {
        if (!fact.image) continue;
        const prompt = focusPrompt(fact.image);
        items.push({ id: `focus:${page}:${entry.id}:${fact.id}`, flow: "focus", file: focusFileName(story.id ?? "story", page, entry.id, fact.id), prompt,
          key: keyOf({ rev: PREP_STYLE_REV, flow: "focus", prompt, models }), label: `${entry.name ?? entry.id}: ${fact.id}` });
      }
    }
  }
  return items;
};
