import type { ExtractionRuntimeState } from "./types";
import type { BusyJob } from "./busy";
import { busyText, derivePipelineStatus, RECHECK_CHIP_MS, RECHECK_STALE_MS } from "./pipeline";

const state = (overrides: Partial<ExtractionRuntimeState> = {}) => ({
  settings: { enabled: true, profileId: "p1", cadence: 3, stabilityLag: 0 },
  audits: [],
  reconciliationEvents: [],
  lastReadBoundary: 0,
  scheduler: { queueDepth: 1, inFlight: false, lastError: null },
  ...overrides,
}) as Partial<ExtractionRuntimeState> as ExtractionRuntimeState;

const NOW = Date.parse("2026-12-05T10:01:00Z");
const event = (id: string, scheduledAt: string) => ({ id, boundary: 4, checkpointId: "cp1", targetedKeys: [id], scheduledAt, resolvedAt: null, evidence: [] });

describe("plan 79 owner decision 8: a routine re-check stays off the HUD for its first minute", () => {
  it("dates the chip from the oldest open re-check (events are kept in scheduling order)", () => {
    const resolved = { ...event("z", "2026-12-05T09:00:00Z"), resolvedAt: "2026-12-05T09:00:20Z" };
    const status = derivePipelineStatus(state({ reconciliationEvents: [resolved, event("a", "2026-12-05T10:00:00Z"), event("b", "2026-12-05T10:00:30Z")] }), undefined, null, false, null, null, NOW);
    expect(status.state).toBe("stalled-rechecking");
    expect(status.quietUntil).toBe(Date.parse("2026-12-05T10:00:00Z") + RECHECK_CHIP_MS);
  });

  it("an open re-check left from an earlier session is not catching up (plan 85 B2)", () => {
    const old = event("a", "2026-12-01T12:42:00Z");
    const later = Date.parse("2026-12-07T17:40:00Z");
    expect(derivePipelineStatus(state({ reconciliationEvents: [old] }), undefined, null, false, null, null, later).state).toBe("working");
    const reading = derivePipelineStatus(state({ reconciliationEvents: [old], scheduler: { queueDepth: 0, inFlight: true, lastError: null } }), undefined, null, false, null, null, later);
    expect(reading.state).toBe("reading");
    const fresh = event("b", "2026-12-07T17:39:00Z");
    const both = derivePipelineStatus(state({ reconciliationEvents: [old, fresh] }), undefined, null, false, null, null, later);
    expect(both).toMatchObject({ state: "stalled-rechecking", quietUntil: Date.parse(fresh.scheduledAt) + RECHECK_CHIP_MS });
    const edge = Date.parse(fresh.scheduledAt) + RECHECK_STALE_MS;
    expect(derivePipelineStatus(state({ reconciliationEvents: [fresh] }), undefined, null, false, null, null, edge).state).toBe("working");
  });

  it("a failed read is the error state, which has no quiet window", () => {
    const failed = derivePipelineStatus(state({ reconciliationEvents: [event("a", "2026-12-05T10:00:00Z")], scheduler: { queueDepth: 1, inFlight: false, lastError: "boom" } }));
    expect(failed.state).toBe("error");
    expect(failed.quietUntil).toBeUndefined();
  });

  it("a read stalled past its bound keeps its chip at once", () => {
    const stalled = derivePipelineStatus(state({ scheduler: { queueDepth: 0, inFlight: true, inFlightSince: 0, lastError: null } }), undefined, null, false, null, null, 200_000);
    expect(stalled.state).toBe("stalled-rechecking");
    expect(stalled.quietUntil).toBeUndefined();
  });
});

describe("plan 79 owner decision 9: side work after the reply is not a HUD chip", () => {
  const model: BusyJob = { kind: "model", chatId: "c", startedAt: 0 };
  it("names side work while the reply is pending and stays quiet once it arrived", () => {
    expect(busyText([model], 12_000)).toBe("Updating the story · 12s");
    expect(busyText([model], 12_000, true)).toBe("Updating the story · 12s");
    expect(busyText([model], 12_000, false)).toBeNull();
  });

  it("keeps setup, pictures and notices whatever the reply does", () => {
    expect(busyText([{ kind: "image", chatId: "c", startedAt: 0 }], 12_000, false)).toBe("Drawing the scene…");
    expect(busyText([{ kind: "notice", chatId: "c", startedAt: 0, note: "Picture saved." }], 12_000, false)).toBe("Picture saved.");
  });
});
