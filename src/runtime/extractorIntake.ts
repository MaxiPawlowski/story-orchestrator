import type { NormalizedStory, StoryEngine, TensionLevel } from "@engine/index";
import { applyCommitEvidence } from "@extraction/commitGuard";
import type { ParsedDelta } from "@extraction/index";
import { applyRatingGrounding } from "@extraction/ratingGuard";
import { beatAsks, judgeSameEvents } from "./beatJudge";
import { freshBeats, type HeldReading } from "./heldJournal";
import type { ChatHost } from "./hostPorts";
import type { JudgeRuntime } from "./judge";
import { beginRun, type RunOwnership } from "./runToken";
import { trialsKit } from "./trialsPort";

export interface ExtractorIntakeDeps {
  story: () => NormalizedStory | null;
  engine: () => StoryEngine;
  chat: () => Pick<ChatHost, "chatWindow">;
  held: (summary: string, held: HeldReading[]) => void;
  tension: (accepted: ParsedDelta[], windowTo: number) => { accepted: ParsedDelta[]; levels: TensionLevel[] };
  judge: () => JudgeRuntime | null;
  ownership: () => RunOwnership;
  removals?: () => boolean;
}

type ReadWindow = { from: number; to: number };

export function extractorIntake(deps: ExtractorIntakeDeps) {
  const enqueueFresh = (story: NormalizedStory | null, readings: ParsedDelta[], window: ReadWindow, origin: string, players: ReadonlySet<number>) => {
    const engine = deps.engine();
    const fresh = freshBeats(story, engine, readings);
    deps.held(`${fresh.held.length} feeling reading(s) held: same beat or same event as the last step`, fresh.held);
    if (!fresh.accepted.length) return;
    const { accepted, levels: tensionLevels } = deps.tension(fresh.accepted, window.to);
    if (!accepted.length) return;
    const versions = engine.serialize().blackboard.versions;
    const deltas = accepted.map((entry) => (typeof entry.messageId === "number"
      ? { ...entry.delta, evidenceAt: entry.messageId, ...(players.has(entry.messageId) ? { evidenceFromPlayer: true } : {}) } : entry.delta));
    engine.enqueue({ source: "extractor", origin, blackboardVersionSum: Object.values(versions).reduce((sum, version) => sum + version, 0), turnRange: window, deltas,
      ...(tensionLevels.length ? { tensionLevels } : {}) });
  };
  return (acceptedDeltas: ParsedDelta[], window: ReadWindow, origin: string) => {
    if (!acceptedDeltas.length) return;
    const story = deps.story();
    const engine = deps.engine();
    const windowMessages = () => deps.chat().chatWindow(window.from, window.to).messages;
    const players = new Set(windowMessages().filter((message) => message.isUser).map((message) => message.messageId));
    const committed = story ? applyCommitEvidence(story, acceptedDeltas, windowMessages, engine.serialize().blackboard.values) : { accepted: acceptedDeltas, held: [] };
    deps.held(`${committed.held.length} commitment reading(s) held: no line the player wrote in the window shows the commitment`, committed.held);
    const guarded = story ? applyRatingGrounding(story.qualityByKey, engine.serialize().blackboard.values, committed.accepted,
      (messageId) => windowMessages().find((message) => message.messageId === messageId)?.text ?? null) : committed;
    deps.held(`${guarded.held.length} rating reading(s) held: the evidence did not ground the level`, guarded.held);
    const removal = story && deps.removals?.() ? trialsKit()?.heldRemovals(story, engine.serialize().blackboard.values, guarded.accepted) : null;
    if (removal) deps.held(`${removal.held.length} removal reading(s) held: a step down, a mood change or a failed quest needs a quote of two words or more`, removal.held);
    const kept = removal?.accepted ?? guarded.accepted;
    const judge = deps.judge();
    const asks = judge?.active("beatSame") ? beatAsks(story, engine, kept) : [];
    if (!story || !judge || !asks.length) return enqueueFresh(story, kept, window, origin, players);
    const run = beginRun(deps.ownership(), window);
    const text = (messageId: number) => deps.chat().chatWindow(messageId, messageId).messages[0]?.text ?? null;
    void judgeSameEvents(judge, story, text, asks, kept).then((judged) => {
      if (run.stillOwns()) enqueueFresh(story, judged, window, origin, players);
    });
  };
}
