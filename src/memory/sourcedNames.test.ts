import { buildNameIndex, heldUnsourced, promoteNamed, highImportanceFacts, namesIn, provenance, selectCanonFacts, stampUnsourced, unsourcedNames, type MemoryEntry, type NameSourceRow } from "@memory/index";

const LORE = [
  "Millford is a quarry village behind a stone wall, run by Mayor Tull Harrow, who denies the trouble.",
  "The Grey Wardens guard the north road. Arin, a scout of the Brightleaf clan, knows the hills.",
];

const ROWS: NameSourceRow[] = [
  { text: "We set out for Millford as the Lantern Band.", user: true },
  { text: "Arin points at a scrap of cloth. \"It says Kaelor,\" she says. \"Elder Vosk will know.\"", user: false },
  { text: "Who is Elder Vosk? And Kaelor?", user: true },
];

const index = () => buildNameIndex(LORE, ROWS);

const entry = (text: string, extra: Partial<MemoryEntry> = {}): MemoryEntry => ({
  id: text.slice(0, 12), tier: "facts", text, type: "fact", importance: 3, expiration: "permanent", entities: [], confidence: 1, activationTriggers: [],
  evidence: "", createdAt: 1, recallCount: 0, provenance: provenance({ source: "extractor", messageId: 1, boundary: 1, pass: "shared-read" }), ...extra,
});

describe("plan 85 D-3: names a reply made up stay out of synthesis inputs", () => {
  it("finds proper names, joins 'of the', drops possessives and lone sentence-initial words", () => {
    expect(namesIn("Elder Vosk's hall stands by the Eye of the Storm. Rain falls; the Lantern Band waits.").sort()).toEqual(["Elder Vosk", "Eye of the Storm", "Lantern Band"]);
    expect(namesIn("The Vein hums beneath the mine.")).toEqual(["Vein"]);
    expect(namesIn("Screechers come at night.")).toEqual([]);
  });

  it("a name the lore, the cast or the player knows is sourced; one a reply introduced is not", () => {
    const found = unsourcedNames(entry("Elder Vosk leads Millford, not Mayor Tull Harrow; Arin, of the Brightleaf clan, agrees.", { entities: ["Elder Vosk", "Grey Wardens"] }), index());
    expect(found).toEqual(["Elder Vosk"]);
    expect(unsourcedNames(entry("The Lantern Band reached Millford."), index())).toEqual([]);
  });

  it("the player repeating a reply's name is not a source; the player's own first use is", () => {
    expect(unsourcedNames(entry("A parchment in the pouch names Kaelor."), index())).toEqual(["Kaelor"]);
    expect(unsourcedNames(entry("The party calls itself the Lantern Band."), index())).toEqual([]);
  });

  it("word-by-word matching never covers an 'of the' name the lore does not hold whole", () => {
    expect(unsourcedNames(entry("Raiders serve the Wardens of the Grey."), index())).toEqual(["Wardens of the Grey"]);
    expect(unsourcedNames(entry("Mayor Harrow keeps the gate shut."), index())).toEqual([]);
  });

  it("stamped rows are left out of canon and arc facts until the author settles them", () => {
    const [made, sourced] = stampUnsourced([entry("Elder Vosk rules Millford."), entry("Mayor Tull Harrow rules Millford.")], index());
    expect(made.unsourced).toEqual(["Elder Vosk"]);
    expect(sourced.unsourced).toBeUndefined();
    expect(highImportanceFacts([made, sourced], 10).map((row) => row.text)).toEqual(["Mayor Tull Harrow rules Millford."]);
    expect(selectCanonFacts([made, sourced], 10, { boundary: 2, turnText: "", turnEntities: [] }).map((row) => row.text)).toEqual(["Mayor Tull Harrow rules Millford."]);
    const locked = { ...made, locked: true };
    expect(heldUnsourced(locked)).toBe(false);
    expect(highImportanceFacts([locked], 10)).toHaveLength(1);
  });

  it("control: a row with nothing unknown is returned as the same object", () => {
    const row = entry("Arin scouts the north road.");
    expect(stampUnsourced([row], index())[0]).toBe(row);
  });
});

describe("v3.0 95 (b): only a player line that takes the name up promotes it", () => {
  const pending = () => entry("Veldor the smith forged the blade.", { messageId: 1, unsourced: ["Veldor"] });
  const after = (text: string) => promoteNamed([pending()], [{ messageId: 2, text }], 3)[0];

  it.each([
    "Veldor does not exist.",
    "There is no Veldor.",
    "Veldor isn't real.",
    "Veldor? Never heard of him.",
    "Who is Veldor?",
    "Who is Veldor, the smith?",
    "*I frown.* It's not Veldor, it's Varn.",
    "No, Veldor never forged anything.",
  ])("%s does not promote", (text) => {
    expect(after(text).promotedAt).toBeUndefined();
    expect(heldUnsourced(after(text))).toBe(true);
  });

  it.each([
    "I go find Veldor.",
    "Let's ask Veldor about the blade. He should know.",
    "It's not the blacksmith we want, it's Veldor.",
  ])("%s promotes", (text) => {
    expect(after(text).promotedAt).toEqual([{ name: "Veldor", messageId: 2, boundary: 3 }]);
  });
});
