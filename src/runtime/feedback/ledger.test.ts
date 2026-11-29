import { appendFeedbackRow, appendFlagCase, FEEDBACK_CASE_LIMIT, FEEDBACK_ROW_LIMIT, FEEDBACK_SETTINGS_LIMIT, feedbackSummary, sanitizeFeedback, type FeedbackRow, type FlagCase } from "./ledger";
import { editShare } from "./editShare";
import { settingsHashOf, switchesOff } from "./recorder";

const row = (patch: Partial<FeedbackRow> = {}): FeedbackRow => ({
  kind: "reply", at: "2026-11-29T00:00:00.000Z", turnId: "chat-a:1:0.x", messageId: 2, boundary: 1, checkpoint: "cp-one", route: "textgenerationwebui/Model X", settings: "h1", ...patch,
});

const flagCase = (id: string): FlagCase => ({
  id, by: "player", at: "2026-11-29T00:00:00.000Z", note: "", turnId: null, chatId: "chat-a", storyId: "story-a", checkpoint: null, boundary: 0, messageId: 3,
  settings: "h1", off: [], trace: null, storyBlocks: [],
});

describe("feedback ledger", () => {
  it("keeps the newest rows and one off-list per settings hash", () => {
    let ledger = appendFeedbackRow(undefined, row(), ["memory.promises"]);
    for (let index = 0; index < FEEDBACK_ROW_LIMIT + 5; index += 1) ledger = appendFeedbackRow(ledger, row({ messageId: index, settings: `h${index % (FEEDBACK_SETTINGS_LIMIT + 3)}` }), [`x${index}`]);
    expect(ledger.rows).toHaveLength(FEEDBACK_ROW_LIMIT);
    expect(ledger.rows.at(-1)?.messageId).toBe(FEEDBACK_ROW_LIMIT + 4);
    expect(Object.keys(ledger.settings)).toHaveLength(FEEDBACK_SETTINGS_LIMIT);
  });

  it("caps cases and sanitizes stored data", () => {
    let ledger = appendFlagCase(undefined, flagCase("c0"));
    for (let index = 1; index <= FEEDBACK_CASE_LIMIT + 2; index += 1) ledger = appendFlagCase(ledger, flagCase(`c${index}`));
    expect(ledger.cases).toHaveLength(FEEDBACK_CASE_LIMIT);
    const clean = sanitizeFeedback({ rows: [row(), { kind: "bogus" }, row({ turnId: null })], settings: { h1: ["a"], bad: [1] }, cases: [flagCase("ok"), { id: 3 }] });
    expect(clean?.rows).toHaveLength(2);
    expect(clean?.settings).toEqual({ h1: ["a"] });
    expect(clean?.cases.map((entry) => entry.id)).toEqual(["ok"]);
    expect(sanitizeFeedback(null)).toBeUndefined();
  });

  it("names each row in a journal line", () => {
    expect(feedbackSummary(row({ kind: "edit", editor: "player", line: "reply", share: 0.25 }))).toBe("player edited a reply (25% changed)");
    expect(feedbackSummary(row({ kind: "swipe", generated: true }))).toBe("swiped for a new reply");
    expect(feedbackSummary(row({ kind: "kept", swipe: 1, swipes: 3 }))).toBe("kept swipe 2 of 3");
    expect(feedbackSummary(row({ kind: "delete", count: 2 }))).toBe("deleted 2 message(s)");
    expect(feedbackSummary(row({ kind: "empty-send" }))).toBe("sent an empty line");
  });
});

describe("edit share", () => {
  it("measures changed words as a share of the longer text", () => {
    expect(editShare(null, "anything")).toBeNull();
    expect(editShare("one two three four", "one two three four")).toBe(0);
    expect(editShare("one two three four", "one two TREE four")).toBe(0.25);
    expect(editShare("one two", "")).toBe(1);
    expect(editShare("", "")).toBe(0);
  });
});

describe("switches off", () => {
  it("lists false leaves outside help, and hashes the list", () => {
    const off = switchesOff({ memory: { promises: false, witness: true }, judge: { uses: { lore: false } }, help: { onboardingSeen: false }, depth: 4 });
    expect(off).toEqual(["judge.uses.lore", "memory.promises"]);
    expect(settingsHashOf(off)).toBe(settingsHashOf(["judge.uses.lore", "memory.promises"]));
    expect(settingsHashOf(off)).not.toBe(settingsHashOf([]));
  });
});
