import { addCoverage, BACKLOG_COVERAGE_LIMIT, coverageKey, coveredCount, sanitizeCoverage } from "./backlogCoverage";
import { preflightMessage } from "./preflight";

const message = (messageId: number, text: string, swipeId?: number) => ({ index: messageId, messageId, speaker: "Mira", text, isUser: false, ...(swipeId === undefined ? {} : { swipeId }) });

describe("backlog coverage (v3.0 47 D3)", () => {
  it("a swipe or an edit is a different key; the same message is the same key", () => {
    expect(coverageKey(message(3, "hello"))).toBe(coverageKey(message(3, "hello", 0)));
    expect(coverageKey(message(3, "hello", 1))).not.toBe(coverageKey(message(3, "hello")));
    expect(coverageKey(message(3, "hello!"))).not.toBe(coverageKey(message(3, "hello")));
    expect(coverageKey(message(4, "hello"))).not.toBe(coverageKey(message(3, "hello")));
  });

  it("counts covered messages and adds new ones once, newest kept under the cap", () => {
    const read = [message(0, "a"), message(1, "b")];
    const covered = addCoverage(undefined, read);
    expect(addCoverage(covered, read)).toEqual(covered);
    expect(coveredCount([...read, message(2, "c")], covered)).toBe(2);
    expect(coveredCount(read, undefined)).toBe(0);
    const many = Array.from({ length: BACKLOG_COVERAGE_LIMIT + 10 }, (_, index) => message(index, "x"));
    const capped = addCoverage(covered, many);
    expect(capped).toHaveLength(BACKLOG_COVERAGE_LIMIT);
    expect(capped.at(-1)).toBe(coverageKey(many.at(-1)!));
  });

  it("keeps only strings from a stored list", () => {
    expect(sanitizeCoverage(["1:0:x", 4, null])).toEqual(["1:0:x"]);
    expect(sanitizeCoverage("x")).toBeUndefined();
  });

  it("the preflight names covered messages, and says nothing when none are", () => {
    expect(preflightMessage({ requests: 4, tokens: 900, covered: { count: 11, of: 12 } }, "p"))
      .toBe("4 requests, about 900 tokens to p. 11 of 12 messages are already covered by an earlier memorize pass. Send them?");
    expect(preflightMessage({ requests: 4, tokens: 900, covered: { count: 0, of: 12 } }, "p")).toBe("4 requests, about 900 tokens to p. Send them?");
  });
});
