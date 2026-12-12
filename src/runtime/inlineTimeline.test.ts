import { readFileSync } from "fs";
import { join } from "path";
import { CLOCK_READ_KEY, CLOCK_STORY_TIME_KEY, StoryEngine, gatedWorldInfo, parseStoryOrThrow, type BoundaryLogEntry, type EngineState, type NormalizedStory, type PrimitiveValue } from "@engine/index";
import type { SharedReadAudit } from "@extraction/index";
import { heldSecrets, provenance, withoutSecretLines, type EpistemicEntry, type MemoryEntry } from "@memory/index";
import { composeInlineTimeline, inlineMessageIds, visibleInlineItems, type InlineSources, type InlineView } from "./inlineTimeline";
import { inspectableIds, inspectMessage, stepMessage } from "./messageInspector";
import type { EffectLedgerRow, EffectLedgerStatus } from "./types";
import { firstLines } from "./castInPlay";
import { deriveLife } from "@engine/life/derive";
import { defaultInlineSettings, effectiveInlineLevel, INLINE_WINDOW_MAX, sanitizeGlobalSettings, sanitizeInlineSettings, type InlineLevel } from "./settingsModel";

const ROOT = join(__dirname, "../..");
const load = (path: string, names: Record<string, string>): NormalizedStory => {
  const raw = JSON.parse(readFileSync(join(ROOT, path), "utf8")) as { checkpoints: Array<Record<string, unknown>> };
  raw.checkpoints = raw.checkpoints.map((checkpoint) => (names[checkpoint.id as string] ? { ...checkpoint, player_name: names[checkpoint.id as string] } : checkpoint));
  return parseStoryOrThrow(raw);
};
const SUN = load("examples/sun-ruins/quest-for-the-sun-ruins.json", { cp2: "The Mission" });
const ADV = load("test/fixtures/scan-gate/adolion-adventurer.story.json", { "road-to-wendhope": "Wendhope Road" });

const state = (story: NormalizedStory, active: string, values: Record<string, PrimitiveValue>, messageId: number): EngineState => ({
  blackboard: { values, versions: {}, latched: {} } as unknown as EngineState["blackboard"],
  activeCheckpointId: active, visitedAnchors: [story.startCheckpointId, active], visitedPath: [story.startCheckpointId, active],
  boundary: 1, checkpointStartedBoundary: 1, checkpointStartedAt: 0, checkpointStartedMessageId: messageId, lastMessageId: messageId, chatLength: messageId + 1,
});

const transitionOf = (story: NormalizedStory) => {
  const transition = story.outgoingByCheckpoint[story.startCheckpointId][0];
  const key = Object.keys(story.qualityByKey)[0];
  return { transition, key };
};

const unnamedTransition = (story: NormalizedStory) => Object.values(story.outgoingByCheckpoint).flat().find((candidate) => !story.checkpointById[candidate.to]?.player_name);

const boundary = (story: NormalizedStory, messageId: number, applied: Array<{ origin: string; q: string; v: PrimitiveValue }>, fired = transitionOf(story).transition): BoundaryLogEntry => {
  const { key } = transitionOf(story);
  const transition = fired;
  return {
    at: 1, boundary: 1,
    before: state(story, story.startCheckpointId, {}, messageId - 2),
    after: state(story, transition.to, { [key]: true }, messageId),
    fired: transition, source: "gate",
    context: { lastMessageId: messageId, chatLength: messageId + 1 },
    queue: { applied: applied.map((entry) => ({ source: "extractor", origin: entry.origin, blackboardVersionSum: 0, turnRange: { from: 1, to: 2 }, deltas: [{ q: entry.q, v: entry.v, source: "extracted" }], outcomes: [] })) as never, discarded: [] },
    evaluated: { [key]: true },
  };
};

const audit = (id: string, q: string, messageId: number): SharedReadAudit => ({
  id, createdAt: "2026-09-30T10:00:00.000Z", priority: 1, reason: "cadence", contractHash: "h", scope: [q], window: { from: 1, to: messageId },
  prompt: "PROMPT", rawResponse: `DELTA ${q}=true`, acceptedDeltas: [{ delta: { q, v: true, source: "extracted" } as never, evidence: "I take the paper.", messageId: 2 }],
  rejected: [{ line: `DELTA ${q}=maybe`, reason: "not a boolean" }],
});

const fact = (id: string, text: string, messageId: number, extra: Partial<MemoryEntry> = {}): MemoryEntry => ({
  id, tier: "facts", text, type: "fact", importance: 2, expiration: "permanent", entities: [], confidence: 1, activationTriggers: [], evidence: "quoted line",
  createdAt: 1, recallCount: 0, provenance: provenance({ source: "extractor", messageId, boundary: 1, pass: "shared-read" }), ...extra,
});

const sources = (story: NormalizedStory, overrides: Partial<InlineSources> = {}): InlineSources => {
  const gated = [...gatedWorldInfo([story])].flatMap(([book, comments]) => [...comments].map((comment, uid) => ({ book, uid, comment, via: "constant" as const, gated: true })));
  const key = Object.keys(story.qualityByKey)[0];
  return {
    story: { ...story, display: { lore_names_public: true } },
    settings: { ...defaultInlineSettings(), level: 4 },
    authorView: true,
    chatLength: 8,
    boundaryLog: [boundary(story, 3, [{ origin: "a1", q: key, v: true }]), boundary(story, 6, [], unnamedTransition(story))],
    audits: [audit("a1", key, 2), audit("a2", key, 5)],
    pending: [{ source: "extractor", origin: "a2", blackboardVersionSum: 0, deltas: [{ q: key, v: true, source: "extracted" }] } as never],
    reconciliation: [{ id: "r1", boundary: 1, checkpointId: story.startCheckpointId, targetedKeys: [key], scheduledAt: "x", resolvedAt: null, evidence: [], messageId: 5 }],
    memory: {
      entries: [fact("f1", "The old map shows a road to the east.", 2), fact("f2", "A folded claim.", 2, { foldedInto: "f1" }), fact("f3", "Mira keeps a secret.", 2, { characterId: "mira" })],
      arcs: [{ id: "arc1", text: "Who burned the archive?", status: "resolved", entities: [], openedAt: 1, openedMessageId: 1, resolvedAt: 2, resolvedMessageId: 5 }],
      derived: [{ id: "d1", kind: "scene_summary", boundary: 1, messageId: 5, inputs: ["f1"], range: { from: 1, to: 4 } }],
      conflicts: [], verifyDrops: [],
    },
    loreFired: [{ messageId: 3, entries: [...gated, { book: "Town", uid: 99, comment: "The Tavern", via: "key" }] }],
    talkDecisions: [{ at: "t", messageId: 2, checkpointId: story.startCheckpointId, chosenRosterId: "arin", chosenName: "Arin", source: "rules", latencyMs: 3 }],
    judgeCalls: [{ at: "j", boundary: 1, messageId: 3, use: "scene", model: "jev", latencyMs: 200, stateChars: 10, questionCount: 2 }],
    proposals: [], curatorPass: null,
    effects: [{ id: "e1", effect: "cast", target: { kind: "cast", group: "g", member: "Mira.png" }, before: { disabled: true }, after: { disabled: false }, checkpointId: null, boundary: 1, messageId: 3, at: "x", status: "applied" }],
    tensionHistory: [{ messageId: 3, level: "tense", smoothed: 0.5 }],
    tension: { expected: 0.4, hint: "raise the stakes" },
    payloadCaptures: [{ at: "p", boundary: 1, messageId: 4, reason: "generation", blocks: [] }],
    pipeline: { state: "reading", text: "Reading the last few messages…", detail: "cadence read", needsSetup: false, nextAction: null },
    agencyRecovery: false, lastRollback: null, saveNotice: null,
    firstLines: { mira: 1 },
    ...overrides,
  };
};

const texts = (view: InlineView, maxLevel: number) => Object.values(view.byMessage).flat().filter((item) => item.level <= maxLevel).map((item) => item.text);
const ids = (view: InlineView, messageId: number) => (view.byMessage[messageId] ?? []).map((item) => item.id.split(":").slice(0, 2).join(":"));

describe("inline timeline composer (v2.6 plan 08 D3/D4)", () => {
  it("anchors each event under the message it is about", () => {
    const view = composeInlineTimeline(sources(SUN));
    expect(ids(view, 1)).toEqual(expect.arrayContaining(["threads:open"]));
    expect(ids(view, 2)).toEqual(expect.arrayContaining(["memory:fact", "memory:delta", "calls:read"]));
    expect(ids(view, 3)).toEqual(expect.arrayContaining(["progress:transition", "progress:gate", "progress:evaluated", "memory:applied", "lore:count", "lore:entry", "cast:member", "cast:talk", "pacing:level", "calls:judge"]));
    expect(ids(view, 4)).toEqual(expect.arrayContaining(["calls:payload", "memory:derived"]));
    expect(ids(view, 5)).toEqual(expect.arrayContaining(["threads:resolved", "calls:stall"]));
    expect(ids(view, 7)).toEqual(expect.arrayContaining(["calls:live", "pacing:live"]));
    expect(view.byMessage[2].some((item) => item.id === "memory:fact:f2" || item.id === "memory:fact:f3")).toBe(false);
  });

  it("marks a read pending until its boundary drains it, then applied with a back-reference under the boundary's reply", () => {
    const view = composeInlineTimeline(sources(SUN));
    const read = (auditId: string) => Object.values(view.byMessage).flat().find((item) => item.id === `calls:read:${auditId}`);
    expect(read("a2")?.state).toBe("pending");
    expect(read("a2")?.text).toBe("1 thing noted, apply next turn");
    expect(read("a1")?.state).toBe("applied");
    expect(view.byMessage[3].find((item) => item.id.startsWith("memory:applied"))?.detail).toBe("read at message 2");
  });

  it("CR-U M8: player mode never carries an item above its level, nor any author detail or author action", () => {
    const player = composeInlineTimeline(sources(SUN, { authorView: false }));
    const all = Object.values(player.byMessage).flat();
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((item) => item.level <= 2)).toBe(true);
    expect(all.some((item) => item.detail !== undefined)).toBe(false);
    expect(all.flatMap((item) => item.actions ?? []).every((action) => action.kind === "pin-fact" || action.kind === "exclude-fact")).toBe(true);
    const author = composeInlineTimeline(sources(SUN));
    expect(Object.values(author.byMessage).flat().some((item) => item.level > 2)).toBe(true);
  });

  it("CR-U M1: a cast change names the character, never the avatar file", () => {
    const view = composeInlineTimeline(sources(SUN, { castNames: { "Mira.png": "Mira Vell" } }));
    expect(Object.values(view.byMessage).flat().map((item) => item.text)).toContain("Mira Vell joined");
  });

  it("caps the level at 2 without Author view, and filters by level, category and window", () => {
    expect(effectiveInlineLevel(4, false)).toBe(2);
    expect(effectiveInlineLevel(3, true)).toBe(3);
    const player = composeInlineTimeline(sources(SUN, { authorView: false }));
    expect(player.level).toBe(2);
    const shown = inlineMessageIds(player).flatMap((messageId) => visibleInlineItems(player, messageId));
    expect(shown.every((item) => item.level <= 2 && item.persona === "player")).toBe(true);
    expect(shown.some((item) => item.id.startsWith("lore:count"))).toBe(true);
    const author = composeInlineTimeline(sources(SUN, { settings: { ...defaultInlineSettings(), level: 3 } }));
    expect(visibleInlineItems(author, 3).some((item) => item.id.startsWith("lore:count"))).toBe(false);
    expect(visibleInlineItems(author, 3).some((item) => item.id.startsWith("lore:entry"))).toBe(true);
    const noLore = composeInlineTimeline(sources(SUN, { settings: { ...defaultInlineSettings(), level: 4, categories: { lore: false } } }));
    expect(visibleInlineItems(noLore, 3).some((item) => item.category === "lore")).toBe(false);
    const narrow = composeInlineTimeline(sources(SUN, { settings: { ...defaultInlineSettings(), level: 4, window: 2 } }));
    expect(Object.keys(narrow.byMessage).map(Number).every((messageId) => messageId >= 6)).toBe(true);
    const off = composeInlineTimeline(sources(SUN, { settings: { ...defaultInlineSettings(), level: 0 } }));
    expect(inlineMessageIds(off)).toEqual([]);
  });

  it("warden-lore: a lore note is an author chip under its reply, and never reaches player copy", () => {
    const loreNote = {
      id: "warden-1-3", curator: "warden" as const, at: "", boundary: 1, messageId: 3, checkpointId: SUN.startCheckpointId, reason: "lore", summary: "", mode: "review" as const, dropped: [],
      ops: [{ op: { kind: "note" as const, family: "lore" as const, text: 'Lore: "Secret Vault" says the vault is sealed — keep the next reply consistent with it.', facts: [], replyMessageId: 3, lore: ["Secret Vault"] }, status: "pending" as const }],
    };
    const author = composeInlineTimeline(sources(SUN, { proposals: [loreNote], settings: { ...defaultInlineSettings(), level: 3 } }));
    expect(visibleInlineItems(author, 3).find((item) => item.id.startsWith("cast:warden"))).toMatchObject({ level: 3, text: expect.stringContaining("Secret Vault") });
    const player = composeInlineTimeline(sources(SUN, { authorView: false, proposals: [loreNote] }));
    expect(texts(player, 2).join("\n")).not.toContain("Secret Vault");
    expect(inlineMessageIds(player).flatMap((messageId) => visibleInlineItems(player, messageId)).some((item) => item.id.startsWith("cast:warden"))).toBe(false);
  });

  it("places the speaker pick under the reply only, never before it", () => {
    const view = composeInlineTimeline(sources(SUN, { talkDecisions: [{ at: "t", messageId: 7, checkpointId: "cp1", chosenRosterId: "arin", chosenName: "Arin", source: "rules", latencyMs: 3 }] }));
    expect(Object.values(view.byMessage).flat().some((item) => item.id.startsWith("cast:talk"))).toBe(false);
  });

  it.each([["sun-ruins", SUN], ["adventurer", ADV]] as Array<[string, NormalizedStory]>)("never puts a checkpoint id, a quality key or a gated entry name in player copy (%s)", (_name, story) => {
    const view = composeInlineTimeline(sources(story, { lastRollback: { checkpointName: story.checkpoints[1].name, playerName: story.checkpoints[1].player_name ?? null, at: "r" }, agencyRecovery: true, saveNotice: "Changes not saved yet" }));
    const player = texts(view, 2);
    const gatedNames = [...gatedWorldInfo([story]).values()].flatMap((comments) => [...comments]);
    const forbidden = [...story.checkpoints.map((checkpoint) => checkpoint.id), ...Object.keys(story.qualityByKey), ...gatedNames, ...story.checkpoints.map((checkpoint) => checkpoint.name)];
    const leaks = player.flatMap((text) => forbidden.filter((needle) => new RegExp(`(^|[^\\w-])${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\w-])`).test(text)).map((needle) => `${needle} in "${text}"`));
    expect(leaks).toEqual([]);
    expect(player).toEqual(expect.arrayContaining([`Lore consulted: The Tavern and ${gatedNames.length} more`, `Stepped back to ${story.checkpoints[1].player_name}`]));
  });

  it.each([["sun-ruins", SUN], ["adventurer", ADV]] as Array<[string, NormalizedStory]>)("never names a cast member the player has not met (%s)", (_name, story) => {
    const roster = story.roster.map((member) => ({ id: member.id, name: member.name ?? member.id }));
    const row = (member: string, disabled: boolean, messageId: number, index: number): EffectLedgerRow => ({
      id: `r${messageId}-${index}`, effect: "cast", target: { kind: "cast", group: "g", member: `${member}.png` }, before: { disabled: !disabled }, after: { disabled },
      checkpointId: null, boundary: 0, messageId, at: "x", status: "applied",
    });
    const effects = [...roster.map((member, index) => row(member.id, true, 0, index)), ...roster.map((member, index) => row(member.id, false, 3, index))];
    const castNames = Object.fromEntries(roster.flatMap((member) => [[member.id, member.name], [`${member.id}.png`, member.name]]));
    const view = composeInlineTimeline(sources(story, { effects, castNames, firstLines: {}, talkDecisions: [] }));
    const player = texts(view, 2);
    expect(roster.length).toBeGreaterThan(0);
    expect(player.filter((text) => roster.some((member) => text.includes(member.name)))).toEqual([]);
    expect(Object.values(view.byMessage).flat().filter((item) => item.id.startsWith("cast:member")).length).toBe(roster.length * 2);
  });

  it("the cast property fails when the player has met everyone (control)", () => {
    const view = composeInlineTimeline(sources(SUN, { castNames: { "Mira.png": "Mira Vell" }, firstLines: { "mira vell": 0 } }));
    expect(texts(view, 2)).toContain("Mira Vell joined");
  });

  it("the spoiler property fails on a leak (control)", () => {
    const view = composeInlineTimeline(sources(SUN, { pipeline: { state: "reading", text: `reading ${Object.keys(SUN.qualityByKey)[0]}`, detail: null, needsSetup: false, nextAction: null } }));
    expect(texts(view, 2).some((text) => text.includes(Object.keys(SUN.qualityByKey)[0]))).toBe(true);
  });

  it("the inspector groups one message's items by category, dropping level-replaced summaries", () => {
    const view = composeInlineTimeline(sources(SUN));
    const inspection = inspectMessage(view, 3);
    expect(inspection.sections.map((section) => section.category)).toEqual(["progress", "memory", "lore", "cast", "pacing", "calls"]);
    expect(inspection.sections.find((section) => section.category === "lore")?.items.some((item) => item.id.startsWith("lore:count"))).toBe(false);
    expect(inspectMessage(view, 0).sections).toEqual([]);
    const kinds = (messageId: number) => { const inspection = inspectMessage(view, messageId); return [...inspection.sections.flatMap((section) => section.items), ...inspection.raw, ...inspection.health].map((item) => item.id.split(":").slice(0, 2).join(":")); };
    expect(["progress:gate", "cast:talk"].filter((kind) => !kinds(3).includes(kind))).toEqual([]);
    expect(kinds(2)).toContain("memory:delta");
    expect(["memory:raw", "calls:read"].filter((kind) => !kinds(5).includes(kind))).toEqual([]);
  });

  it("the inspector says what changed and why at a boundary, the prompt sent, and keeps raw items for level 4", () => {
    const view = composeInlineTimeline(sources(SUN));
    const key = Object.keys(SUN.qualityByKey)[0];
    const inspection = inspectMessage(view, 3);
    expect(inspection.boundaries).toHaveLength(1);
    expect(inspection.boundaries[0].changes).toEqual([expect.objectContaining({ key, before: "unset", after: "true", by: "read" })]);
    expect(inspection.boundaries[0].fired?.to).toBe(transitionOf(SUN).transition.to);
    expect(inspection.boundaries[0].gates.every((row) => row.to === transitionOf(SUN).transition.to)).toBe(true);
    expect(inspection.rawShown).toBe(true);
    expect(inspection.raw.map((item) => item.id.split(":").slice(0, 2).join(":"))).toContain("progress:evaluated");
    expect(inspectMessage(view, 4).prompt).toEqual({ reason: "generation", blocks: [] });
    const level3 = composeInlineTimeline(sources(SUN, { settings: { ...defaultInlineSettings(), level: 3 } }));
    expect(inspectMessage(level3, 3).raw).toEqual([]);
    expect(inspectMessage(level3, 3).sections.flatMap((section) => section.items).some((item) => item.level >= 4)).toBe(false);
  });

  it("the inspector steps through inspectable messages and the player view carries no boundary digest", () => {
    const view = composeInlineTimeline(sources(SUN));
    const ids = inspectableIds(view);
    expect(ids).toEqual([...ids].sort((left, right) => left - right));
    expect(stepMessage(view, 3, 1)).toBe(ids[ids.indexOf(3) + 1]);
    expect(stepMessage(view, 3, -1)).toBe(ids[ids.indexOf(3) - 1]);
    expect(stepMessage(view, ids[0], -1)).toBeNull();
    const player = composeInlineTimeline(sources(SUN, { authorView: false }));
    expect(player.boundaries).toBeUndefined();
    expect(player.prompts).toBeUndefined();
  });

  it("returns the requested level alongside the effective one", () => {
    const level: InlineLevel = 3;
    const view = composeInlineTimeline(sources(SUN, { authorView: false, settings: { ...defaultInlineSettings(), level } }));
    expect({ requested: view.requested, level: view.level }).toEqual({ requested: 3, level: 2 });
  });

  it("sanitizes the install-wide display.inline setting: level 1, window 20 by default, bounded window, known categories only", () => {
    expect(sanitizeGlobalSettings({}).display.inline).toEqual({ level: 1, categories: {}, window: 20 });
    expect(sanitizeInlineSettings({ level: 7, categories: { lore: false, bogus: false, memory: "no" }, window: 5000 })).toEqual({ level: 1, categories: { lore: false }, window: INLINE_WINDOW_MAX });
    expect(sanitizeInlineSettings({ level: 3, window: 0 })).toEqual({ level: 3, categories: {}, window: 20 });
  });
});

describe("AS-8: a cast or background chip says what the ledger row really is", () => {
  const castRow = (status: EffectLedgerStatus, id = `c-${status}`, messageId = 3) => ({
    id, effect: "cast", target: { kind: "cast" as const, group: "g", member: "Mira.png" }, before: { disabled: true }, after: { disabled: false }, checkpointId: null, boundary: 1, messageId, at: "x", status,
  });
  const backgroundRow = (status: EffectLedgerStatus) => ({
    id: `b-${status}`, effect: "background", target: { kind: "background" as const }, before: { name: "a.jpg" }, after: { name: "b.jpg" }, checkpointId: null, boundary: 1, messageId: 3, at: "x", status,
  });
  const STATUSES: EffectLedgerStatus[] = ["pending", "applied", "failed", "reverted", "revert-failed", "externally-changed"];
  const castChips = (view: InlineView) => (view.byMessage[3] ?? []).filter((item) => item.id.startsWith("cast:member") || item.id.startsWith("cast:background"));

  it.each(STATUSES)("%s: only an applied row is told to the player as done", (status) => {
    const view = composeInlineTimeline(sources(SUN, { effects: [castRow(status), backgroundRow(status) as never] }));
    const chips = castChips(view);
    const player = chips.filter((item) => item.level <= 2);
    if (status === "applied") {
      expect(player.map((item) => [item.text, item.state])).toEqual([["Mira joined", "applied"], ["The scene changed", "applied"]]);
      return;
    }
    expect(player).toEqual([]);
    expect(chips.every((item) => item.state !== "applied")).toBe(true);
    if (status !== "failed") expect(chips.length).toBe(2);
  });

  it("the author sees each other status named, never as joined/changed plain", () => {
    const view = composeInlineTimeline(sources(SUN, { effects: STATUSES.map((status) => castRow(status)) }));
    const author = castChips(view).filter((item) => item.id.startsWith("cast:member")).map((item) => [item.state, item.text]);
    expect(author).toEqual([
      ["pending", "Mira joining (not confirmed)"],
      ["applied", "Mira joined"],
      ["refused", "Mira joining failed"],
      ["refused", "Mira joined, then undone"],
      ["refused", "Mira joined, and could not be undone"],
      ["refused", "Mira joined, then changed elsewhere"],
    ]);
  });

  it("a rollback on a surviving message (an edit) turns the chip from joined to undone", () => {
    const applied = composeInlineTimeline(sources(SUN, { effects: [castRow("applied", "e7", 3)] }));
    expect(castChips(applied).filter((item) => item.level <= 2).map((item) => item.text)).toEqual(["Mira joined"]);
    const rolledBack = composeInlineTimeline(sources(SUN, { effects: [castRow("reverted", "e7", 3)], chatLength: 8 }));
    expect(castChips(rolledBack).filter((item) => item.level <= 2)).toEqual([]);
    expect(castChips(rolledBack).map((item) => item.text)).toEqual(["Mira joined, then undone"]);
  });
});

describe("T3-4/T3-6: recorded cast ledgers tell the player only what they have seen", () => {
  interface Recorded { rows: Array<{ messageId: number; member: string; disabled: boolean; status: EffectLedgerStatus }>; chat: Array<{ name: string; is_user: boolean; is_system: boolean }> }
  const recorded = (file: string) => JSON.parse(readFileSync(join(ROOT, "test/fixtures/t3", file), "utf8")) as Recorded;
  const view = (data: Recorded) => {
    const effects = data.rows.map((row, index): EffectLedgerRow => ({
      id: `rec-${index}`, effect: "cast", target: { kind: "cast", group: "g", member: row.member }, before: { disabled: !row.disabled }, after: { disabled: row.disabled },
      checkpointId: null, boundary: 0, messageId: row.messageId, at: "x", status: row.status,
    }));
    const castNames = Object.fromEntries(data.rows.map((row) => [row.member, row.member.replace(/\.png$/, "")]));
    return composeInlineTimeline(sources(SUN, { effects, castNames, firstLines: firstLines(data.chat), chatLength: data.chat.length, settings: { ...defaultInlineSettings(), level: 2, window: 200 }, authorView: false }));
  };
  const castTexts = (inline: InlineView) => Object.entries(inline.byMessage).flatMap(([messageId, items]) => items.filter((item) => item.id.startsWith("cast:member")).map((item) => `${messageId}: ${item.text}`));

  it("aegis (T3-4): nothing at the greeting, only met characters leave, nobody is announced before their first line", () => {
    expect(castTexts(view(recorded("aegis-cast.recorded.json")))).toEqual(["4: Domas left", "36: Sophie left", "36: Calithra left", "44: Celeste left"]);
  });

  it("adventurer (T3-6): the greeting's twelve departures are gone", () => {
    const data = recorded("adventurer-cast.recorded.json");
    expect(data.rows.filter((row) => row.messageId === 0).length).toBe(12);
    expect(castTexts(view(data)).filter((text) => text.startsWith("0: "))).toEqual([]);
  });

  it("the author still sees every recorded row (author view adds)", () => {
    const data = recorded("aegis-cast.recorded.json");
    const author = composeInlineTimeline({ ...sources(SUN, { firstLines: firstLines(data.chat) }), effects: data.rows.map((row, index): EffectLedgerRow => ({
      id: `rec-${index}`, effect: "cast", target: { kind: "cast", group: "g", member: row.member }, before: null, after: { disabled: row.disabled }, checkpointId: null, boundary: 0, messageId: row.messageId, at: "x", status: row.status,
    })), chatLength: data.chat.length, settings: { ...defaultInlineSettings(), level: 4, window: 200 } });
    expect(Object.values(author.byMessage).flat().filter((item) => item.id.startsWith("cast:member")).length).toBe(data.rows.length);
  });
});

describe("inline timeline player copy and held secrets: facts and threads go through the resting view", () => {
  const knowledge = [
    { id: "h", subject: "Kel", tag: "hiding", hiddenFrom: "Bram", content: "that he carries a silver key to the old vault", messageId: 1, createdAt: 1 },
    { id: "k", subject: "Aria", tag: "knows", content: "Kel carries a silver key to the old vault", messageId: 1, createdAt: 1 },
  ] as unknown as EpistemicEntry[];
  const secret = /silver key|vault/i;
  const planted = (resting?: (text: string) => string) => sources(SUN, {
    resting,
    memory: {
      entries: [
        fact("s1", "Kel carries a silver key to the old vault.", 2), fact("s2", "Kel keeps a silver key for the old vault on his belt.", 2),
        fact("s3", "Kel trusts Aria with his life. Kel carries a silver key to the old vault.", 2), fact("s4", "The old map shows a road to the east.", 2),
      ],
      arcs: [
        { id: "arc-key", text: "Kel carries a silver key to the old vault", status: "open", entities: [], openedAt: 1, openedMessageId: 1 },
        { id: "arc-ford", text: "Who will hold the ford?", status: "resolved", entities: [], openedAt: 1, openedMessageId: 1, resolvedAt: 2, resolvedMessageId: 5 },
      ],
      derived: [], conflicts: [], verifyDrops: [],
    },
  });
  const held = heldSecrets(knowledge, ["Aria", "Bram"]);

  it("a fact or thread that tells the secret leaves the player copy, a mixed fact keeps the rest", () => {
    const shown = texts(composeInlineTimeline(planted((text) => withoutSecretLines(text, held, null))), 2);
    expect(shown.join("\n")).not.toMatch(secret);
    expect(shown.some((text) => text.includes("Kel trusts Aria with his life."))).toBe(true);
    expect(shown.some((text) => text.includes("Who will hold the ford?"))).toBe(true);
  });

  it("negative control: with an identity filter (or none) the secret is in the player copy", () => {
    expect(texts(composeInlineTimeline(planted((text) => text)), 2).join("\n")).toMatch(secret);
    expect(texts(composeInlineTimeline(planted()), 2).join("\n")).toMatch(secret);
  });

  it("control: with no held secret the view is identical to the unfiltered one", () => {
    const none = heldSecrets([knowledge[1]], ["Aria", "Bram"]);
    expect(composeInlineTimeline(planted((text) => withoutSecretLines(text, none, null)))).toEqual(composeInlineTimeline(planted()));
  });
});

describe("v2.8 plan 51: a reveal chip under the message that earned it", () => {
  const labels = parseStoryOrThrow(JSON.parse(readFileSync(join(ROOT, "test/fixtures/relationship-labels.story.json"), "utf8")));
  const played = (enabled: string[]) => {
    const engine = new StoryEngine({ now: () => 0 });
    engine.loadStory(labels);
    engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas: [{ q: "saw_letter", v: true, source: "extractor" }, { q: "heard_rumor", v: true, source: "extractor" }] });
    engine.commitBoundary({ lastMessageId: 3, chatLength: 4 });
    return composeInlineTimeline(sources(labels, { boundaryLog: engine.stateLog, settings: { ...defaultInlineSettings(), level: 1 }, authorView: false, enabled, castNames: { mara: "Mara", sera: "Sera" } }));
  };

  it("shows 'Revealed' at level 1 for a known holder, and nothing for one the player has not met", () => {
    const chips = (played(["mara", "sera"]).byMessage[3] ?? []).filter((item) => item.id.startsWith("progress:reveal")).map((item) => item.text);
    expect(chips).toEqual(["Revealed · Mara: secretly loyal to you"]);
    expect((played([]).byMessage[3] ?? []).some((item) => item.id.startsWith("progress:reveal"))).toBe(false);
  });
});

describe("v2.8 plan 50 H5b: a time chip on the reply whose boundary moved story time", () => {
  const TIMES = ["morning", "afternoon", "evening", "night"];
  const clockStory = (clock: Record<string, unknown>, widgets?: unknown[]) => parseStoryOrThrow({
    title: "Chip lab", description: "Time chips.", roster: [{ id: "arin", name: "Arin" }], clock: { times: TIMES, start_part: "morning", ...clock },
    qualities: [{ key: "left", type: "bool", source: "extractor", rubric: "Whether the party left." }],
    checkpoints: [{ id: "start", name: "Start", type: "anchor", start: true, objective: "o" }, { id: "road", name: "Road", type: "anchor", objective: "o",
      effects: { time: { advance: { days: 1 } } } }],
    transitions: [{ from: "start", to: "road", priority: 0, gate: { q: "left", op: "==", v: true } }],
    ...(widgets ? { widgets } : {}),
  });
  const script = (index: number): Record<string, PrimitiveValue> => {
    const reads: Array<Record<string, PrimitiveValue>> = [{}, { [CLOCK_READ_KEY]: "afternoon" }, {}, { [CLOCK_READ_KEY]: "afternoon" }, { [CLOCK_READ_KEY]: "evening" }];
    return index === 13 ? { left: true } : reads[index % reads.length];
  };
  const run = (story: NormalizedStory) => {
    const chat: Array<{ is_user: boolean; mes: string; name: string }> = [];
    const engine = new StoryEngine({ now: () => 0, derive: (view) => deriveLife(story, view, chat) });
    engine.loadStory(story);
    for (let index = 0; index < 20; index += 1) {
      chat.push({ is_user: true, mes: "a line", name: "You" }, { is_user: false, mes: "…", name: "Arin" });
      const deltas = Object.entries(script(index)).map(([q, v]) => ({ q, v, source: "extractor" as const }));
      if (deltas.length) engine.enqueue({ source: "extractor", blackboardVersionSum: 0, deltas, turnRange: { from: chat.length - 2, to: chat.length - 1 } });
      engine.commitBoundary({ lastMessageId: chat.length - 1, chatLength: chat.length });
    }
    const view = composeInlineTimeline(sources(story, { boundaryLog: engine.stateLog, chatLength: chat.length,
      settings: { ...defaultInlineSettings(), level: 1, window: INLINE_WINDOW_MAX }, authorView: false }));
    const chips = Object.entries(view.byMessage).flatMap(([id, items]) => items.filter((item) => item.id.startsWith("progress:time")).map((item) => ({ id: Number(id), text: item.text })));
    const advancing = engine.stateLog.filter((entry) => entry.after.blackboard.values[CLOCK_STORY_TIME_KEY] !== (entry.before.blackboard.values[CLOCK_STORY_TIME_KEY] ?? 0))
      .map((entry) => entry.context.lastMessageId);
    return { chips, advancing };
  };

  it("puts a chip on exactly the boundaries that advance time over 20 scripted turns", () => {
    const { chips, advancing } = run(clockStory({ display: { label: "Time" } }));
    expect(advancing.length).toBeGreaterThanOrEqual(6);
    expect(chips.map((chip) => chip.id)).toEqual(advancing);
    expect(chips[0].text).toBe("morning → afternoon");
    expect(chips.some((chip) => chip.text.startsWith("→ next "))).toBe(true);
  });

  it("shows no chip when the story does not show its time to the player (T7)", () => {
    expect(run(clockStory({})).chips).toEqual([]);
  });

  it("counts a player scene panel with time or a day clock as showing time", () => {
    expect(run(clockStory({}, [{ id: "here", kind: "scene", title: "Here", options: { time: true } }])).chips.length).toBeGreaterThan(0);
    expect(run(clockStory({}, [{ id: "day", kind: "clock", title: "Day", audience: "author", bind: { quality: "time_part" } }])).chips).toEqual([]);
  });
});
