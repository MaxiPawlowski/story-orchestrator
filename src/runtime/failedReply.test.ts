import { couldNot, wrote } from "@utils/writeResult";
import { FAILED_REPLY_CHIP, FAILED_REPLY_KEPT, FAILED_REPLY_REFUSED, FAILED_REPLY_REMOVED, FailedReplyRecovery, failedPipelineStatus, failedReplyText, isBlankReply, refusalCause, type FailedReplyDeps } from "./failedReply";
import { failedReplyStatus, readFailedReplyWith, retryFailedReplyWith, retryPipeline } from "./failedReplyState";
import { derivePipelineStatus, statusSentence, withFailedReply } from "./pipeline";
import { mintToken, tokenMatches, type RunContext, type RunOwnership } from "./runToken";
import type { ExtractionRuntimeState } from "./types";

const ownershipOf = (context: RunContext): RunOwnership => ({ mint: (window) => mintToken({ ...context }, window ?? null), check: (token) => tokenMatches({ ...context }, token) });

const blank = (name = "Kayla") => ({ name, is_user: false, mes: "", swipe_id: 0, swipes: [""], extra: {} });

interface Harness {
  deps: FailedReplyDeps;
  chat: unknown[];
  journal: Array<[string, string]>;
  retried: string[];
  changes: () => number;
  context: RunContext;
  setBusy: (busy: boolean) => void;
}

const harness = (chat: unknown[], over: Partial<FailedReplyDeps> = {}): Harness => {
  let busy = false;
  let changes = 0;
  let clock = 0;
  const context: RunContext = { chatId: "chat-a", storyId: "s", storyHash: "h", sessionEpoch: 1, windowRevision: 0 };
  const journal: Array<[string, string]> = [];
  const retried: string[] = [];
  const deps: FailedReplyDeps = {
    storyChat: () => "chat-a",
    openChat: () => context.chatId,
    row: (messageId) => chat[messageId],
    chatLength: () => chat.length,
    busy: () => busy,
    errored: () => true,
    removeLast: async (row) => {
      if (chat[chat.length - 1] !== row) return couldNot("not last");
      chat.pop();
      return wrote();
    },
    retry: async (member) => { retried.push(member); return wrote(); },
    ownership: () => ownershipOf(context),
    journal: (summary, note) => journal.push([summary, note]),
    changed: () => { changes += 1; },
    wait: async (ms) => { clock += ms; },
    now: () => clock,
    ...over,
  };
  return { deps, chat, journal, retried, changes: () => changes, context, setBusy: (value) => { busy = value; } };
};

const idleExtraction = (): ExtractionRuntimeState => ({
  settings: { enabled: true, profileId: "p" },
  scheduler: { inFlight: false, queueDepth: 0, lastError: null, yielding: false, rereadReason: null, inFlightSince: null },
  reconciliationEvents: [],
} as unknown as ExtractionRuntimeState);

describe("isBlankReply", () => {
  it("is a member reply with no text and no thought", () => {
    expect(isBlankReply(blank())).toBe(true);
    expect(isBlankReply({ ...blank(), mes: "  " })).toBe(true);
    expect(isBlankReply({ ...blank(), mes: "Kayla nods." })).toBe(false);
    expect(isBlankReply({ ...blank(), extra: { reasoning: "thinking" } })).toBe(false);
    expect(isBlankReply({ ...blank(), mes: "<channel|>" })).toBe(false);
    expect(isBlankReply({ ...blank(), is_user: true })).toBe(false);
    expect(isBlankReply({ ...blank(), is_system: true })).toBe(false);
    expect(isBlankReply(null)).toBe(false);
  });
});

describe("FailedReplyRecovery", () => {
  it("claims a blank reply so no turn is counted, removes it once SillyTavern is idle and journals it once", async () => {
    const h = harness([{ is_user: true, mes: "hello" }, blank()]);
    const recovery = new FailedReplyRecovery(h.deps);

    expect(recovery.claims(1, "normal")).toBe(true);
    expect(recovery.claims(1, "normal")).toBe(true);
    await recovery.settled();

    expect(h.chat).toHaveLength(1);
    expect(h.journal.map(([summary]) => summary)).toEqual([FAILED_REPLY_REMOVED]);
    expect(h.journal[0][1]).toContain("Kayla: the text model stopped answering; 1 empty message removed, no story turn counted");
    expect(recovery.current()).toMatchObject({ members: ["Kayla"], errored: true, removed: true });
    expect(h.changes()).toBe(2);
  });

  it("never claims a reply with text, a thought-only reply, a player line, a first message or another chat's reply", () => {
    const h = harness([{ is_user: true, mes: "hi" }, { ...blank(), mes: "Hello." }, { ...blank(), extra: { reasoning: "hm" } }, blank()]);
    const recovery = new FailedReplyRecovery(h.deps);
    expect(recovery.claims(0, "normal")).toBe(false);
    expect(recovery.claims(1, "normal")).toBe(false);
    expect(recovery.claims(2, "normal")).toBe(false);
    expect(recovery.claims(3, "first_message")).toBe(false);
    expect(new FailedReplyRecovery({ ...h.deps, storyChat: () => "chat-b" }).claims(3, "normal")).toBe(false);
    expect(recovery.current()).toBeNull();
  });

  it("gathers every member whose reply failed in one round and removes the trailing blanks after the round", async () => {
    const h = harness([{ is_user: true, mes: "hello" }, blank("Kayla"), blank("Bo")]);
    h.setBusy(true);
    let polls = 0;
    const recovery = new FailedReplyRecovery({ ...h.deps, wait: async () => { polls += 1; if (polls === 3) h.setBusy(false); } });
    recovery.claims(1, "normal");
    recovery.claims(2, "normal");
    await recovery.settled();

    expect(h.chat).toHaveLength(1);
    expect(recovery.current()?.members).toEqual(["Kayla", "Bo"]);
    expect(failedReplyText(["Kayla", "Bo"], true)).toBe("Replies from Kayla and Bo did not arrive: the text model stopped answering. Try again asks for them.");
  });

  it("leaves a blank that another reply followed, still counting no turn, and says why", async () => {
    const h = harness([{ is_user: true, mes: "hello" }, blank("Kayla"), { ...blank("Bo"), mes: "Bo waves." }]);
    const recovery = new FailedReplyRecovery(h.deps);
    recovery.claims(1, "normal");
    await recovery.settled();

    expect(h.chat).toHaveLength(3);
    expect(h.journal.map(([summary]) => summary)).toEqual([FAILED_REPLY_KEPT]);
    expect(recovery.current()?.removed).toBe(false);
  });

  it("removes nothing once the chat moved on", async () => {
    const h = harness([{ is_user: true, mes: "hello" }, blank()]);
    const recovery = new FailedReplyRecovery({ ...h.deps, wait: async () => { h.context.sessionEpoch = 2; } });
    recovery.claims(1, "normal");
    await recovery.settled();
    expect(h.chat).toHaveLength(2);
    expect(h.journal).toEqual([]);
  });

  it("retry asks each failed member again and clears the line; the player's next line clears it too", async () => {
    const h = harness([{ is_user: true, mes: "hello" }, blank("Kayla"), blank("Bo")]);
    const recovery = new FailedReplyRecovery(h.deps);
    recovery.claims(1, "normal");
    recovery.claims(2, "normal");
    await expect(recovery.retry()).resolves.toEqual(wrote());
    expect(h.retried).toEqual(["Kayla", "Bo"]);
    expect(recovery.current()).toBeNull();
    h.chat.push(blank("Kayla"));
    recovery.claims(1, "normal");
    recovery.clear();
    expect(recovery.current()).toBeNull();
  });

  it("a retry that cannot start keeps the line", async () => {
    const h = harness([{ is_user: true, mes: "hello" }, blank()], { retry: async () => couldNot("a reply is already being written") });
    const recovery = new FailedReplyRecovery(h.deps);
    recovery.claims(1, "normal");
    await expect(recovery.retry()).resolves.toEqual(couldNot("a reply is already being written"));
    expect(recovery.current()).not.toBeNull();
  });
});

describe("failed reply status", () => {
  it("says it in one player line with a retry, over the calm status, never over an ended story", () => {
    const base = derivePipelineStatus(idleExtraction());
    const status = withFailedReply(base, failedPipelineStatus({ members: ["Kayla"], errored: true, removed: true }));
    expect(status).toMatchObject({ state: "error", retryable: true, nextAction: null, chip: FAILED_REPLY_CHIP });
    expect(statusSentence(status)).toBe("Kayla's reply did not arrive: the text model stopped answering. Try again asks for it.");
    expect(withFailedReply(base, null)).toBe(base);
    expect(withFailedReply(base)).toBe(base);
    const ended = derivePipelineStatus(idleExtraction(), undefined, null, true);
    expect(withFailedReply(ended, failedPipelineStatus({ members: [], errored: false, removed: false }))).toBe(ended);
  });

  it("routes Try again to the failed reply while one is shown, else to the read retry", async () => {
    const reads: string[] = [];
    const retries: string[] = [];
    const unretry = retryFailedReplyWith(async () => { retries.push("reply"); });
    await retryPipeline(async () => { reads.push("read"); });
    let shown: ReturnType<typeof failedReplyStatus> = failedPipelineStatus({ members: ["Kayla"], errored: true, removed: true });
    const unread = readFailedReplyWith(() => shown);
    await retryPipeline(async () => { reads.push("read"); });
    shown = null;
    await retryPipeline(async () => { reads.push("read"); });
    unread();
    unretry();
    expect(reads).toEqual(["read", "read"]);
    expect(retries).toEqual(["reply"]);
  });
});

describe("a reply request refused before any text (playtest C32)", () => {
  const memory = { status: 409, message: "Not enough memory to load fast: 22004 MiB of commit free, 30544 MiB needed (Windows charges the model's GPU memory to commit too).", kind: "local_residency" };

  it("tells the player the text model could not load, with a retry, though no reply row exists", async () => {
    const h = harness([{ is_user: true, mes: "hello" }]);
    const recovery = new FailedReplyRecovery(h.deps);
    expect(recovery.refused("Kayla", memory)).toBe(true);
    expect(recovery.refused("Bo", memory)).toBe(true);
    const failed = recovery.current();
    if (!failed) throw new Error("the refusal was not kept");
    expect(failed).toMatchObject({ members: ["Kayla", "Bo"], messageIds: [], errored: true, cause: "memory" });
    const status = failedPipelineStatus(failed);
    expect(status).toMatchObject({ state: "error", retryable: true, chip: FAILED_REPLY_CHIP });
    expect(statusSentence(withFailedReply(derivePipelineStatus(idleExtraction()), status)))
      .toBe("Replies from Kayla and Bo did not arrive: the local text model could not load because the computer is short of memory. Try again asks for them.");
    expect(status.detail).toContain("409: Not enough memory to load fast");
    expect(h.journal).toEqual([[FAILED_REPLY_REFUSED, "Kayla: the local text model could not load because the computer is short of memory; no story turn counted"]]);
    await expect(recovery.retry()).resolves.toEqual(wrote());
    expect(h.retried).toEqual(["Kayla", "Bo"]);
    expect(recovery.current()).toBeNull();
  });

  it("names any other refusal plainly, and ignores a chat that plays no story", () => {
    const h = harness([]);
    const recovery = new FailedReplyRecovery(h.deps);
    expect(refusalCause({ status: 409, message: "The local text server exited.", kind: "local_residency" })).toBe("refused");
    expect(refusalCause(memory)).toBe("memory");
    recovery.refused(null, { status: 500, message: null, kind: null });
    const failed = recovery.current();
    expect(failed && failedReplyText(failed.members, true, failed.cause)).toBe("A reply did not arrive: the text model could not take the request. Try again asks for it.");
    expect(new FailedReplyRecovery({ ...h.deps, storyChat: () => "chat-b" }).refused("Kayla", memory)).toBe(false);
  });

  it("keeps the refusal's cause when a blank row of the same round is claimed after it", () => {
    const h = harness([{ is_user: true, mes: "hello" }, blank("Bo")]);
    const recovery = new FailedReplyRecovery(h.deps);
    recovery.refused("Kayla", memory);
    recovery.claims(1, "normal");
    expect(recovery.current()).toMatchObject({ members: ["Kayla", "Bo"], messageIds: [1], cause: "memory" });
  });
});
