import type { EngineState, NormalizedStory } from "@engine/index";
import {
  applyEpistemicInjection, applyLedgerInjection, applyMemoryInjection, ARC_OPEN_INJECT_LIMIT, buildLedgerView,
  buildMemoryInjectionBlocks, clearAllMemoryInjection, memoryInjectionView, pinnedOverflowOf, type MemoryInjectionView, clearEpistemicInjection, openArcTexts, withoutExcludedThreads,
  renderLedgerBlock, renderPrivateEpistemicBlock, selectLedgerRows, type LedgerBinding, type LedgerView, type MemoryTier,
  type ScoreContext, castVoices, hasInnerVoice, innerRender, loadInnerRender, withoutLapsedIntents,
  type CastVoice, type EpistemicEntry, type MemoryEntry,
  heldSecrets, keptFrom, ledgerWithoutSecrets, narratorKeepsLine, sharedTierView, withoutSecretLines, withoutSecrets, writeMemoryBlocks, type HeldSecret,
  audienceRows, buildMemoryInjection, heldForMember, raisedBy, recapInWindow, sceneRangeFrom, type InjectionOptions, type MentionsState, type OfferedItem,
} from "@memory/index";
import { promptWindow } from "./promptWindow";
import { fnv1a } from "@utils/fnv";
import { EPISTEMIC_INJECTION_DEPTH, EPISTEMIC_INJECTION_KEY, LEDGER_INJECTION_DEPTH } from "@constants/defaults";
import { INJECTION_REGISTRY } from "@constants/injectionRegistry";
import type { ChapterPort } from "./chapterPort";
import { gameLayer } from "@engine/validate/gameLayer";
import { agendasOn } from "./agendaSwitch";

import { buildScoreContext, forMember } from "./scoreContext";
import { activeSpeakerId, enabledCharacterIds, nameForRosterId, namesForRosterId, omniscientNames, rosterIdForName, rosterMemberName } from "./roster";
import type { MemoryRuntimeState } from "./types";
import type { InjectorHosts } from "./hostPorts";
import { hasNarratedSheet } from "./narratorSheetPort";
import type { SecretGridInputs } from "./whoKnows";
import { RestingMemo } from "./restingMemo";
import { trialsKit } from "./trialsPort";
import type { PlaceTrack } from "./scenePlace";

const storyKey = (story: NormalizedStory): string => story.id ?? story.title;

const NO_SECRETS: HeldSecret[] = [];

const injectedOf = (fates: Record<string, string>): string[] => Object.entries(fates).filter(([, fate]) => fate === "injected").map(([id]) => id);

export interface MemoryInjectorDeps {
  getStory: () => NormalizedStory | null;
  getState: () => EngineState | null;
  memory: () => MemoryRuntimeState;
  enabled: () => boolean;
  capable: () => boolean;
  ledgerBindings: () => LedgerBinding[];
  setPinnedOverflow: (count: number) => void;
  hosts: () => InjectorHosts;
  beatFor: (rosterId: string) => string;
  chapters?: () => Pick<ChapterPort, "inject">;
  ledgerFocus?: () => string[];
  meanwhile?: (rosterId: string) => string[];
}

export interface PrivateStaging {
  active: () => boolean;
  perDraft: (rosterId: string) => boolean;
}

export interface StagedPrivateBlock {
  key: string;
  depth: number;
  role: number;
  value: string;
  target: string;
}

interface SharedBlocks {
  memory: Record<MemoryTier, string>;
  ledger: string;
}

// What the memory stores put into SillyTavern's prompt, split out of MemoryCoordinator. The
// coordinator owns the stores; this renders them into the extension-prompt slots and holds the
// per-member private blocks staged for the next draft. Everything here is synchronous host writes, and
// the only memory field it writes is `pinnedOverflow`, through the coordinator.
export class MemoryInjector {
  private stagedPrivate = new Map<string, { shared: SharedBlocks | null; epistemic: string }>();
  private rest: SharedBlocks | null = null;
  private draft: { storyId: string; rosterId: string | null; epistemic?: string } | null = null;
  private withheld = false;
  private lastInjection: MemoryInjectionView | null = null;
  private readonly highWater: Partial<Record<MemoryTier, number>> = {};
  private privateSources: Array<(rosterId: string) => string[]> = [];
  private stagingSources: PrivateStaging[] = [];
  private disclosureSources: Array<() => ReadonlyArray<{ entryId: string; member: string }>> = [];
  private injectedIds = new Map<string, string[]>();
  private restIds: string[] = [];
  private mentions: () => MentionsState | null = () => null;
  private places: () => PlaceTrack | undefined = () => undefined;
  private drafted = new Map<string, { at: number; items: OfferedItem[] }>();
  private readonly resting = new RestingMemo();

  constructor(private readonly deps: MemoryInjectorDeps) {}

  private get hosts(): InjectorHosts {
    return this.deps.hosts();
  }

  private get state(): MemoryRuntimeState {
    return this.deps.memory();
  }

  private sceneFrom(): number {
    return sceneRangeFrom(this.state.derived ?? [], this.hosts.chat.chatRows().length, this.state.storyStart ?? 0);
  }

  private scoreContext(): ScoreContext {
    const story = this.deps.getStory();
    const settings = this.state.settings;
    return buildScoreContext(this.hosts.chat, {
      boundary: this.deps.getState()?.boundary ?? 0,
      rosterNames: story?.roster.map(rosterMemberName) ?? [],
      openArcs: this.deps.enabled() ? openArcTexts(withoutExcludedThreads(this.state.arcs, this.state.derived), ARC_OPEN_INJECT_LIMIT) : [],
      weights: settings.scoreWeights,
      query: settings.retrievalQuery !== false && story ? { cast: enabledCharacterIds(story, this.hosts.roster).map((id) => nameForRosterId(story, id)) } : null,
      useRecency: settings.strengthRetention !== false,
      ...(settings.stickyRecall !== false && settings.strengthRetention !== false ? { sticky: { sceneFrom: this.sceneFrom() } } : {}),
    });
  }

  private mentionedFor(story: NormalizedStory, id: string, entries: MemoryEntry[]): Set<string> | undefined {
    const mentions = this.mentions();
    if (!mentions?.records.length) return undefined;
    const rows = new Map(entries.map((entry) => [entry.id, entry]));
    const player = [...this.hosts.chat.chatRows()].reverse().find((row) => (row as { is_user?: unknown } | null)?.is_user === true) as { mes?: unknown } | undefined;
    const text = typeof player?.mes === "string" ? player.mes : "";
    const cast = story.roster.flatMap((member) => namesForRosterId(story, member.id));
    return heldForMember(mentions, id, this.deps.getState()?.boundary ?? 0, (rowId) => {
      const row = rows.get(rowId);
      return !row || raisedBy({ text: row.text, entities: row.entities, triggers: row.activationTriggers }, text, cast);
    });
  }

  private memberOptions(story: NormalizedStory, id: string, options: InjectionOptions, entries: MemoryEntry[]): InjectionOptions {
    return { ...options, scoreContext: forMember(options.scoreContext, namesForRosterId(story, id)), mentioned: this.mentionedFor(story, id, entries) };
  }

  offeredTo(rosterId: string, messageId: number): OfferedItem[] | null {
    const capture = this.drafted.get(rosterId);
    if (!capture || messageId > capture.at || capture.at - messageId > 1) return null;
    this.drafted.delete(rosterId);
    return capture.items;
  }

  private rowItems(ids: readonly string[]): OfferedItem[] {
    const wanted = new Set(ids);
    const rows = this.state.entries.filter((entry) => wanted.has(entry.id)).map((entry): OfferedItem => ({ id: entry.id, kind: "row", text: entry.text, triggers: entry.activationTriggers }));
    const arcs = withoutExcludedThreads(this.state.arcs, this.state.derived).filter((arc) => arc.status === "open").map((arc): OfferedItem => ({ id: arc.id, kind: "arc", text: arc.text }));
    return [...rows, ...arcs];
  }

  private captureDraft(rosterId: string) {
    const lines = this.privateSources.flatMap((source) => source(rosterId)).flatMap((block) => block.split(/\r?\n/)).map((line) => line.trim()).filter(Boolean);
    const items = [...this.rowItems(this.injectedIds.get(rosterId) ?? this.restIds), ...lines.map((line): OfferedItem => ({ id: `line:${fnv1a(line)}`, kind: "line", text: line }))];
    this.drafted.set(rosterId, { at: this.hosts.chat.chatRows().length, items });
  }

  private options() {
    const settings = this.state.settings;
    const inWindow = settings.recapOutsideWindow === false ? undefined : recapInWindow(this.state.entries, this.state.derived, promptWindow.from());
    const leftPlace = settings.placeExpiry === false ? undefined : trialsKit()?.placeExpired(this.state.entries, this.places());
    return { tokenBudgets: settings.tierTokenBudgets, scoreContext: this.scoreContext(), ...(inWindow?.size ? { inWindow } : {}), ...(leftPlace?.size ? { leftPlace } : {}) };
  }

  /** The read-models the snapshot takes from the injector, fates from the same update that wrote the blocks. */
  readModels(): { ledger: LedgerView[]; memoryInjection: MemoryInjectionView | null; privateBlocks: StagedPrivateBlock[]; secretsHeld: boolean; groupChat: boolean } {
    const story = this.deps.getStory();
    return {
      ledger: this.ledgerView(), memoryInjection: this.lastInjection, privateBlocks: this.stagedBlocks(),
      secretsHeld: Boolean(story && this.secrets(story).length), groupChat: Boolean(story && this.hosts.roster.getActiveGroup()),
    };
  }

  private stagedBlocks(): StagedPrivateBlock[] {
    const story = this.deps.getStory();
    if (!story || this.withheld) return [];
    return [...this.stagedPrivate].filter(([, staged]) => staged.epistemic).map(([id, staged]) => ({
      key: EPISTEMIC_INJECTION_KEY, depth: EPISTEMIC_INJECTION_DEPTH, role: 0, value: staged.epistemic, target: nameForRosterId(story, id),
    }));
  }

  ledgerView(): LedgerView[] {
    const state = this.deps.getState();
    if (!state) return [];
    return buildLedgerView(this.state.ledger, this.deps.ledgerBindings(), state.blackboard.values, state.blackboard.versions);
  }

  private knowledge(): EpistemicEntry[] {
    return withoutLapsedIntents(this.state.epistemic, { boundary: this.deps.getState()?.boundary ?? 0, derived: this.state.derived });
  }

  private voices(story: NormalizedStory): CastVoice[] {
    const voices = castVoices(story, this.deps.getState()?.activeCheckpointId ?? null);
    const enabled = new Set(enabledCharacterIds(story, this.hosts.roster));
    return voices.map((voice) => (enabled.has(voice.id) ? { ...voice, selfVoiced: true } : voice));
  }

  private memberBlock(story: NormalizedStory, id: string, knowledge: EpistemicEntry[], beat = ""): string {
    const known = this.deps.capable() ? knowledge : [];
    const privateBlock = known.length ? renderPrivateEpistemicBlock(known, namesForRosterId(story, id)) : "";
    const render = innerRender();
    const voices = this.voices(story);
    const scope = render && voices.find((voice) => voice.id === id)?.omniscient
      ? render.narratorScope(story, this.deps.getState()?.activeCheckpointId ?? null, enabledCharacterIds(story, this.hosts.roster), this.hosts.chat.chatRows())
      : undefined;
    const block = render ? render.memberAimsBlock(voices, id, beat, known, privateBlock, scope, this.deps.memory().settings.outwardNarration === true) : privateBlock;
    const keeps = story.roster.some((member) => member.id === id && member.view === "omniscient") ? narratorKeepsLine(this.secrets(story), namesForRosterId(story, id)) : "";
    return [block, keeps, this.lifeLines(story, id), this.sourcedLines(story, id)].filter(Boolean).join("\n\n");
  }

  setMentions(source: () => MentionsState | null): void {
    this.mentions = source;
  }

  setPlaces(source: () => PlaceTrack | undefined): void {
    this.places = source;
  }

  addDisclosureSource(source: () => ReadonlyArray<{ entryId: string; member: string }>): void {
    this.disclosureSources = [...this.disclosureSources, source];
  }

  addPrivateSource(source: (rosterId: string) => string[], staging?: PrivateStaging): void {
    this.privateSources = [...this.privateSources, source];
    if (staging) this.stagingSources = [...this.stagingSources, staging];
  }

  private sourcedLines(story: NormalizedStory, id: string): string {
    const lines = this.privateSources.flatMap((source) => source(id));
    return lines.length ? withoutSecretLines(lines.join("\n"), this.secrets(story), namesForRosterId(story, id)) : "";
  }

  private lifeLines(story: NormalizedStory, id: string): string {
    const layer = story.life || story.factions?.length ? gameLayer() : null;
    if (!layer) return "";
    const state = this.deps.getState();
    const lines = layer.life.privateLifeLines(story, state?.blackboard.values ?? {}, id, this.deps.meanwhile?.(id) ?? [], state?.boundary ?? 0, agendasOn(),
      this.deps.memory().settings.meanwhileAway === true);
    return withoutSecretLines(lines, this.secrets(story), namesForRosterId(story, id));
  }

  memberPrivateBlock(rosterId: string): string {
    const story = this.deps.getStory();
    return story ? this.memberBlock(story, rosterId, this.knowledge()) : "";
  }

  update() {
    const story = this.deps.getStory();
    if (this.draft && (!story || this.draft.storyId !== storyKey(story))) this.draft = null;
    const returning = this.deps.chapters?.().inject(this.hosts.prompt, Boolean(story && this.deps.enabled())) ?? new Map<string, string>();
    if (!story || !this.deps.enabled()) {
      clearAllMemoryInjection(this.hosts.prompt);
      this.setTail("");
      this.stagedPrivate.clear();
      this.rest = null;
      this.lastInjection = null;
      this.injectedIds.clear();
      this.restIds = [];
      if (this.state.pinnedOverflow) this.deps.setPinnedOverflow(0);
      return;
    }
    const options = this.options();
    const speaker = activeSpeakerId(story, this.hosts.roster);
    const secrets = this.secrets(story);
    const resting = sharedTierView(this.heard(this.state.entries, null), secrets, null);
    const injection = applyMemoryInjection(this.hosts.prompt, resting.entries, speaker, this.state.settings.injectionDepths, { ...options, withheld: resting.withheld });
    this.lastInjection = memoryInjectionView(injection, this.highWater);
    this.restIds = injectedOf(injection.fates);
    this.injectedIds.clear();
    const pinnedOverflow = pinnedOverflowOf(injection.fates);
    if (pinnedOverflow !== this.state.pinnedOverflow) this.deps.setPinnedOverflow(pinnedOverflow);

    const state = this.deps.getState();
    const values = state?.blackboard.values ?? {};
    const versions = state?.blackboard.versions ?? {};
    const ledger = buildLedgerView(this.state.ledger, this.deps.ledgerBindings(), values, versions);
    const focus = { boundary: state?.boundary ?? 0, names: this.ledgerFocusNames(story) };
    const ledgerFor = (member: string[] | null) => renderLedgerBlock(selectLedgerRows(ledgerWithoutSecrets(ledger, secrets, member), focus));
    this.rest = { memory: injection.blocks, ledger: ledgerFor(null) };
    applyLedgerInjection(this.hosts.prompt, this.rest.ledger, LEDGER_INJECTION_DEPTH);

    this.stagedPrivate.clear();
    const capable = this.deps.capable();
    const voiced = hasInnerVoice(this.voices(story));
    if (voiced && !innerRender()) void loadInnerRender().then(() => this.update());
    if (capable || voiced || story.life || story.factions?.length || story.carry_from || hasNarratedSheet(story) || story.patterns?.length
      || this.stagingSources.some((source) => source.active())) {
      const knowledge = this.knowledge();
      for (const id of this.stagedIds(story)) {
        const names = namesForRosterId(story, id);
        const view = sharedTierView(this.heard(this.state.entries, id), secrets, names);
        const built = capable ? buildMemoryInjection(view.entries, id, { ...this.memberOptions(story, id, options, view.entries), withheld: view.withheld }) : null;
        if (built) this.injectedIds.set(id, injectedOf(built.fates));
        const memory = built?.blocks ?? null;
        if (memory) memory.facts = [memory.facts, withoutSecretLines(returning.get(id) ?? "", secrets, names)].filter(Boolean).join("\n");
        const shared = memory ? { memory, ledger: ledgerFor(names) } : null;
        this.stagedPrivate.set(id, { shared, epistemic: this.memberBlock(story, id, knowledge) });
      }
      // A group has no speaker between drafts: whatever holds the prompt at rest (impersonate, quiet
      // generations, other extensions) must not carry the last drafted member's private knowledge.
      applyEpistemicInjection(this.hosts.prompt, "", EPISTEMIC_INJECTION_DEPTH);
      this.setTail("");
      if (this.draft) this.restageDraft(this.draft.rosterId);
    } else {
      clearEpistemicInjection(this.hosts.prompt);
      this.setTail("");
    }
  }

  private stagedIds(story: NormalizedStory): string[] {
    const ids = enabledCharacterIds(story, this.hosts.roster);
    const drafted = this.draft?.rosterId;
    return drafted && !ids.includes(drafted) ? [...ids, drafted] : ids;
  }

  private ledgerFocusNames(story: NormalizedStory): string[] {
    const speaker = activeSpeakerId(story, this.hosts.roster);
    return [...(this.deps.ledgerFocus?.() ?? []), ...(speaker ? namesForRosterId(story, speaker) : [])];
  }

  secretGridInputs(): SecretGridInputs | null {
    const story = this.deps.getStory();
    if (!story) return null;
    const enabled = new Set(enabledCharacterIds(story, this.hosts.roster));
    const members = story.roster.map((member) => ({
      id: member.id, name: nameForRosterId(story, member.id), names: namesForRosterId(story, member.id), onStage: enabled.has(member.id),
    }));
    return { secrets: this.secrets(story), knowledge: this.knowledge(), members };
  }

  private secrets(story: NormalizedStory): HeldSecret[] {
    if (!this.deps.capable()) return NO_SECRETS;
    const disclosures = this.disclosureSources.flatMap((source) => source()).map((entry) => ({ entryId: entry.entryId, names: namesForRosterId(story, entry.member) }));
    const key = [story, this.state.epistemic, this.state.derived, this.deps.getState()?.boundary ?? 0, JSON.stringify(disclosures)];
    return this.resting.secrets(key, () => heldSecrets(this.knowledge(), story.roster.flatMap((member) => namesForRosterId(story, member.id)), disclosures, omniscientNames(story)));
  }

  private restingSecrets(): HeldSecret[] {
    const story = this.deps.getStory();
    return story ? this.secrets(story) : NO_SECRETS;
  }

  restingKey(): unknown { return this.restingSecrets(); }

  private writeShared(shared: SharedBlocks | null) {
    if (!shared) return;
    writeMemoryBlocks(this.hosts.prompt, shared.memory, this.state.settings.injectionDepths);
    applyLedgerInjection(this.hosts.prompt, shared.ledger, LEDGER_INJECTION_DEPTH);
  }

  private setTail(text: string) {
    if (text) this.hosts.prompt.setStoryExtensionPrompt(INJECTION_REGISTRY.narratorVoices.key, text, INJECTION_REGISTRY.narratorVoices.depth);
    else this.hosts.prompt.clearStoryExtensionPrompt(INJECTION_REGISTRY.narratorVoices.key);
  }

  private narratorTail(story: NormalizedStory, rosterId: string | null): string {
    const render = innerRender();
    if (!render || !rosterId || this.withheld) return "";
    const voices = this.voices(story);
    return render.narratorVoicesLine(voices, rosterId) || (this.deps.memory().settings.memberWorldLine === true ? render.memberWorldLine(voices, rosterId) : "");
  }

  private setPrivateBlocks(shared: SharedBlocks | null, epistemic: string, tail = "") {
    applyEpistemicInjection(this.hosts.prompt, epistemic, EPISTEMIC_INJECTION_DEPTH);
    this.setTail(tail);
    this.writeShared(shared);
  }

  // Impersonate writes as the player and quiet generations serve other tools, even when ST drafted
  // a member for them: neither may read a character's private knowledge.
  withholdPrivateKnowledge() {
    this.withheld = true;
    clearEpistemicInjection(this.hosts.prompt);
    this.setTail("");
    if (this.stagedPrivate.size) this.writeShared(this.rest);
  }

  releaseDraft() {
    this.draft = null;
    this.withheld = false;
  }

  releaseWithhold(): boolean {
    const held = this.withheld;
    this.withheld = false;
    return held;
  }

  private restageDraft(rosterId: string | null) {
    const staged = rosterId ? this.stagedPrivate.get(rosterId) : undefined;
    const epistemic = this.withheld ? "" : this.draft?.epistemic ?? staged?.epistemic ?? "";
    const story = this.deps.getStory();
    const tail = story ? this.narratorTail(story, rosterId) : "";
    if (staged) this.setPrivateBlocks(this.withheld && staged.shared ? this.rest : staged.shared, epistemic, tail);
    else {
      applyEpistemicInjection(this.hosts.prompt, epistemic, EPISTEMIC_INJECTION_DEPTH);
      this.setTail(tail);
    }
  }

  draftedRosterId(chId: number | [number]): string | null {
    const story = this.deps.getStory();
    const numericId = typeof chId === "number" ? chId : Array.isArray(chId) ? chId[0] : undefined;
    const name = story ? this.hosts.injection.getCharacterNameById(numericId) : undefined;
    return story && name ? rosterIdForName(story, name) : null;
  }

  onMemberDrafted(chId: number | [number]) {
    const story = this.deps.getStory();
    if (!story || !this.stagedPrivate.size) return;
    const rosterId = this.draftedRosterId(chId);
    if (rosterId) this.captureDraft(rosterId);
    if (rosterId && !this.stagedPrivate.has(rosterId)) {
      this.draft = { storyId: storyKey(story), rosterId };
      this.update();
    }
    const staged = rosterId ? this.stagedPrivate.get(rosterId) : undefined;
    if (!rosterId || !staged) {
      this.draft = { storyId: storyKey(story), rosterId: null };
      this.setPrivateBlocks(this.deps.capable() ? this.rest : null, "");
      return;
    }
    const drafted = this.deps.beatFor(rosterId);
    const beat = drafted && keptFrom(drafted, this.secrets(story), namesForRosterId(story, rosterId)) ? "" : drafted;
    const narrates = story.roster.some((member) => member.id === rosterId && member.view === "omniscient");
    const delivers = this.stagingSources.some((source) => source.perDraft(rosterId));
    const epistemic = beat || narrates || delivers ? this.memberBlock(story, rosterId, this.knowledge(), beat) : staged.epistemic;
    this.draft = epistemic !== staged.epistemic ? { storyId: storyKey(story), rosterId, epistemic } : { storyId: storyKey(story), rosterId };
    this.setPrivateBlocks(staged.shared, epistemic, this.narratorTail(story, rosterId));
  }

  refuses(text: string, rosterId: string | null): boolean {
    const story = this.deps.getStory();
    return Boolean(story && keptFrom(text, this.secrets(story), rosterId ? namesForRosterId(story, rosterId) : null));
  }

  heldSecretsKey(): string {
    const story = this.deps.getStory();
    const sorted = (values: Iterable<string>) => [...values].sort();
    return JSON.stringify((story ? this.secrets(story) : []).map((secret) => [sorted(secret.knowers), secret.onlyFrom ? sorted(secret.onlyFrom) : null, secret.phrasings.map(sorted)]));
  }

  get rowAudience(): boolean { return this.state.settings.rowAudience !== false; }

  private heard(entries: MemoryEntry[], rosterId: string | null): MemoryEntry[] {
    return this.rowAudience ? audienceRows(entries, rosterId) : entries;
  }

  sharedRows(entries: MemoryEntry[]): MemoryEntry[] {
    return this.heard(entries, null);
  }

  restingEntries(entries: MemoryEntry[]): MemoryEntry[] {
    const secrets = this.restingSecrets();
    return this.resting.entries([entries, secrets, this.rowAudience], () => {
      const view = sharedTierView(this.heard(entries, null), secrets, null);
      return view.entries.filter((entry) => !view.withheld.has(entry.id));
    });
  }

  restingText(text: string): string {
    const secrets = this.restingSecrets();
    return this.resting.text(secrets, text, () => withoutSecrets(text, secrets, null));
  }

  restingLines(text: string): string {
    const secrets = this.restingSecrets();
    return this.resting.lines(secrets, text, () => withoutSecretLines(text, secrets, null));
  }

  copierView(): ((text: string) => string) | null {
    const story = this.deps.getStory();
    if (!story || !this.draft || this.withheld) return null;
    const secrets = this.secrets(story);
    if (!secrets.length) return null;
    const names = this.draft.rosterId ? namesForRosterId(story, this.draft.rosterId) : null;
    return (text) => withoutSecretLines(text, secrets, names);
  }

  restingFilter(): (text: string) => string {
    const story = this.deps.getStory();
    const secrets = story ? this.secrets(story) : [];
    return (text) => withoutSecretLines(text, secrets, null);
  }

  blocks(): Record<MemoryTier, string> {
    const story = this.deps.getStory();
    const entries = story && this.deps.enabled() ? this.heard(this.state.entries, null) : [];
    const view = sharedTierView(entries, story ? this.secrets(story) : [], null);
    return buildMemoryInjectionBlocks(view.entries, activeSpeakerId(story, this.hosts.roster), { ...this.options(), withheld: view.withheld });
  }

  epistemicBlock(): string {
    const story = this.deps.getStory();
    return story && this.deps.capable() ? this.appliedEpistemicBlock() : "";
  }

  /** What ST's next prompt ACTUALLY holds, not a re-render for whoever speaks next (in a group the
   * Applied block belongs to the DRAFTED member — see the note in the plan-05 record). */
  appliedEpistemicBlock(): string { return this.hosts.injection.readInjectedPromptBlocks().find((block) => block.key === EPISTEMIC_INJECTION_KEY)?.value ?? ""; }

  ledgerBlock(): string { return !this.deps.getStory() || !this.deps.enabled() ? "" : renderLedgerBlock(this.ledgerView()); }
}
