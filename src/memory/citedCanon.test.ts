import { canonInputHash } from "./canon";
import { citationNumbers, withoutCitations } from "./citations";
import { canonPickHash, canonRowHash, canonStatementCount, liveRowCheck, pruneCanon, renderCanon, renderHistory, reverseCitedCanon, rowCheck, visibleStatements, type CitedCanon, type StoredCanon } from "./citedCanon";
import { buildCitedCanonPrompt, parseCitedCanon } from "./citedCanonPrompt";
import type { DerivedRecord } from "./derived";
import type { ArcEntry, MemoryEntry } from "./types";

const ROWS = [{ id: "arc-1", text: "They held the wall." }, { id: "f-1", text: "Ana leads the guard." }, { id: "f-2", text: "Ben distrusts Ana." }];

const canonOf = (cited: CitedCanon, extra: Partial<StoredCanon> = {}): StoredCanon => ({ text: renderCanon(cited.statements), inputHash: "h", updatedAt: "t", cited, ...extra });

const CITED: CitedCanon = {
  statements: [
    { part: "happened", text: "They held the wall.", cites: ["arc-1"] },
    { part: "state", text: "Ben watches Ana.", cites: ["f-1", "f-2"] },
    { part: "fact", text: "Ana leads the guard.", cites: ["f-1"] },
  ],
  rows: { "arc-1": canonRowHash("They held the wall."), "f-1": canonRowHash("Ana leads the guard."), "f-2": canonRowHash("Ben distrusts Ana.") },
  basis: "",
};

describe("v3.0 61 E1: statement count scales with sealed chapters under a cap", () => {
  it("8, plus 2 per sealed chapter, at most 16", () => {
    expect([0, 1, 3, 4, 9].map(canonStatementCount)).toEqual([8, 10, 14, 16, 16]);
  });
});

describe("v3.0 61 E1: citations", () => {
  it("reads r numbers and strips them, the K2s shape", () => {
    expect(citationNumbers("Ana paid [r1, r3]. Then [R2].")).toEqual([1, 3, 2]);
    expect(withoutCitations("Ana paid the toll [r1, r3].")).toBe("Ana paid the toll.");
  });
});

describe("v3.0 61 E1: the parser keeps only labelled statements citing supplied rows", () => {
  it("drops a statement citing nothing, a row not supplied, a repeat, an unlabelled cited line and anything past the count", () => {
    const reply = [
      "Here is the canon:",
      "happened | They held the wall. [r1]",
      "- state: Ben watches Ana. [r2, r3]",
      "fact | Ana leads the guard.",
      "fact | A dragon sleeps below. [r9]",
      "fact | A dragon sleeps below. [r2, r9]",
      "happened | They held the wall. [r1]",
      "Ben distrusts Ana. [r3]",
      "**facts** | Ana leads the guard. [r2]",
      "fact | Ben counts the coins. [r3]",
    ].join("\n");
    const parsed = parseCitedCanon(reply, ROWS, 3);
    expect(parsed.statements).toEqual([
      { part: "happened", text: "They held the wall.", cites: ["arc-1"] },
      { part: "state", text: "Ben watches Ana.", cites: ["f-1", "f-2"] },
      { part: "fact", text: "Ana leads the guard.", cites: ["f-1"] },
    ]);
    expect(parsed.written).toBe(9);
    expect(parsed.dropped).toEqual({ unlabelled: 1, uncited: 1, unknown: 2, repeated: 1, over: 1 });
  });

  it("a prose reply with no statement lines parses to nothing", () => {
    expect(parseCitedCanon("WHAT HAS HAPPENED:\nThey held the wall.", ROWS, 8).statements).toEqual([]);
  });
});

describe("v3.0 61 E1 (65 B1): each statement carries its part; the player history renders happened only", () => {
  it("renders the three labelled parts in order and the history without labels", () => {
    expect(renderCanon(CITED.statements)).toBe("WHAT HAS HAPPENED:\nThey held the wall.\nCURRENT STATE:\nBen watches Ana.\nESTABLISHED FACTS:\nAna leads the guard.");
    expect(renderHistory(CITED.statements)).toBe("They held the wall.");
    expect(renderCanon([CITED.statements[2]])).toBe("ESTABLISHED FACTS:\nAna leads the guard.");
  });
});

describe("v3.0 61 E1: a reader keeps a statement only when every cited row passes, unchanged", () => {
  it("a statement goes when one cited row is missing or its text changed", () => {
    const shown = visibleStatements(CITED, rowCheck([ROWS[0], { id: "f-1", text: "Ana leads the guard." }]));
    expect(shown.map((statement) => statement.text)).toEqual(["They held the wall.", "Ana leads the guard."]);
    expect(visibleStatements(CITED, rowCheck([{ id: "arc-1", text: "They lost the wall." }, ...ROWS.slice(1)])).map((statement) => statement.text)).toEqual(["Ben watches Ana.", "Ana leads the guard."]);
  });

  it("liveRowCheck: a superseded or quarantined fact and an unresolved arc fail; a folded fact passes", () => {
    const entry = (id: string, text: string, extra: Partial<MemoryEntry> = {}) => ({ id, text, tier: "facts", ...extra }) as MemoryEntry;
    const arcs = [{ id: "arc-1", status: "resolved", summary: "They held the wall." }] as ArcEntry[];
    const check = liveRowCheck([entry("f-1", "Ana leads the guard.", { foldedInto: "ch1" }), entry("f-2", "Ben distrusts Ana.", { supersededBy: "f-3" })], arcs, (text) => text);
    expect(visibleStatements(CITED, check).map((statement) => statement.text)).toEqual(["They held the wall.", "Ana leads the guard."]);
    const quarantined = liveRowCheck([entry("f-1", "Ana leads the guard.", { provenance: { validity: "conflicted" } as MemoryEntry["provenance"] })], [{ ...arcs[0], status: "open" }], (text) => text);
    expect(visibleStatements(CITED, quarantined)).toEqual([]);
  });
});

describe("v3.0 61 E1: rollback drops statements citing removed rows, with no recompute", () => {
  it("pruneCanon drops exactly the statements citing a removed row and their row hashes", () => {
    const pruned = pruneCanon(canonOf(CITED), new Set(["f-2"]));
    expect(pruned?.cited?.statements.map((statement) => statement.text)).toEqual(["They held the wall.", "Ana leads the guard."]);
    expect(Object.keys(pruned?.cited?.rows ?? {})).toEqual(["arc-1", "f-1"]);
    expect(pruned?.text).toBe("WHAT HAS HAPPENED:\nThey held the wall.\nESTABLISHED FACTS:\nAna leads the guard.");
    expect(pruneCanon(canonOf(CITED), new Set(["arc-1", "f-1"]))).toBeNull();
    const untouched = canonOf(CITED);
    expect(pruneCanon(untouched, new Set(["other"]))).toBe(untouched);
  });

  it("a canon record built at or after the point restores the pick it replaced (I3); an orphaned older one only prunes", () => {
    const previous = canonOf({ ...CITED, statements: CITED.statements.slice(0, 1) }, { inputHash: "prev" });
    const current = canonOf(CITED, { inputHash: "now" });
    const record = (messageId: number, previousCanon?: StoredCanon | null): DerivedRecord => ({ id: `d${messageId}`, kind: "canon", boundary: messageId, messageId, inputs: [], ...(previousCanon !== undefined ? { previousCanon } : {}) });
    expect(reverseCitedCanon(current, [record(20, previous)], new Set(), 15)).toBe(previous);
    expect(reverseCitedCanon(current, [record(12, previous), record(20, current)], new Set(["f-2"]), 10)).toBe(previous);
    expect(reverseCitedCanon(current, [record(5, previous)], new Set(["f-2"]), 10)?.cited?.statements).toHaveLength(2);
    expect(reverseCitedCanon(current, [record(20, null)], new Set(), 15)).toBeNull();
    expect(reverseCitedCanon(current, [record(20)], new Set(), 15)).toBeNull();
    expect(reverseCitedCanon(current, [], new Set(), 15)).toBe(current);
  });
});

describe("v3.0 64 D2: the previous pick is the start; its identity joins the input hash (65 I3)", () => {
  it("the prompt lists the previous statements renumbered to this pass's notes and states the four rules", () => {
    const rows = [ROWS[2], ROWS[0], ROWS[1]];
    const prompt = buildCitedCanonPrompt({ storyTitle: "Wall", checkpoint: { id: "cp", name: "Dawn", objective: "Hold" }, rows, previous: CITED.statements, count: 10 });
    expect(prompt).toContain("at most 10 short statements");
    expect(prompt).toContain("NOTES:\n[r1] Ben distrusts Ana.\n[r2] They held the wall.\n[r3] Ana leads the guard.");
    expect(prompt).toContain("PREVIOUS CANON:\nhappened | They held the wall. [r2]\nstate | Ben watches Ana. [r3, r1]\nfact | Ana leads the guard. [r3]");
    expect(prompt).toContain("so a corrected fact stays corrected");
    expect(prompt).toContain("One thing gets one statement, ending on how it stands now.");
    expect(prompt).toContain("State a lasting condition as of the newest note about it.");
    expect(prompt).toContain("A lasting change between characters counts; the mood of one scene does not.");
    expect(prompt).toContain("CURRENT CHECKPOINT: Dawn — Hold");
  });

  it("a previous statement citing a row this pass does not supply is not offered", () => {
    const prompt = buildCitedCanonPrompt({ storyTitle: "Wall", checkpoint: null, rows: [ROWS[0]], previous: CITED.statements, count: 8 });
    expect(prompt).toContain("PREVIOUS CANON:\nhappened | They held the wall. [r1]\n\nOutput:");
    expect(buildCitedCanonPrompt({ storyTitle: "Wall", checkpoint: null, rows: [], previous: [], count: 8 })).toContain("NOTES:\n(none)\n\nPREVIOUS CANON:\n(none)");
  });

  it("the pick hash follows content; the basis changes the input hash; no basis keeps the prose hash", () => {
    const canon = canonOf(CITED);
    expect(canonPickHash(canon)).toBe(canonPickHash(canonOf({ ...CITED })));
    expect(canonPickHash(canon)).not.toBe(canonPickHash(canonOf({ ...CITED, statements: CITED.statements.slice(1) })));
    expect(canonPickHash({ text: "prose", inputHash: "h", updatedAt: "t" })).toBe("");
    expect(canonInputHash(["a"], ["f"], null, "x")).not.toBe(canonInputHash(["a"], ["f"], null, "y"));
    expect(canonInputHash(["a"], ["f"], null, "")).not.toBe(canonInputHash(["a"], ["f"], null));
  });
});
