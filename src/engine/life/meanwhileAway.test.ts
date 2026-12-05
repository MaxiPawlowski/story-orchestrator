import { readFileSync } from "fs";
import { join } from "path";
import { parseStoryOrThrow } from "@engine/index";
import { privateLifeLines } from "./lines";

const STORY = parseStoryOrThrow(JSON.parse(readFileSync(join(process.cwd(), "test/fixtures/character-life.story.json"), "utf8")));
const landed = ["Arin counted the coins twice."];

describe("v3.0 76.5: own off-stage lines only while the member is away", () => {
  it("off by default: a present member still gets its own off-stage line", () => {
    expect(privateLifeLines(STORY, {}, "arin", landed)).toContain("- Meanwhile, off stage, you: Arin counted the coins twice.");
  });

  it("on: a member with the party gets no own off-stage line and keeps the rest of its block", () => {
    const block = privateLifeLines(STORY, {}, "arin", landed, 0, true, true);
    expect(block).not.toContain("Meanwhile, off stage, you");
    expect(block).toContain("- Your mood right now: calm.");
  });

  it("on: a member the schedule puts elsewhere still gets the line", () => {
    const away = { time_of_day: "night", location: "square" };
    expect(privateLifeLines(STORY, away, "arin", landed, 0, true, true)).toContain("- Meanwhile, off stage, you: Arin counted the coins twice.");
    expect(privateLifeLines(STORY, { time_of_day: "night", location: "docks" }, "arin", landed, 0, true, true)).not.toContain("Meanwhile, off stage, you");
  });
});
