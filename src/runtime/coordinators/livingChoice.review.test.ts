import { readFileSync } from "fs";
import { join } from "path";
import { parseStoryOrThrow, StoryEngine, type NormalizedStory } from "@engine/index";
import type { ModelCall } from "@extraction/index";
import type { LivingRuntimeState } from "@generation/living/types";
import { sanitizeLivingState } from "@generation/living/sanitize";
import { TENSION_NUMERIC } from "@pacing/tension";
import { mintToken, tokenMatches, type RunContext } from "../runToken";
import type { LivingInputs } from "../livingInputs";
import { LivingPort } from "../livingPort";
import { livingSlice } from "../livingSnapshot";
import { composeInlineTimeline, type InlineSources } from "../inlineTimeline";
import { defaultInlineSettings } from "../settingsModel";
import { LivingCoordinator, livingAuthorView, type LivingCoordinatorDeps } from "./livingCoordinator";

const fixture = (name: string): Record<string, unknown> => JSON.parse(readFileSync(join(process.cwd(), "test/fixtures", `${name}.story.json`), "utf8"));
const CANDIDATE = /What the world answers now \(candidate (w\d)\)/;
const peak = TENSION_NUMERIC.critical;

const inputs = (): LivingInputs => ({
  canon: "", openThreads: ["the dark lanterns"], resolvedThreads: [], plans: [], refused: null, playerNames: ["Max"], tension: "calm",
  restatesSecret: () => false, scrub: (text) => text,
});

const rig = (options: { candidates?: boolean; name?: (prompt: string) => string | undefined; afterPeak?: boolean } = {}) => {
  const raw = fixture("living-premise");
  const context: RunContext = { chatId: "c1", storyId: "s1", storyHash: "h1", sessionEpoch: 1, windowRevision: 0 };
  const engine = new StoryEngine({ now: () => 0 });
  const loaded = { record: { id: "s1", hash: "h1", raw }, story: parseStoryOrThrow(raw) as NormalizedStory };
  engine.loadStory(loaded.story);
  const extras: { living?: LivingRuntimeState } = {};
  const prompts: string[] = [];
  const journal: string[] = [];
  const model = (async (prompt: string) => {
    if (prompt.startsWith("Review one generated turning point")) return { text: JSON.stringify({ pass: true, issues: [] }), finish: "stop" as const };
    prompts.push(prompt);
    const candidate = (options.name ?? ((text: string) => CANDIDATE.exec(text)?.[1]))(prompt);
    return { text: JSON.stringify({
      name: `Turn ${prompts.length}`, objective: "The tide brings a sign to the quay.", tension: "stirring", snapshot: {},
      opens_when: { new: { key: `sign_${prompts.length}`, rubric: "Has the sign been seen?" } }, new_qualities: [], builds_on: null, new_chapter: false, final: false, reason: "r",
      ...(candidate ? { candidate } : {}),
    }), finish: "stop" as const };
  }) as ModelCall;
  const deps: LivingCoordinatorDeps = {
    getStory: () => loaded.story,
    getState: () => engine.serialize(),
    loaded: () => ({ raw: loaded.record.raw, hash: loaded.record.hash, storyId: loaded.record.id }),
    getLiving: () => extras.living,
    setLiving: (next) => { extras.living = next; },
    setPlayedRaw: (next) => { loaded.record = { ...loaded.record, raw: next }; loaded.story = parseStoryOrThrow(next); engine.replaceGraph(loaded.story); },
    pruneExpansion: () => 0,
    discardUnknownPending: () => engine.discardPendingUnknown(),
    ensureActive: () => engine.ensureActiveCheckpoint(),
    historyFloor: () => engine.historyFrom().boundary,
    enabled: () => true, branching: () => false, prefetch: () => false, authorView: () => true, sealsOn: () => true,
    inputs, recentTurns: async () => [], chatRows: () => [], askDivergence: async () => null,
    saveRecord: (story) => ({ ok: true, id: String(story.id), title: story.title }), storyIdTaken: () => false,
    model, ownership: { mint: () => mintToken(context), check: (token) => tokenMatches(context, token) },
    journal: (summary) => { journal.push(summary); }, persist: async () => undefined, notify: () => undefined,
    sceneIds: () => ({ chatId: "chat-1", storyId: "s1" }), enabledIds: () => ["harbourmaster", "innkeeper", "keeper", "narrator"],
    director: () => ({ leads: false, candidates: options.candidates ?? true }),
    choiceSources: () => ({
      log: engine.stateLog, refs: [], ledger: [], echoes: null, rumors: null, recordOn: true,
      tension: options.afterPeak === false ? [] : [{ messageId: 0, smoothed: peak }, { messageId: 0, smoothed: peak }, { messageId: 1, smoothed: 0 }],
    }),
  };
  const coordinator = new LivingCoordinator(deps);
  coordinator.adopt("activate");
  const commit = async () => {
    const boundary = engine.serialize().boundary + 1;
    const result = engine.commitBoundary({ lastMessageId: boundary * 2, chatLength: boundary * 2 + 1 });
    await coordinator.applyAccepted({ boundary: result.boundary, messageId: boundary * 2 });
  };
  return { engine, extras, coordinator, deps, prompts, journal, commit };
};

describe("v3.0 51 the director's choice record", () => {
  it("plans, freezes and records one choice per frontier; the prompt carries it and the draft names it", async () => {
    const r = rig();
    await r.commit();
    const proposal = await r.coordinator.propose();
    expect(proposal?.status).toBe("accepted");
    expect(proposal?.draft?.candidate).toBe("w1");
    expect(r.extras.living?.choices).toHaveLength(1);
    expect(r.extras.living?.choices?.[0]).toMatchObject({ frontierId: "liv_open", plannedAt: 1, chosen: "w1", candidates: [{ kind: "recover" }] });
    expect(r.prompts[0]).toMatch(CANDIDATE);
  });

  it("a regenerate reads the frozen choice, even when the sources changed", async () => {
    const r = rig();
    await r.commit();
    const first = await r.coordinator.propose();
    const frozen = JSON.stringify(r.extras.living?.choices);
    r.deps.choiceSources = () => ({ log: [], refs: [], ledger: [], echoes: null, rumors: null, recordOn: true, tension: [] });
    if (first) r.extras.living = { ...r.extras.living!, proposals: r.extras.living!.proposals.map((entry) => ({ ...entry, status: "proposed" as const })) };
    await r.coordinator.regenerate(first!.id);
    expect(JSON.stringify(r.extras.living?.choices)).toBe(frozen);
    expect(CANDIDATE.exec(r.prompts[1])?.[1]).toBe("w1");
  });

  it("refuses and retries a draft naming another candidate", async () => {
    const r = rig({ name: () => "w9" });
    await r.commit();
    const proposal = await r.coordinator.propose();
    expect(proposal?.status).toBe("failed");
    expect(proposal?.issues.join("; ")).toContain("the draft answers candidate 'w9', but the world answers 'w1' now");
    expect(r.prompts).toHaveLength(2);
  });

  it("with no candidate the prompt is the switched-off prompt, and the record says so", async () => {
    const on = rig({ afterPeak: false });
    const off = rig({ candidates: false });
    await on.commit();
    await off.commit();
    await on.coordinator.propose();
    await off.coordinator.propose();
    expect(on.prompts[0]).toBe(off.prompts[0]);
    expect(on.extras.living?.choices?.[0]).toMatchObject({ chosen: null, candidates: [] });
    expect(off.extras.living?.choices).toBeUndefined();
  });

  it("a draft naming a candidate when none was offered is kept at draft time and at apply", async () => {
    const r = rig({ afterPeak: false, name: () => "w1" });
    await r.commit();
    const proposal = await r.coordinator.propose();
    expect(proposal?.status).toBe("accepted");
    await r.commit();
    expect(r.extras.living?.proposals.at(-1)?.status).toBe("applied");
  });

  it("at apply, refuses a draft whose candidate differs from the recorded choice", async () => {
    const r = rig();
    await r.commit();
    await r.coordinator.propose();
    const living = r.extras.living!;
    r.extras.living = { ...living, proposals: living.proposals.map((entry) => ({ ...entry, draft: entry.draft ? { ...entry.draft, candidate: "w2" } : null })) };
    await r.commit();
    expect(r.extras.living?.proposals.at(-1)).toMatchObject({ status: "withdrawn", reason: "the draft answers candidate 'w2', not the recorded 'w1'" });
  });

  it("is rolled back by plannedAt with the ops, and LivingPort sees it as moved", async () => {
    const r = rig();
    await r.commit();
    await r.commit();
    await r.coordinator.propose();
    const port = new LivingPort(r.deps, async () => ({ LivingCoordinator, livingAuthorView } as never));
    expect(port.movedAfter(1)).toBe(true);
    r.engine.rollbackTo(1);
    r.coordinator.restoreAfterRollback(1);
    expect(r.extras.living?.choices ?? []).toEqual([]);
    expect(port.movedAfter(1)).toBe(false);
  });

  it("survives a save and reload", async () => {
    const r = rig();
    await r.commit();
    await r.coordinator.propose();
    expect(sanitizeLivingState(JSON.parse(JSON.stringify(r.extras.living)))?.choices).toEqual(r.extras.living?.choices);
  });

  it("shows only in Author view: the living card and an author-level inline line, nothing for the player", async () => {
    const r = rig();
    await r.commit();
    await r.coordinator.propose();
    const state = r.engine.serialize();
    const input = { story: r.deps.getStory(), state, living: r.extras.living, enabled: true, branching: false, epoch: null };
    expect(livingAuthorView({ ...input, authorView: true }).proposals[0].choice).toMatchObject({ chosen: { id: "w1", kind: "recover" }, offered: 1 });
    expect(livingSlice({ ...input, authorView: false })?.author).toBeNull();
    const sources = (authorView: boolean, level: 1 | 2 | 3 | 4, directorChoices = r.extras.living?.choices): InlineSources => ({
      story: null, settings: { ...defaultInlineSettings(), level }, authorView, chatLength: 12, boundaryLog: [], audits: [], pending: [], reconciliation: [],
      memory: { entries: [], arcs: [], derived: [], conflicts: [], verifyDrops: [] }, loreFired: [], talkDecisions: [], judgeCalls: [], proposals: [], curatorPass: null,
      effects: [], tensionHistory: [], tension: { expected: null, hint: null }, payloadCaptures: [],
      pipeline: { state: "idle", text: "", detail: null, needsSetup: false, nextAction: null } as never, agencyRecovery: false, lastRollback: null, saveNotice: null,
      ...(directorChoices ? { directorChoices } : {}),
    });
    for (const level of [1, 2, 3, 4] as const) {
      expect(JSON.stringify(composeInlineTimeline(sources(false, level)))).toBe(JSON.stringify(composeInlineTimeline(sources(false, level, undefined))));
    }
    const author = composeInlineTimeline(sources(true, 3));
    expect(Object.values(author.byMessage).flat().filter((item) => item.text.startsWith("Director answers:")).map((item) => [item.text, item.persona]))
      .toEqual([["Director answers: recover", "author"]]);
  });
});
