import { parseStoryOrThrow, type PrimitiveValue } from "@engine/index";
import { FLIP_HELD, flipGrounded, heldFlips, heldRemovals, isRemoval, keptFlips, keptRemovals, STEP_DOWN_HELD, strongQuote } from "./removalHold";
import { applyLedgerSignals, ledgerKey } from "./ledger";
import { parseLedgerLine, parseRelationLine } from "./parse";
import type { LedgerEntry, ParsedLedgerSignal } from "./types";

const ledgerOf = (...lines: string[]): LedgerEntry[] =>
  applyLedgerSignals([], lines.flatMap((line) => parseLedgerLine(line).length ? parseLedgerLine(line) : [parseRelationLine(line) as ParsedLedgerSignal]), new Set(), { boundary: 1, messageId: 1 });

const SCENE = [
  "Odric staggers into the tavern, clutching a bleeding left arm.",
  "Velka slams the cellar door. \"We are done, you and I. No more partners.\"",
];

describe("v3.0 61 E2b: a flip of a stored ledger value needs the scene to show the new value", () => {
  const stored = ledgerOf("[state:Odric:character] location=the old mill | injuries=a scraped knee", "[rel:Velka:partner_of] Odric");

  it("keeps a flip whose new value's words are in one scene message, holds one the scene never shows", () => {
    const signals = [...parseLedgerLine("[state:Odric:character] location=the tavern | injuries=bleeding left arm")];
    expect(heldFlips(signals, stored, SCENE).held).toEqual([]);
    const unseen = parseLedgerLine("[state:Odric:character] location=the harbour | injuries=dead");
    const { kept, held } = heldFlips(unseen, stored, SCENE);
    expect(kept).toEqual([]);
    expect(held.map((entry) => [entry.key, entry.evidence, entry.value, entry.reason])).toEqual([
      ["Odric.location", "the old mill", "the harbour", FLIP_HELD], ["Odric.injuries", "a scraped knee", "dead", FLIP_HELD],
    ]);
  });

  it("never holds a first value, a repeat of the stored value, or a value in another case", () => {
    const signals = parseLedgerLine("[state:Odric:character] location=The Old Mill | outfit_disguise=a grey cloak");
    expect(heldFlips(signals, stored, []).kept).toEqual(signals);
    expect(heldFlips(parseLedgerLine("[state:Mira:character] location=the docks"), stored, []).held).toEqual([]);
  });

  it("a relation end grounds on the relation and the other party in one message; a value with no words is held", () => {
    const end = parseRelationLine("[rel-end:Velka:partner_of] Odric") as ParsedLedgerSignal;
    expect(flipGrounded(end, ["Velka and Odric are no longer partners."])).toBe(true);
    expect(heldFlips([end], stored, ["Velka leaves.", "Odric shrugs."]).held).toHaveLength(1);
    expect(flipGrounded({ entity: "Odric", entityType: "character", field: "mood", value: "??" }, SCENE)).toBe(false);
  });

  it("a held flip leaves the stored value as the live one after applying, and journals once with counts and keys", () => {
    const journal = jest.fn();
    const deps = { getMemory: () => ({ settings: { removalHold: true } }), hosts: { chat: { chatWindow: () => ({ messages: SCENE.map((text) => ({ text })) }) } }, journal };
    const kept = keptFlips(parseLedgerLine("[state:Odric:character] location=the harbour | injuries=bleeding left arm"), stored, { from: 0, to: 1 }, deps);
    const after = applyLedgerSignals(stored, kept ?? [], new Set(), { boundary: 2, messageId: 2 });
    const live = (field: string) => after.filter((entry) => ledgerKey(entry.entity, entry.field) === ledgerKey("Odric", field)).at(-1)?.value;
    expect([live("location"), live("injuries")]).toEqual(["the old mill", "bleeding left arm"]);
    expect(journal).toHaveBeenCalledTimes(1);
    expect(journal.mock.calls[0][0]).toBe("1 ledger change(s) held: no message in the scene shows the new value");
    keptFlips(parseLedgerLine("[state:Odric:character] location=the tavern"), stored, { from: 0, to: 1 }, deps);
    expect(journal).toHaveBeenCalledTimes(1);
    expect(keptFlips(parseLedgerLine("[state:Odric:character] location=the harbour"), stored, { from: 0, to: 1 }, { ...deps, getMemory: () => ({ settings: {} }) })).toBeNull();
  });
});

const is = (key: string, v: PrimitiveValue = true) => ({ q: key, op: "==", v });
const story = parseStoryOrThrow({
  title: "Removal lab", description: "",
  roster: [
    { id: "odric", name: "Odric", mood: { baseline: "calm" },
      relationships: [{ toward: "player", axes: ["trust"], range: [-3, 3] }] },
    { id: "velka", name: "Velka" },
  ],
  qualities: [{ key: "caravan_burned", type: "bool", source: "extractor", rubric: "Did the caravan burn?" }, { key: "met", type: "bool", source: "extractor", rubric: "Met?" }],
  quests: [{ id: "escort", title: "Escort the caravan", visible_when: is("met"), failed_when: is("caravan_burned"), done_when: is("met", false) }],
  checkpoints: [{ id: "start", name: "Start", type: "anchor", start: true, objective: "Begin." }],
  transitions: [],
});
const trust = Object.keys(story.qualityByKey).find((key) => key.startsWith("rel_odric_player"));

describe("v3.0 61 E2c/E2d: a step down, a mood change or a failed quest needs a quote of two words or more", () => {
  const values: Record<string, PrimitiveValue> = { ...(trust ? { [trust]: 2 } : {}), mood_odric: "calm", met: true, caravan_burned: false };
  const reading = (q: string, v: PrimitiveValue, evidence: string) => ({ delta: { q, v, source: "extractor" as const }, evidence });

  it("the story compiles the axes the guard reads", () => {
    expect(trust).toBeDefined();
    expect(story.qualityByKey[trust as string]?.step_rule).toBeTruthy();
    expect(story.qualityByKey.mood_odric).toBeDefined();
  });

  it("classifies removals: a lower relationship step, a mood change, a value that fails an open quest; raises and first moods are not", () => {
    expect(isRemoval(story, values, trust as string, 1)).toBe(true);
    expect(isRemoval(story, values, trust as string, 3)).toBe(false);
    expect(isRemoval(story, values, "mood_odric", "angry")).toBe(true);
    expect(isRemoval(story, { ...values, mood_odric: "" }, "mood_odric", "angry")).toBe(false);
    expect(isRemoval(story, values, "caravan_burned", true)).toBe(true);
    expect(isRemoval(story, { ...values, met: false }, "caravan_burned", true)).toBe(false);
    expect(isRemoval(story, values, "met", true)).toBe(false);
  });

  it("holds a removal on a one-word quote, keeps it on two words, never touches an addition", () => {
    expect(strongQuote("traitor")).toBe(false);
    expect(strongQuote("you lied")).toBe(true);
    const readings = [reading(trust as string, 1, "traitor"), reading("mood_odric", "angry", "slams the door"), reading("caravan_burned", true, "smoke"), reading(trust as string, 3, "thanks")];
    const { accepted, held } = heldRemovals(story, values, readings);
    expect(accepted.map((entry) => entry.evidence)).toEqual(["slams the door", "thanks"]);
    expect(held.map((entry) => [entry.key, entry.value, entry.reason])).toEqual([[trust, "1", STEP_DOWN_HELD], ["caravan_burned", "true", STEP_DOWN_HELD]]);
    const journal = jest.fn();
    expect(keptRemovals(false, story, values, readings, journal)).toBeNull();
    expect(keptRemovals(true, story, values, readings, journal)?.map((entry) => entry.evidence)).toEqual(["slams the door", "thanks"]);
    expect(journal).toHaveBeenCalledTimes(1);
  });
});
