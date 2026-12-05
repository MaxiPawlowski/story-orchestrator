jest.mock("@services/STAPI", () => ({ getContext: jest.fn(() => ({ chat: [], extensionSettings: {} })), settingsAreLoaded: () => true }));

import { fakeHosts } from "../../../test/support/fakeHosts";
import { textModel } from "../../../test/support/modelCall";
import { testOwnership } from "../../../test/findings/testOwnership";
import { ExtractionCoordinator } from "./extractionCoordinator";
import { PLACE_HELD, type PlaceTrack } from "../scenePlace";
import { loadTrialsKit } from "../trialsPort";

beforeAll(() => loadTrialsKit());
import type { ParsedDelta, SharedReadAudit } from "@extraction/index";

const stapi = {
  settingsAreLoaded: () => true,
  settingsReady: async () => {},
  observeNextSave: async () => ({ requested: true, status: 200, ok: true, timedOut: false }),
  readServerBoundary: async () => null,
  getContext: () => ({ chat: [], chatId: "chat-a", extensionSettings: {}, chatMetadata: {} }),
  getActiveGroup: () => null,
};

const go = (v: string): ParsedDelta => ({ delta: { q: "location", v, source: "extractor" }, evidence: `to ${v}` });

function harness(lastMessageId: number, summaryEnd: number, placeBreaks = false) {
  const extraction = { audits: [] as unknown[], reconciliationEvents: [] as unknown[], judgedReads: [] as unknown[], places: { rows: [{ at: 1, value: "harbor", by: "first" }] } as PlaceTrack };
  const enqueued: unknown[][] = [];
  const breaks: SharedReadAudit[] = [];
  const memory = {
    enabled: true, capable: false, placeBreaks,
    applyEntries: async () => {}, recordVerifyDrops: () => {}, applyArcSignals: () => null, applyEpistemic: () => {}, applyLedger: () => {},
    sceneStart: (to: number) => Math.min(summaryEnd + 1, to), updateInjection: () => {},
  };
  const coordinator = new ExtractionCoordinator({
    hosts: fakeHosts(stapi),
    getStory: () => ({ title: "S", qualityByKey: {}, checkpointById: {}, roster: [] }),
    getState: () => ({ activeCheckpointId: "cp1", boundary: 3, lastMessageId, blackboard: { values: { location: "harbor" } } }),
    getExtraction: () => extraction,
    model: textModel(async () => ""),
    memory,
    getFiredTransitions: () => [],
    getExpansionGateSources: () => [],
    enqueueExtractorDeltas: (deltas: unknown[]) => { enqueued.push(deltas); },
    commitBoundary: async () => {},
    fireSceneBreakReplies: async () => {},
    emitSceneBreak: (audit: SharedReadAudit) => { breaks.push(audit); },
    emitArcsResolved: () => {},
    setStatus: () => {},
    persist: async () => {},
    notify: () => {},
    ownership: testOwnership(),
  } as never);
  return { coordinator, extraction, enqueued, breaks };
}

const audit = (reason: string, window: { from: number; to: number }, deltas: ParsedDelta[], at?: number): SharedReadAudit => ({
  id: `${reason}-${window.to}`, createdAt: "", priority: 1, reason, contractHash: "", scope: [], window, prompt: "", rawResponse: "",
  acceptedDeltas: deltas, rejected: [], ...(at === undefined ? {} : { sceneBreak: { at, reason: "location" as const } }),
});

describe("v3.0 74 C-scene: the extraction write path", () => {
  test("a reconcile read's break from the checkpoint start is refused and holds the place", async () => {
    const h = harness(160, 100);
    const stale = audit("reconcile:cp1", { from: 40, to: 160 }, [go("market")], 44);
    await h.coordinator.applyAudit(stale, []);
    expect(h.breaks).toEqual([]);
    expect(stale.sceneBreak).toBeUndefined();
    expect(stale.rejected.map((row) => row.reason)).toEqual(["scene break inside the last summarized scene", PLACE_HELD]);
    expect(h.enqueued).toEqual([[]]);
    expect(h.extraction.places.pending).toEqual({ at: 160, value: "market" });
  });

  test("a fresh break is kept and moves the place in one read", async () => {
    const h = harness(20, 5);
    const fresh = audit("scene:location", { from: 14, to: 20 }, [go("market")], 19);
    await h.coordinator.applyAudit(fresh, []);
    expect(h.breaks).toHaveLength(1);
    expect(h.enqueued[0]).toEqual([go("market")]);
    expect(h.extraction.places.rows.at(-1)).toEqual({ at: 19, value: "market", by: "break" });
  });

  test("two cadence reads that agree move the place", async () => {
    const h = harness(20, 5);
    await h.coordinator.applyAudit(audit("cadence", { from: 10, to: 18 }, [go("market")]), []);
    await h.coordinator.applyAudit(audit("cadence", { from: 12, to: 20 }, [go("market")]), []);
    expect(h.enqueued).toEqual([[], [go("market")]]);
  });
});

describe("v3.0 76.4: a confirmed move ends the scene when the trial is on", () => {
  test("the agreeing read carries a location break at the first sighting", async () => {
    const h = harness(20, 5, true);
    await h.coordinator.applyAudit(audit("cadence", { from: 10, to: 18 }, [go("market")]), []);
    const agreeing = audit("cadence", { from: 12, to: 20 }, [go("market")]);
    await h.coordinator.applyAudit(agreeing, []);
    expect(h.breaks).toHaveLength(1);
    expect(agreeing.sceneBreak).toEqual({ at: 18, reason: "location" });
  });

  test("off by default: the same reads end no scene", async () => {
    const h = harness(20, 5);
    await h.coordinator.applyAudit(audit("cadence", { from: 10, to: 18 }, [go("market")]), []);
    await h.coordinator.applyAudit(audit("cadence", { from: 12, to: 20 }, [go("market")]), []);
    expect(h.breaks).toEqual([]);
  });
});
