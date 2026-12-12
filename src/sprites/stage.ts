import { subscribeToHostEvents, capabilityState, type CapabilityState } from "@services/STAPI";
import {
  spriteBuiltInExpressionsActive, spriteCast, spriteDraftedName, spriteHideBuiltInExpressions, spriteHint, spriteList, spriteMembershipKey, spriteMessage, spriteChatLength,
  spriteNarrowViewport, spriteReducedMotion, spriteStreamingReply, spriteVnMode, spriteWatchViewport, spriteWriteExpressions, type SpriteChatMessage,
} from "@services/stHost/sprites";
import type { RuntimeManager } from "@runtime/runtimeManager";
import { beginRun } from "@runtime/runToken";
import { actorHead, castHeadStatus } from "./liveHeadStage";
import { subscribeSpriteFiles, subscribeVisualSources } from "./visualChanges";
import { PLAYER_COPY } from "@runtime/narrative";
import { log } from "@utils/log";
import { classifyExpressions, NARRATION, type ExpressionRead } from "./classify";
import { cardSet, keywordSet, placeSet, resolveSprite, unionLabels } from "./profile";
import { StagePoses } from "./poses/stageBodies";
import { cardValues } from "@engine/cardFields";
import { segmentText, visibleReply, type Segment } from "./segment";
import type { SpriteActivation, SpriteSettings } from "./settings";
import { spriteActivation, spritesActive, storyDirectsStage } from "./activation";
import { setGlobalSettings } from "@runtime/settingsStore";
import { isRecord } from "@utils/guards";
import { directionKeys, rosterStamp, isSpotlit, memberDirection, readStageDirection, standsOnStage, type StageDirection } from "./direction";
import { StreamActivity } from "./animation";
import { osReducedMotion, stageMotion } from "./motion/budget";
import { MotionFeed } from "./motion/feed";
import { stageSignals, watchReducedMotion } from "./motion/signals";
import { publishSpriteLookIssues } from "@runtime/spriteLookHealth";
import { publishSpriteStageHealth, type SpriteStageIssue } from "@runtime/spriteStageHealth";
import { changedLookIssues } from "./lookHealth";
import { applyLookResult } from "./lookApply";
import { storedReadRecord, storedReads, type StoredRead } from "./storedReads";
import { passageRead, passageTarget } from "./passageClick";
import { castInventory, loadCast, SourceVerifyCache, SpriteListCache, syncMuted, type Actor } from "./castLoad";
import { packedSet, packIdentityDeps } from "./packs/stagePacks";
import { withDefaultBuilders } from "./defaultRecipe";
import { stagePackIssues } from "./stageHealth"; import { cue, recentSpeakers } from "./presence";
import { ExpressionCallRing, expressionDeps, type ExpressionCallTrace } from "./expressionCalls";
export { storedReads, type StoredRead } from "./storedReads";

export type { StageActor, StagePlacement, StageView } from "./stageTypes";
import type { StageView, Stream } from "./stageTypes";

const PASSAGE_KEY = 48;
const keyOf = (text: string) => text.slice(0, PASSAGE_KEY);
const readsOf = (message: SpriteChatMessage): StoredRead[] => storedReads(message.expressions, message);

export class SpriteStage {
  readonly activity = new StreamActivity();
  readonly expressionCalls = new ExpressionCallRing();
  readonly motionFeed = new MotionFeed();
  private actors: Actor[] = [];
  private speaking: string | null = null; private standing: string | null = null; private faced = new Set<string>();
  private talker: string | null = null;
  private stream: Stream | null = null;
  private listeners = new Set<() => void>();
  private loading = 0;
  private playback: ReturnType<typeof setTimeout>[] = [];
  private snapshot: StageView;
  private capability: CapabilityState | "checking" = "checking";
  private hinted = new Set<string>();
  private looks: import("./builder/onDemand").OnDemandLooks | null = null;
  private bodies: StagePoses | null = null;
  private lookModule: Promise<void> | null = null;
  private membership: string | null = null; private rosterKey = ""; private idle = false;
  private packIssues: SpriteStageIssue[] = [];
  private readonly lists = new SpriteListCache(spriteList);
  private readonly sourceChecks = new SourceVerifyCache(async (source) => (await import("./visualHost")).verifyVisualSource(source, new AbortController().signal));

  constructor(private readonly manager: RuntimeManager) {
    this.snapshot = this.compose();
  }
  private settings(): SpriteSettings {
    return withDefaultBuilders(this.manager.getEffectiveSettings().sprites);
  }
  view = (): StageView => this.snapshot;
  beginHeadRun = () => beginRun(this.manager.getOwnership());
  headStatus() {
    const settings = this.settings();
    return castHeadStatus(this.actors, spriteCast().members, this.manager.getStory()?.roster ?? [], settings.liveHeadRigs, settings.visualSources);
  }
  updateSettings(patch: Partial<SpriteSettings>): void {
    setGlobalSettings({ sprites: patch });
    this.notify();
    this.manager.notify();
  }
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private directs: { story: unknown; value: boolean } = { story: null, value: false };
  activation(): SpriteActivation {
    const story = this.manager.getStory();
    if (story !== this.directs.story) this.directs = { story, value: storyDirectsStage(story) };
    return spriteActivation(this.settings(), this.directs.value);
  }

  private ready(): boolean {
    return spritesActive(this.activation()) && this.settings().stage !== "off";
  }

  private compose(): StageView {
    const settings = this.settings();
    const activation = this.activation();
    const narrow = spriteNarrowViewport();
    const vn = spriteVnMode() && !narrow;
    const ready = this.ready();
    const direction = this.direction();
    const recent = recentSpeakers(spriteChatLength(), spriteMessage, readsOf, NARRATION, this.actors, this.faced);
    const actors = this.actors
      .filter((actor) => standsOnStage({ keys: actor.keys, muted: actor.muted, ...cue(actor.name, this.speaking, this.standing, recent) }, direction))
      .map((actor) => ({ name: actor.name, avatar: actor.avatar, label: actor.label, path: actor.path, set: actor.set,
        pose: actor.pose, framing: memberDirection(direction, actor.keys).framing,
        frames: actor.frames.get(actor.set)?.get(actor.label), spotlight: isSpotlit(direction, actor.keys),
        ...actorHead(actor, this.manager.getStory()?.roster ?? [], settings) }));
    return {
      visible: ready && (narrow || settings.stage === "always" || vn) && actors.length > 0,
      placement: vn ? "vn" : "strip",
      waitsForVn: ready && !narrow && settings.stage === "vn" && !vn && actors.length > 0,
      actors,
      speaking: this.speaking,
      talker: this.talker,
      framing: direction?.framing ?? "full",
      settings,
      activation,
      capability: this.capability,
      reducedMotion: spriteReducedMotion() || this.manager.getStory()?.display?.motion === false,
      motion: stageMotion({ effects: settings.effects, hostReduced: spriteReducedMotion(), osReduced: osReducedMotion(), storyMotion: this.manager.getStory()?.display?.motion !== false }),
      active: ready,
      headSession: this.headSession(),
    };
  }

  boundary = (): number => this.manager.getCachedSnapshot().boundary;
  private headSession(): string {
    const { chatId, storyId, storyHash, sessionEpoch } = this.manager.getOwnership().mint();
    return JSON.stringify([chatId, storyId, storyHash, sessionEpoch]);
  }

  notify = () => {
    this.snapshot = this.compose();
    spriteHideBuiltInExpressions(this.snapshot.visible);
    this.publishHealth();
    this.hintVn();
    for (const listener of this.listeners) listener();
  };

  private publishHealth(): void {
    const chatId = spriteCast().chatId;
    const issues = changedLookIssues(this.manager.getStory(), this.manager.getCachedSnapshot().blackboard, this.settings(), spritesActive(this.activation()), this.actors);
    const looks = publishSpriteLookIssues(chatId, issues);
    const stage = publishSpriteStageHealth(chatId, {
      builtInExpressions: this.ready() && this.actors.length > 0 && spriteBuiltInExpressionsActive(),
      packIssues: this.packIssues,
      inventory: castInventory(this.actors),
    });
    if (looks || stage) this.manager.touch?.();
  }

  private hintVn(): void {
    if (!this.snapshot.waitsForVn || this.snapshot.capability !== "present") return;
    const chatId = spriteCast().chatId;
    if (!chatId || this.hinted.has(chatId)) return;
    this.hinted.add(chatId);
    spriteHint(PLAYER_COPY.spriteNeedsVn);
  }

  start(): () => void {
    const off = subscribeToHostEvents([
      { eventName: "CHAT_CHANGED", handler: () => void this.reload() },
      { eventName: "GROUP_UPDATED", handler: () => this.groupUpdated() },
      { eventName: "CHARACTER_EDITED", handler: () => this.filesChanged() },
      { eventName: "GROUP_MEMBER_DRAFTED", handler: (id: unknown) => this.begin(typeof id === "number" || Array.isArray(id) ? spriteDraftedName(id as number | [number]) : null) },
      { eventName: "STREAM_TOKEN_RECEIVED", handler: () => this.streamToken() },
      { eventName: "GENERATION_STOPPED", handler: () => this.activity.stop() },
      { eventName: "GENERATION_ENDED", handler: () => this.activity.stop() },
      { eventName: "GROUP_WRAPPER_FINISHED", handler: () => { if (this.stream && !this.stream.final) this.endStream(this.stream); } },
      { eventName: "CHARACTER_MESSAGE_RENDERED", handler: (id: unknown, type: unknown) => { if (typeof id === "number") void this.rendered(id, typeof type === "string" ? type : undefined); } },
      { eventName: "MESSAGE_SWIPED", handler: () => this.replay() },
      { eventName: "MESSAGE_EDITED", handler: () => this.replay() },
      { eventName: "MESSAGE_DELETED", handler: () => this.replay() },
      { eventName: "SETTINGS_UPDATED", handler: this.notify },
    ]);
    const observer = typeof MutationObserver === "undefined" ? null : new MutationObserver(this.notify);
    observer?.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    const offViewport = spriteWatchViewport(this.notify);
    const offMotion = watchReducedMotion(this.notify);
    const offStory = this.manager.subscribe(() => this.placeChanged());
    const offSources = subscribeVisualSources(() => this.filesChanged());
    const offFiles = subscribeSpriteFiles(() => this.filesChanged());
    const click = (event: MouseEvent) => this.clicked(event);
    document.addEventListener("click", click);
    void this.reload();
    return () => {
      off();
      offStory();
      offSources();
      offFiles();
      offViewport();
      offMotion();
      observer?.disconnect();
      document.removeEventListener("click", click);
      this.stopPlayback();
      this.activity.stop();
      this.looks?.close(); this.bodies?.close();
      spriteHideBuiltInExpressions(false);
    };
  }

  private filesChanged(): void {
    this.lists.clear();
    this.sourceChecks.clear();
    void this.reload();
  }

  private groupUpdated(): void {
    if (spriteMembershipKey() !== this.membership) {
      void this.reload();
      return;
    }
    if (this.castChanged()) this.notify();
  }
  async reload(): Promise<void> {
    this.activity.stop();
    this.bodies?.close(); this.bodies = null;
    this.looks?.close(); this.looks = null; this.lookModule = null;
    const ticket = ++this.loading; this.rosterKey = rosterStamp(this.manager.getStory()?.roster);
    this.capability = await capabilityState("sprites");
    if (ticket !== this.loading) return;
    const cast = spriteCast(); this.idle = !spritesActive(this.activation());
    if (this.capability === "absent" || this.idle) {
      this.actors = [];
      this.packIssues = [];
      this.stream = null;
      this.membership = spriteMembershipKey(cast);
      this.notify();
      return;
    }
    const loaded = await loadCast(cast.members, {
      list: (folder) => this.lists.get(cast.chatId, folder), keysFor: (name) => this.keysFor(name), builders: this.settings().builders,
      sources: this.settings().visualSources,
      verifySource: this.sourceChecks.verify,
      ...packIdentityDeps(this.manager.getStory()),
...(Object.keys(this.settings().builders).length ? { bodies: async (folder: string) => (await import("@services/stHost/media")).generatedSpriteSets(folder),
        storyId: this.manager.getCachedSnapshot().storyId ?? undefined } : {}),
    });
    if (ticket !== this.loading) return;
    this.actors = loaded.actors;
    this.packIssues = stagePackIssues(this.manager.getStory(), loaded.gaps, loaded.actors);
    this.membership = spriteMembershipKey(cast);
    this.placeKey = "";
    this.chooseSets();
    this.stream = null;
    this.talker = null;
    this.replay();
  }

  private placeKey = "";
  private lookKey = "";

  private lookStamp(): string {
    const story = this.manager.getStory(), values = this.manager.getCachedSnapshot().blackboard;
    return story?.cardFieldByQuality ? JSON.stringify(Object.entries(story.cardFieldByQuality).filter(([, field]) => field.visual).map(([key]) => [key, values[key]])) : "";
  }

  private keysFor(name: string): string[] {
    const roster = this.manager.getStory()?.roster ?? [];
    const ids = roster.filter((member) => (member.name ?? member.id).toLowerCase() === name.toLowerCase()).map((member) => member.id);
    return directionKeys(name, ids);
  }

  private direction(): StageDirection | null {
    const story = this.manager.getStory();
    const id = this.manager.getCachedSnapshot().activeCheckpointId;
    const effects = id ? story?.checkpointById[id]?.effects : undefined;
    return isRecord(effects) ? readStageDirection(effects.stage) : null;
  }

  private directedFace(actor: Actor, direction = this.direction()): string {
    return memberDirection(direction, actor.keys).face ?? actor.profile.default;
  }

  private place(): { location: string | null; checkpoint: string | null } {
    const snapshot = this.manager.getCachedSnapshot();
    const location = snapshot.blackboard?.location;
    return { location: typeof location === "string" ? location : null, checkpoint: snapshot.activeCheckpointId };
  }

  private castChanged(): boolean { return syncMuted(this.actors, spriteCast().members); }

  private placeChanged(): void {
    this.motionFeed.update(stageSignals(this.manager.getCachedSnapshot(), this.manager.getStory(), this.headSession()));
    if (this.rosterKey !== (this.rosterKey = rosterStamp(this.manager.getStory()?.roster))) return void this.reload();
    this.looks?.revalidate(); this.bodies?.revalidate();
    if (this.activation() !== this.snapshot.activation) void (this.idle ? this.reload() : this.notify());
    if (!this.actors.length) return;
    if (this.castChanged()) this.notify();
    const place = this.place();
    if (`${place.location}|${place.checkpoint}` === this.placeKey && this.lookStamp() === this.lookKey) return;
    if (this.chooseSets()) this.notify();
  }

  private chooseSets(text?: string): boolean {
    const place = this.place();
    const story = this.manager.getStory();
    const values = this.manager.getCachedSnapshot().blackboard;
    const key = `${place.location}|${place.checkpoint}`;
    const moved = key !== this.placeKey;
    this.placeKey = key;
    this.lookKey = this.lookStamp();
    const direction = this.direction();
    let changed = false;
    for (const actor of this.actors) {
      if (moved) actor.keyword = null;
      if (text) actor.keyword = keywordSet(actor.rules, text) ?? actor.keyword;
      const directed = memberDirection(direction, actor.keys);
      const member = story?.roster.find((member) => (member.name ?? member.id).toLowerCase() === actor.name.toLowerCase());
      const fields = member && story ? cardValues(story, values, member.id, true) : {};
      const stamp = JSON.stringify(fields);
      if (actor.lookStamp !== stamp) { actor.lookError = undefined; actor.lookStamp = stamp; }
      const look = cardSet(actor.rules, fields);
      if (moved && directed.face) actor.desiredLabel = directed.face;
      if (this.chooseBody(actor)) { changed = true; continue; }
      this.requestLook(actor);
      const cached = actor.generatedLook === JSON.stringify(fields) && actor.set.startsWith("look_") ? actor.set : null;
      const pending = Object.keys(fields).length && !look && this.settings().onDemand ? actor.set : null;
      const wanted = [directed.set, look, packedSet(actor, fields), cached, pending, actor.keyword, placeSet(actor.rules, place)].find((id) => id && actor.packs.has(id)) ?? "default";
      const face = moved && directed.face ? directed.face : actor.label;
      if (wanted === actor.set && face === actor.label) continue;
      actor.set = wanted;
      this.setFace(actor.name, face);
      changed = true;
    }
    if (moved) {
      const lit = this.actors.find((actor) => isSpotlit(direction, actor.keys));
      if (lit) this.speaking = lit.name;
      changed = true;
    }
    return changed;
  }

  private actor(name: string | null): Actor | undefined {
    return name ? this.actors.find((actor) => actor.name === name) : undefined;
  }

  private setFace(name: string, label: string): void {
    const actor = this.actor(name);
    if (!actor) return;
    actor.desiredLabel = label;
    const resolved = resolveSprite(actor.profile, label, actor.packs.get(actor.set) ?? actor.packs.get("default") ?? new Map<string, string>());
    if (!resolved) return;
    actor.label = resolved.label;
    actor.path = resolved.path;
    this.requestLook(actor);
  }

  private requestLook(actor: Actor): void {
    const story = this.manager.getStory();
    if (!story || !this.settings().onDemand) return;
    if (this.settings().poses && this.chooseBody(actor)) return;
    const member = story.roster.find((member) => (member.name ?? member.id).toLowerCase() === actor.name.toLowerCase());
    if (!member) return;
    const fields = cardValues(story, this.manager.getCachedSnapshot().blackboard, member.id, true);
    if (!Object.keys(fields).length || cardSet(actor.rules, fields) || packedSet(actor, fields)) return;
    if (!this.looks) {
      const ticket = this.loading;
      if (!this.lookModule) this.lookModule = import("./builder/onDemand").then(({ OnDemandLooks }) => {
        if (ticket !== this.loading) return;
        this.looks = new OnDemandLooks(this.manager);
        for (const current of this.actors) this.requestLook(current);
      });
      return;
    }
    const stamp = JSON.stringify(fields), label = actor.desiredLabel, storyId = this.manager.getCachedSnapshot().storyId;
    if (actor.generatedLook === stamp && actor.set.startsWith("look_") && actor.packs.get(actor.set)?.has(label)) return;
    this.looks.request({ folder: actor.profile.folder, member: member.id, label, fields,
      accepts: () => this.actors.includes(actor) && this.settings().onDemand && this.manager.getCachedSnapshot().storyId === storyId
        && JSON.stringify(cardValues(story, this.manager.getCachedSnapshot().blackboard, member.id, true)) === stamp,
      apply: (set, files, frames) => { if (applyLookResult(actor, { set, label, stamp, files, frames })) this.notify(); },
      failed: (reason) => { actor.lookError = reason; this.notify(); },
    });
  }

  private poseController(): StagePoses {
    return this.bodies ??= new StagePoses({ manager: this.manager, actors: () => this.actors, settings: this.settings,
      direction: () => this.direction(), notify: this.notify });
  }
  private chooseBody(actor: Actor): boolean { return this.poseController().choose(actor); }

  private apply(read: ExpressionRead | StoredRead | { who: string; face: string }, speaker: string): void {
    const who = read.who === NARRATION ? speaker : read.who; this.faced.add(who);
    const actor = this.actor(who);
    if (actor && "poseScope" in read && read.poseScope) {
      actor.poseReads = [...(actor.poseReads ?? []), read];
      this.chooseBody(actor);
    }
    if (this.actor(who)) this.setFace(who, read.face);
    this.spotlight(speaker);
    this.notify();
  }

  private spotlight(speaker: string | null): void {
    this.speaking = speaker && this.actor(speaker) ? speaker : null;
    this.standing = this.speaking ?? this.standing;
  }

  replay(): void {
    this.activity.stop();
    this.stopPlayback();
    if (!this.stream || this.stream.final) this.talker = null;
    const direction = this.direction();
    for (const actor of this.actors) actor.poseReads = []; this.faced.clear();
    for (let id = 0; id < spriteChatLength(); id += 1) {
      const message = spriteMessage(id);
      if (!message || message.isUser || message.isSystem) continue;
      for (const read of readsOf(message)) {
        const actor = this.actor(read.who === NARRATION ? message.name : read.who);
        if (actor) actor.poseReads?.push(read);
      }
    }
    this.chooseSets();
    for (const actor of this.actors) this.setFace(actor.name, this.directedFace(actor, direction));
    const seen = new Set<string>(); this.standing = null;
    for (let id = spriteChatLength() - 1; id >= 0 && seen.size < this.actors.length; id -= 1) {
      const message = spriteMessage(id);
      if (!message || message.isUser || message.isSystem) continue;
      for (const read of [...readsOf(message)].reverse()) {
        const who = read.who === NARRATION ? message.name : read.who;
        if (seen.has(who) || !this.actor(who)) continue;
        seen.add(who);
        this.setFace(who, read.face);
      }
      this.standing ??= this.actor(message.name) ? message.name : null;
      if (this.actor(message.name)) seen.add(message.name);
    }
    this.spotlight(this.stream && !this.stream.final ? this.stream.speaker : null);
    this.notify();
  }

  private begin(speaker: string | null): void {
    if (!speaker) return;
    this.castChanged();
    this.stopPlayback();
    this.stream = { chatId: spriteCast().chatId, speaker, segments: [], reads: new Map(), classifying: Promise.resolve(), streamed: false, final: false };
    this.spotlight(speaker);
    this.talker = this.speaking;
    this.notify();
  }

  private streamToken(): void {
    const stream = this.stream;
    const reply = stream ? spriteStreamingReply() : null;
    if (!stream || !reply || reply.name !== stream.speaker) return;
    const text = visibleReply(reply.text);
    if (text && text !== stream.visibleText) { stream.visibleText = text; this.activity.pulse(stream.speaker, text); }
    this.feed(stream, text, false);
  }

  private feed(stream: Stream, text: string, final: boolean): void {
    if (!text || !spritesActive(this.activation()) || !this.actors.length) return;
    if (!final) stream.streamed = true;
    const segments = segmentText(text, this.settings().segmentChars, final);
    const fresh = segments.filter((segment) => !stream.reads.has(keyOf(segment.text)) && !stream.segments.some((known) => keyOf(known.text) === keyOf(segment.text)));
    if (!fresh.length) return;
    stream.segments.push(...fresh);
    stream.classifying = stream.classifying.then(() => this.classify(stream, fresh));
  }

  private async classify(stream: Stream, segments: Segment[]): Promise<void> {
    if (this.stream !== stream && !stream.final) return;
    const profiles = this.actors.map((actor) => actor.profile);
    const labels = unionLabels(profiles);
    const localMap = Object.assign({}, ...profiles.map((profile) => profile.localMap)) as Record<string, string>;
    const base = stream.segments.length - segments.length;
    const trace: ExpressionCallTrace = { steps: [], thinking: null };
    const started = Date.now();
    const run = beginRun(this.manager.getOwnership());
    const reads = await classifyExpressions({
      speaker: stream.speaker,
      cast: this.actors.map((actor) => actor.name),
      labels,
      localMap,
      fallbackLabel: this.actor(stream.speaker)?.profile.default ?? profiles[0]?.default ?? "neutral",
      segments: segments.map((segment, offset) => ({ index: base + offset + 1, text: segment.text })),
    }, expressionDeps(this.manager, trace));
    if (this.settings().poses) for (let at = 0; at < reads.length; at += 1) {
      if (!run.stillOwns() || spriteCast().chatId !== stream.chatId) { run.release(); return; }
      await this.poseController().pick(reads[at], segments[at].text, stream.speaker, trace, run);
    }
    if (!run.stillOwns()) { run.release(); return; }
    run.release();
    this.expressionCalls.record({
      at: started, chatId: stream.chatId, segments: segments.length, source: reads[0]?.source ?? "speaker", latencyMs: Date.now() - started, steps: trace.steps, thinking: trace.thinking,
    });
    if (spriteCast().chatId !== stream.chatId) return;
    reads.forEach((read, offset) => {
      stream.reads.set(keyOf(segments[offset].text), read);
      if (!stream.streamed || this.stream !== stream) return;
      this.chooseSets(segments[offset].text);
      this.apply(read, stream.speaker);
    });
  }

  private async rendered(id: number, type?: string): Promise<void> {
    if (type === "first_message" || type === "extension") return;
    const message = spriteMessage(id);
    if (!message || message.isUser || message.isSystem || !this.actors.length) return;
    const live = this.stream && this.stream.speaker === message.name && !this.stream.final ? this.stream : null;
    this.activity.stop();
    if (readsOf(message).length && !live) {
      this.replay();
      return;
    }
    const text = visibleReply(message.text);
    if (!text) {
      if (live) this.endStream(live);
      return;
    }
    const run = beginRun(this.manager.getOwnership(), { from: id, to: id });
    if (!live) this.begin(message.name);
    const stream = live ?? this.stream;
    if (!stream) return;
    stream.final = true;
    this.feed(stream, text, true);
    await stream.classifying;
    const finals = segmentText(text, this.settings().segmentChars, true);
    const reads: StoredRead[] = finals.flatMap((segment, index) => {
      const read = stream.reads.get(keyOf(segment.text));
      return read ? [{ i: index + 1, who: read.who, face: read.face, src: read.source, at: keyOf(segment.text),
        ...(read.pose ? { pose: read.pose } : {}), ...(read.poseKeyword ? { poseKeyword: read.poseKeyword } : {}),
        ...(read.poseScope ? { poseScope: read.poseScope, poseSource: read.poseSource } : {}) }] : [];
    });
    if (this.stream === stream) {
      if (!stream.streamed) {
        this.chooseSets(text);
        this.play(reads, finals, stream.speaker);
      } else if (reads.length) this.apply(reads[reads.length - 1], stream.speaker);
      this.endStream(stream);
    }
    if (!reads.length || !stream.chatId) return;
    if (!run.stillOwns()) {
      log.warn("Sprite expressions not stored", run.lapsedDetail());
      return;
    }
    const owner = { text: message.text, swipeId: message.swipeId };
    const saved = await spriteWriteExpressions(stream.chatId, id, storedReadRecord(reads, owner), owner);
    if (!saved.ok) log.warn("Sprite expressions not stored", saved.reason);
  }

  private endStream(stream: Stream): void {
    if (this.stream !== stream) return;
    this.stream = null;
    if (this.talker === stream.speaker) this.talker = null;
    if (!this.playback.length && this.speaking === stream.speaker) this.speaking = null;
    this.notify();
  }

  private play(reads: StoredRead[], segments: Segment[], speaker: string): void {
    this.stopPlayback();
    let at = 0;
    reads.forEach((read, index) => {
      this.playback.push(setTimeout(() => this.apply(read, speaker), at));
      at += Math.min(6000, Math.max(1200, (segments[index]?.text.length ?? 0) * 30));
    });
    if (this.playback.length) this.playback.push(setTimeout(() => {
      this.playback = [];
      if (this.speaking === speaker) { this.speaking = null; this.notify(); }
    }, at));
  }

  private stopPlayback(): void {
    for (const timer of this.playback) clearTimeout(timer);
    this.playback = [];
  }

  private clicked(event: MouseEvent): void {
    const target = passageTarget(event);
    const row = target?.closest(".mes");
    const message = target && row && this.actors.length ? spriteMessage(Number(row.getAttribute("mesid"))) : null;
    const hit = target && message ? passageRead(target, readsOf(message)) : undefined;
    if (hit && message) this.play([hit], [{ start: 0, end: hit.at.length, text: hit.at }], message.name);
  }
}
