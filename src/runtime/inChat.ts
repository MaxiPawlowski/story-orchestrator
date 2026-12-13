import {
  checksAt, codexEntryKey, codexFactKey, isInCharacterPlayerLine, pushedThisVisit, questStatus, valueReader,
  type BoundaryLogEntry, type EngineState, type NormalizedStory, type PrimitiveValue,
} from "@engine/index";
import { codexItems, entryKnown, entryName } from "@engine/codex";
import { timeLabel } from "@engine/life/clock";
import { clockMoves } from "@engine/life/clockLog";
import type { SharedReadAudit } from "@extraction/index";
import { isRecord } from "@utils/guards";
import { IN_CHAT_COPY } from "@features/inChatCopy";
import { codexShown } from "./codexView";
import { lineFor, recapWithheld } from "./consequences";
import { defaultChatElements, presenceShown, type ChatElementSettings } from "./displayToggles";
import { gateLeafText, outgoingGateRows } from "./gateReadout";
import type { InChatAccept, InChatChips, InChatPush, InChatDiscovery, InChatDivider, InChatMeter, InChatView } from "./inChatTypes";
import { EMPTY_IN_CHAT } from "./inChatTypes";
import { withheldNames } from "./playerProjection";
import type { EffectRef } from "./recapPort";
import { effectiveInlineLevel, INLINE_WINDOW_DEFAULT, type InlineLevel } from "./settingsModel";
import { makeScreen, offerRows } from "./suggestionAnchors";
import type { TalkDecisionAudit } from "./talkStagecraftTypes";
import type { RuntimeExtras, UiRuntimeSettings } from "./types";
import { deriveTurn } from "./yourMove";
import { checkLabel, pushCost, type CheckRecord } from "./storyCheckDraws";
import { chanceContext, chanceIdsOf, type ChanceIds } from "./chance";
import { checkPushOn } from "./checkPush";
import type { LoadedStory } from "./types";
import { focusUrl } from "../image/prep/variant";

export const METER_OPEN_LIMIT = 3;
export const OFFER_CHIP_LIMIT = 4;
export const ACCEPT_CHIP_LIMIT = 2;

export interface InChatSources {
  story: NormalizedStory | null;
  state: EngineState | null;
  boundaryLog: readonly BoundaryLogEntry[];
  chat: readonly unknown[];
  castNames: Record<string, string>;
  level: InlineLevel;
  ui: Pick<UiRuntimeSettings, "authorView" | "inChat" | "inline" | "presence" | "yourMove">;
  audits: readonly SharedReadAudit[];
  recap: readonly EffectRef[];
  decisions: readonly TalkDecisionAudit[];
  resting?: (text: string) => string;
  enabled?: readonly string[];
  generating?: boolean;
  checks?: readonly CheckRecord[];
  pushOn?: boolean;
  ids?: ChanceIds | null;
}

export interface InChatSnapshotSources {
  boundaryLog: readonly BoundaryLogEntry[];
  chat: readonly unknown[];
  extras: Pick<RuntimeExtras, "ui" | "extraction" | "recap" | "talk" | "checks">;
  resting?: (text: string) => string;
  enabled?: readonly string[];
  generating?: boolean;
  loaded?: Pick<LoadedStory, "story" | "record"> | null;
  chatId?: string | null;
}

type Values = Readonly<Record<string, PrimitiveValue>>;

const push = <T>(into: Record<number, T[]>, at: number, item: T) => { (into[at] ??= []).push(item); };

const isUserRow = (row: unknown): boolean => isRecord(row) && row.is_user === true;

export function inChatDividers(story: NormalizedStory, log: readonly BoundaryLogEntry[], audits: readonly SharedReadAudit[], inWindow: (id: number) => boolean): Record<number, InChatDivider> {
  const dividers: Record<number, InChatDivider> = {};
  const clock = story.life?.clock;
  if (clock) {
    for (const move of clockMoves(story, log)) {
      if (move.messageId > 0 && inWindow(move.messageId)) dividers[move.messageId] = { time: timeLabel(clock, story.life?.calendar, move.to), scene: false };
    }
  }
  for (const audit of audits) {
    const at = audit.sceneBreak?.at;
    if (typeof at !== "number" || !Number.isInteger(at) || at <= 0 || !inWindow(at)) continue;
    dividers[at] = { time: dividers[at]?.time ?? null, scene: true };
  }
  return dividers;
}

export function inChatBecause(story: NormalizedStory, state: EngineState, refs: readonly EffectRef[], chat: readonly unknown[], inWindow: (id: number) => boolean): Record<number, string[]> {
  const withheld = recapWithheld(story, state);
  const revisions = new Map<number, string | null>();
  const because: Record<number, string[]> = {};
  for (const ref of refs) {
    if (!inWindow(ref.messageId)) continue;
    const line = lineFor(story, ref, chat, withheld, revisions);
    if (line?.because && !(because[ref.messageId] ?? []).includes(line.text)) push(because, ref.messageId, line.text);
  }
  return because;
}

export function inChatDiscovery(story: NormalizedStory, values: Values, log: readonly BoundaryLogEntry[], castNames: Record<string, string>,
  inWindow: (id: number) => boolean): Record<number, InChatDiscovery[]> {
  const discovery: Record<number, InChatDiscovery[]> = {};
  if (!codexShown(story)) return discovery;
  const items = codexItems(story).filter(({ page, entry }) => entryKnown(page, entry, values));
  for (const entry of log) {
    const messageId = entry.context.lastMessageId;
    if (!inWindow(messageId)) continue;
    const before = entry.before.blackboard.values;
    const after = entry.after.blackboard.values;
    const landed = (key: string) => before[key] === undefined && after[key] !== undefined && values[key] !== undefined;
    for (const { page, entry: item } of items) {
      const first = landed(codexEntryKey(page, item.id));
      const learned = item.facts.filter((fact) => landed(codexFactKey(page, item.id, fact.id)));
      const facts = learned.map((fact) => fact.text.trim()).filter(Boolean);
      if (!first && !facts.length) continue;
      const images = learned.filter((fact) => fact.image).map((fact) => ({ src: focusUrl(story.id ?? "story", page, item.id, fact.id), alt: fact.image ?? "" }));
      push(discovery, messageId, { key: `${page}:${item.id}:${entry.boundary}`, page, name: entryName(story, item, castNames), first, facts, ...(images.length ? { images } : {}) });
    }
  }
  return discovery;
}

export function inChatMeters(story: NormalizedStory, log: readonly BoundaryLogEntry[], inWindow: (id: number) => boolean): Record<number, InChatMeter> {
  const meters: Record<number, InChatMeter> = {};
  for (const entry of log) {
    const messageId = entry.context.lastMessageId;
    if (!inWindow(messageId)) continue;
    const rows = outgoingGateRows(story, entry.after.activeCheckpointId, entry.after.blackboard.values).map((row) => ({
      toName: row.toName, met: row.leaves.filter((leaf) => leaf.met).length, total: row.leaves.length, ready: row.met,
      open: row.leaves.filter((leaf) => !leaf.met).slice(0, METER_OPEN_LIMIT).map(gateLeafText),
    }));
    const moved = entry.fired ? story.checkpointById[entry.fired.to]?.name ?? entry.fired.to : null;
    if (rows.length || moved) meters[messageId] = { rows, moved };
  }
  return meters;
}

export const questAccepts = (story: NormalizedStory, values: Values, screenFor: (unseen: string[]) => (text: string) => boolean, withheld: string[]): InChatAccept[] => {
  const reader = valueReader(values);
  const statuses = (story.quests ?? []).map((quest) => ({ quest, status: questStatus(quest, reader) }));
  const shown = new Set(statuses.filter(({ status }) => status !== "hidden").map(({ quest }) => quest.title.trim()));
  const screen = screenFor(withheld.filter((name) => !shown.has(name)));
  return statuses.filter(({ quest, status }) => status === "offered" && screen(quest.title)).map(({ quest }) => quest).slice(0, ACCEPT_CHIP_LIMIT)
    .map((quest) => ({ key: quest.id, label: IN_CHAT_COPY.acceptLabel(quest.title.trim()), text: IN_CHAT_COPY.acceptText(quest.title.trim()) }));
};

const MISSED: readonly string[] = ["failure", "miss"];

export const pushChips = (story: NormalizedStory, state: EngineState, records: readonly CheckRecord[], chat: readonly unknown[], ids: ChanceIds | null | undefined,
  screen: (text: string) => boolean): InChatPush[] => {
  const visit = state.checkpointStartedBoundary;
  const lastPlayer = chat.reduce<number>((last, row, index) => (isInCharacterPlayerLine(row) ? index : last), -1);
  const open = checksAt(story, state.activeCheckpointId).map(({ check }) => check)
    .filter((check) => check.narrate === "public" && !pushedThisVisit(check, state.blackboard.values, visit));
  return open.flatMap((check) => {
    const latest = [...records].reverse().find((record) => record.checkId === check.id && record.visit === visit);
    if (!latest || latest.pushed || !MISSED.includes(latest.outcome) || latest.messageId < lastPlayer || state.blackboard.values[check.quality] !== false) return [];
    const label = checkLabel(story, check);
    const cost = ids ? pushCost(ids, visit, check) ?? null : check.push_cost ?? null;
    const shownCost = cost && screen(cost) ? cost : null;
    return [{ key: check.id, label: IN_CHAT_COPY.pushLabel(label, shownCost), text: IN_CHAT_COPY.pushText(label) }];
  });
};

export function inChatChips(sources: InChatSources, story: NormalizedStory, state: EngineState): InChatChips | null {
  const lastId = sources.chat.length - 1;
  if (lastId < 0 || sources.generating || isUserRow(sources.chat[lastId])) return null;
  const values = state.blackboard.values;
  const withheld = withheldNames(story, state.visitedPath, state.activeCheckpointId, values);
  const screenFor = (unseen: string[]) => makeScreen({ story, values, enabled: sources.enabled ?? [], resting: sources.resting ?? ((text) => text), unseen });
  const screen = screenFor(withheld);
  const offers = offerRows(story, state, screen).available.slice(0, OFFER_CHIP_LIMIT).map((offer) => ({ key: offer.id, text: offer.text.trim() }));
  const accepts = (sources.ui.inChat ?? defaultChatElements()).questAccept ? questAccepts(story, values, screenFor, withheld) : [];
  const pushes = sources.pushOn !== false && sources.checks?.length ? pushChips(story, state, sources.checks, sources.chat, sources.ids, screen) : [];
  const yours = sources.ui.yourMove !== false && deriveTurn({ enabled: true, generating: false, chat: sources.chat, checkpointId: state.activeCheckpointId, decisions: sources.decisions }).yours;
  const ideas = sources.ui.presence ? presenceShown(story.display, sources.ui.presence).suggestions : false;
  return yours || offers.length || accepts.length || pushes.length || ideas ? { messageId: lastId, yours, offers, accepts, ...(pushes.length ? { pushes } : {}), ideas } : null;
}

export const inChatSlice = (sources: InChatSnapshotSources, story: NormalizedStory | null, state: EngineState | null, castNames: Record<string, string>): InChatView => {
  const { extras } = sources;
  return composeInChat({
    story, state, boundaryLog: sources.boundaryLog, chat: sources.chat, castNames, level: effectiveInlineLevel(extras.ui.inline?.level ?? 1, extras.ui.authorView),
    ui: extras.ui, audits: extras.extraction.audits, recap: extras.recap?.refs ?? [], decisions: extras.talk.decisions,
    resting: sources.resting, enabled: sources.enabled, generating: sources.generating,
    checks: extras.checks?.records ?? [], pushOn: checkPushOn(), ids: chanceIdsOf(chanceContext(sources.loaded ?? null, sources.chatId ?? null, 0)),
  });
};

export function composeInChat(sources: InChatSources): InChatView {
  const { story, state } = sources;
  if (!story || !state || sources.level < 1) return EMPTY_IN_CHAT;
  const on: ChatElementSettings = sources.ui.inChat ?? defaultChatElements();
  const author = sources.ui.authorView && sources.level >= 3;
  const window = Math.max(1, sources.ui.inline?.window ?? INLINE_WINDOW_DEFAULT);
  const oldest = sources.chat.length - window;
  const inWindow = (messageId: number) => messageId >= oldest && messageId < sources.chat.length;
  return {
    player: true, author,
    dividers: on.dividers ? inChatDividers(story, sources.boundaryLog, sources.audits, inWindow) : {},
    because: on.because ? inChatBecause(story, state, sources.recap, sources.chat, inWindow) : {},
    discovery: on.discovery ? inChatDiscovery(story, state.blackboard.values, sources.boundaryLog, sources.castNames, inWindow) : {},
    meter: on.gateMeter && author ? inChatMeters(story, sources.boundaryLog, inWindow) : {},
    chips: on.chips ? inChatChips(sources, story, state) : null,
  };
}
