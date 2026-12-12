import type { SourceSpan } from "../audience";
import type { ChapterRecord, MemoryEntry } from "../types";
import { promiseReminderLines, promiseSummaryTexts, unrepresentedPromises } from "./impl";
import type { PromiseRow, PromisesState } from "./types";

const QUOTE = "I promise I'll bring your brother home from the mines.";
const CURLY = "I promise I’ll bring your brother home from the mines.";

const span = (messageId: number, text: string, isUser = true): SourceSpan => ({
  chatId: "chat-1", messageId, revision: { swipeId: null, hash: "h" }, speaker: isUser ? "Rin" : "Mara", isUser, span: [0, text.length], inputRange: { from: 0, to: 9 },
});

const row = (patch: Partial<PromiseRow> = {}): PromiseRow => ({
  id: "p1", promisee: "mara", quote: QUOTE, source: span(4, QUOTE), madeAt: { boundary: 2 }, events: [], ...patch,
});

const state = (...rows: PromiseRow[]): PromisesState => ({ rows });

const chat = (...entries: Array<[number, string, string]>) => entries.map(([index, speaker, text]) => ({ index, speaker, isUser: speaker === "Rin", text }));
const quiet = chat([4, "Rin", QUOTE], ...Array.from({ length: 12 }, (_, at): [number, string, string] => [5 + at, at % 2 ? "Rin" : "Mara", "We walk on."]));

const remind = (current: PromisesState, visibleFrom: number | null, texts: string[], rows = quiet, rosterId = "mara") =>
  promiseReminderLines(current, {
    rosterId, promiseeNames: rosterId === "mara" ? ["Mara"] : ["Kael"], playerName: "Rin", chat: rows,
    unrepresented: unrepresentedPromises(current, { visibleFrom, texts }), visibleFrom,
  });

const LINE = `Rin promised you: "${QUOTE}". You may bring it up if it fits.`;

describe("v3.0 61 E4: an open promise the summary dropped is re-attached to the promisee's reminder", () => {
  it("tests the summary's output: a paraphrase drops the quote, so the row is re-attached", () => {
    const texts = ["Rin agreed to help Mara with her family."];
    expect([...unrepresentedPromises(state(row()), { visibleFrom: 10, texts })]).toEqual(["p1"]);
    expect(remind(state(row()), 10, texts)).toEqual([LINE]);
  });

  it("is silent while the source message is still in the prompt or nothing was compacted", () => {
    expect(unrepresentedPromises(state(row()), { visibleFrom: 4, texts: [] }).size).toBe(0);
    expect(unrepresentedPromises(state(row()), { visibleFrom: null, texts: [] }).size).toBe(0);
    expect(remind(state(row()), 4, [])).toEqual([]);
  });

  it("folds curly and straight quotes and case when looking for the quote in the summary", () => {
    expect(unrepresentedPromises(state(row()), { visibleFrom: 10, texts: [`Earlier, Rin told Mara: "${CURLY.toLowerCase()}"`] }).size).toBe(0);
    expect(unrepresentedPromises(state(row({ quote: CURLY })), { visibleFrom: 10, texts: [`Rin said ${QUOTE}`] }).size).toBe(0);
    expect(remind(state(row()), 10, [`Rin: ${CURLY}`])).toEqual([]);
  });

  it("needs the deadline too when its message left the prompt", () => {
    const deadline = { text: "before the new moon", source: span(4, QUOTE) };
    const withDeadline = state(row({ deadline }));
    expect(unrepresentedPromises(withDeadline, { visibleFrom: 10, texts: [QUOTE] }).size).toBe(1);
    expect(unrepresentedPromises(withDeadline, { visibleFrom: 10, texts: [`${QUOTE} He said: before the New Moon.`] }).size).toBe(0);
    expect(unrepresentedPromises(state(row({ deadline: { text: "before the new moon", source: span(12, "x", false) } })), { visibleFrom: 10, texts: [QUOTE] }).size).toBe(0);
  });

  it("closed promises are never re-attached; conditional ones are", () => {
    const kept = row({ events: [{ eventId: "e", kind: "kept", quote: "done", source: span(8, "done"), at: { boundary: 3 } }] });
    expect(unrepresentedPromises(state(kept), { visibleFrom: 10, texts: [] }).size).toBe(0);
    expect(remind(state(row({ conditional: true })), 10, [])).toEqual([LINE]);
    expect(remind(state(row({ conditional: true })), null, [])).toEqual([]);
  });

  it("reaches the promisee only", () => {
    expect(remind(state(row()), 10, [], quiet, "kael")).toEqual([]);
  });

  it("cools after the promisee raises it in the visible prompt, not on a mention that left it", () => {
    const mentioned = chat([4, "Rin", QUOTE], [11, "Mara", "You promised me my brother."], [12, "Rin", "I know."]);
    expect(remind(state(row()), 10, [], mentioned)).toEqual([]);
    expect(remind(state(row()), 12, [], mentioned)).toEqual([LINE]);
    const asked = chat([4, "Rin", QUOTE], [11, "Mara", "You promised me my brother."], [12, "Rin", "Do you remember what I promised?"]);
    expect(remind(state(row()), 10, [], asked)).toEqual([LINE]);
  });
});

describe("v3.0 61 E4: the summary output it reads", () => {
  const entry = (patch: Partial<MemoryEntry>): MemoryEntry => ({ id: "m", tier: "short_term", text: "short", ...patch } as MemoryEntry);
  it("reads the live short-term summary and the chapter records, never folded short-term rows or other tiers", () => {
    const record = { summary: "chapter summary", short: "short line", consequences: [{ text: "cons", sources: [] }], people: [{ rosterId: "mara", name: "Mara", text: "mara line" }],
      open: [{ arcId: "a", text: "open line", disposition: "carry" }] } as unknown as ChapterRecord;
    const texts = promiseSummaryTexts({
      entries: [entry({ text: "live" }), entry({ text: "folded", foldedInto: "c1" }), entry({ text: "fact", tier: "facts" })],
      chapters: [record], chronicle: { eras: [{ id: "e", recordIds: [], text: "era line", messageId: 3 } as never] },
    });
    expect(texts).toEqual(["live", "chapter summary", "short line", "cons", "mara line", "open line", "era line"]);
  });
});
