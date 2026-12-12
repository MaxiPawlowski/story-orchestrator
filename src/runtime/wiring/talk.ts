import { askLinked } from "@extraction/index";
import { getActiveCharacterId, getActiveGroup, getCharacterNameById, getContext, getPlayerName, readReasoningTags, startGroupVoice } from "@services/STAPI";
import { log } from "@utils/log";
import { gatedInterceptor } from "../loudGenerationGate";
import { CHAT_SETTLE_TIMEOUT_MS, chatSettle } from "../chatSettle";
import { spikeSeams } from "../spikeSeams";
import type { JudgeRuntime } from "../judge";
import { routedProfileId } from "../requestBudget";
import { runtimeManager } from "../runtimeManager";
import type { TalkControlHost } from "../talkControl";
import { DIRECTOR_MAX_TOKENS } from "../talkChain";
import { loadTalkKit, talkKit } from "../talkPort";
import { promptCost } from "../promptCost";
import type { Disposers, LiveParts, WindowAccess } from "./types";
import { presentRosterIds } from "../whereabouts";
import { messageRevision } from "../yourMove";
import { speechRows } from "@talk/index";
import { entryKey } from "../effectsApplierHost";
import { consequenceSince } from "../speechConsequence";
import { isThoughtOnlyReply, residueTags } from "../emptyReply";
import { emptyReplyRetrying } from "../emptyReplyHost";
import { withholds } from "../generationLifecycle";
import { readCoverageEnd } from "@extraction/readCursor";
import { promptRoom, roomKey } from "../promptRoom";
import type { ChunkTrimLive } from "../historyChunkHost";

const talkHost = (live: LiveParts, judgeRuntime: JudgeRuntime, { chatLastId, recentTurns }: WindowAccess): TalkControlHost => ({
  isGroupChat: () => Boolean(getActiveGroup()),
  getChatId: () => getContext().chatId ?? null,
  getActiveTalkControl: () => runtimeManager.getActiveTalkControl(),
  getRoster: () => runtimeManager.getStory()?.roster ?? [],
  getEnabledRosterIds: () => presentRosterIds(runtimeManager.getStory(), runtimeManager.getEngineState()?.blackboard.values ?? {}, runtimeManager.getEnabledCharacterIds()),
  getLastSpeakerRosterId: () => runtimeManager.getActiveSpeakerId(),
  getDraftedRosterId: () => {
    const name = getCharacterNameById(getActiveCharacterId());
    return name ? runtimeManager.rosterIdForName(name) : null;
  },
  getLastMessageId: chatLastId,
  getWindow: recentTurns,
  getCheckpointInfo: () => runtimeManager.getActiveCheckpointInfo(),
  getPendingCheckpointId: () => runtimeManager.getPendingCheckpointId(),
  postsOpener: (id) => (runtimeManager.getStory()?.checkpointById[id]?.effects?.npc_replies ?? [])
    .some((reply) => reply.trigger === "onEnter" && reply.enabled !== false && reply.new_chat_only !== true),
  callDirector: async (prompt, signal) => {
    const { text, spanId } = await askLinked(runtimeManager.model, prompt, { role: "director", pass: "director", maxTokens: DIRECTOR_MAX_TOKENS, signal });
    return { text, spanId: spanId ?? null };
  },
  breakerOpen: () => live.scheduler?.breakerOpen(routedProfileId("director")) ?? false,
  directorSkip: () => runtimeManager.getEffectiveSettings().sidePass.directorSkip,
  triggerMember: startGroupVoice,
  recordDecision: (audit) => runtimeManager.recordTalkDecision(audit),
  recordChainEnd: (end) => runtimeManager.recordChainEnd(end),
  getLastMessageRevision: () => messageRevision((getContext().chat ?? []).at(-1)),
  replyEmpty: (messageId) => isThoughtOnlyReply((getContext().chat ?? [])[messageId], residueTags(readReasoningTags())),
  retriesEmpty: emptyReplyRetrying,
  judgeDirector: (input) => judgeRuntime.director(input),
  getPlayerName,
  random: () => runtimeManager.chance.talkRandom(),
  getChainConfig: () => runtimeManager.getTalkChainConfig(),
  setExtractionHold: (hold) => runtimeManager.setExtractionHold(hold),
  getTalkPolicy: () => runtimeManager.talkPolicy(),
  getSpeechRows: () => speechRows(getContext().chat ?? []),
  getEntryStart: () => runtimeManager.getEngineState()?.checkpointStartedMessageId ?? 0,
  getEntryKey: () => entryKey(runtimeManager.getEngineState()),
  reserveSpeech: (request) => runtimeManager.speech.reserve(request),
  settleSpeech: (reservation, messageId) => runtimeManager.speech.settle(reservation, messageId),
  speechYielded: () => runtimeManager.speech.yieldPending(),
  armDirection: (member, text) => runtimeManager.directDraft(member, text),
  consequence: () => consequenceSince(runtimeManager.getBoundaryLog(), getContext().chat ?? []),
  causeHandled: (cause) => runtimeManager.speech.causeHandled(cause),
  lastAddressAt: () => runtimeManager.speech.lastAddressAt(),
  recordCue: (line) => runtimeManager.recordCue(line),
  ownership: runtimeManager.getOwnership(),
});

const holdForChat = async (type: string) => {
  await holdForLoad();
  await spikeSeams.hold?.(type);
};

const holdForLoad = async () => {
  if (await chatSettle.until() !== "timed-out") return;
  log.warn("a reply started while this chat's story was still loading; it went ahead after the wait");
  const waited = `${CHAT_SETTLE_TIMEOUT_MS / 1000} s`;
  runtimeManager.noteRecap("a reply went ahead before this chat's story finished loading", `the load was still running after ${waited}, so cast and speaker direction may not have applied`);
};

export const startKeepLastQuestion = (disposers: Disposers) => {
  const pass = { stop: null as (() => void) | null, disposed: false };
  disposers.push(() => { pass.disposed = true; pass.stop?.(); });
  void import("../keepLastQuestionLive").then(({ startLiveKeepLastQuestion }) => { if (!pass.disposed) pass.stop = startLiveKeepLastQuestion(); });
  const voice = { stop: null as (() => void) | null, disposed: false };
  disposers.push(() => { voice.disposed = true; voice.stop?.(); });
  void import("../crossVoiceLive").then(({ startLiveCrossVoice }) => { if (!voice.disposed) voice.stop = startLiveCrossVoice(); });
  const prose = { stop: null as (() => void) | null, disposed: false };
  disposers.push(() => { prose.disposed = true; prose.stop?.(); });
  void import("../proseRepairLive").then(({ startLiveProseRepairs }) => { if (!prose.disposed) prose.stop = startLiveProseRepairs(); });
  const script = { stop: null as (() => void) | null, disposed: false };
  disposers.push(() => { script.disposed = true; script.stop?.(); });
  void import("../strayScriptLive").then(({ startLiveStrayScript }) => { if (!script.disposed) script.stop = startLiveStrayScript(); });
};

const trials = {
  disposed: false,
  contrast: null as { arm: (type: string, withheld: boolean) => boolean; dispose: () => void } | null,
  notes: null as ((rows: Array<Record<string, unknown>>, type: string, withheld: boolean) => number) | null,
  history: null as ((rows: Array<Record<string, unknown>>) => number) | null,
  stopEcho: null as (() => void) | null,
  chunks: null as ChunkTrimLive | null,
};

export const startPromptTrials = (disposers: Disposers) => {
  trials.disposed = false;
  disposers.push(() => {
    trials.disposed = true;
    trials.contrast?.dispose();
    trials.stopEcho?.();
    trials.chunks?.dispose();
    trials.contrast = null;
    trials.stopEcho = null;
    trials.chunks = null;
  });
  void import("../historyChunkHost").then(({ startChunkTrim }) => {
    if (trials.disposed) return;
    trials.chunks = startChunkTrim(() => runtimeManager.getEffectiveSettings().talk.chunkTrim === true);
  });
  void import("../proseRepairLive").then(({ applyLiveProseHistory }) => { if (!trials.disposed) trials.history = applyLiveProseHistory; });
  void import("../historyNotesLive").then(({ applyLiveHistoryNotes, startLiveHistoryNotes }) => {
    if (trials.disposed) return;
    trials.notes = applyLiveHistoryNotes;
    trials.stopEcho = startLiveHistoryNotes();
  });
};

const armSwipeContrast = async (type: string) => {
  if (type !== "swipe" || trials.disposed || runtimeManager.getEffectiveSettings().talk.swipeContrast !== true) return;
  if (!trials.contrast) {
    const { startSwipeContrast } = await import("../swipeContrastHost");
    if (trials.disposed) return;
    trials.contrast ??= startSwipeContrast();
  }
  trials.contrast.arm(type, withholds(type));
};

const cleanHistory = (chat: unknown[]) => {
  const cleaned = trials.history?.(chat.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object")) ?? 0;
  if (cleaned) log.debug("prose repairs on past replies in the prompt", cleaned);
};

const trimChunks = (chat: unknown[], type: string, contextSize: number) => {
  const outcome = trials.chunks?.apply(chat as Array<Record<string | symbol, unknown>>, type, contextSize, readCoverageEnd(runtimeManager.getExtractionAudits()));
  if (outcome?.dropped) log.debug("chunked history: older messages left the prompt in one chunk", outcome);
};

const noteHistory = (chat: unknown[], type: string) => {
  if (runtimeManager.getEffectiveSettings().memory.historyNotes !== true || !trials.notes) return;
  const added = trials.notes(chat.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object"), type, withholds(type));
  if (added) log.debug("history notes", added);
};

export const startTalk = (live: LiveParts, judgeRuntime: JudgeRuntime, window: WindowAccess, onLoreIntercept: (type: string, aborted: boolean) => Promise<void>) => {
  const host = talkHost(live, judgeRuntime, window);
  const kit = talkKit();
  if (kit) live.talk = new kit.TalkController(host);
  globalThis.talkControlInterceptor = gatedInterceptor(live.loudGate, () => Boolean(getActiveGroup()), async (chat, contextSize, abort, type) => {
    live.interceptEntry?.(type);
    runtimeManager.cueSwipe(type, (getContext().chat?.length ?? 0) - 1);
    promptCost.noteGenerationBudget(contextSize);
    let aborted = false;
    await live.talk?.intercept((immediate) => { aborted = true; abort(immediate); }, type);
    const beat = live.draftedBeat.decided(!aborted);
    if (!aborted) await armSwipeContrast(type);
    await beat;
    await onLoreIntercept(type, aborted);
    if (!aborted && Array.isArray(chat)) await runtimeManager.chapters.recall(chat, type);
    const folded = !aborted && Array.isArray(chat) ? runtimeManager.chapters.fold(chat, type, getContext().chat ?? []) : null;
    if (folded) runtimeManager.noteFolded(folded.folded);
    const room = roomKey(getContext().chatId, getContext().characterId);
    const head = room ? promptRoom.head(room) : null;
    if (!aborted && Array.isArray(chat)) await runtimeManager.chapters.primeCompaction(chat, type, contextSize, head);
    if (!aborted && Array.isArray(chat)) runtimeManager.chapters.compact(chat, type, getContext().chat ?? [], contextSize, readCoverageEnd(runtimeManager.getExtractionAudits()), head);
    if (!aborted && Array.isArray(chat)) trimChunks(chat, type, contextSize);
    if (!aborted && Array.isArray(chat)) cleanHistory(chat);
    if (!aborted && Array.isArray(chat)) noteHistory(chat, type);
  }, () => log.warn("speaker direction: a second reply started while one was already being written; it was stopped so the model is asked once"), holdForChat);
  const interceptor = globalThis.talkControlInterceptor;
  if (!kit) void loadTalkKit().then(({ TalkController }) => { if (globalThis.talkControlInterceptor === interceptor) live.talk = new TalkController(host); });
};
