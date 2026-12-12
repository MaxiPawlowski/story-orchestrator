import * as fs from "node:fs";
import * as path from "node:path";
import { parseStoryOrThrow, type EngineState } from "@engine/index";
import { recordingModel } from "../../test/support/modelCall";
import { deriveKeyScope } from "./scope";
import { runSharedRead } from "./sharedRead";
import type { SharedReadWindow } from "./types";

jest.mock("@services/STAPI", () => ({
  settingsAreLoaded: () => true, settingsReady: async () => {}, observeNextSave: async () => ({ requested: true, status: 200, ok: true, timedOut: false }),
  readServerBoundary: async () => null, getContext: () => ({ chat: [] }),
}));

const story = parseStoryOrThrow(JSON.parse(fs.readFileSync(path.join(process.cwd(), "test/fixtures/extractor.story.json"), "utf8")));
const blackboard = { values: {}, versions: {}, latched: {} };
const state = { activeCheckpointId: "start", boundary: 3, lastMessageId: 1, blackboard, visitedAnchors: [] } as unknown as EngineState;
const window = { from: 0, to: 1, messages: [{ index: 0, messageId: 0, speaker: "Mara", text: "The key is under the mat." }, { index: 1, messageId: 1, speaker: "Max", text: "I pick up the key." }] } as SharedReadWindow;

describe("v3.0 47 D4: reread just this value", () => {
  const extractor = Object.values(story.qualityByKey).filter((quality) => quality.source === "extractor").map((quality) => quality.key);

  it("the key scope holds only the asked extractor key, never a latched or code key", () => {
    const [one] = extractor;
    expect(deriveKeyScope(story, blackboard, [one]).map((entry) => entry.key)).toEqual([one]);
    expect(deriveKeyScope(story, { ...blackboard, latched: { [one]: true } }, [one])).toEqual([]);
    expect(deriveKeyScope(story, blackboard, ["no_such_key"])).toEqual([]);
  });

  it("a read with onlyKeys asks about that key alone", async () => {
    const [one, ...rest] = extractor;
    const model = recordingModel(() => "NO_DELTA");
    const { audit } = await runSharedRead({ story, state, priority: 0, reason: `reread:${one}`, window, onlyKeys: [one], model, ask: { role: "read", pass: "read" } });
    expect(audit.scope).toEqual([one]);
    for (const other of rest) expect(audit.prompt).not.toContain(`${other}:`);
  });
});
