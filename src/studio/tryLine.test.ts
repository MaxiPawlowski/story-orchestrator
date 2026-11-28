import { readFileSync } from "fs";
import { join } from "path";
import { parseStoryOrThrow } from "@engine/index";
import { tryLine } from "./tryLine";

const RAW = JSON.parse(readFileSync(join(process.cwd(), "test/fixtures/reactive-cues.story.json"), "utf8")) as { qualities: Array<Record<string, unknown>> };

const STORY = parseStoryOrThrow({
  ...RAW,
  qualities: RAW.qualities.map((quality) => (quality.key === "ledger_returned" ? { ...quality, commit_evidence: "return|give (?:it )?back" }
    : quality.key === "location" ? { ...quality, commit_evidence: { market: "go to|head to" } } : quality)),
});

describe("64 F4: try a line", () => {
  it("names the member topic a line raises, with its keys and the cue it would offer first", () => {
    const result = tryLine(STORY, "I open the ledger and read the accounts.");
    expect(result.outOfCharacter).toBe(false);
    expect(result.topics).toEqual([{ member: "mara", memberName: "Mara Voss", topic: "accounts", keys: ["ledger", "accounts"], firstCue: "the ledger lists debts the guild never paid" }]);
  });

  it("reads nothing from an out-of-character line, as the story does", () => {
    expect(tryLine(STORY, "(OOC: what does the ledger say?)").topics).toEqual([]);
    expect(tryLine(STORY, "(OOC: I return the ledger.)")).toEqual({ outOfCharacter: true, topics: [], evidence: [] });
  });

  it("passes commit evidence for a committing line and holds a negated or questioned one, with the reason", () => {
    const row = (line: string, key: string, value: string) => tryLine(STORY, line).evidence.find((entry) => entry.key === key && entry.value === value);
    expect(row("I'll return the ledger to Mara.", "ledger_returned", "true")).toMatchObject({ passes: true, reason: null });
    expect(row("I won't return the ledger.", "ledger_returned", "true")).toMatchObject({ passes: false, reason: "negated" });
    expect(row("Should I return the ledger?", "ledger_returned", "true")?.passes).toBe(false);
    expect(row("Let's head to the market.", "location", "market")).toMatchObject({ passes: true });
    expect(tryLine(STORY, "Let's head to the market.").evidence.map((entry) => `${entry.key}=${entry.value}`)).toEqual(["location=market", "ledger_returned=true"]);
  });

  it("returns nothing for an empty line and never throws on a story without topics or evidence", () => {
    expect(tryLine(STORY, "   ")).toEqual({ outOfCharacter: false, topics: [], evidence: [] });
    expect(tryLine(parseStoryOrThrow(RAW), "I return the ledger.").evidence).toEqual([]);
  });
});
