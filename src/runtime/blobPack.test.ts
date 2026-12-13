import { droppedPrompt, KEPT_AUDIT_PROMPTS, packRecord, pinnedPrefixOf, unpackRecord } from "./blobPack";
import type { PersistedStoryRuntime } from "./types";
import { currentRecord } from "../../test/findings/currentRecord";

const authored = { id: "s", title: "T", qualities: [{ key: "a" }, { key: "b" }], checkpoints: [{ id: "start" }], transitions: [] };
const pinned = { id: "s", title: "T", qualities: [{ key: "a" }, { key: "b" }, { key: "liv_x" }], checkpoints: [{ id: "start" }, { id: "liv_1" }], transitions: [{ from: "start", to: "liv_1" }] };

const audit = (id: number) => ({ id: `a${id}`, createdAt: "", priority: 0, reason: "r", contractHash: "c", scope: [], window: { from: 0, to: id }, prompt: `prompt ${id} `.repeat(50), rawResponse: "x", acceptedDeltas: [], rejected: [] });

const record = (living: unknown, audits = [1, 2, 3, 4, 5].map(audit)): PersistedStoryRuntime => {
  const extras: Record<string, unknown> = { extraction: { audits } };
  if (living) extras.living = living;
  return currentRecord("s", { pinnedStory: pinned, extras }) as unknown as PersistedStoryRuntime;
};

const roundTrip = (value: PersistedStoryRuntime) => JSON.parse(JSON.stringify(unpackRecord(JSON.parse(JSON.stringify(packRecord(value)))))) as PersistedStoryRuntime;

describe("plan 86 G1: the stored record holds no second copy of the story and no old read prompts", () => {
  it("the living director's authored copy is stored as a prefix of the pinned story and comes back exactly", () => {
    const value = record({ authored: { raw: authored, hash: "h0" }, folded: [], ops: [], proposals: [], epochBumps: 0, passes: 0, lastPass: null });
    const stored = JSON.parse(JSON.stringify(packRecord(value)));
    expect(stored.extras.living.authored).toEqual({ hash: "h0", pinnedPrefix: { keys: Object.keys(authored), cut: { qualities: 2, checkpoints: 1, transitions: 0 } } });
    expect(JSON.stringify(roundTrip(value).extras.living?.authored?.raw)).toBe(JSON.stringify(authored));
  });

  it("control: an authored copy that is not a prefix (an edited checkpoint) is stored whole", () => {
    const edited = { ...authored, checkpoints: [{ id: "start", name: "changed" }] };
    expect(pinnedPrefixOf(edited, pinned)).toBeNull();
    const value = record({ authored: { raw: edited, hash: "h0" }, folded: [], ops: [], proposals: [], epochBumps: 0, passes: 0, lastPass: null });
    expect(JSON.parse(JSON.stringify(packRecord(value))).extras.living.authored.raw).toEqual(edited);
    expect(roundTrip(value).extras.living?.authored?.raw).toEqual(edited);
  });

  it(`keeps the prompts of the newest ${KEPT_AUDIT_PROMPTS} reads and the size of the rest`, () => {
    const audits = roundTrip(record(null)).extras.extraction.audits;
    expect(audits.map((entry) => entry.prompt === audit(Number(entry.id.slice(1))).prompt)).toEqual([false, false, true, true, true]);
    expect(audits[0]).toMatchObject({ prompt: droppedPrompt(audit(1).prompt.length), promptChars: audit(1).prompt.length });
    expect(audits[0].rawResponse).toBe("x");
  });

  it("the live record is not touched by packing", () => {
    const value = record({ authored: { raw: authored, hash: "h0" }, folded: [], ops: [], proposals: [], epochBumps: 0, passes: 0, lastPass: null });
    const before = JSON.stringify(value);
    packRecord(value);
    expect(JSON.stringify(value)).toBe(before);
  });
});
