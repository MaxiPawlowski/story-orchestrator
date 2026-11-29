import type { TalkControl } from "@engine/index";
import { resolveTalkPolicy, speechRows } from "@talk/index";
import { TalkController, type TalkControlHost } from "./talkControl";
import { SpeechBudget } from "./speechBudget";
import type { SpeechEvent } from "./speechLedger";
import type { ChainEnd } from "./chainEnds";
import { EmptyReplyRecovery, isThoughtOnlyReply } from "./emptyReply";
import { testOwnership } from "../../test/findings/testOwnership";

const SYSTEM = { enabled: true, max: 3, stopOnTransition: true, holdExtraction: false };
const ROSTER = [{ id: "guard", name: "Mara" }, { id: "sage", name: "Finn" }, { id: "dm", name: "Narrator" }];
const BY_NAME: Record<string, string> = { Mara: "guard", Finn: "sage", Narrator: "dm" };
const THOUGHT = "The beam is heavy and I should think about where to grip it before I say a single word to anyone.";
type Row = { name: string; mes: string; is_user: boolean; swipe_id?: number; extra?: { reasoning?: string } };

const makeRun = (picks: Array<string | null>, second: "reply" | "empty" = "reply", options: { followed?: boolean; held?: boolean; max?: number } = {}) => {
  const calls = { triggered: [] as string[], ends: [] as ChainEnd[], asked: [] as number[] };
  let chat: Row[] = [{ name: "Rook", mes: "Mara, Finn, help me lift this beam.", is_user: true }];
  let events: SpeechEvent[] = [];
  let judged = 0;
  const control: TalkControl = { director: true };
  const policy = resolveTalkPolicy({ control, chainMax: 3, activeReplies: false });
  const budget = new SpeechBudget({ chat: () => chat, chatId: () => "chat-1", events: () => events, setEvents: (next) => { events = next; }, policy: () => policy, persist: () => undefined });
  const lastSpeaker = () => { const row = [...chat].reverse().find((entry) => !entry.is_user); return row ? BY_NAME[row.name] ?? null : null; };
  let recovery: EmptyReplyRecovery | null = null;
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const host: TalkControlHost = {
    ownership: testOwnership(),
    isGroupChat: () => true,
    getChatId: () => "chat-1",
    getActiveTalkControl: () => control,
    getRoster: () => ROSTER,
    getEnabledRosterIds: () => ROSTER.map((member) => member.id),
    getLastSpeakerRosterId: lastSpeaker,
    getDraftedRosterId: () => "guard",
    getLastMessageId: () => chat.length - 1,
    getWindow: () => chat.slice(-8).map((row) => ({ speaker: row.name, text: row.mes, isUser: row.is_user })),
    getCheckpointInfo: () => ({ id: "cp1", name: "Gate", objective: "Open it", storyTitle: "Ruins" }),
    getPlayerName: () => "Rook",
    callDirector: async () => "SPEAKER: Finn",
    judgeDirector: async () => {
      const name = picks[judged];
      judged += 1;
      return name ? { kind: "member", rosterId: BY_NAME[name], name, confidence: 0.9, via: "choice" } : { kind: "player", confidence: 0.9, via: "choice" };
    },
    triggerMember: async (name) => { calls.triggered.push(name); },
    recordDecision: () => undefined,
    recordChainEnd: (end) => { calls.ends.push(end); },
    replyEmpty: (messageId) => isThoughtOnlyReply(chat[messageId]),
    retriesEmpty: (messageId) => recovery?.retrying(messageId) ?? false,
    getChainConfig: () => ({ ...SYSTEM, max: options.max ?? SYSTEM.max }),
    getTalkPolicy: () => policy,
    getSpeechRows: () => speechRows(chat),
    getEntryStart: () => 0,
    getEntryKey: () => "cp1@0",
    reserveSpeech: (request) => budget.reserve(request),
    settleSpeech: (reservation, messageId) => budget.settle(reservation, messageId),
    speechYielded: () => budget.yieldPending(),
    consequence: () => null,
    causeHandled: (cause) => budget.causeHandled(cause),
    lastAddressAt: () => budget.lastAddressAt(),
  };
  const controller = new TalkController(host);
  const swipe = async (messageId: number) => {
    controller.onWrapperStarted({ type: "swipe" });
    const row = chat[messageId];
    const next = second === "reply" ? { mes: "\"On three, then. Lift from the knees.\"", extra: {} } : { mes: "", extra: { reasoning: THOUGHT } };
    Object.assign(row, next, { swipe_id: 1 });
    controller.onReplyRendered(messageId, "swipe");
    if (isThoughtOnlyReply(row)) void recovery?.observe(messageId, "swipe");
    await controller.onWrapperFinished();
  };
  recovery = new EmptyReplyRecovery({
    storyChat: () => "chat-1", openChat: () => "chat-1", row: (id) => chat[id], chatLength: () => chat.length + (options.followed ? 1 : 0),
    busy: () => controller.chainPending(),
    askAgain: async (id) => { calls.asked.push(id); await swipe(id); return { ok: true }; },
    ownership: () => testOwnership(), journal: () => undefined, wait: () => (options.held ? new Promise<void>(() => undefined) : gate),
    outcome: (id, outcome) => controller.onEmptyReplyOutcome(id, outcome),
  });
  const run = async () => {
    await controller.ready;
    controller.onWrapperStarted({ type: "normal" });
    await controller.intercept(() => undefined, "normal");
    chat = [...chat, { name: "Mara", mes: "", is_user: false, extra: { reasoning: THOUGHT } }];
    controller.onReplyRendered(1, "normal");
    const observed = (recovery as EmptyReplyRecovery).observe(1, "normal");
    await controller.onWrapperFinished();
    const parked = { ends: [...calls.ends], triggered: [...calls.triggered] };
    release();
    return { parked, outcome: options.held ? null : await observed };
  };
  const finn = async () => {
    controller.onWrapperStarted({ type: "normal" });
    controller.onGenerationStarted({ force_chid: 1 }, "normal");
    chat = [...chat, { name: "Finn", mes: "\"I have the other end.\"", is_user: false }];
    controller.onReplyRendered(chat.length - 1, "normal");
    await controller.onWrapperFinished();
  };
  return { controller, calls, run, finn };
};

const reasons = (ends: ChainEnd[]) => ends.map((end) => [end.reason, end.voices]);

const settle = async () => {
  for (let tick = 0; tick < 5; tick += 1) await Promise.resolve();
};

describe("v3.0 71 C38: a chain voice that comes back thought-only waits for its one retry", () => {
  it("the chain waits while the recovery swipes, then the second addressee speaks", async () => {
    const made = makeRun(["Mara", "Finn", null]);
    const { parked, outcome } = await made.run();
    expect(parked).toEqual({ ends: [], triggered: [] });
    expect(outcome).toBe("asked-again");
    expect(made.calls.asked).toEqual([1]);
    expect(made.calls.triggered).toEqual(["Finn"]);
    expect(made.calls.ends).toEqual([]);
  });

  it("the recovered voice counts once: the next voice is the second, not the third", async () => {
    const made = makeRun(["Mara", "Finn", null], "reply", { max: 2 });
    await made.run();
    expect(made.calls.triggered).toEqual(["Finn"]);
    await made.finn();
    expect(made.calls.ends.map((end) => end.voices)).toEqual([2]);
    expect(made.calls.triggered).toEqual(["Finn"]);
  });

  it("a second empty reply kept for the player ends the chain as empty, once", async () => {
    const made = makeRun(["Mara", "Finn", null], "empty");
    const { parked } = await made.run();
    expect(parked.ends).toEqual([]);
    await settle();
    expect(reasons(made.calls.ends)).toEqual([["empty", 1]]);
    expect(made.calls.triggered).toEqual([]);
  });

  it("a recovery that will not ask again ends the chain as empty", async () => {
    const made = makeRun(["Mara", "Finn", null], "reply", { followed: true });
    const { outcome } = await made.run();
    expect(outcome).toBe("not-asked");
    expect(made.calls.asked).toEqual([]);
    expect(reasons(made.calls.ends)).toEqual([["empty", 1]]);
    expect(made.calls.triggered).toEqual([]);
  });

  it("a quiet wrapper other than the retry, or the player writing, still ends a waiting chain", async () => {
    const quiet = makeRun(["Mara", "Finn", null], "reply", { held: true });
    const { parked } = await quiet.run();
    expect(parked).toEqual({ ends: [], triggered: [] });
    quiet.controller.onWrapperStarted({ type: "quiet" });
    expect(reasons(quiet.calls.ends)).toEqual([["interrupted", 1]]);
    const player = makeRun(["Mara", "Finn", null], "reply", { held: true });
    await player.run();
    player.controller.onPlayerMessage();
    player.controller.onEmptyReplyOutcome(1, "asked-again");
    await settle();
    expect(reasons(player.calls.ends)).toEqual([["player", 1]]);
    expect(player.calls.triggered).toEqual([]);
  });
});
