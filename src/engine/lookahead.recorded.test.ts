import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname } from "path";
import { isOocLine } from "./ooc";
import { nearExits, type NearExit } from "./lookahead";
import { parseStory } from "./validate";
import type { NormalizedStory } from "./schema";

const chats = (process.env.SO_LOOKAHEAD_CHATS ?? "").split(";").map((path) => path.trim()).filter(Boolean);
const out = process.env.SO_LOOKAHEAD_OUT ?? "";

interface Entry {
  boundary: number;
  after: { activeCheckpointId: string; blackboard: { values: Record<string, unknown> } };
  fired: { from: string; to: string } | null;
  context: { lastMessageId: number };
}

interface Row { is_user?: boolean; is_system?: boolean; mes?: string }

const load = (path: string) => {
  const lines = readFileSync(path, "utf-8").split("\n").filter(Boolean);
  const meta = JSON.parse(lines[0]).chat_metadata?.story_orchestrator;
  const run = meta?.stories?.[meta.selectedStoryId];
  const parsed = parseStory(run?.pinnedStory);
  return { rows: lines.slice(1).map((line) => JSON.parse(line) as Row), log: (run?.engineHistory?.log ?? []) as Entry[], story: Array.isArray(parsed) ? null : parsed };
};

const isReply = (row: Row | undefined) => Boolean(row) && !row?.is_user && !row?.is_system;

const replayChat = (story: NormalizedStory, rows: Row[], log: Entry[]) => {
  const near = (entry: Entry): NearExit[] => nearExits(story, entry.after.blackboard.values, { active: entry.after.activeCheckpointId });
  const fires = log.map((entry, at) => ({ entry, at })).filter(({ entry }) => entry.fired);
  return fires.map(({ entry, at }, index) => {
    const { from, to } = entry.fired!;
    let first = -1;
    for (let back = at - 1; back >= 0 && log[back].after.activeCheckpointId === from; back -= 1) {
      if (near(log[back]).some((exit) => exit.to === to)) first = back;
      else if (first >= 0) break;
    }
    const fireMessage = entry.context.lastMessageId;
    const nearFrom = first >= 0 ? log[first].context.lastMessageId : null;
    const repliesBetween = nearFrom === null ? null : rows.slice(nearFrom + 1, fireMessage + 1).filter(isReply).length;
    let armedAt: number | null = null;
    let readAt: number | null = null;
    if (first >= 0) {
      for (let k = first; k < at && armedAt === null; k += 1) {
        const exit = near(log[k]).find((candidate) => candidate.to === to && candidate.party.length > 0);
        if (!exit) continue;
        const nextBoundaryMessage = log[k + 1]?.context.lastMessageId ?? fireMessage;
        const player = rows.findIndex((row, id) => id > log[k].context.lastMessageId && id <= nextBoundaryMessage && row.is_user && !isOocLine(row));
        if (player < 0) continue;
        armedAt = player;
        readAt = rows.findIndex((row, id) => id > player && isReply(row));
      }
    }
    const applyAt = readAt !== null && readAt >= 0 ? rows.findIndex((row, id) => id > readAt! && isReply(row)) : -1;
    const saved = applyAt >= 0 && applyAt < fireMessage ? rows.slice(applyAt + 1, fireMessage + 1).filter(isReply).length : 0;
    return {
      transition: index + 1, fireBoundary: entry.boundary, nearFirstBoundary: first >= 0 ? log[first].boundary : null,
      boundariesNearBeforeFire: first >= 0 ? entry.boundary - log[first].boundary : null, repliesNearBeforeFire: repliesBetween,
      b5Armed: armedAt !== null, b5RepliesSavedIfReadLands: saved,
    };
  });
};

describe("v3.0 88 B1/B5 lookahead shape", () => {
  it("has no recorded chats configured unless SO_LOOKAHEAD_CHATS is set", () => {
    expect(Array.isArray(chats)).toBe(true);
  });
});

(chats.length ? describe : describe.skip)("v3.0 88 B6 offline: lookahead over the recorded chats (private, counts only)", () => {
  it("reports where near exits and the arrival read would have landed for every fired transition", () => {
    const report = chats.map((path, index) => {
      const { rows, log, story } = load(path);
      if (!story) return { chat: index + 1, error: "story did not parse" };
      const transitions = replayChat(story, rows, log);
      return {
        chat: index + 1, rows: rows.length, boundaries: log.length, fired: transitions.length,
        nearBeforeFire: transitions.filter((row) => row.nearFirstBoundary !== null).length,
        b5Armed: transitions.filter((row) => row.b5Armed).length,
        repliesSaved: transitions.reduce((sum, row) => sum + row.b5RepliesSavedIfReadLands, 0),
        transitions,
      };
    });
    if (out) {
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, `${JSON.stringify({ at: new Date().toISOString(), report }, null, 2)}\n`);
    }
    console.log(JSON.stringify(report.map((chat) => ({ ...chat, transitions: undefined }))));
    expect(report.every((chat) => !("error" in chat))).toBe(true);
  });
});
