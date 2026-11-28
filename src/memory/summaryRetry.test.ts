import { buildShortTermSummaryPrompt } from "./contract";
import { keepLine, shorterLine, shorterWords, withRetryLine, SHORTER_MIN_WORDS } from "./summaryRetry";
import { askReply } from "@extraction/modelRoute";

const words = (count: number) => Array.from({ length: count }, (_, index) => `w${index}`).join(" ");

describe("v3.0 64 D1 + D3: one retry line, sized from the cut draft or the requested budget (65 A3, A4)", () => {
  test("a readable draft sizes the target: about 0.65 of its words", () => {
    expect(shorterWords({ budgetTokens: 1024, draft: words(300) })).toBe(195);
  });

  test("an unreadable or short draft falls back to the requested budget (0.75 words a token), and a limit caps the base", () => {
    expect(shorterWords({ budgetTokens: 400, draft: words(10) })).toBe(Math.round(300 * 0.65));
    expect(shorterWords({ budgetTokens: 400, draft: null })).toBe(195);
    expect(shorterWords({ budgetTokens: 3072, draft: words(900), limitWords: 450 })).toBe(Math.round(450 * 0.65));
    expect(shorterWords({ budgetTokens: 10 })).toBe(SHORTER_MIN_WORDS);
  });

  test("the keep line is D3's line byte for byte, in D3's slot; a keep retry without a previous summary adds nothing", () => {
    const keep = buildShortTermSummaryPrompt("Max met Mira.", "NEW", { kind: "keep", names: ["Max", "Mira"] });
    expect(keepLine(["Max", "Mira"])).toBe("The last draft dropped names only the existing summary holds. Keep each of them: Max, Mira.");
    expect(keep.split("\n").indexOf(keepLine(["Max", "Mira"]))).toBe(keep.split("\n").indexOf("EXISTING SUMMARY:") - 2);
    expect(buildShortTermSummaryPrompt(null, "NEW", { kind: "keep", names: ["Max"] })).toBe(buildShortTermSummaryPrompt(null, "NEW"));
  });

  test("the shorter line rides the same slot, with or without a previous summary; no retry leaves the prompt as it was", () => {
    const line = shorterLine(120);
    expect(buildShortTermSummaryPrompt("Max met Mira.", "NEW", { kind: "shorter", words: 120 }).split("\n")).toContain(line);
    expect(buildShortTermSummaryPrompt(null, "NEW", { kind: "shorter", words: 120 }).replace(`${line}\n`, "")).toBe(buildShortTermSummaryPrompt(null, "NEW"));
    expect(withRetryLine("P", null)).toBe("P");
    expect(withRetryLine("P", { kind: "shorter", words: 50 })).toBe(`P\n\n${shorterLine(50)}`);
  });
});

describe("v3.0 64 D1 (65 A4): a refused incomplete reply keeps its cut text as metadata, the text itself stays blank", () => {
  const ask = { role: "synthesis", pass: "canon", maxTokens: 10, refuseIncomplete: true } as const;
  const model = (text: string, finish: "length" | "stop") => async () => ({ text, finish });

  test("cut at the length limit: text blank, cut kept", async () => {
    expect(await askReply(model("They held the walls until", "length"), "p", ask)).toMatchObject({ text: "", cut: "They held the walls until" });
  });

  test("a degenerate loop is blanked with no cut; without refuseIncomplete nothing changes", async () => {
    const loop = Array.from({ length: 40 }, () => "the walls the walls").join(" ");
    expect((await askReply(model(loop, "length"), "p", ask)).cut).toBeUndefined();
    expect(await askReply(model("x", "length"), "p", { ...ask, refuseIncomplete: false })).toEqual({ text: "x", finish: "length" });
  });
});
