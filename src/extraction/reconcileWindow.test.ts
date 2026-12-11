import * as fs from "node:fs";
import * as path from "node:path";
import { parseStoryOrThrow, type EngineState } from "@engine/index";
import { newestWindow, planReconciliation, RECONCILE_WINDOW_CHARS } from "./reconcile";
import type { ChatMessageWindowEntry, SharedReadWindow } from "./types";

const story = parseStoryOrThrow(JSON.parse(fs.readFileSync(path.join(process.cwd(), "test/fixtures/extractor.story.json"), "utf8")));
const line = (index: number): ChatMessageWindowEntry => ({ index, messageId: index, speaker: index % 2 ? "Ana" : "Bo", text: `${index} ${"x".repeat(2000)}`, isUser: index % 2 === 0 });
const readWindow = (from: number, to = from): SharedReadWindow => ({ from, to, messages: Array.from({ length: to - from + 1 }, (_, at) => line(from + at)), ooc: [from, to] });
const stalled = (lastMessageId: number) => ({ activeCheckpointId: "start", boundary: 12, checkpointStartedBoundary: 0, checkpointStartedMessageId: 0, lastMessageId,
  blackboard: { values: {}, versions: {}, latched: {} }, visitedAnchors: [] }) as unknown as EngineState;
const chars = (window: SharedReadWindow) => window.messages.reduce((sum, message) => sum + message.text.length, 0);

describe("plan 86 E2: the stall re-check window is capped", () => {
  it("keeps the newest messages within the budget however long the checkpoint ran", () => {
    const short = planReconciliation(story, stalled(10), 1.5, readWindow);
    expect(short?.window.from).toBe(1);
    const long = planReconciliation(story, stalled(200), 1.5, readWindow);
    expect(long?.window.to).toBe(200);
    expect(long!.window.from).toBeGreaterThan(1);
    expect(chars(long!.window)).toBeLessThanOrEqual(RECONCILE_WINDOW_CHARS);
    expect(chars(long!.window) + line(long!.window.from - 1).text.length).toBeGreaterThan(RECONCILE_WINDOW_CHARS);
    expect(long!.window.messages[0].index).toBe(long!.window.from);
    expect(long!.window.ooc).toEqual([200]);
  });

  it("always keeps the newest message, even one over the budget", () => {
    const kept = newestWindow(readWindow(5, 9), 100);
    expect(kept.messages.map((message) => message.index)).toEqual([9]);
    expect(kept.from).toBe(9);
  });
});
