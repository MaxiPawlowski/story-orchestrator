import {
  consequenceWorldInfo, sceneBackground, type Checkpoint, type CheckpointEffects, type EntryValue, type NormalizedStory, type NpcReplyEffect, type NpcReplyTrigger, type PrimitiveValue,
} from "@engine/index";
import {
  applyBackground, executeSlashCommands, postOwnComment, resolveGroupMemberId, samplerApi, setGroupMembersDisabled, setGroupMemberFlags, getActiveGroup, getContext,
} from "@services/STAPI";
import { resolveSamplerOverlay, type SamplerApi } from "@utils/samplerKeys";
import { couldNot, wrote } from "@utils/writeResult";
import { samplerOverlay } from "./samplerOverlay";
import type { WriteResult } from "@utils/writeResult";
import { transitionNoteText } from "./narrative";
import { appendRow, castFlag, pendingRow, restorePlan, rollbackCastMirror, rowsAfter, runRestoreSteps, setStatus, type EffectWrite } from "./effectLedger";
import { effectExtensions, type EffectExtension, type EffectExtensionInput } from "./effectExtensions";
import type { EffectLedgerRow, EffectOrigin, EffectTarget, RuntimeExtras, RuntimeSnapshot } from "./types";
import { earnedWorldInfo, releasePlan, worldInfoPlan } from "./worldInfoGates";
import { applyAuthorNote, applyWorldInfo, authorNoteText, fireReply, needsCast, waitsForOpener, readNpcReplies, resolvePreset } from "./effectSteps";
import { worldInfoFilesHeld } from "./worldInfoMode";
import { beginRun, type RunGuard, type RunOwnership } from "./runToken";
import { hostChat, lastMessageId, lastSpeakerName, memberSpeaks, npcSpeechRequest, playerHasSpoken, rollsReply, settleSpeech, speakGenerated, type SpeakDeps } from "./npcSpeak";
import {
  heldLine, npcReplyKey, npcReplyMayFire, recordCuedLine, recordNpcReplyFire, recordOnEnterPost, releaseNpcReplyFire, type ActiveTrigger, type ReplyScopeView,
} from "./npcReplyRewind";
import type { SpeechBudget } from "./speechBudget";
import { castInPlayNote } from "./castInPlay";
import { CAST_UNRESOLVED, CAST_UNRESOLVED_NOTE, holdsBackground, planCastChanges } from "./castEffect";
import { InFlight } from "./inFlight";
import { chatSettle } from "./chatSettle";
import { heldOpenerLine, holdOpener, openerRelease } from "./openerDeferral";
import { OpeningSequence, type NewChatOpening } from "./openingSequence";
import { busyWork } from "./busy";
import { ownPost } from "./playerSend";
import { TransitionNoteQueue } from "./transitionNotes";

// What a host effect changed, read back from the host as it is NOW. Every reader is a
// QUESTION with an honest "cannot tell", so a reconcile never guesses: a target whose value cannot be
// read leaves its row `pending` rather than inventing an answer.
export interface EffectHostReads {
  read: (target: EffectTarget) => Record<string, unknown> | null;
}

// The targets a restore can put back. a preset is a per-request sampler overlay
// that writes nothing to the host, so it has nothing to restore and is not "left in place" either.
const RESTORABLE = new Set<EffectTarget["kind"]>(["cast", "an", "background", "extension"]);
const CHAT_SCOPED = new Set<EffectTarget["kind"]>(["an", "extension"]);
const NOTHING_TO_RESTORE = new Set<EffectTarget["kind"]>(["preset"]);
const JUMP_RELEASED = new Set<EffectTarget["kind"]>(["an", "background", "extension"]);

export const OVERLAY_UNSUPPORTED_REASON = "a checkpoint preset applies on Text Completion and Chat Completion connections only; this connection uses another API";

export interface EffectApplierDeps extends SpeakDeps {
  /** The host as it is now, for the ledger's questions. */
  reads?: EffectHostReads;
  /** Puts a recorded value back. Returns whether the host agreed. */
  restore?: (row: EffectLedgerRow) => Promise<boolean>;
  /** Puts a group's recorded member flags back in ONE write. */
  restoreCast?: (group: string, flags: Array<{ member: string; disabled: boolean }>) => Promise<boolean>;
  /** Persist what has been recorded so far: a pending row must survive a crash to be reconciled. */
  persist?: () => Promise<void>;
  /**
   * Matrix. Whether the last save is still unwritten (`hasUnsavedChanges`).
   * `persist()` cannot answer this: it resolves even when nothing landed, because the call it wraps
   * swallows its own errors. Read AFTER the write-ahead persist, this is the evidence that the
   * `pending` row exists anywhere but memory — and a host effect whose record is memory-only is the
   * one thing the write-ahead row exists to prevent.
   *
   * This reading is deliberately the STICKY one, and it is deliberately NOT the reading the
   * reconciliation queue uses (`saveWasLost`, `memoryQueue.commitDecision`). The two ask different
   * questions with different tolerances for not knowing. The applier asks "may I touch the HOST with a
   * write I cannot record?" — so an unverifiable save refuses, because a checkpoint's world info
   * switching on an unrecorded write is the failure the row exists to prevent. The queue asks "may I
   * tell the AUTHOR their decision is settled?" — and refusing THAT on a read-back that merely could
   * not speak would block the only actor who can make the decision, for a write that in fact landed.
   * Unifying them would move one of the two failures to the other's side of the line.
   */
  unsaved?: () => boolean;
  activeCheckpointId?: () => string | null;
  roll?: (key: string) => number | null;
  speakerNames?: (name: string) => string[];
  awaitsPlayer?: () => boolean;
  speech?: Pick<SpeechBudget, "reserve" | "settle" | "recordEntry">;
  scope?: () => ReplyScopeView & { entry: string };
  placeEntry?: () => EntryValue;
}

const NO_SCOPE: ReplyScopeView & { entry: string } = { entryStart: -1, send: -1, playerTurns: [], entry: "" };

export const PENDING_NOT_SAVED = "the effect was not applied: its write-ahead record could not be saved";
export const NO_OPEN_CHAT = "the effect was not applied: no chat is open to own it";

export type RestoreScope = "leave" | "exit" | "restart" | { since: number };

export interface EarnedEffects {
  kind: "quest" | "agenda" | "commitment" | "lore-while" | "pressure";
  id: string;
  name: string;
  effects: { world_info?: unknown; cast_changes?: unknown; npc_replies?: NpcReplyEffect[] };
}

type EffectScope = { checkpointId: string | null; boundary: number; messageId: number; origin?: EffectOrigin };

export const NO_OPEN_GROUP = "the effect was not applied: stories play in group chats, and this chat is not one";

const openChatId = () => String(getContext().chatId ?? "");

const comment = async (text: string) => (await postOwnComment(text)).ok;
const postNote = async (text: string) => { const own = ownPost(); try { return Boolean(await comment(text)); } finally { own(); } };
const openGroupId = () => String(getContext().groupId ?? "");

const openingAwaitsPlayer = (extras: RuntimeExtras): boolean => extras.lastSelfInjectionMessageId === lastMessageId() && !playerHasSpoken();

export class EffectsApplier {
  private speaking = 0;
  constructor(private readonly ownership: RunOwnership, private readonly deps: EffectApplierDeps = {}) {}

  private appliedChat: string | null = null;
  readonly notes = new TransitionNoteQueue({ post: postNote, journal: (summary, note) => this.deps.journal?.(summary, note),
    moment: () => ({ chatId: openChatId(), lastMessageId: lastMessageId(), activeCheckpointId: this.deps.activeCheckpointId?.() ?? null }) });
  private applying: { key: string; run: RunGuard; opening: NewChatOpening; done: Promise<void> } | null = null;
  private readonly openings = new OpeningSequence({
    fire: (checkpoint, extras, allow) => this.fireNpcReplies(checkpoint, extras, "onEnter", undefined, [], allow),
    fireOnEnter: (checkpoint, extras, gate, deferrable) => this.fireOnEnter(checkpoint, extras, gate, deferrable),
    castSettled: () => this.castWrites.settled(),
    journal: (summary, note) => this.deps.journal?.(summary, note),
  });
  private readonly castWrites = new InFlight();

  async announceTransition(checkpoint: Checkpoint | undefined, extras: RuntimeExtras, ownsOpenChat = true) {
    if (!checkpoint) return;
    await this.announceText(transitionNoteText(checkpoint), extras, ownsOpenChat, `transition to "${checkpoint.name}"`, checkpoint.id);
  }

  async announceText(raw: string, extras: RuntimeExtras, ownsOpenChat = true, what = `"${raw}"`, cp?: string) {
    if (!extras.ui.announceTransitions) return;
    if (!ownsOpenChat) return this.deps.journal?.(`${what} was not announced`, "the open chat is not the chat this boundary belongs to");
    this.notes.queue(raw, what, extras, cp);
  }

  // The write-ahead rule for one effect: RECORD what is about to change (and what it
  // holds now) BEFORE the host is touched, then record what the host said. A crash in between leaves
  // a `pending` row that hydrate reconciles against the host's own value, so a write that landed
  // without being recorded is still known to have landed — and one that never landed is known to
  // have nothing to restore.
  private withLedger<T extends object>(extras: RuntimeExtras, write: Omit<EffectWrite, "at">, apply: () => Promise<WriteResult<T>>): Promise<WriteResult<T>> {
    return this.withLedgerRows(extras, [write], apply);
  }

  private async withLedgerRows<T extends object>(extras: RuntimeExtras, writes: Array<Omit<EffectWrite, "at">>, apply: () => Promise<WriteResult<T>>): Promise<WriteResult<T>> {
    if (!openChatId()) return { ok: false, reason: NO_OPEN_CHAT };
    const at = new Date().toISOString();
    const rows = writes.map((write) => pendingRow({ ...write, at }));
    const effect = writes[0]?.effect ?? "host";
    const settle = (status: "applied" | "failed", detail: { reason?: string }) => {
      for (const row of rows) extras.effects.ledger = setStatus(extras.effects.ledger, row.id, status, detail);
    };
    for (const row of rows) extras.effects.ledger = appendRow(extras.effects.ledger, row);
    await this.deps.persist?.();
    if (this.deps.unsaved?.()) await this.deps.persist?.();
    if (this.deps.unsaved?.()) {
      settle("failed", { reason: PENDING_NOT_SAVED });
      this.deps.journal?.(`${effect} effect was not applied`, PENDING_NOT_SAVED);
      return { ok: false, reason: PENDING_NOT_SAVED };
    }
    let result: WriteResult<T>;
    try {
      result = await apply();
    } catch (error) {
      result = { ok: false, reason: error instanceof Error ? error.message : "the host refused the write" };
    }
    settle(result.ok ? "applied" : "failed", result.ok ? {} : { reason: result.reason });
    await this.deps.persist?.();
    if (!result.ok) this.deps.journal?.(`${effect} effect could not be applied`, result.reason);
    return result;
  }

  // `path` is every checkpoint the chat entered, ending at `checkpoint`: world_info is rebuilt from it
  // each time, so a flag another chat left in a shared lorebook never survives into this one.
  async applyCheckpoint(
    story: NormalizedStory, checkpoint: Checkpoint | undefined, extras: RuntimeExtras, snapshot: RuntimeSnapshot, mode: "activate" | "hydrate", path: string[], gate?: number,
  ): Promise<void> {
    if (!checkpoint) return;
    if (!openChatId()) return this.deps.journal?.("checkpoint effects were not applied", NO_OPEN_CHAT);
    if (!openGroupId()) return this.deps.journal?.("checkpoint effects were not applied", NO_OPEN_GROUP);
    const key = `${openChatId()}|${checkpoint.id}`;
    const running = this.applying;
    if (mode === "hydrate" && running?.key === key && running.run.stillOwns()) {
      await this.openings.open(running.opening, checkpoint, extras, running.run);
      await running.done;
      return this.openings.after(running.opening, checkpoint, extras, running.run);
    }
    const run = beginRun(this.ownership);
    const opening: NewChatOpening = { fired: false };
    const entry = { key, run, opening, done: this.applyCheckpointNow(story, checkpoint, extras, snapshot, mode, path, run, opening, gate) };
    this.applying = entry;
    try {
      await entry.done;
    } finally {
      if (this.applying === entry) this.applying = null;
    }
  }

  private async applyCheckpointNow(
    story: NormalizedStory, checkpoint: Checkpoint, extras: RuntimeExtras, snapshot: RuntimeSnapshot, mode: "activate" | "hydrate", path: string[], run: RunGuard,
    opening: NewChatOpening, gate?: number,
  ) {
    const ready = extras.requirements.ready;
    // This is the write edge with the widest blast radius in the extension: unlike
    // a memory pass, almost nothing here is per-chat. World Info flags live in shared lorebook
    // FILES, the Author's Note and preset are install state, and `cast_changes` mutates the
    // GROUP's disabled_members, which outlives the chat entirely. Five awaits run in sequence,
    // two of which go out to the host (a slash command, the group API), so the world can move
    // between any two steps and the rest of the sequence would then apply one story's staging to
    // another story's chat.
    //
    // It stops rather than completing. Whatever moved the world — a chat change, a story swap —
    // runs its own applyCheckpoint, so a partial sequence is corrected immediately, while a
    // completed wrong sequence leaves the other story's cast disabled on a shared group.
    // The authored new-chat opening goes out FIRST, before any staging. Applying a Saga checkpoint
    // writes ~100 group members one await at a time, so an opening fired at the end of the sequence
    // left a brand-new chat blank for the better part of a minute — and an interrupted apply lost it
    // entirely. Every other onEnter beat stays below, after the cast it needs is enabled.
    await this.openings.open(opening, checkpoint, extras, run);
    if (!run.stillOwns()) return;
    const scope = { checkpointId: checkpoint.id, boundary: 0, messageId: lastMessageId() };
    const plan = worldInfoPlan(story, path, consequenceWorldInfo(story, snapshot.blackboard), earnedWorldInfo(story, snapshot.blackboard));
    const worldInfoRefused = !ready || worldInfoFilesHeld() ? [] : await applyWorldInfo(plan, run);
    if (worldInfoRefused.length) this.deps.journal?.("world_info effect could not be applied", worldInfoRefused.join("; "));
    const effects: CheckpointEffects = checkpoint.effects ?? {};
    if (!run.stillOwns()) return;
    const note = effects.author_note === undefined ? null : authorNoteText(effects.author_note, snapshot);
    if (note !== null) await this.withLedger(
      extras,
      { effect: "author_note", target: { kind: "an" }, before: this.reads().read({ kind: "an" }), after: { text: note }, ...scope },
      () => applyAuthorNote(effects.author_note, note),
    );
    // The check goes before EVERY host write, not once per group of them: the Author Note above is
    // itself a host write, so the preset below it is the second one since the last check.
    if (!run.stillOwns()) return;
    samplerOverlay.clear();
    if (effects.preset !== undefined) {
      const api = samplerApi();
      const preset = resolvePreset(effects.preset, story, api);
      await this.withLedger(
        extras,
        { effect: "preset", target: { kind: "preset", name: preset.name, api: api ?? "none" }, before: null, after: { name: preset.name }, ...scope },
        async () => this.armOverlay(preset, api, checkpoint.id),
      );
    }
    if (!run.stillOwns()) return;
    await this.applySceneBackground(story, checkpoint, extras, snapshot.blackboard ?? {}, scope);
    if (!run.stillOwns()) return;
    if (ready && mode === "hydrate") await this.castWrites.track(this.applyCastMirror(extras, scope, run));
    if (!run.stillOwns()) return;
    if (ready && effects.cast_changes !== undefined) {
      await this.castWrites.track(this.applyCastChanges(effects.cast_changes, story.roster ?? [], extras, scope, run, mode === "activate" ? checkpoint.name : null));
    }
    for (const extension of ready ? effectExtensions() : []) {
      if (!run.stillOwns()) return;
      await this.applyExtension(extension, { story, checkpoint, path, ledger: extras.effects.ledger, mode }, extras, scope, run);
    }
    if (!run.stillOwns()) return;
    this.appliedChat = openChatId();
    const holds = mode === "activate" && waitsForOpener(checkpoint, opening.fired, hostChat().length);
    if (holds) this.openings.hold(checkpoint, gate);
    if (!ready) return;
    if (mode === "activate" && !holds) await this.fireOnEnter(checkpoint, extras, gate, !opening.fresh);
    if (!run.stillOwns()) return;
    await this.openings.after(opening, checkpoint, extras, run);
    if (!run.stillOwns()) return;
    extras.lastAppliedCheckpointId = checkpoint.id;
    extras.updatedAt = new Date().toISOString();
  }

  async syncSceneBackground(
    story: NormalizedStory, checkpoint: Checkpoint | undefined, extras: RuntimeExtras, values: Readonly<Record<string, PrimitiveValue>>, at: { boundary: number; messageId: number },
  ) {
    if (!checkpoint || !openChatId() || !openGroupId()) return;
    const run = beginRun(this.ownership);
    if (this.deps.activeCheckpointId?.() !== checkpoint.id || !run.stillOwns()) return;
    await this.applySceneBackground(story, checkpoint, extras, values, { checkpointId: checkpoint.id, ...at });
  }

  private async applySceneBackground(story: NormalizedStory, checkpoint: Checkpoint, extras: RuntimeExtras, values: Readonly<Record<string, PrimitiveValue>>, scope: EffectScope) {
    const name = sceneBackground(story, checkpoint, values, this.deps.placeEntry?.() ?? { known: false })?.name;
    if (!name) return;
    const before = this.reads().read({ kind: "background" });
    if (!holdsBackground(before, name)) await this.withLedger(
      extras,
      { effect: "background", target: { kind: "background" }, before, after: { name }, ...scope },
      () => applyBackground(name),
    );
  }

  private async applyExtension(extension: EffectExtension, input: EffectExtensionInput, extras: RuntimeExtras, scope: EffectScope, run: RunGuard) {
    await this.castWrites.settled();
    if (!run.stillOwns()) return;
    const { step, notes } = extension.plan(input);
    for (const note of notes) this.deps.journal?.(note.summary, note.detail);
    if (!step) return;
    const write = { ...scope, effect: step.effect, target: { kind: "extension" as const, name: extension.name }, before: step.before, after: step.after };
    if (step.found !== undefined) {
      const row = pendingRow({ ...write, at: new Date().toISOString() });
      extras.effects.ledger = appendRow(extras.effects.ledger, { ...row, status: "externally-changed", found: step.found });
      this.deps.journal?.(`${step.effect} effect was not applied`, "the chat holds a value this story did not write, so it was left alone");
      return;
    }
    await this.withLedger(extras, write, step.write);
  }

  // A checkpoint preset is a sampler overlay on this checkpoint's loud requests. It
  // never changes the selected preset and writes no install-wide setting; unknown keys are reported.
  private armOverlay(preset: { name: string; settings: Record<string, unknown> | null }, api: SamplerApi | null, checkpointId: string) {
    if (!api) return couldNot(OVERLAY_UNSUPPORTED_REASON);
    if (!preset.settings) return couldNot(`there is no ${api === "textgen" ? "Text Completion" : "Chat Completion"} preset named "${preset.name}"`);
    const { values, unknown } = resolveSamplerOverlay(preset.settings, api);
    if (!Object.keys(values).length) return couldNot(`"${preset.name}" sets no sampler this connection sends`);
    samplerOverlay.set({ chatId: openChatId(), checkpointId, name: preset.name, api, values, unknown });
    if (unknown.length) this.deps.journal?.(`${unknown.length} setting(s) of "${preset.name}" are not per-request samplers and are not sent`, unknown.slice(0, 12).join(", "));
    return wrote({ name: preset.name });
  }

  async releaseStaging(story: NormalizedStory, extras: RuntimeExtras, run: RunGuard) {
    const staged = extras.effects.ledger.filter((row) => row.status === "applied" && JUMP_RELEASED.has(row.target.kind));
    if (staged.length) await this.restoreEffects(extras, staged);
    if (!run.stillOwns() || !extras.requirements.ready) return;
    await this.releaseWorldInfo([story], null, run);
  }

  // Spike: under scan-time gating a chat's world info is a per-scan view, so neither
  // the path replay nor the release writes a file. Default off; the file path is the fallback.
  async releaseWorldInfo(owners: unknown[], keep: unknown | null, run?: RunGuard) {
    if (worldInfoFilesHeld()) return;
    const refused = await applyWorldInfo(releasePlan(owners, keep), run);
    if (refused.length) this.deps.journal?.("world_info could not be released", refused.join("; "));
  }

  private async applyCastChanges(authored: unknown, roster: NormalizedStory["roster"], extras: RuntimeExtras, scope: EffectScope, run: RunGuard, entering: string | null) {
    const plan = planCastChanges(roster, authored, (name) => Boolean(resolveGroupMemberId(name)));
    if (!plan) return;
    const group = getActiveGroup();
    if (group && entering && plan.unknown.length) this.deps.journal?.(CAST_UNRESOLVED, `${plan.unknown.join(", ")}: ${CAST_UNRESOLVED_NOTE}`);
    const dropped = entering ? castInPlayNote(entering, plan.disable, getContext().chat) : null;
    if (dropped) this.deps.journal?.(dropped.summary, dropped.note);
    if (!group || !run.stillOwns()) return;
    const flags = plan.changes.flatMap(([identifier, disabled]) => {
      const member = resolveGroupMemberId(identifier);
      return member && castFlag(group, member).disabled !== disabled ? [{ member, disabled, identifier }] : [];
    });
    if (!flags.length) return;
    const busy = busyWork.begin("setup", openChatId(), flags.length);
    try {
      const writes = flags.map(({ member, disabled }) => ({ ...scope, effect: "cast", target: { kind: "cast" as const, group: String(group.id), member },
        before: castFlag(group, member), after: { disabled } }));
      await this.withLedgerRows(extras, writes, async () => {
        if (!run.stillOwns()) return couldNot("the story changed before its cast could be saved");
        const result = await setGroupMembersDisabled(flags.filter((flag) => !flag.disabled).map((flag) => flag.identifier), flags.filter((flag) => flag.disabled).map((flag) => flag.identifier));
        if (result.ok && run.stillOwns()) {
          const changed = new Set(flags.map((flag) => flag.member));
          extras.effects.cast = [...extras.effects.cast.filter((entry) => !changed.has(entry.member)), ...flags.map(({ member, disabled }) => ({ member, disabled }))];
          busy.progress(flags.length);
        }
        return result;
      });
    } finally {
      busy.end();
    }
  }

  private async applyCastMirror(extras: RuntimeExtras, scope: EffectScope, run: RunGuard) {
    const group = getActiveGroup();
    if (!group || !run.stillOwns()) return;
    const groupId = String(group.id ?? "");
    const flags = extras.effects.cast.filter(({ member, disabled }) => castFlag(group, member).disabled !== disabled);
    if (!flags.length) return;
    await this.withLedgerRows(
      extras,
      flags.map(({ member, disabled }) => ({ ...scope, effect: "cast", target: { kind: "cast" as const, group: groupId, member }, before: castFlag(group, member), after: { disabled } })),
      async () => run.stillOwns() ? setGroupMemberFlags(groupId, flags) : couldNot("the story changed before its cast could be restored"),
    );
  }

  async applyEarnedEffects(story: NormalizedStory, earned: readonly EarnedEffects[], extras: RuntimeExtras, values: Record<string, unknown>, path: string[], at: EffectScope, run: RunGuard) {
    if (!openChatId() || !openGroupId() || !extras.requirements.ready || !run.stillOwns()) return;
    if (earned.some((item) => item.effects.world_info) && !worldInfoFilesHeld()) {
      const refused = await applyWorldInfo(worldInfoPlan(story, path, consequenceWorldInfo(story, values), earnedWorldInfo(story, values)), run);
      if (refused.length) this.deps.journal?.("an earned world_info effect could not be applied", refused.join("; "));
    }
    for (const item of earned) {
      if (!run.stillOwns()) return;
      const scope = { ...at, origin: { kind: item.kind, id: item.id, boundary: at.boundary, messageId: at.messageId } };
      if (item.effects.cast_changes !== undefined) await this.castWrites.track(this.applyCastChanges(item.effects.cast_changes, story.roster ?? [], extras, scope, run, null));
      if (!run.stillOwns()) return;
      const replies = { id: `${item.kind}:${item.id}`, name: item.name, objective: "", type: "intermediate" as const, effects: { npc_replies: item.effects.npc_replies } };
      if (item.effects.npc_replies?.length) await this.fireNpcReplies(replies, extras, "onEnter");
    }
  }

  async restoreFor(extras: RuntimeExtras, scope: RestoreScope): Promise<{ reverted: number; refused: number }> {
    const left = this.appliedChat !== null && this.appliedChat !== openChatId();
    if (scope === "leave" && !left) return { reverted: 0, refused: 0 };
    const chatScoped = (row: EffectLedgerRow) => CHAT_SCOPED.has(row.target.kind);
    const since = typeof scope === "object" ? new Set(rowsAfter(extras.effects.ledger, scope.since).map((row) => row.id)) : null;
    const rows = extras.effects.ledger.filter((row) => (since ? since.has(row.id) : true) && !(left && chatScoped(row)));
    const outcome = await this.restoreEffects(extras, rows, !left);
    if (since) extras.effects.cast = rollbackCastMirror(extras.effects.cast, extras.effects.ledger.filter((row) => since.has(row.id) && row.status === "reverted"));
    if (left || scope === "exit" || scope === "restart") {
      this.appliedChat = null;
      samplerOverlay.clear();
    }
    return outcome;
  }

  /**
   * Put back what this chat changed in shared host state. Compare-and-set: a row whose
   * target no longer holds what this chat wrote is REFUSED and marked `externally-changed`, so a
   * restore can never silently undo an edit someone else made in between.
   */
  async restoreEffects(extras: RuntimeExtras, rows: EffectLedgerRow[] = extras.effects.ledger, persist = true): Promise<{ reverted: number; refused: number }> {
    if (!this.deps.restore) return { reverted: 0, refused: 0 };
    const kept = rows.filter((row) => row.status === "applied" && !RESTORABLE.has(row.target.kind) && !NOTHING_TO_RESTORE.has(row.target.kind));
    if (kept.length) this.deps.journal?.(`${kept.length} host change(s) this story cannot put back were left in place`, [...new Set(kept.map((row) => row.effect))].join(", "));
    const { steps, refused } = restorePlan(rows.filter((row) => RESTORABLE.has(row.target.kind)), this.reads());
    for (const row of refused) extras.effects.ledger = setStatus(extras.effects.ledger, row.id, "externally-changed", { found: row.found });
    let reverted = 0;
    for (const { row, restored } of await this.castWrites.track(runRestoreSteps(steps, this.deps.restore, this.deps.restoreCast))) {
      extras.effects.ledger = setStatus(extras.effects.ledger, row.id, restored ? "reverted" : "revert-failed", restored ? {} : { reason: `could not restore ${row.effect}` });
      if (restored) reverted += 1;
    }
    if (refused.length) this.deps.journal?.(`${refused.length} host change(s) were edited outside this story and left alone`);
    if (reverted) this.deps.journal?.(`restored ${reverted} host change(s)`);
    if (persist) await this.deps.persist?.();
    return { reverted, refused: refused.length };
  }

  private reads(): EffectHostReads { return this.deps.reads ?? { read: () => null }; }

  private speak(reply: NpcReplyEffect): Promise<WriteResult & { direction?: string }> {
    return reply.kind === "scripted" ? fireReply(reply) : speakGenerated(reply, this.ownership, this.deps);
  }

  private async fireOnEnter(checkpoint: Checkpoint, extras: RuntimeExtras, gate?: number, deferrable = true) {
    const held = deferrable ? holdOpener(checkpoint, hostChat(), String(getContext().name1 ?? ""), gate) : null;
    if (held) {
      extras.deferredOpener = held;
      return this.deps.journal?.(...heldOpenerLine(checkpoint, held));
    }
    const run = beginRun(this.ownership);
    const first = Math.max(gate ?? 0, lastMessageId()) + 1;
    const spoken = await this.fireNpcReplies(checkpoint, extras, "onEnter", undefined, [], (reply) => reply.new_chat_only !== true);
    const last = lastMessageId();
    if (gate === undefined || !spoken || last < first || !run.stillOwns()) return;
    extras.onEnterPosts = recordOnEnterPost(extras.onEnterPosts ?? [], { checkpointId: checkpoint.id, gate, first, last });
  }

  async removeOnEnterPost(post: { first: number; last: number }, run: RunGuard) {
    if (post.last < post.first || lastMessageId() !== post.last || !run.stillOwns()) return;
    if (!(await executeSlashCommands(`/cut ${post.first}-${post.last}`, { silent: true }))) this.deps.journal?.("the scene opener was not removed", "the /cut that removes it was refused");
  }

  private async releaseOpener(checkpoint: Checkpoint, extras: RuntimeExtras) {
    const next = openerRelease(extras.deferredOpener, checkpoint.id, hostChat());
    if (next.kind !== "wait") delete extras.deferredOpener;
    if (next.kind === "fire") await this.fireOnEnter(checkpoint, extras, next.gate, next.recheck === true);
  }

  async fireActiveReplies(checkpoint: Checkpoint | undefined, extras: RuntimeExtras, trigger: ActiveTrigger, leaving: string | null, breakAt?: number, aliases: string[] = []) {
    if (!checkpoint) return 0;
    if (!leaving && trigger === "afterSpeak") await this.releaseOpener(checkpoint, extras);
    if (!leaving && trigger === "afterSpeak" && this.deps.awaitsPlayer?.()) {
      if (readNpcReplies(checkpoint.effects).some((reply) => reply.trigger === "afterSpeak" && reply.enabled !== false)) {
        this.deps.journal?.(`the afterSpeak lines of ${checkpoint.name || checkpoint.id} waited`, "the last reply asks the player something, so the turn is the player's");
      }
      return 0;
    }
    if (!leaving) return this.fireNpcReplies(checkpoint, extras, trigger, breakAt, aliases);
    const held = heldLine(readNpcReplies(checkpoint.effects), trigger, checkpoint.name || checkpoint.id, leaving);
    if (held) this.deps.journal?.(...held);
    return 0;
  }

  private lastSpeakerIs(member: string): boolean {
    const name = lastSpeakerName();
    const ref = member.trim().toLowerCase();
    return Boolean(name) && (this.deps.speakerNames?.(name) ?? [name]).some((entry) => entry.trim().toLowerCase() === ref);
  }

  async fireNpcReplies(
    checkpoint: Checkpoint, extras: RuntimeExtras, trigger: NpcReplyTrigger, breakAt?: number, speakerAliases: string[] = [], allow?: (reply: NpcReplyEffect) => boolean,
  ): Promise<number> {
    if (trigger === "afterSpeak" && (this.speaking > 0 || extras.lastSelfInjectionMessageId === lastMessageId())) return 0;
    if (trigger === "sceneBreak" && (this.speaking > 0 || (breakAt !== undefined && extras.lastSelfInjectionMessageId === breakAt) || openingAwaitsPlayer(extras))) return 0;
    const aliases = speakerAliases.map((alias) => alias.trim().toLowerCase());
    const authored = readNpcReplies(checkpoint.effects);
    const replies = authored.filter((reply) => reply.trigger === trigger && (!allow || allow(reply)));
    // This is the only effect that SPEAKS: `fireReply` posts a message into whatever
    // chat is open. One await per reply, so a multi-reply checkpoint that outlives its chat puts
    // the rest of this story's characters into somebody else's conversation, visibly, in the
    // transcript. The check is inside the loop because each reply is its own write.
    const run = beginRun(this.ownership);
    const view = this.deps.scope?.() ?? NO_SCOPE;
    let spoken = 0;
    for (let index = 0; index < replies.length; index += 1) {
      if (this.notes.waiting) await this.notes.post("normal", false);
      if (!run.stillOwns()) return spoken;
      const reply = replies[index];
      if (!this.admits(reply, trigger, aliases)) continue;
      const key = npcReplyKey(checkpoint.id, reply, authored.indexOf(reply));
      if (!npcReplyMayFire(extras.firedNpcReplies, extras.firedNpcRepliesAt, key, reply, view) || !rollsReply(reply, trigger, key, this.deps)) continue;
      const reservation = trigger === "onEnter" ? null : this.deps.speech?.reserve(npcSpeechRequest(reply, view.entry)) ?? null;
      if (trigger !== "onEnter" && this.deps.speech && !reservation) continue;
      extras.firedNpcRepliesAt = extras.firedNpcRepliesAt ?? {};
      recordNpcReplyFire(extras.firedNpcReplies, extras.firedNpcRepliesAt, key, lastMessageId());
      this.speaking += 1;
      let fired: WriteResult & { direction?: string };
      try { fired = await chatSettle.speak(() => this.speak(reply)); }
      catch (error) {
        settleSpeech(this.deps.speech, reply, null, reservation, null);
        if (run.stillOwns()) releaseNpcReplyFire(extras.firedNpcReplies, extras.firedNpcRepliesAt, key);
        throw error;
      } finally { this.speaking -= 1; }
      settleSpeech(this.deps.speech, reply, trigger === "onEnter" ? view.entry : null, reservation, fired.ok && run.stillOwns() && this.lastSpeakerIs(reply.member) ? lastMessageId() : null);
      if (!run.stillOwns()) return spoken;
      if (!fired.ok) {
        releaseNpcReplyFire(extras.firedNpcReplies, extras.firedNpcRepliesAt, key);
        continue;
      }
      spoken += 1;
      extras.lastSelfInjectionMessageId = lastMessageId();
      if (fired.direction && this.lastSpeakerIs(reply.member)) extras.cuedLines = recordCuedLine(extras.cuedLines, { messageId: lastMessageId(), member: reply.member, text: fired.direction });
    }
    return spoken;
  }

  private admits(reply: NpcReplyEffect, trigger: NpcReplyTrigger, aliases: string[]): boolean {
    if (reply.enabled === false) return false;
    if (reply.new_chat_only && (trigger !== "onEnter" || !this.openings.posts() || playerHasSpoken())) return false;
    if (trigger === "afterSpeak" && reply.after_member && !aliases.includes(reply.after_member.trim().toLowerCase())) return false;
    if (trigger === "onEnter" && reply.after_member && !this.lastSpeakerIs(reply.after_member)) return false;
    if (!needsCast(reply) || memberSpeaks(reply.member)) return true;
    this.deps.journal?.(`${reply.member}'s line was skipped`, "the member is not switched on in this group");
    return false;
  }


}
