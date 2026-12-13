import type { ExtractionRuntimeState } from "./types";
import { derivePipelineStatus, hudChipLabel, WAITING_ON_COPY, type PipelineHolds, type PipelineWaitingOn } from "./pipeline";
import { WaitHolds, type WaitHoldKind } from "@utils/waitHolds";
import { waitWhileBusy } from "@utils/leaseWait";

const NOW = 1_000_000;

const extraction = (scheduler: Partial<ExtractionRuntimeState["scheduler"]> = {}) => ({
  settings: { enabled: true, profileId: "p1", cadence: 3, stabilityLag: 0 }, audits: [], reconciliationEvents: [], lastReadBoundary: 0,
  scheduler: { queueDepth: 0, inFlight: false, lastError: null, ...scheduler },
}) as Partial<ExtractionRuntimeState> as ExtractionRuntimeState;

const holdsOf = (kinds: WaitHoldKind[], replyPending: boolean, queued = 0): PipelineHolds => ({
  view: { holds: kinds.map((kind) => ({ kind, since: NOW - 4000, note: kind === "gpu" ? "backdrop-depth" : undefined })), queued }, replyPending,
});

const status = (scheduler: Partial<ExtractionRuntimeState["scheduler"]>, holds?: PipelineHolds) =>
  derivePipelineStatus(extraction(scheduler), undefined, null, false, null, null, NOW, holds);

const KINDS: WaitHoldKind[] = ["image", "judge", "gpu"];
const SCHEDULERS: Array<Partial<ExtractionRuntimeState["scheduler"]>> = [{}, { inFlight: true, inFlightSince: NOW - 1000 }, { queueDepth: 2 }, { yielding: true, queueDepth: 1 }];
const subsets = (items: WaitHoldKind[]): WaitHoldKind[][] => items.reduce<WaitHoldKind[][]>((all, item) => [...all, ...all.map((set) => [...set, item])], [[]]);

const holder = (waitingOn: PipelineWaitingOn, scheduler: Partial<ExtractionRuntimeState["scheduler"]>, holds: PipelineHolds): boolean => {
  const held = (kind: WaitHoldKind) => holds.view.holds.some((hold) => hold.kind === kind);
  if (waitingOn === "image") return holds.replyPending && held("image");
  if (waitingOn === "gpu-queue") return holds.replyPending && held("gpu") && !held("image");
  if (waitingOn === "judge") return Boolean(scheduler.inFlight) && held("judge") && !(holds.replyPending && (held("image") || held("gpu")));
  return Boolean(scheduler.yielding) && !scheduler.inFlight && !(holds.replyPending && (held("image") || held("gpu")));
};

describe("v3.0 37 S1: a named wait only while the component holding it holds it", () => {
  it("each copy appears exactly when its holder holds the wait: 0 false causes over every combination", () => {
    let shown = 0;
    for (const scheduler of SCHEDULERS) {
      for (const kinds of subsets(KINDS)) {
        for (const replyPending of [false, true]) {
          const holds = holdsOf(kinds, replyPending);
          const result = status(scheduler, holds);
          for (const waitingOn of Object.keys(WAITING_ON_COPY) as PipelineWaitingOn[]) {
            const named = result.waitingOn === waitingOn;
            expect({ waitingOn, scheduler, kinds, replyPending, named }).toEqual({ waitingOn, scheduler, kinds, replyPending, named: holder(waitingOn, scheduler, holds) });
            if (named) {
              shown += 1;
              expect(result.text).toBe(WAITING_ON_COPY[waitingOn].text);
              expect(hudChipLabel(result.state, false, result.waitingOn)).toBe(WAITING_ON_COPY[waitingOn].chip);
            }
          }
        }
      }
    }
    expect(shown).toBeGreaterThan(20);
  });

  it("without holds the pipeline reads as before", () => {
    expect(status({ inFlight: true, inFlightSince: NOW - 1000 }).state).toBe("reading");
    expect(status({}).waitingOn).toBeUndefined();
  });

  it("the GPU queue position and lease age live in the author-grade detail only", () => {
    const result = status({}, holdsOf(["gpu"], true, 2));
    expect(result.text).toBe(WAITING_ON_COPY["gpu-queue"].text);
    expect(result.text).not.toMatch(/\d/);
    expect(result.detail).toContain("(backdrop-depth), lease held 4 s; 2 more GPU jobs from this page queued");
  });

  it("a stalled read still offers Try again before any hold", () => {
    expect(status({ inFlight: true, inFlightSince: NOW - 10 * 60_000 }, holdsOf(["image", "judge"], true)).state).toBe("stalled-rechecking");
  });
});

describe("v3.0 37 S1: the holds registry", () => {
  it("a hold lasts until released, and a release is idempotent", async () => {
    const holds = new WaitHolds();
    const seen: number[] = [];
    holds.subscribe(() => seen.push(holds.view().holds.length));
    const release = holds.hold("judge");
    release();
    release();
    await holds.during("image", async () => expect(holds.view().holds.map((hold) => hold.kind)).toEqual(["image"]));
    expect(holds.view().holds).toEqual([]);
    expect(seen).toEqual([1, 0, 1, 0]);
  });

  it("a lease wait counts as queued only after the broker refused it as busy, until it is granted", async () => {
    const holds = new WaitHolds();
    const counts: number[] = [];
    let tries = 0;
    const attempt = async () => {
      counts.push(holds.view().queued);
      tries += 1;
      if (tries < 3) throw new Error("another job already owns the local GPU");
      return "lease";
    };
    const granted = await waitWhileBusy(attempt, { now: () => 0, sleep: async () => {}, queued: () => holds.queue() });
    expect(granted).toBe("lease");
    expect(counts).toEqual([0, 1, 1]);
    expect(holds.view().queued).toBe(0);
    await waitWhileBusy(async () => "free", { now: () => 0, sleep: async () => {}, queued: () => holds.queue() });
    expect(holds.view().queued).toBe(0);
  });
});
