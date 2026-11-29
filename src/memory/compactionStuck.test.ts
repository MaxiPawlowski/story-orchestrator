import { acceptCompaction, agedWindow, CompactionAttempts, SHORT_TERM_AGED_MESSAGES } from "./compactionGate";
import { guardSummary, isRefusal } from "./summaryGuard";
import { SHORT_TERM_COMPACTION_MESSAGES } from "@constants/defaults";

const count = (text: string) => Math.ceil(text.length / 4);
const WINDOW = "Arin: The ferry leaves at dawn.\nMax: Then we sleep at the inn tonight and pay the ferryman in the morning.";
const PREVIOUS = "Max and Arin reached the river with Tobin, who rowed them past the Grey Quarry while Esk counted coins.";
const VOCAB = ["Max", "Arin"];

describe("v3.0 71 C42: a stuck short-term compaction backs off and ages out instead of growing its window forever", () => {
  it("after an exhausted refusal the same anchor waits one compaction step of new messages; another anchor and a shrunk chat do not wait", () => {
    const attempts = new CompactionAttempts();
    expect(attempts.waits("st-1:71", 84)).toBe(false);
    attempts.refused("k1", true, "st-1:71", 84);
    expect(attempts.waits("st-1:71", 84)).toBe(true);
    expect(attempts.waits("st-1:71", 84 + SHORT_TERM_COMPACTION_MESSAGES - 1)).toBe(true);
    expect(attempts.waits("st-1:71", 84 + SHORT_TERM_COMPACTION_MESSAGES)).toBe(false);
    expect(attempts.waits("st-2:90", 85)).toBe(false);
    expect(attempts.waits("st-1:71", 80)).toBe(false);
  });

  it("one transient refusal does not back off; a second refusal on the same anchor does", () => {
    const attempts = new CompactionAttempts();
    attempts.refused("k1", false, "st-1:71", 84);
    expect(attempts.waits("st-1:71", 85)).toBe(false);
    attempts.refused("k2", false, "st-1:71", 85);
    expect(attempts.waits("st-1:71", 86)).toBe(true);
    attempts.accepted("k2", "st-1:71");
    expect(attempts.waits("st-1:71", 86)).toBe(false);
  });

  it("a window is aged once it spans three compaction steps past the anchor", () => {
    expect(SHORT_TERM_AGED_MESSAGES).toBe(3 * SHORT_TERM_COMPACTION_MESSAGES);
    expect(agedWindow(71, 71 + SHORT_TERM_AGED_MESSAGES - 1)).toBe(false);
    expect(agedWindow(71, 71 + SHORT_TERM_AGED_MESSAGES)).toBe(true);
  });

  it("an aged window keeps a dropped-detail or collapsed summary with a quality note; a refusal is never kept", () => {
    const dropped = { summary: "Max and Arin slept at the inn and paid the ferryman at dawn.", previous: PREVIOUS, window: WINDOW, vocabulary: VOCAB, covered: () => false };
    expect(guardSummary(dropped)).toMatchObject({ ok: false, reason: "dropped-detail", dropped: 3 });
    expect(guardSummary({ ...dropped, aged: true })).toEqual({ ok: true, entities: ["Max", "Arin"], lossy: { reason: "dropped-detail", dropped: 3 } });
    const collapsed = { ...dropped, summary: "Max and Arin slept.", covered: () => true };
    expect(guardSummary(collapsed)).toMatchObject({ ok: false, reason: "collapsed" });
    expect(guardSummary({ ...collapsed, aged: true })).toEqual({ ok: true, entities: ["Max", "Arin"], lossy: { reason: "collapsed", dropped: 0 } });
    expect(guardSummary({ ...dropped, summary: "I'm sorry, but I can't summarize this content.", aged: true })).toMatchObject({ ok: false, reason: "refused" });
  });
});

describe("v3.0 71 C42 (C40 side note): a non-summary is never kept as the rolling summary", () => {
  it("a recall disclaimer is a refusal, on a first summary too", () => {
    expect(isRefusal("I do not recall.", WINDOW)).toBe(true);
    expect(isRefusal("I don't remember what happened.", WINDOW)).toBe(true);
    expect(guardSummary({ summary: "I do not recall.", previous: null, window: WINDOW, vocabulary: [], covered: () => false })).toMatchObject({ ok: false, reason: "refused" });
    expect(isRefusal("Max told Arin \"I do not recall\" and rowed on.", WINDOW)).toBe(false);
  });

  it("a summary under four words is too short, with or without the guard", () => {
    expect(acceptCompaction({ summary: "They left.", previous: null, window: WINDOW, budgetTokens: 64, count })).toEqual({ ok: false, reason: "too-short" });
    expect(acceptCompaction({ summary: "They wait for dawn.", previous: null, window: WINDOW, budgetTokens: 64, count })).toEqual({ ok: true });
  });
});
