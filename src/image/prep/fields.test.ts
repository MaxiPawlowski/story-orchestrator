import { parseStory } from "@engine/validate";
import type { ValidationError } from "@engine/schema";
import { labRaw } from "../../../test/support/codexLab";

const parsed = (raw: Record<string, unknown>) => parseStory(raw);
const errorsOf = (raw: Record<string, unknown>): ValidationError[] => { const result = parsed(raw); return Array.isArray(result) ? result : []; };
const withFact = (fact: Record<string, unknown>) => labRaw({ codex: { people: [], places: [{ id: "mill", name: "Mill", facts: [{ id: "letter", text: "A letter.", known_when: "start", ...fact }] }] } });
const withBackground = (background: unknown) => {
  const raw = labRaw({});
  const checkpoints = raw.checkpoints as Array<Record<string, unknown>>;
  checkpoints[0] = { ...checkpoints[0], effects: { ...(checkpoints[0].effects as Record<string, unknown> ?? {}), background } };
  return raw;
};

describe("plan 89 prep fields", () => {
  test("a codex fact keeps a plain image prompt and refuses a long or macro one", () => {
    const story = parsed(withFact({ image: "a torn letter sealed with black wax" }));
    expect(Array.isArray(story)).toBe(false);
    if (!Array.isArray(story)) expect(story.codex?.places?.[0].facts[0].image).toBe("a torn letter sealed with black wax");
    expect(errorsOf(withFact({ image: "x".repeat(301) })).map((error) => error.path)).toEqual(["codex.places.0.facts.0.image"]);
    expect(errorsOf(withFact({ image: "{{char}} holding it" })).map((error) => error.path)).toEqual(["codex.places.0.facts.0.image"]);
  });

  test("a background keeps its prompt, still takes the plain file name, and refuses unknown keys", () => {
    const story = parsed(withBackground({ name: "tavern.jpg", prompt: "a cozy tavern interior" }));
    expect(Array.isArray(story)).toBe(false);
    if (!Array.isArray(story)) expect(story.checkpoints[0].effects?.background).toEqual({ name: "tavern.jpg", prompt: "a cozy tavern interior" });
    const plain = parsed(withBackground("tavern.jpg"));
    if (!Array.isArray(plain)) expect(plain.checkpoints[0].effects?.background).toEqual({ name: "tavern.jpg" });
    expect(errorsOf(withBackground({ name: "tavern.jpg", prompt: "y".repeat(601) })).map((error) => error.path)).toEqual(["checkpoints.0.effects.background.prompt"]);
    expect(errorsOf(withBackground({ name: "tavern.jpg", mood: "dark" })).length).toBeGreaterThan(0);
  });
});
