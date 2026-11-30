import type { ModelCall } from "@extraction/index";
import type { InnerBeat } from "@memory/index";
import { ModelCallError } from "@extraction/modelError";
import { mintToken, tokenMatches, type RunContext, type RunOwnership, type RunToken } from "../runToken";
import { RunOwner } from "../runOwner";
import { createInnerBeatHost, INNER_DRAFT_WAIT_MS } from "../innerBeatHost";
import { innerCallsPerTurn, INNER_STALE_PREFETCH_MS, InnerCoordinator, type InnerCoordinatorDeps } from "./innerCoordinator";

const story = {
  title: "Vault",
  id: "vault",
  checkpointById: { cp1: { id: "cp1", name: "The Vault", objective: "Get inside.", type: "anchor", talk_control: { lead: "ponticius", speakers: [{ member: "arin", weight: 3 }, { member: "luke", weight: 1 }] } } },
  outgoingByCheckpoint: {},
  roster: [{ id: "arin", name: "Arin" }, { id: "ponticius", name: "Ponticius" }, { id: "luke", name: "Luke" }],
};

interface Setup {
  group?: boolean;
  fanOut?: "lead" | "top2";
  answers?: Array<string | Error | Promise<string>>;
  rows?: Array<{ name: string; mes: string; is_user?: boolean }>;
}

function harness(setup: Setup = {}) {
  const current: RunContext = { chatId: "chat-a", storyId: "vault", storyHash: "h1", sessionEpoch: 1, windowRevision: 0, lowestMutatedMessageId: null };
  const ownership: RunOwnership = { mint: (window = null) => mintToken(current, window), check: (token: RunToken) => tokenMatches(current, token) };
  const answers = [...(setup.answers ?? ["BEAT: Stall them at the door.\nTONE: wary"])];
  const prompts: string[] = [];
  const model = (async (prompt: string, ask: { role: string; pass: string }) => {
    prompts.push(`${ask.role}/${ask.pass}: ${prompt}`);
    const next = answers.length > 1 ? answers.shift() : answers[0];
    if (next instanceof Error) throw next;
    return { text: await next ?? "", finish: "stop" };
  }) as unknown as ModelCall;
  const rows = setup.rows ?? [{ name: "Arin", mes: "Not yet." }, { name: "Max", mes: "Open it.", is_user: true }];
  let beats: InnerBeat[] | undefined;
  const journal = jest.fn();
  const persist = jest.fn(async () => {});
  const deps: InnerCoordinatorDeps = {
    getStory: () => story as never,
    getState: () => ({ activeCheckpointId: "cp1", boundary: 2 }) as never,
    model,
    ownership,
    fanOut: () => setup.fanOut ?? "lead",
    chatId: () => current.chatId,
    chatRows: () => rows,
    window: (from, to) => rows.slice(from, to + 1).map((row) => ({ speaker: row.name, text: row.mes, isUser: Boolean(row.is_user) })),
    group: () => setup.group !== false,
    enabledIds: () => ["arin", "ponticius", "luke"],
    lastSpeaker: () => "arin",
    privateRows: (rosterId) => (rosterId === "ponticius" ? "- What you want: keep the guild solvent" : ""),
    steering: () => "raise the stakes",
    getBeats: () => beats,
    setBeats: (next) => { beats = next; },
    persist,
    journal,
  };
  return { deps, current, prompts, rows, journal, persist, beats: () => beats, answers };
}

describe("inner beat candidates (v2.6 plan 06 C, Q3 arms)", () => {
  it("v3.0 74 C-inner: lead arm covers the round's two likeliest, top2 arm three; the lead first, never the last speaker while others remain", () => {
    const lead = harness();
    expect(new InnerCoordinator(lead.deps).candidates(story as never, { activeCheckpointId: "cp1" } as never)).toEqual(["ponticius", "luke"]);
    const top2 = harness({ fanOut: "top2" });
    top2.deps.lastSpeaker = () => null;
    expect(new InnerCoordinator(top2.deps).candidates(story as never, { activeCheckpointId: "cp1" } as never)).toEqual(["ponticius", "arin", "luke"]);
    expect(innerCallsPerTurn("lead")).toBe(3);
    expect(innerCallsPerTurn("top2")).toBe(4);
  });

  it("v2.7 plan 03: outside a group nobody is a candidate, even a one-member roster", () => {
    const solo = harness({ group: false });
    expect(new InnerCoordinator(solo.deps).candidates({ ...story, roster: [story.roster[0]] } as never, { activeCheckpointId: "cp1" } as never)).toEqual([]);
    expect(new InnerCoordinator(solo.deps).candidates(story as never, { activeCheckpointId: "cp1" } as never)).toEqual([]);
  });
});

describe("the inner beat pass (v2.6 plan 06 C)", () => {
  it("writes one beat per candidate on role inner, built on the reply it read, with the member's private rows and the steering hint", async () => {
    const { deps, prompts, beats, persist } = harness();
    expect(await new InnerCoordinator(deps).playerLine()).toBe(2);
    expect(prompts[0]).toMatch(/^inner\/inner: /);
    expect(prompts[0]).toContain("keep the guild solvent");
    expect(prompts[0]).toContain("raise the stakes");
    expect(prompts[0]).toContain("Never decide what the player does");
    expect(beats()?.[0]).toEqual(expect.objectContaining({ chatId: "chat-a", memberId: "ponticius", basedOnMessageId: 1, checkpointId: "cp1", beat: "Stall them at the door.", tone: "wary" }));
    expect(beats()?.map((beat) => beat.memberId)).toEqual(["ponticius", "luke"]);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it("v2.8 19: in an open stretch the scene line carries no task, elsewhere the objective", async () => {
    const plain = harness();
    await new InnerCoordinator(plain.deps).playerLine();
    expect(plain.prompts[0]).toContain("Scene: The Vault — Get inside.");
    const open = harness();
    const stretch = { mode: "open", pace: "brief", pull_after: 3, arrive_when: { q: "inside", op: "==", v: true } };
    open.deps.getStory = () => ({ ...story, checkpointById: { cp1: { ...story.checkpointById.cp1, stretch } } }) as never;
    await new InnerCoordinator(open.deps).playerLine();
    expect(open.prompts[0]).toContain("Scene: The Vault — free play, no task: the player leads");
    expect(open.prompts[0]).not.toContain("Get inside.");
  });

  it("v2.8 19: an anchor's open opening drops the task from the scene line for its first player turns only", async () => {
    const opening = { mode: "open", pace: "brief", pull_after: 3 };
    const turn = (index: number) => [{ name: "Arin", mes: "Hm." }, { name: "Max", mes: `Line ${index}.`, is_user: true }];
    const arm = async (turns: number) => {
      const env = harness({ rows: Array.from({ length: turns }, (_, index) => turn(index)).flat() });
      env.deps.getStory = () => ({ ...story, checkpointById: { cp1: { ...story.checkpointById.cp1, stretch: opening } } }) as never;
      env.deps.getState = () => ({ activeCheckpointId: "cp1", boundary: 2, checkpointStartedMessageId: -1, lastMessageId: turns * 2 - 1 }) as never;
      await new InnerCoordinator(env.deps).playerLine();
      return env.prompts[0];
    };
    expect(await arm(2)).toContain("Scene: The Vault — free play, no task: the player leads");
    expect(await arm(2)).not.toContain("Get inside.");
    expect(await arm(3)).toContain("Scene: The Vault — Get inside.");
  });

  it("v3.0 74 C-inner: the player-line pass runs on the player's line only; the boundary pass only before any player line (an opener round)", async () => {
    const reply = harness({ rows: [{ name: "Max", mes: "Open it.", is_user: true }, { name: "Arin", mes: "Not yet." }] });
    expect(await new InnerCoordinator(reply.deps).playerLine()).toBe(0);
    expect(await new InnerCoordinator(reply.deps).run()).toBe(0);
    expect(reply.prompts).toEqual([]);
    const opener = harness({ rows: [{ name: "Arin", mes: "Welcome." }], answers: ["BEAT: Stall them at the door.", "BEAT: Watch the hall."] });
    expect(await new InnerCoordinator(opener.deps).run()).toBe(2);
    expect(opener.beats()?.map((beat) => [beat.memberId, beat.basedOnMessageId])).toEqual([["ponticius", 0], ["luke", 0]]);
  });

  it("C2 structural bound: speculative calls stay within innerCallsPerTurn a player turn, repairs included; the draft adds at most one call per drafted member", async () => {
    const { deps, prompts, rows } = harness({
      fanOut: "top2", answers: ["no format", "still none", "BEAT: Watch the hall.", "BEAT: Count the coins.", "BEAT: Ask the way.", "BEAT: Light a lamp.", "BEAT: Bar the gate."],
    });
    deps.lastSpeaker = () => null;
    const coordinator = new InnerCoordinator(deps);
    await coordinator.playerLine();
    rows.push({ name: "Luke", mes: "Me too!" });
    await coordinator.run();
    await coordinator.playerLine();
    expect(prompts).toHaveLength(innerCallsPerTurn("top2"));
    await coordinator.ensureFor("ponticius");
    await coordinator.ensureFor("ponticius");
    expect(prompts).toHaveLength(innerCallsPerTurn("top2") + 1);
    rows.push({ name: "Max", mes: "Fine.", is_user: true });
    await coordinator.playerLine();
    expect(prompts.length).toBeGreaterThan(innerCallsPerTurn("top2") + 1);
    expect(prompts.length).toBeLessThanOrEqual(2 * innerCallsPerTurn("top2") + 1);
  });

  it("repairs a malformed answer once, and journals an unusable one without writing", async () => {
    const repaired = harness({ answers: ["I think she waits.", "BEAT: Wait for the guard change."] });
    await new InnerCoordinator(repaired.deps).playerLine();
    expect(repaired.prompts[1]).toContain("did not follow the format");
    expect(repaired.beats()?.[0].beat).toBe("Wait for the guard change.");
    const hopeless = harness({ answers: ["nothing", "still nothing"] });
    await new InnerCoordinator(hopeless.deps).playerLine();
    expect(hopeless.beats()).toBeUndefined();
    expect(hopeless.journal).toHaveBeenCalledWith("Inner beat unusable", expect.stringContaining("ponticius"));
  });

  it("writes nothing when the chat changed while the call was out", async () => {
    let release: (value: string) => void = () => {};
    const held = new Promise<string>((resolve) => { release = resolve; });
    const { deps, current, beats, persist } = harness({ answers: [held] });
    const running = new InnerCoordinator(deps).playerLine();
    current.chatId = "chat-b";
    release("BEAT: Stall them.");
    await running;
    expect(beats()).toBeUndefined();
    expect(persist).not.toHaveBeenCalled();
  });

  it("control: the same held call that lands in its own chat is written", async () => {
    let release: (value: string) => void = () => {};
    const held = new Promise<string>((resolve) => { release = resolve; });
    const { deps, beats } = harness({ answers: [held] });
    const running = new InnerCoordinator(deps).playerLine();
    release("BEAT: Stall them.");
    await running;
    expect(beats()?.[0].beat).toBe("Stall them.");
  });

  it("inner|aborted: a held inner call aborted by a chat switch cancels its request and writes nothing", async () => {
    const { deps, beats, persist } = harness();
    const world = { chat: "chat-a" };
    const owner = new RunOwner({ openChatId: () => world.chat, storyId: () => "vault", storyHash: () => "h1" });
    owner.bump();
    const signals: AbortSignal[] = [];
    const model = ((_prompt: string, ask: { signal?: AbortSignal }) => new Promise((_resolve, reject) => {
      if (ask.signal) signals.push(ask.signal);
      ask.signal?.addEventListener("abort", () => reject(new ModelCallError("lapsed", "the request was cancelled")));
    })) as unknown as ModelCall;
    const running = new InnerCoordinator({ ...deps, model, ownership: owner.ownership, chatId: () => world.chat }).playerLine();
    await Promise.resolve();
    world.chat = "chat-b";
    owner.bump();
    await expect(running).rejects.toThrow("the request was cancelled");
    expect(signals).toHaveLength(1);
    expect(signals[0].aborted).toBe(true);
    expect(beats()).toBeUndefined();
    expect(persist).not.toHaveBeenCalled();
  });

  it("control: the same held call nobody aborts lands", async () => {
    const { deps, beats } = harness();
    deps.enabledIds = () => ["ponticius"];
    const owner = new RunOwner({ openChatId: () => "chat-a", storyId: () => "vault", storyHash: () => "h1" });
    owner.bump();
    let release: (value: { text: string; finish: string }) => void = () => {};
    const signals: AbortSignal[] = [];
    const model = ((_prompt: string, ask: { signal?: AbortSignal }) => new Promise((resolve) => {
      if (ask.signal) signals.push(ask.signal);
      release = resolve;
    })) as unknown as ModelCall;
    const running = new InnerCoordinator({ ...deps, model, ownership: owner.ownership }).playerLine();
    await Promise.resolve();
    release({ text: "BEAT: Hold the door.", finish: "stop" });
    await running;
    expect(signals[0]?.aborted).toBe(false);
    expect(beats()?.[0].beat).toBe("Hold the door.");
  });

  it("a backend failure rejects the pass and writes nothing (the boundary work catches it)", async () => {
    const { deps, beats } = harness({ answers: [new Error("API request failed")] });
    await expect(new InnerCoordinator(deps).playerLine()).rejects.toThrow("API request failed");
    expect(beats()).toBeUndefined();
  });

  it("inner|delayedError (CR-P22): a held call that rejects after the await rejects the pass and writes nothing", async () => {
    let fail: (error: Error) => void = () => {};
    const held = new Promise<string>((_resolve, reject) => { fail = reject; });
    const { deps, beats, persist } = harness({ answers: [held] });
    const running = new InnerCoordinator(deps).playerLine();
    await Promise.resolve();
    await Promise.resolve();
    expect(beats()).toBeUndefined();
    fail(new Error("API request failed"));
    await expect(running).rejects.toThrow("API request failed");
    expect(beats()).toBeUndefined();
    expect(persist).not.toHaveBeenCalled();
  });

  it("inner|duplicateCompletion (CR-P22): the same reply's pass run twice asks once per member and keeps one beat each", async () => {
    const { deps, beats, prompts } = harness();
    const coordinator = new InnerCoordinator(deps);
    await coordinator.playerLine();
    await coordinator.playerLine();
    expect(prompts).toHaveLength(2);
    expect(beats()).toHaveLength(2);
    expect(beats()?.[0]).toMatchObject({ memberId: "ponticius", basedOnMessageId: 1, beat: "Stall them at the door." });
  });

  it("journals a beat that was never drafted when a newer one replaces it", async () => {
    const { deps, rows, journal } = harness({ answers: ["BEAT: Stall them at the door.", "BEAT: Watch the hall.", "BEAT: Count the coins.", "BEAT: Ask about the key."] });
    const coordinator = new InnerCoordinator(deps);
    await coordinator.playerLine();
    rows.push({ name: "Arin", mes: "Fine." }, { name: "Max", mes: "Now.", is_user: true });
    await coordinator.playerLine();
    expect(journal).toHaveBeenCalledWith("Inner beat unused", expect.stringContaining("message 1"));
  });
});

describe("the beat at draft (host)", () => {
  it("v3.0 74 C-inner: a beat built before the player's newest line is never used; the one built on that line is, and journals once", async () => {
    const { deps, rows, beats, journal } = harness({ answers: ["BEAT: Hum by the door.", "BEAT: Watch the hall.", "BEAT: Stall them at the door.", "BEAT: Count the coins."] });
    const host = createInnerBeatHost({ ...deps, enabled: () => true, memberName: (id) => id });
    await host.playerLine();
    rows.push({ name: "Max", mes: "Go on.", is_user: true });
    expect(host.beatFor("ponticius")).toBe("");
    expect(journal).not.toHaveBeenCalledWith("Inner beat stale for ponticius", expect.any(String));
    await host.playerLine();
    expect(host.beatFor("ponticius")).toBe("Stall them at the door.");
    expect(beats()?.find((beat) => beat.memberId === "ponticius" && beat.basedOnMessageId === 2)?.used).toBe(true);
    await host.prepare("ponticius");
    expect(journal).toHaveBeenLastCalledWith("Inner beat used for ponticius");
    expect(journal.mock.calls.filter(([summary]) => String(summary).includes("for ponticius"))).toHaveLength(1);
    rows.push({ name: "Arin", mes: "Later." }, { name: "Max", mes: "Now.", is_user: true });
    expect(host.beatFor("ponticius")).toBe("");
  });

  it("v3.0 74 C-inner: the player's line starts the round's beats, built on that line, so the order it gave is in the prompt", async () => {
    const { deps, prompts, beats } = harness({ rows: [{ name: "Arin", mes: "Not yet." }, { name: "Max", mes: "Drop your weapons and kneel.", is_user: true }] });
    expect(await new InnerCoordinator(deps).playerLine()).toBe(2);
    expect(prompts.every((prompt) => prompt.includes("Max: Drop your weapons and kneel."))).toBe(true);
    expect(beats()?.map((beat) => [beat.memberId, beat.basedOnMessageId])).toEqual([["ponticius", 1], ["luke", 1]]);
  });

  it("v3.0 74 C-inner: a member drafted later in the round keeps the beat built on the player's line after another member replied", async () => {
    const { deps, rows } = harness();
    const host = createInnerBeatHost({ ...deps, enabled: () => true, memberName: (id) => id });
    await host.playerLine();
    rows.push({ name: "Ponticius", mes: "As you say." });
    expect(host.beatFor("luke")).toBe("Stall them at the door.");
  });

  it("v3.0 74 C-inner: once the player has spoken the boundary pass asks nothing; the round's beats come from the player's line and the draft", async () => {
    const { deps, rows, prompts } = harness();
    const coordinator = new InnerCoordinator(deps);
    await coordinator.playerLine();
    rows.push({ name: "Ponticius", mes: "As you say." });
    expect(await coordinator.run()).toBe(0);
    expect(prompts).toHaveLength(2);
  });

  it("a draft-time beat built on a later reply of the same player turn is fresh for a member drafted later in the round", async () => {
    const { deps, rows } = harness();
    const host = createInnerBeatHost({ ...deps, enabled: () => true, memberName: (id) => id });
    rows.push({ name: "Luke", mes: "Me first." });
    await host.prepare("ponticius");
    expect(host.beatFor("ponticius")).toBe("Stall them at the door.");
  });

  it("switched off: never loads the pass and never adds a beat", async () => {
    const { deps } = harness();
    const host = createInnerBeatHost({ ...deps, enabled: () => false, memberName: (id) => id });
    expect(host.beatFor("ponticius")).toBe("");
  });
});

describe("the beat follows the drafted member (T3-1 fix wave)", () => {
  const drafted = () => harness({ rows: [{ name: "Arin", mes: "Not yet." }, { name: "Max", mes: "Open it.", is_user: true }], answers: ["BEAT: Count the guards.", "BEAT: second"] });

  it("a member the boundary pass did not guess gets one beat at draft, built on the player's line, without a repair", async () => {
    const { deps, prompts, beats } = drafted();
    expect(await new InnerCoordinator(deps).ensureFor("luke")).toBe(true);
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain("Open it.");
    expect(beats()).toEqual([expect.objectContaining({ memberId: "luke", basedOnMessageId: 1, beat: "Count the guards." })]);
  });

  it("asks nothing when a fresh beat exists, and at most once per member per turn", async () => {
    const { deps, prompts } = harness({ rows: [{ name: "Arin", mes: "Not yet." }, { name: "Max", mes: "Open it.", is_user: true }], answers: ["no format"] });
    const coordinator = new InnerCoordinator(deps);
    expect(await coordinator.ensureFor("luke")).toBe(false);
    expect(await coordinator.ensureFor("luke")).toBe(false);
    expect(prompts).toHaveLength(1);
    const fresh = drafted();
    const once = new InnerCoordinator(fresh.deps);
    await once.ensureFor("luke");
    await once.ensureFor("luke");
    expect(fresh.prompts).toHaveLength(1);
  });

  it("waits for the player-line pass already asking for the same member instead of asking twice", async () => {
    let release: (value: string) => void = () => {};
    const held = new Promise<string>((resolve) => { release = resolve; });
    const { deps, prompts, rows } = harness({ answers: [held, "BEAT: Count the guards."] });
    const coordinator = new InnerCoordinator(deps);
    rows.push({ name: "Max", mes: "Now.", is_user: true });
    const running = coordinator.playerLine();
    const ensured = coordinator.ensureFor("ponticius");
    release("BEAT: Stall them.");
    expect(await ensured).toBe(true);
    await running;
    expect(prompts.filter((prompt) => prompt.includes("what Ponticius"))).toHaveLength(1);
  });

  it("v3.0 74 C-inner: a beat built on an earlier player line is rebuilt at draft, on the newest one", async () => {
    const { deps, prompts, rows, beats } = harness({ answers: ["BEAT: Hum a tune.", "BEAT: Watch the hall.", "BEAT: Count the guards."] });
    const coordinator = new InnerCoordinator(deps);
    await coordinator.playerLine();
    rows.push({ name: "Max", mes: "Now.", is_user: true });
    expect(await coordinator.ensureFor("ponticius")).toBe(true);
    expect(prompts.at(-1)).toContain("Max: Now.");
    expect(beats()?.filter((beat) => beat.memberId === "ponticius").map((beat) => beat.basedOnMessageId)).toEqual([1, 2]);
  });

  it("a swipe of the member's own reply builds on the message before it, never on the reply being replaced", async () => {
    const { deps, beats } = harness({ rows: [{ name: "Max", mes: "Open it.", is_user: true }, { name: "Luke", mes: "Swiped away." }] });
    await new InnerCoordinator(deps).ensureFor("luke");
    expect(beats()?.[0]).toMatchObject({ memberId: "luke", basedOnMessageId: 0 });
  });

  it("finding 4: the token is minted before waiting on the in-flight pass, so a chat switch during that wait asks and writes nothing", async () => {
    let release: (value: string) => void = () => {};
    const held = new Promise<string>((resolve) => { release = resolve; });
    const { deps, current, prompts, beats } = harness({ answers: [held, "still no format", "BEAT: Second ask."] });
    const coordinator = new InnerCoordinator(deps);
    const running = coordinator.playerLine();
    const ensured = coordinator.ensureFor("ponticius");
    current.chatId = "chat-b";
    release("no format");
    await running;
    expect(await ensured).toBe(false);
    expect(prompts).toHaveLength(2);
    expect(beats()).toBeUndefined();
  });

  it("writes nothing when the chat changed while the draft-time call was out", async () => {
    let release: (value: string) => void = () => {};
    const held = new Promise<string>((resolve) => { release = resolve; });
    const { deps, current, beats } = harness({ rows: [{ name: "Max", mes: "Open it.", is_user: true }], answers: [held] });
    const ensured = new InnerCoordinator(deps).ensureFor("luke");
    current.chatId = "chat-b";
    release("BEAT: Stall them.");
    expect(await ensured).toBe(false);
    expect(beats()).toBeUndefined();
  });

  it("the host waits at most INNER_DRAFT_WAIT_MS at draft; a late beat still lands for the swipe after", async () => {
    jest.useFakeTimers();
    try {
      let release: (value: string) => void = () => {};
      const held = new Promise<string>((resolve) => { release = resolve; });
      const { deps, beats } = harness({ rows: [{ name: "Max", mes: "Open it.", is_user: true }], answers: [held] });
      const host = createInnerBeatHost({ ...deps, enabled: () => true, memberName: (id) => id });
      let done = false;
      const prepared = host.prepare("luke").then(() => { done = true; });
      await jest.advanceTimersByTimeAsync(INNER_DRAFT_WAIT_MS);
      await prepared;
      expect(done).toBe(true);
      expect(host.beatFor("luke")).toBe("");
      release("BEAT: Late.");
      await jest.advanceTimersByTimeAsync(0);
      expect(beats()?.[0]).toMatchObject({ memberId: "luke", beat: "Late." });
    } finally {
      jest.useRealTimers();
    }
  });

  it("v3.0 38 R3: an in-flight prefetch older than the draft wait is not waited for, and no second call starts", async () => {
    let release: (value: string) => void = () => {};
    const held = new Promise<string>((resolve) => { release = resolve; });
    let clock = 0;
    const { deps, prompts, rows } = harness({ answers: [held] });
    const coordinator = new InnerCoordinator({ ...deps, waitOnce: () => true, now: () => clock });
    const running = coordinator.playerLine();
    rows.push({ name: "Max", mes: "Now.", is_user: true });
    clock = INNER_STALE_PREFETCH_MS + 1;
    expect(await coordinator.ensureFor("ponticius")).toBe(false);
    expect(prompts).toHaveLength(1);
    release("BEAT: Stall them.");
    await running;
  });

  it("v3.0 38 R3: a young prefetch is waited for once; it is never followed by a second draft-time call", async () => {
    let release: (value: string) => void = () => {};
    const held = new Promise<string>((resolve) => { release = resolve; });
    const { deps, prompts, rows } = harness({ answers: [held, "still no format", "BEAT: Third."] });
    const coordinator = new InnerCoordinator({ ...deps, waitOnce: () => true, now: () => 0 });
    const running = coordinator.playerLine();
    rows.push({ name: "Max", mes: "Now.", is_user: true });
    const ensured = coordinator.ensureFor("ponticius");
    release("no format");
    await running;
    expect(await ensured).toBe(false);
    expect(prompts.filter((prompt) => prompt.includes("what Ponticius"))).toHaveLength(2);
  });

  it("does nothing outside a group or when the beat is switched off", async () => {
    const solo = harness({ group: false });
    await createInnerBeatHost({ ...solo.deps, enabled: () => true, memberName: (id) => id }).prepare("luke");
    const off = harness();
    await createInnerBeatHost({ ...off.deps, enabled: () => false, memberName: (id) => id }).prepare("luke");
    expect([...solo.prompts, ...off.prompts]).toEqual([]);
  });
});

describe("v3.0 74 C-inner: narrator beats and rotation", () => {
  const narrated = { ...story, roster: [...story.roster, { id: "voice", name: "The Voice", view: "omniscient" }] };
  const narrator = (answers: string[]) => {
    const env = harness({ answers, rows: [{ name: "Max", mes: "I light the torch.", is_user: true }] });
    env.deps.getStory = () => narrated as never;
    env.deps.enabledIds = () => ["arin", "ponticius", "voice"];
    return env;
  };

  it("the narrator is asked about the world only, in the third person, with the members who speak for themselves named as off limits", async () => {
    const { deps, prompts, beats } = narrator(["BEAT: The torchlight shows a crack in the vault wall."]);
    await new InnerCoordinator(deps).ensureFor("voice");
    expect(prompts[0]).toContain("The Voice narrates the world");
    expect(prompts[0]).toContain("Arin and Ponticius speak for themselves: never name them");
    expect(prompts[0]).toContain("never as I or we");
    expect(prompts[0]).not.toContain("Decide what The Voice is trying to do");
    expect(beats()?.[0].beat).toBe("The torchlight shows a crack in the vault wall.");
  });

  it("drops a narrator beat that names a self-voiced member or speaks as I, after one repair when the budget allows", async () => {
    const named = narrator(["BEAT: Arin draws her blade.", "BEAT: The torch gutters in a cold draught."]);
    const coordinator = new InnerCoordinator(named.deps);
    named.deps.getStory = () => ({ ...narrated, checkpointById: { cp1: { ...narrated.checkpointById.cp1, talk_control: { lead: "voice" } } } }) as never;
    await coordinator.playerLine();
    expect(named.prompts[1]).toContain("named a character who speaks for themselves");
    expect(named.beats()?.[0]).toMatchObject({ memberId: "voice", beat: "The torch gutters in a cold draught." });
    const first = narrator(["BEAT: I will have the guards respond."]);
    expect(await new InnerCoordinator(first.deps).ensureFor("voice")).toBe(false);
    expect(first.beats()).toBeUndefined();
    expect(first.journal).toHaveBeenCalledWith("Inner beat dropped", expect.stringContaining("first person"));
  });

  it("a member's prompt carries its last two beats and the no-invented-threat rule; a beat repeating one is dropped", async () => {
    const { deps, prompts, beats, journal, rows } = harness({ answers: ["BEAT: Draw steel and lunge at the guard."] });
    const old = (beat: string, at: number): InnerBeat => ({ chatId: "chat-a", memberId: "luke", basedOnMessageId: at, checkpointId: "cp1", beat, at: "t" });
    let ring: InnerBeat[] = [old("Hum a tune.", -3), old("Draw steel and lunge at the guard.", -2), old("Lunge at the guard with steel drawn.", -1)];
    deps.getBeats = () => ring;
    deps.setBeats = (next) => { ring = next; };
    rows.push({ name: "Max", mes: "Easy now.", is_user: true });
    expect(await new InnerCoordinator(deps).ensureFor("luke")).toBe(false);
    expect(prompts[0]).toContain("Luke's last moves:\n- Draw steel and lunge at the guard.\n- Lunge at the guard with steel drawn.");
    expect(prompts[0]).not.toContain("Hum a tune.");
    expect(prompts[0]).toContain("Never invent a danger");
    expect(journal).toHaveBeenCalledWith("Inner beat dropped", expect.stringContaining("repeated"));
    expect(beats()).toBeUndefined();
  });
});
