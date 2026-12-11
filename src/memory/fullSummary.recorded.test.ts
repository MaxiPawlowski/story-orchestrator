import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { fullSummary } from "./compactionGate";
import { guardSummary } from "./summaryGuard";

const count = (text: string) => Math.ceil(text.length / 4);
const dir = process.env.SO_SUMMARY_CHAIN ?? "";

describe("plan 85 A2: a previous summary past the asked 3-5 sentences is full", () => {
  it("counts sentences over five, or a summary near the block room", () => {
    const five = "One went. Two went. Three went. Four went. Five went.";
    expect(fullSummary(five, Number.POSITIVE_INFINITY, count)).toBe(false);
    expect(fullSummary(`${five} Six went.`, Number.POSITIVE_INFINITY, count)).toBe(true);
    expect(fullSummary(five, Math.floor(count(five) / 0.75), count)).toBe(true);
    expect(fullSummary(null, 10, count)).toBe(false);
  });
});

interface Step { chat: number; endBefore: number; endAfter: number; text: string }

const chain = (): Step[] => readdirSync(dir).filter((file) => file.endsWith("_st-eval.json"))
  .map((file) => JSON.parse(readFileSync(join(dir, file), "utf-8"))?.value as Step | undefined)
  .filter((step): step is Step => typeof step?.text === "string" && typeof step.endAfter === "number")
  .sort((left, right) => left.chat - right.chat);

(dir ? describe : describe.skip)("plan 85 A2 offline: the recorded 180-row chain (private lane evidence, numbers only)", () => {
  it("every refused step started from a full previous; each accepted rewrite is kept by the full rule", () => {
    const steps = chain();
    const refusedFrom = steps.filter((step) => step.endAfter === step.endBefore).map((step) => step.text);
    const rewrites = steps.flatMap((step, at) => {
      const before = steps.slice(0, at).reverse().find((other) => other.endAfter === step.endBefore);
      return step.endAfter !== step.endBefore && before ? [{ previous: before.text, summary: step.text }] : [];
    });
    const verdicts = rewrites.map(({ previous, summary }) => ({
      full: fullSummary(previous, 298, count),
      strict: guardSummary({ summary, previous, window: "x", vocabulary: [], covered: () => false }).ok,
      kept: guardSummary({ summary, previous, window: "x", vocabulary: [], covered: () => false, aged: fullSummary(previous, 298, count) }).ok,
    }));
    process.stdout.write(`${JSON.stringify({ steps: steps.length, refusedFromFull: refusedFrom.map((text) => fullSummary(text, 298, count)), verdicts })}\n`);
    expect(refusedFrom.length).toBeGreaterThan(0);
    expect(refusedFrom.every((text) => fullSummary(text, 298, count))).toBe(true);
    expect(verdicts.every((verdict) => verdict.kept)).toBe(true);
  });
});
