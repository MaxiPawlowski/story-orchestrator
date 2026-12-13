import { parseStoryOrThrow } from "@engine/index";
import { buildNameIndex, heldUnsourced, provenance, type MemoryEntry } from "@memory/index";
import { establishedFacts } from "./continuity";
import { assembleChapterInput } from "@memory/chapterInput";
import { directorTruth, lineOrigin, narratorNames, stampTruth, truthWindow } from "./truthAuthority";
import { setTruthIndex } from "./truthCache";

const story = parseStoryOrThrow({
  id: "truth", title: "Truth", description: "A gate.", qualities: [{ key: "x", type: "bool", source: "extractor", rubric: "x?" }],
  checkpoints: [{ id: "a", name: "Gate", objective: "Reach the Old Gate", type: "anchor", start: true }], transitions: [],
  roster: [{ id: "voice", name: "Voice", view: "omniscient", aliases: ["The Voice"] }, { id: "arin", name: "Arin" }],
});

const ROWS = [
  { name: "Max", mes: "We go to the Old Gate.", is_user: true },
  { name: "Voice", mes: "Warden Pell bars the gate.", is_user: false },
  { name: "Arin", mes: "Pell owes me.", is_user: false },
];

const entry = (text: string, messageId: number, extra: Partial<MemoryEntry> = {}): MemoryEntry => ({
  id: text.slice(0, 10), tier: "facts", text, type: "fact", importance: 3, expiration: "permanent", entities: [], confidence: 1, activationTriggers: [],
  evidence: "", createdAt: 1, recallCount: 0, messageId, provenance: provenance({ source: "extractor", messageId, boundary: 1, pass: "shared-read" }), ...extra,
});

describe("v3.0 88 A1-A3: origin and provisional rows", () => {
  it("tells the player, the narrator (view omniscient, by name, id or alias) and members apart", () => {
    const narrators = narratorNames(story.roster);
    const window = truthWindow(ROWS, { from: 0, to: 2 });
    expect([0, 1, 2, 9].map((id) => lineOrigin(window.messages, id, narrators))).toEqual(["player", "narrator", "member", undefined]);
    expect(window.players).toEqual([{ messageId: 0, text: "We go to the Old Gate." }]);
    expect(narrators.has("the voice")).toBe(true);
  });

  it("stamps narrator and member rows naming an unknown name, never a player row", () => {
    const index = buildNameIndex(["Reach the Old Gate"], ROWS.map((row) => ({ text: row.mes, user: row.is_user })));
    const stamped = stampTruth([entry("Warden Pell guards the Old Gate.", 1), entry("Warden Pell is at the Old Gate.", 0)], truthWindow(ROWS, { from: 0, to: 2 }), story.roster, index);
    expect(stamped.map((row) => [row.provenance.origin, row.unsourced ?? null])).toEqual([["narrator", ["Warden Pell"]], ["player", null]]);
    expect(stampTruth([entry("Warden Pell guards it.", 1)], truthWindow(ROWS, { from: 0, to: 2 }), story.roster, null)[0].unsourced).toBeUndefined();
  });

  it("a provisional row stays out of the warden's facts and chapter input; an established one is back in", () => {
    const held = entry("Warden Pell guards the Old Gate.", 1, { unsourced: ["Warden Pell"] });
    expect(heldUnsourced(held)).toBe(true);
    expect(establishedFacts([held], []).map((fact) => fact.id)).toEqual([]);
    expect(establishedFacts([{ ...held, locked: true }], []).map((fact) => fact.id)).toEqual([held.id]);
    const sources = { range: { from: 0, to: 5 }, arcs: [], ledger: [], blackboardBefore: {}, blackboardAfter: {}, places: [], roster: [], previous: null };
    expect(assembleChapterInput({ ...sources, entries: [held] }).items).toEqual([]);
    expect(assembleChapterInput({ ...sources, entries: [{ ...held, promotedAt: [{ name: "Warden Pell", messageId: 3, boundary: 2 }] }] }).items).toHaveLength(1);
  });

  it("the director's truth knows authored names, the played graph, the canon and settled rows, not provisional ones", () => {
    const memory = { entries: [entry("Sergeant Doyle keeps the keys.", 1, { locked: true }), entry("Warden Pell bars the gate.", 1, { unsourced: ["Warden Pell"] })], settings: {} };
    expect(directorTruth(story, memory, "", "chat-a")).toBeNull();
    setTruthIndex("chat-a", "truth", buildNameIndex(["Reach the Old Gate"], []));
    const unknown = directorTruth(story, memory, "The party met Captain Ross.", "chat-a")!;
    expect(unknown(["Sergeant Doyle and Captain Ross wait at the Old Gate; Warden Pell watches."])).toEqual(["Warden Pell"]);
    expect(directorTruth(story, memory, "", "chat-b")).toBeNull();
    expect(directorTruth(story, memory, "", null)).toBeNull();
    expect(directorTruth(story, { ...memory, settings: { truthAuthority: false } }, "", "chat-a")).toBeNull();
  });
});
