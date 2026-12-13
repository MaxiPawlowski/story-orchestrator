import type { ExtractionHealth } from "@extraction/index";
import type { BusyJob } from "./busy";
import { failedReplyStatus } from "./failedReplyState";

export const busyText = (jobs: readonly BusyJob[], now = Date.now(), side = true): string | null => {
  const setup = jobs.find((job) => job.kind === "setup");
  if (setup) return `Setting up the story… ${setup.completed ?? 0} of ${setup.total ?? 0} cast`;
  const images = jobs.filter((job) => job.kind === "image");
  if (images.length) return images.some((job) => !job.waiting) ? "Drawing the scene…" : "Waiting for the image server…";
  if (jobs.some((job) => job.kind === "sprite")) return "Preparing a character…";
  const notice = jobs.find((job) => job.kind === "notice" && job.note);
  if (notice?.note) return notice.note;
  const oldest = jobs.reduce<BusyJob | null>((found, job) => job.kind === "notice" || (found && found.startedAt <= job.startedAt) ? found : job, null);
  return side && oldest && now - oldest.startedAt >= 10000 ? `Updating the story · ${Math.floor((now - oldest.startedAt) / 1000)}s` : null;
};
import { ROLLBACK_REREAD_PREFIX } from "@extraction/rereadReason";
import { READ_WAIT_BOUND_MS } from "@extraction/yieldGate";
import type { ExpansionRuntimeState } from "@generation/index";
import type { ExtractionRuntimeState } from "./types";
import type { WaitHold, WaitHoldsView } from "@utils/waitHolds";

// What the machine is doing right now, in one derived value the player surface can render calmly
// (spec addendum §Stall surfacing). A dead pipeline (no model, paused, error) must never look
// like a slow one, and a stall re-check must read as "catching up", not as silence.
export type PipelineState = "working" | "reading" | "catching-up" | "stalled-rechecking" | "idle" | "not-configured" | "error" | "complete";

/**
 * What the player can actually do about the state, in their own words — or nothing.
 * The state sentence says what the machine is doing; this says whether the player is being asked for
 * something. Queue depth, retries and error text stay in `detail`, which is author-grade.
 */
export type PipelineNextAction = "wait" | "retry" | "repair";

export type PipelineWaitingOn = "inner-beat" | "image" | "judge" | "gpu-queue";

export const WAITING_ON_COPY: Record<PipelineWaitingOn, { text: string; chip: string; detail: string }> = {
  "inner-beat": { text: "Waiting for a character to finish thinking…", chip: "waiting for a character", detail: "read held by the yield gate (inner beat, up to 15 s)" },
  image: { text: "Waiting for the picture to finish…", chip: "waiting for a picture", detail: "reply queued at the GPU broker while this page's picture holds the GPU lease" },
  judge: { text: "Waiting for a story check to finish…", chip: "waiting for a check", detail: "read's vector step held until the judge is idle (up to 15 s)" },
  "gpu-queue": { text: "Waiting for the graphics card…", chip: "waiting for the GPU", detail: "reply queued at the GPU broker behind this page's GPU job" },
};

export interface PipelineHolds {
  view: WaitHoldsView;
  replyPending: boolean;
}

const heldFor = (hold: WaitHold, now: number) => `${Math.max(0, Math.round((now - hold.since) / 1000))} s`;

const waitingStatus = (waitingOn: PipelineWaitingOn, detail: string = WAITING_ON_COPY[waitingOn].detail): PipelineStatus =>
  ({ state: "working", text: WAITING_ON_COPY[waitingOn].text, detail, needsSetup: false, nextAction: "wait", waitingOn });

const gpuDetail = (hold: WaitHold, queued: number, now: number): string =>
  `${WAITING_ON_COPY["gpu-queue"].detail}${hold.note ? ` (${hold.note})` : ""}, lease held ${heldFor(hold, now)}; ${queued} more GPU job${queued === 1 ? "" : "s"} from this page queued`;

const replyHold = (holds: PipelineHolds | undefined, now: number): PipelineStatus | null => {
  if (!holds?.replyPending) return null;
  const image = holds.view.holds.find((hold) => hold.kind === "image");
  if (image) return waitingStatus("image", `${WAITING_ON_COPY.image.detail}, held ${heldFor(image, now)}`);
  const gpu = holds.view.holds.find((hold) => hold.kind === "gpu");
  return gpu ? waitingStatus("gpu-queue", gpuDetail(gpu, holds.view.queued, now)) : null;
};

const readHold = (holds: PipelineHolds | undefined, now: number): PipelineStatus | null => {
  const judge = holds?.view.holds.find((hold) => hold.kind === "judge");
  return judge ? waitingStatus("judge", `${WAITING_ON_COPY.judge.detail}, waiting ${heldFor(judge, now)}`) : null;
};

export const READ_STALLED_TEXT = "Reading is taking longer than usual. It keeps going; Try again checks on it.";

export const PIPELINE_ACTION_COPY: Record<PipelineNextAction, string> = {
  wait: "Waiting for the next reply.",
  retry: "Retrying.",
  repair: "Paused — open Repair.",
};

export interface PipelineStatus {
  state: PipelineState;
  text: string;
  detail: string | null;
  needsSetup: boolean;
  /** Null when there is genuinely nothing to ask of the player. */
  nextAction: PipelineNextAction | null;
  retryable?: true;
  waitingOn?: PipelineWaitingOn;
  chip?: string;
  quietUntil?: number;
}

export const RECHECK_CHIP_MS = 60_000;
export const RECHECK_STALE_MS = 15 * 60_000;

export const withFailedReply = (status: PipelineStatus, failed: PipelineStatus | null = failedReplyStatus()): PipelineStatus =>
  (!failed || status.state === "complete" ? status : failed);

export const HUD_COPY = {
  open: "Open the story card",
  branchChip: "You went back: continue from here?",
  steppedBack: "stepped back",
  fallbackScene: "Current scene",
  setupChip: "check setup",
  setupBlocked: "fix setup",
} as const;

export const hudSetupText = (counts: { blocks: number; degrades: number }): string =>
  `${counts.blocks ? HUD_COPY.setupBlocked : HUD_COPY.setupChip} (${counts.blocks + counts.degrades})`;

export const hudSetupTitle = (counts: { blocks: number; degrades: number }): string =>
  [counts.blocks ? `${counts.blocks} ${counts.blocks === 1 ? "thing stops" : "things stop"} the story.` : "",
    counts.degrades ? `${counts.degrades} ${counts.degrades === 1 ? "thing weakens" : "things weaken"} it.` : ""].filter(Boolean).join(" ");

const HUD_CHIP_LABELS: Partial<Record<PipelineState, string>> = {
  "catching-up": "catching up after your edit",
  "stalled-rechecking": "catching up…",
  "not-configured": "needs setup",
  error: "not keeping up",
};

export const hudChipLabel = (state: PipelineState, steppedBack: boolean, waitingOn?: PipelineWaitingOn): string | null =>
  (state === "catching-up" ? HUD_CHIP_LABELS[state] ?? null : steppedBack ? HUD_COPY.steppedBack : waitingOn ? WAITING_ON_COPY[waitingOn].chip : HUD_CHIP_LABELS[state] ?? null);

export const hudTensionText = (level: string): string => `tension ${level}`;

export const playerPendingCount = (pending: ReadonlyArray<{ opening?: boolean }>): number => pending.filter((entry) => !entry.opening).length;

export const hudPendingText = (count: number): string => `${count} update${count === 1 ? "" : "s"} next turn`;

export const REPAIR_PLAYER_COPY = {
  memoryModel: "The story will not advance on its own until it is set up in the extension settings.",
  read: "The story will not advance on its own until this is fixed.",
  synthesis: "The story so far stops updating.",
  authoring: "The road ahead the story prepares for you is paused until its model is set up in the extension settings. The chat stays playable.",
  cast: "The story expects characters who are not in this group, so their scenes never arrive.",
  lore: "Background this story needs is not switched on in this chat, so it is not in play.",
  persona: "This story is written for a different player character than the one selected.",
  nothingMissing: "Nothing is missing.",
} as const;

export const mutedMembersText = (names: string[]): string =>
  `${names.join(", ")} ${names.length === 1 ? "is" : "are"} muted in this group, so the story cannot give them a turn.`;

export const TRANSPORT_PLAYER_TEXT ="The memory model is not answering — the story will catch up when it does.";

export const pipelineAction = (status: PipelineStatus): string | null => (status.nextAction ? PIPELINE_ACTION_COPY[status.nextAction] : null);

export const statusSentence = (status: PipelineStatus): string => (status.nextAction && status.nextAction !== "wait" ? `${status.text} ${PIPELINE_ACTION_COPY[status.nextAction]}` : status.text);

/**
 * A generated draft is in flight. It is the one thing the machine does that the player
 * cannot see in the chat yet, and the plan's wording for it is "preparing the road ahead" — said only
 * while it is true, never as a permanent line about the future.
 */
export interface ExpansionActivity {
  generating: boolean;
}

export const expansionInFlight = (expansion: ExpansionRuntimeState): boolean =>
  Boolean(expansion.scheduler.inFlight) || Object.values(expansion.entries).some((entry) => entry.status === "queued" || entry.status === "generating");

export const EDIT_CATCH_UP_TEXT = "Catching up after your edit…";

export const editRereadPending = (scheduler: Pick<ExtractionRuntimeState["scheduler"], "rereadReason">): boolean =>
  Boolean(scheduler.rereadReason?.startsWith(ROLLBACK_REREAD_PREFIX) && scheduler.rereadReason.endsWith(":edit"));

export const failoverDetail = (fallback: string): string => `Memory model unreachable, using ${fallback}`;

const lostPlace = (checkpointId: string): PipelineStatus =>
  ({ state: "error", text: "The story lost its place and cannot move on.", detail: `active checkpoint ${checkpointId} is not in the played graph`, needsSetup: false, nextAction: "wait" });

export function derivePipelineStatus(
  extraction: ExtractionRuntimeState, expansion?: ExpansionActivity, health: ExtractionHealth | null = null, ended = false, active: { id: string } | null = null,
  lostCheckpointId: string | null = null, now = Date.now(), holds?: PipelineHolds,
): PipelineStatus {
  if (lostCheckpointId) return lostPlace(lostCheckpointId);
  const status = baseStatus(extraction, expansion, health, ended, active, now, holds);
  return withFailedReply(health?.kind === "transport" && health.fallback && !status.detail ? { ...status, detail: failoverDetail(health.fallback) } : status);
}

const readStalled = (since: number, now: number): PipelineStatus =>
  ({ state: "stalled-rechecking", text: READ_STALLED_TEXT, detail: `read in flight ${Math.round((now - since) / 1000)} s`, needsSetup: false, nextAction: "retry", retryable: true });

function baseStatus(
  extraction: ExtractionRuntimeState, expansion: ExpansionActivity | undefined, health: ExtractionHealth | null, ended: boolean, active: { id: string } | null, now: number,
  holds?: PipelineHolds,
): PipelineStatus {
  if (ended) return { state: "complete", text: "The story has ended. You can keep playing on in the epilogue.", detail: null, needsSetup: false, nextAction: null };
  const problem = pipelineProblem(extraction, health, active?.id ?? null, now);
  if (problem) return problem;
  if (editRereadPending(extraction.scheduler)) {
    return { state: "catching-up", text: EDIT_CATCH_UP_TEXT, detail: `re-reading after the edit (${extraction.scheduler.rereadReason})`, needsSetup: false, nextAction: "wait" };
  }
  if (expansion?.generating) {
    return { state: "working", text: "Preparing the road ahead…", detail: null, needsSetup: false, nextAction: "wait" };
  }
  const since = extraction.scheduler.inFlightSince ?? null;
  if (extraction.scheduler.inFlight && since !== null && now - since >= READ_WAIT_BOUND_MS) return readStalled(since, now);
  const reply = replyHold(holds, now);
  if (reply) return reply;
  if (extraction.scheduler.inFlight) return readHold(holds, now) ?? { state: "reading", text: "Reading the last few messages…", detail: null, needsSetup: false, nextAction: "wait" };
  if (extraction.scheduler.yielding) return waitingStatus("inner-beat");
  if (extraction.scheduler.queueDepth > 0) return { state: "working", text: "Working through what just happened…", detail: null, needsSetup: false, nextAction: "wait" };
  return { state: "idle", text: "Following along.", detail: null, needsSetup: false, nextAction: "wait" };
}

function pipelineProblem(extraction: ExtractionRuntimeState, health: ExtractionHealth | null, activeCheckpointId: string | null, now: number): PipelineStatus | null {
  const { settings, scheduler, reconciliationEvents } = extraction;
  if (scheduler.lastError) {
    return { state: "error", text: "The story stopped keeping up — something went wrong reading the scene.", detail: scheduler.lastError, needsSetup: false, nextAction: "wait" };
  }
  if (!settings.enabled) {
    return { state: "not-configured", text: "The story will not move on its own — turn that on in the extension settings.", detail: null, needsSetup: true, nextAction: "repair" };
  }
  if (!settings.profileId) {
    return { state: "not-configured", text: "Nothing is following the story yet — choose a memory model in the extension settings.", detail: null, needsSetup: true, nextAction: "repair" };
  }
  if (health?.kind === "config") {
    return {
      state: "not-configured",
      text: "Nothing is following the story — the memory model it used cannot be reached. Choose one in the extension settings.",
      detail: health.detail,
      needsSetup: true,
      nextAction: "repair",
    };
  }
  if (health?.kind === "transport" && !health.fallback) {
    return { state: "stalled-rechecking", text: TRANSPORT_PLAYER_TEXT, detail: health.detail, needsSetup: false, nextAction: "retry", retryable: true };
  }
  const fresh = (scheduledAt: string) => { const at = Date.parse(scheduledAt); return !Number.isFinite(at) || now - at < RECHECK_STALE_MS; };
  const openHere = (event: { resolvedAt: string | null; checkpointId: string; scheduledAt: string }) =>
    event.resolvedAt === null && fresh(event.scheduledAt) && (activeCheckpointId === null || event.checkpointId === activeCheckpointId);
  const rechecking = scheduler.inFlight || scheduler.queueDepth > 0;
  const open = reconciliationEvents.filter(openHere);
  if (rechecking && open.length) {
    return { state: "stalled-rechecking", text: "Catching up — re-checking recent scenes.", detail: null, needsSetup: false, nextAction: "retry",
      quietUntil: Date.parse(open[0].scheduledAt) + RECHECK_CHIP_MS };
  }
  return null;
}
