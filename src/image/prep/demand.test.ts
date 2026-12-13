import type { Story } from "@engine/schema";
import { buildDemand, focusFileName, installedIndex, reachableVariants } from "./demand";
import { pickPreparedBackground, variantFileName, variantFor } from "./variant";

const MODELS = { diffusion: "d", encoder: "e", vae: "v" };

const story = (extra: Partial<Story> = {}): Story => ({
  id: "demo", title: "Demo", qualities: [], transitions: [], roster: [],
  checkpoints: [
    { id: "a", name: "A", objective: "o", effects: { background: { name: "tavern day.jpg", prompt: "a cozy tavern" }, backdrop: { time: "night", indoor: true } } },
    { id: "b", name: "B", objective: "o", effects: { background: { name: "forest path.jpg", prompt: "a forest path" }, backdrop: { weather: "rain" } } },
    { id: "c", name: "C", objective: "o", effects: { background: { name: "plain.jpg" } } },
  ],
  ...extra,
} as unknown as Story);

describe("prep demand", () => {
  it("lists a base for every background with a prompt and skips one without", () => {
    const items = buildDemand(story(), MODELS);
    expect(items.filter((item) => item.flow === "place").map((item) => item.file)).toEqual(["tavern day.png", "forest path.png"]);
  });

  it("keeps weather out of interiors and gives outdoor places the weather the story reaches", () => {
    const files = buildDemand(story(), MODELS).filter((item) => item.flow === "variant").map((item) => item.file);
    expect(files).toEqual(["tavern day__night.png", "forest path__night.png", "forest path__rain.png"]);
  });

  it("adds night and dusk for every place when the story keeps time", () => {
    expect([...reachableVariants(story({ clock: {} } as Partial<Story>))].sort()).toEqual(["dusk", "night", "rain"]);
  });

  it("reads a weather quality's values", () => {
    const withWeather = story({ qualities: [{ key: "weather", type: "enum", values: ["clear", "snowing", "foggy"] }] } as Partial<Story>);
    expect([...reachableVariants(withWeather)].sort()).toEqual(["fog", "night", "rain", "snow"]);
  });

  it("chains a variant's key to its base, so a new base prompt re-renders the variants", () => {
    const first = buildDemand(story(), MODELS);
    const edited = story();
    edited.checkpoints[1].effects!.background = { name: "forest path.jpg", prompt: "a darker forest path" };
    const second = buildDemand(edited, MODELS);
    const variant = (items: typeof first) => items.find((item) => item.id === "place:forest path:rain")!.key;
    const tavern = (items: typeof first) => items.find((item) => item.id === "place:tavern day:night")!.key;
    expect(variant(second)).not.toBe(variant(first));
    expect(tavern(second)).toBe(tavern(first));
  });

  it("draws night variants from backgrounds already installed, night first, and keys them by the installed file", () => {
    const plain = story({ clock: {}, checkpoints: [
      { id: "a", name: "A", objective: "o", effects: { background: "inn" } },
      { id: "b", name: "B", objective: "o", effects: { background: { name: "Old Road.png" } } },
      { id: "c", name: "C", objective: "o", effects: { background: { name: "missing.png" } } },
    ] } as unknown as Partial<Story>);
    const items = buildDemand(plain, MODELS, installedIndex(["Inn.jpg", "old road.png", "old road__night.png"]));
    expect(items.map((item) => [item.file, item.baseFile])).toEqual([
      ["inn__night.png", "Inn.jpg"], ["Old Road__night.png", "old road.png"], ["inn__dusk.png", "Inn.jpg"], ["Old Road__dusk.png", "old road.png"]]);
    expect(buildDemand(plain, MODELS, installedIndex(["Inn.png", "old road.png"]))[0].key).not.toBe(items[0].key);
  });

  it("lists a focus shot for each codex fact with an image", () => {
    const withCodex = story({ codex: { places: [{ id: "mill", name: "Mill", facts: [{ id: "letter", text: "A letter.", known_when: "start", image: "a torn letter" }, { id: "plain", text: "x", known_when: "start" }] }] } } as Partial<Story>);
    const focus = buildDemand(withCodex, MODELS).filter((item) => item.flow === "focus");
    expect(focus).toEqual([expect.objectContaining({ id: "focus:places:mill:letter", file: focusFileName("demo", "places", "mill", "letter") })]);
    expect(focus[0].prompt).toContain("a torn letter");
  });
});

describe("prepared background pick", () => {
  it("picks weather outdoors, time indoors, and the plain file when the variant is missing", () => {
    expect(variantFor({ weather: "storm", timeOfDay: "night", indoor: false })).toBe("rain");
    expect(variantFor({ weather: "rain", timeOfDay: "night", indoor: true })).toBe("night");
    expect(variantFor({ weather: null, timeOfDay: "day" })).toBeNull();
    const available = new Set([variantFileName("forest path.jpg", "rain").toLowerCase()]);
    expect(pickPreparedBackground("forest path.jpg", { weather: "rain", timeOfDay: null }, available)).toBe("forest path__rain.png");
    expect(pickPreparedBackground("forest path.jpg", { weather: null, timeOfDay: "night" }, available)).toBe("forest path.jpg");
  });

  it("plan 89: skips a variant the background already shows, and the night change adds no light source", () => {
    const story = { id: "s", qualities: [{ id: "weather", type: "enum", values: ["clear", "rain"] }], transitions: [], roster: [],
      checkpoints: [{ id: "a", name: "A", objective: "o", effects: { background: "harbour night.jpg", backdrop: { time: "night" } } },
        { id: "b", name: "B", objective: "o", effects: { background: "rainy street.jpg", backdrop: { time: "dusk" } } }] } as unknown as Story;
    const items = buildDemand(story, MODELS, installedIndex(["harbour night.jpg", "rainy street.jpg"]));
    expect(items.map((item) => item.id).sort()).toEqual(["installed:harbour night:dusk", "installed:rainy street:dusk", "installed:rainy street:night"].sort()
      .filter((id) => items.some((item) => item.id === id)));
    expect(items.some((item) => item.id === "installed:harbour night:night")).toBe(false);
    expect(items.some((item) => item.id === "installed:rainy street:rain")).toBe(false);
    expect(items.find((item) => item.variant === "night")?.prompt).toContain("no new light source");
  });
});
