import { isOocLine, type NearExit } from "@engine/index";
import type { SchedulerJob, SharedReadWindow } from "@extraction/index";

export const ARRIVAL_REASON_PREFIX = "arrival:";

export interface ArrivalArm {
  chatId: string;
  storyId: string;
  from: string;
  to: string;
  playerMessageId: number;
  keys: string[];
}

export interface ArrivalSources {
  chatId: string | null;
  storyId: string | null;
  exits: readonly NearExit[];
  row: unknown;
}

export const arrivalArm = (sources: ArrivalSources, playerMessageId: number): ArrivalArm | null => {
  if (!sources.chatId || !sources.storyId || !Number.isInteger(playerMessageId) || playerMessageId < 0 || isOocLine(sources.row)) return null;
  const exit = sources.exits.find((candidate) => candidate.party.length > 0);
  if (!exit) return null;
  return { chatId: sources.chatId, storyId: sources.storyId, from: exit.from, to: exit.to, playerMessageId, keys: [...new Set(exit.party.map((leaf) => leaf.q))] };
};

export interface ArrivalBoundary {
  chatId: string | null;
  storyId: string | null;
  activeCheckpointId: string;
  lastMessageId: number;
}

export const arrivalJob = (arm: ArrivalArm | null, at: ArrivalBoundary, readWindow: (from: number, to: number) => SharedReadWindow): SchedulerJob | null => {
  if (!arm || arm.chatId !== at.chatId || arm.storyId !== at.storyId || arm.from !== at.activeCheckpointId || at.lastMessageId <= arm.playerMessageId) return null;
  const window = readWindow(arm.playerMessageId, at.lastMessageId);
  if (!window.messages.some((message) => message.index > arm.playerMessageId && !message.isUser)) return null;
  return { priority: 0, reason: `${ARRIVAL_REASON_PREFIX}${arm.from}->${arm.to}`, window };
};

export class ArrivalReads {
  private armed: ArrivalArm | null = null;

  arm(sources: ArrivalSources, playerMessageId: number): ArrivalArm | null {
    this.armed = arrivalArm(sources, playerMessageId);
    return this.armed;
  }

  take(at: ArrivalBoundary, readWindow: (from: number, to: number) => SharedReadWindow): SchedulerJob | null {
    const arm = this.armed;
    if (!arm || at.lastMessageId <= arm.playerMessageId) return null;
    this.armed = null;
    return arrivalJob(arm, at, readWindow);
  }

  clear() {
    this.armed = null;
  }

  peek(): ArrivalArm | null {
    return this.armed;
  }
}

export const arrivalReads = new ArrivalReads();
