import { ExtractionScheduler, probeModel, rollbackRereadReason, setAnsweredObserver, type SchedulerHost, type SchedulerJob, type SchedulerSettings } from "@extraction/index";
import { currentChatOwner, listConnectionProfiles, profileExists, subscribeToHostEvents } from "@services/STAPI";
import { setFailoverGate } from "../modelCall";
import { breakerWatchEntries } from "../breakerWatch";
import { runBoundaryWork } from "../boundaryWork";
import { requestBudget, routedProfileId } from "../requestBudget";
import { runtimeManager } from "../runtimeManager";
import { beginRun } from "../runToken";
import { spikeSeams } from "../spikeSeams";
import { droppedReadEnd } from "@extraction/readCursor";
import { readWaitClock } from "@extraction/yieldGate";
import type { Disposers, LiveParts } from "./types";
import { curatorQuiet } from "../sidePassCadence";
import { traceLog } from "../traceLog";

const schedulerHost = (live: LiveParts): SchedulerHost => {
  const publish = () => { if (live.scheduler) runtimeManager.setSchedulerSnapshot(readWait(live.scheduler.getSnapshot())); };
  const readWait = readWaitClock(publish);
  return {
    getStory: () => runtimeManager.getStory(),
    getEngineState: () => runtimeManager.getEngineState(),
    getExtractionSettings: (): SchedulerSettings => ({
      ...runtimeManager.getExtractionSettings(),
      profileId: routedProfileId("read"),
      budget: requestBudget(routedProfileId("read")),
    }),
    model: runtimeManager.model,
    getFacts: () => runtimeManager.getExtractionFacts(),
    getFiredTransitions: () => runtimeManager.getFiredTransitions(),
    getExpansionGateSources: () => runtimeManager.getExpansionGateSources(),
    cardScope: () => runtimeManager.getCardReadScope(),
    getOpenArcs: () => runtimeManager.getOpenArcs(),
    getOpenPromises: () => runtimeManager.promises.open(),
    witness: { present: () => runtimeManager.witness.present(), outage: (window) => runtimeManager.witness.outage(window) },
    getEpistemicLedgerCapable: () => runtimeManager.getEpistemicLedgerCapable(),
    getEntities: () => runtimeManager.getEntities(),
    readMemory: () => runtimeManager.readMemory(),
    applyExtractionAudit: (audit, facts, memory, arcs, epistemic, ledger, read) => runtimeManager.applyExtractionAudit(audit, facts, memory, arcs, epistemic, ledger, read),
    beginRead: (window) => beginRun(runtimeManager.getOwnership(), window),
    readsOpenChat: () => {
      const loaded = runtimeManager.getLoadedChatId();
      return loaded === null || currentChatOwner()?.chatId === loaded;
    },
    onSchedulerChange: publish,
    noteLapse: (summary, detail) => runtimeManager.noteRecap(summary, detail),
    noteHealth: (summary, detail) => runtimeManager.noteRecap(summary, detail),
    probeModel,
    profileExists,
    profileName: (id) => listConnectionProfiles().find((profile) => profile.id === id)?.name ?? id,
    heavyRouteKey: () => routedProfileId("synthesis"),
    mutationSettled: () => runtimeManager.rollbackSettled(),
    epoch: () => runtimeManager.getRunContext().sessionEpoch,
    judgeTyped: () => live.typedJudge,
    holdCadence: () => runtimeManager.isExtractionHeld(),
    readCursorSeed: () => runtimeManager.getReadCursorSeed(),
    yieldTo: () => runtimeManager.innerBeatPending(),
    traceJob: () => {
      const chatId = traceLog.openChat();
      const parent = traceLog.parentNow();
      return { queuedAt: Date.now(), chatId, ...traceLog.turnFor(chatId), ...(parent ? { parent } : {}) };
    },
    noteJob: (job, run) => {
      const trace = job.trace;
      traceLog.span({
        kind: job.run ? "boundary-work" : "read", name: job.run ? `job:${job.reason}` : `read:${job.reason}`, route: run.heavy ? "heavy lane" : "read lane",
        startedAt: run.startedAt, endedAt: Date.now(), outcome: run.ok ? "ok" : "error",
        ...(trace ? { chatId: trace.chatId, turnId: trace.turnId, queueMs: Math.max(0, run.startedAt - trace.queuedAt) } : {}),
        ...(trace?.cause ? { cause: trace.cause } : {}), ...(trace?.parent ? { parent: trace.parent } : {}),
      });
    },
  };
};

const scheduleSceneBreak = (live: LiveParts) => runtimeManager.onSceneBreakConfirmed((audit, collect) => {
  const place = (job: SchedulerJob) => (collect ? collect.push(job) : live.scheduler?.schedule(job));
  place({ priority: 2, reason: `scene-break:${audit.sceneBreak?.reason}`, run: () => runtimeManager.runSceneBreakPass(audit) });
  if (runtimeManager.getEpistemicLedgerCapable()) {
    place({ priority: 2, reason: `epistemic-ledger:${audit.sceneBreak?.reason}`, run: async () => { await runtimeManager.runEpistemicLedgerPass(audit); } });
  }
  const quiet = runtimeManager.getEffectiveSettings().sidePass.cadence && curatorQuiet(runtimeManager.getStagecraftState(), runtimeManager.getSnapshot().ui.authorView);
  if (runtimeManager.curatorDueForRun() && !quiet) {
    place({ priority: 4, reason: `wi-curator:scene-${audit.sceneBreak?.reason}`, run: async () => {
      await runtimeManager.runWiCuratorPass("scene-break");
      await runtimeManager.runLoreCreatePass("scene-break");
    } });
  }
  runtimeManager.meanwhile.schedule(`scene-${audit.sceneBreak?.reason}`, place);
});

export const startScheduler = (live: LiveParts, disposers: Disposers) => {
  disposers.push(setAnsweredObserver((call) => live.scheduler?.noteAnswered(call.profileId, call.ms)));
  live.scheduler = new ExtractionScheduler(schedulerHost(live));
  runtimeManager.attachScheduler(live.scheduler);
  disposers.push(setFailoverGate(live.scheduler.gate));
  disposers.push(() => { live.scheduler?.dispose(); runtimeManager.attachScheduler(null); });
  disposers.push(subscribeToHostEvents(breakerWatchEntries(() => live.scheduler, () => routedProfileId("read"))));
  disposers.push(runtimeManager.onBoundary((result) => {
    if (live.scheduler) runBoundaryWork({ result, manager: runtimeManager, scheduler: live.scheduler, ...(live.scene ? { scene: live.scene } : {}) });
  }));
  disposers.push(runtimeManager.onRollback((messageId, window, kind) => {
    if (spikeSeams.ownsReread?.()) return;
    live.scheduler?.schedule({ priority: 0, reason: rollbackRereadReason(messageId, kind), window });
  }));
  disposers.push(scheduleSceneBreak(live));
  disposers.push(runtimeManager.onArcsResolvedConfirmed((arcIds) => {
    live.scheduler?.schedule({ priority: 4, reason: `arc-summary:${arcIds.length}`, run: async () => { await runtimeManager.runArcSummaryPass(arcIds); } });
  }));
  disposers.push(runtimeManager.onEpochChanged(() => live.scheduler?.clearForNewWorld()));
  disposers.push(runtimeManager.subscribe(resumeDroppedReads(live)));
};

export const resumeDroppedReads = (live: LiveParts) => {
  let resumed: number | null = null;
  return () => {
    const epoch = runtimeManager.getRunContext().sessionEpoch;
    const state = runtimeManager.getEngineState();
    if (epoch === resumed || !state || !runtimeManager.getLoadedChatId()) return;
    resumed = epoch;
    live.scheduler?.resumeDroppedRead(droppedReadEnd(runtimeManager.getReadCursorSeed(), runtimeManager.getExtractionAudits()), state.lastMessageId);
  };
};
