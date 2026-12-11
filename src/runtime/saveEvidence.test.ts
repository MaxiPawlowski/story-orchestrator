import { recordSaveEvidence, type SaveEvidenceDeps } from "./saveEvidence";
import { createSaveHealth, hasUnsavedChanges, SAVE_PLAYER_TEXT, saveWasLost, sessionExpired, type SaveHealth } from "./saveHealth";

// v2.3 plan 06's named gap: "the blocked-save recovery BY READ-BACK (fault injection still to write)".
// `saveHealth.test.ts` covers the pure transitions; this drives the observation itself against a fake
// host, because the case that matters cannot be produced by a healthy one — a write that answers 2xx
// while the server keeps an OLDER state. Nothing else in the system can see that, which is why the
// read-back exists at all.

const at = "2026-09-22T00:00:00.000Z";

const harness = (options: { ok: boolean; status?: number | null; timedOut?: boolean; busy?: boolean; failed?: boolean; lost?: string; serverHolds: number | null; start?: SaveHealth }) => {
  const writes: SaveHealth[] = [];
  const journaled: Array<{ summary: string; note: string }> = [];
  let health: SaveHealth = options.start ?? createSaveHealth();
  const deps: SaveEvidenceDeps = {
    health: () => health,
    observe: async () => ({ requested: !options.timedOut, status: options.status ?? (options.ok ? 200 : 500), ok: options.ok, timedOut: options.timedOut ?? false, failed: options.failed ?? false, ...(options.busy ? { busy: true } : {}), ...(options.lost ? { lost: options.lost } : {}) }),
    readBack: (() => options.serverHolds) as unknown as SaveEvidenceDeps["readBack"],
    onWrite: (next) => { writes.push(next); health = next; },
    journal: (summary, note) => journaled.push({ summary, note }),
    now: () => at,
  };
  return { deps, writes, journaled, health: () => health };
};

describe("V16: the server copy is read only where it can change the answer", () => {
  it("after a save that landed, a 2xx is trusted without a round trip to the chat file", async () => {
    const h = harness({ ok: true, serverHolds: 3, start: { ...createSaveHealth(), lastOutcome: "applied", lastAppliedBoundary: 11 } });
    let reads = 0;
    const deps = { ...h.deps, readBack: async () => { reads += 1; return 3; } };
    const result = await recordSaveEvidence(deps, 12);
    expect(reads).toBe(0);
    expect(result.unsaved).toBe(false);
  });

  it("after a save that did not land, the recovery is confirmed against the server's copy", async () => {
    const h = harness({ ok: true, serverHolds: 12, start: { ...createSaveHealth(), lastOutcome: "unsaved", pendingBoundary: 11, consecutiveFailures: 1 } });
    let reads = 0;
    const deps = { ...h.deps, readBack: async () => { reads += 1; return 12; } };
    const result = await recordSaveEvidence(deps, 12);
    expect(reads).toBe(1);
    expect(result.unsaved).toBe(false);
  });

  it("the player line does not promise a retry nothing performs", () => {
    expect(SAVE_PLAYER_TEXT).not.toMatch(/retry/i);
  });
});

describe("the save's own evidence (v2.3 plan 06)", () => {
  it("reports nothing when the request succeeded and the server's copy agrees", async () => {
    const h = harness({ ok: true, serverHolds: 12 });
    const result = await recordSaveEvidence(h.deps, 12);
    expect(result).toMatchObject({ unsaved: false, journalSummary: null });
    expect(h.journaled).toEqual([]);
    // `onWrite` runs twice on purpose: once pending, so a long observation is visible while it
    // happens, and once with the verdict.
    expect(h.writes.map((write) => write.pendingBoundary)).toEqual([12, null]);
    expect(h.health()).toMatchObject({ lastAppliedBoundary: 12, consecutiveFailures: 0, lastReason: null });
  });

  it("catches a 2xx write the server did NOT keep, which nothing else can see", async () => {
    const h = harness({ ok: true, serverHolds: 7 });
    const result = await recordSaveEvidence(h.deps, 12);
    expect(result.unsaved).toBe(true);
    expect(result.journalSummary).toMatch(/reported success but the server holds an older state/);
    expect(h.health()).toMatchObject({ pendingBoundary: 12, lastReason: "the server holds an older state", consecutiveFailures: 1 });
    expect(h.journaled).toHaveLength(1);
  });

  it("keeps the pending boundary and counts the failure when the server refused the write", async () => {
    const h = harness({ ok: false, status: 500, serverHolds: 12 });
    const result = await recordSaveEvidence(h.deps, 12);
    expect(result).toMatchObject({ unsaved: true, journalSummary: "save not confirmed" });
    expect(h.health()).toMatchObject({ pendingBoundary: 12, consecutiveFailures: 1, lastReason: "the server answered 500" });
  });

  it("names why a save did not land in this chat (v2.4 plan 02: the open chat changed first)", async () => {
    const h = harness({ ok: false, status: 200, lost: "the save ran after the open chat changed: it wrote \"b\", not \"a\"", serverHolds: 12 });
    const result = await recordSaveEvidence(h.deps, 12);
    expect(result.unsaved).toBe(true);
    expect(h.health().lastReason).toMatch(/the open chat changed/);
  });

  it("says so when no save request went out at all (a timeout is not a refusal)", async () => {
    const h = harness({ ok: false, timedOut: true, serverHolds: 12 });
    await recordSaveEvidence(h.deps, 12);
    expect(h.health().lastReason).toMatch(/no save request went out/);
    expect(h.journaled[0].note).toMatch(/no save request went out/);
    expect(saveWasLost(h.health())).toBe(true);
  });

  it("a save ST held back behind another save still running is pending, not lost (T0: 3-4 lanes on one machine)", async () => {
    const h = harness({ ok: false, timedOut: true, busy: true, serverHolds: 12 });
    const result = await recordSaveEvidence(h.deps, 12);
    expect(h.health().lastOutcome).toBe("unconfirmed");
    expect(saveWasLost(h.health())).toBe(false);
    expect(hasUnsavedChanges(h.health())).toBe(true);
    expect(result.journalSummary).not.toBe("save not confirmed");
    expect(h.health().lastReason).toMatch(/another save/);
  });

  // The live recipe blocks the chat-save route, which makes the request THROW inside the page rather
  // than answer — and the observation used to resolve only on a response, so the block read as a save
  // that was never attempted. All three verdicts are `unsaved`; only one of the three reasons is true,
  // and the reason is what an author reads as evidence (2026-09-22).
  it("tells a request that never left apart from one that left and failed", async () => {
    const blocked = harness({ ok: false, failed: true, serverHolds: 12 });
    await recordSaveEvidence(blocked.deps, 12);
    expect(blocked.health()).toMatchObject({ pendingBoundary: 12, lastReason: "the save request failed before the server answered" });
    expect(blocked.health().lastReason).not.toMatch(/no save request went out/);
    expect(saveWasLost(blocked.health())).toBe(true);

    const never = harness({ ok: false, timedOut: true, serverHolds: 12 });
    await recordSaveEvidence(never.deps, 12);
    expect(never.health().lastReason).toMatch(/no save request went out/);
  });

  it("does not report an unreadable server copy as a stale one", async () => {
    // Both are "unconfirmed", and they are different findings. The journal note is read by an author
    // as evidence, so it may only state what was observed.
    const h = harness({ ok: true, serverHolds: null });
    const result = await recordSaveEvidence(h.deps, 12);
    expect(result.unsaved).toBe(true);
    expect(result.journalSummary).toMatch(/could not be verified/);
    expect(h.health().lastReason).toMatch(/could not be read/);
    expect(JSON.stringify(h.journaled)).not.toMatch(/older state/);
  });

  it("forgets the streak once a later write is confirmed, and the player's line goes with it", async () => {
    const failed = harness({ ok: false, status: 500, serverHolds: 12 });
    await recordSaveEvidence(failed.deps, 12);
    expect(failed.health().pendingBoundary).toBe(12);
    // A second, confirming save on the same chat: the recovery path a player is promised.
    const recovered = harness({ ok: true, serverHolds: 18, start: failed.health() });
    const result = await recordSaveEvidence(recovered.deps, 18);
    expect(result.unsaved).toBe(false);
    expect(recovered.health()).toMatchObject({ pendingBoundary: null, consecutiveFailures: 0, lastReason: null });
    // `SAVE_PLAYER_TEXT` is what a player reads while `unsaved` is true; asserting it here keeps the
    // wording next to the condition it belongs to, so one cannot change without the other.
    expect(SAVE_PLAYER_TEXT).toMatch(/changes not saved/i);
  });

  // v2.3 plan 05 (C3). The pipeline's reading is deliberately STICKY — "changes not saved yet — they go with the next save"
  // stays until something verifies — which is right for a status line and wrong for an author's
  // decision: refusing the decision because the read-back was blind refuses work that in fact landed.
  // So the outcome carries the distinction, and the two readings must not collapse into one.
  it("tells a write that was lost apart from one it merely could not verify", async () => {
    const blind = harness({ ok: true, serverHolds: null });
    await recordSaveEvidence(blind.deps, 12);
    expect(blind.health().lastOutcome).toBe("unconfirmed");
    expect(saveWasLost(blind.health())).toBe(false);
    expect(hasUnsavedChanges(blind.health())).toBe(true);

    const stale = harness({ ok: true, serverHolds: 7 });
    await recordSaveEvidence(stale.deps, 12);
    expect(stale.health().lastOutcome).toBe("unsaved");
    expect(saveWasLost(stale.health())).toBe(true);
    expect(hasUnsavedChanges(stale.health())).toBe(true);

    const refused = harness({ ok: false, status: 503, serverHolds: 12 });
    await recordSaveEvidence(refused.deps, 12);
    expect(refused.health().lastOutcome).toBe("unsaved");
    expect(saveWasLost(refused.health())).toBe(true);

    const absent = harness({ ok: false, timedOut: true, serverHolds: 12 });
    await recordSaveEvidence(absent.deps, 12);
    expect(saveWasLost(absent.health())).toBe(true);

    // And it is not sticky: the next confirmed write clears the verdict the same way it clears the line.
    const recovered = harness({ ok: true, serverHolds: 19, start: stale.health() });
    await recordSaveEvidence(recovered.deps, 19);
    expect(recovered.health().lastOutcome).toBe("applied");
    expect(saveWasLost(recovered.health())).toBe(false);
  });
});

describe("v3.0 64 A3: a save whose body could not be read", () => {
  const unreadable = "the chat save's body was not text";
  const deps = (serverHolds: number | null, start: SaveHealth) => {
    let health = start;
    let reads = 0;
    const journaled: string[] = [];
    const value: SaveEvidenceDeps = {
      health: () => health,
      observe: async () => ({ requested: true, status: 200, ok: true, timedOut: false, failed: false, unreadable }),
      readBack: async () => { reads += 1; return serverHolds; },
      onWrite: (next) => { health = next; },
      journal: (summary) => journaled.push(summary),
      now: () => at,
    };
    return { value, reads: () => reads, journaled, health: () => health };
  };

  it("is read back even after a save that landed, and saveHealth says the body was unreadable", async () => {
    const h = deps(12, { ...createSaveHealth(), lastOutcome: "applied", lastAppliedBoundary: 11 });
    const result = await recordSaveEvidence(h.value, 12);
    expect(h.reads()).toBe(1);
    expect(result.unsaved).toBe(false);
    expect(h.health()).toMatchObject({ lastOutcome: "applied", lastAppliedBoundary: 12, lastReason: expect.stringContaining(unreadable) });
    expect(h.journaled).toEqual(["save body could not be read"]);
  });

  it("a read-back showing an older state is still a lost write, and names the unreadable body too", async () => {
    const h = deps(11, { ...createSaveHealth(), lastOutcome: "applied", lastAppliedBoundary: 11 });
    const result = await recordSaveEvidence(h.value, 12);
    expect(result.unsaved).toBe(true);
    expect(saveWasLost(h.health())).toBe(true);
    expect(h.health().lastReason).toEqual(expect.stringContaining("older state"));
    expect(h.health().lastReason).toEqual(expect.stringContaining(unreadable));
  });
});

describe("plan 86 G2: a stale page session (every POST answered 403)", () => {
  it("keeps the refusing status, so a 403 reads as an expired session and a 500 does not", async () => {
    const stale = harness({ ok: false, status: 403, serverHolds: 12 });
    await recordSaveEvidence(stale.deps, 12);
    expect(stale.health()).toMatchObject({ lastOutcome: "unsaved", lastStatus: 403 });
    expect(sessionExpired(stale.health())).toBe(true);
    const failed = harness({ ok: false, status: 500, serverHolds: 12 });
    await recordSaveEvidence(failed.deps, 12);
    expect(sessionExpired(failed.health())).toBe(false);
  });

  it("the next save that lands clears it", async () => {
    const h = harness({ ok: true, serverHolds: 12, start: { ...createSaveHealth(), lastOutcome: "unsaved", lastStatus: 403, pendingBoundary: 11, consecutiveFailures: 290 } });
    await recordSaveEvidence(h.deps, 12);
    expect(sessionExpired(h.health())).toBe(false);
    expect(h.health().lastStatus).toBeNull();
  });
});
