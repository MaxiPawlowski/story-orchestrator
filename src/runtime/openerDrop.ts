import type { Checkpoint } from "@engine/index";
import { isRecord } from "@utils/guards";
import { openerMembers } from "./openerDeferral";

export const openerSpokenSince = (chat: readonly unknown[], at: number, members: readonly string[], isMember: (name: string, member: string) => boolean): string | null => {
  const spoken = chat.slice(at + 1).filter(isRecord).filter((row) => row.is_user !== true && row.is_system !== true && typeof row.name === "string");
  return members.find((member) => spoken.some((row) => isMember(String(row.name), member))) ?? null;
};

export const droppedOpenerLine = (checkpoint: Checkpoint, chat: readonly unknown[], at: number, isMember: (name: string, member: string) => boolean): [string, string] | null => {
  const spoke = openerSpokenSince(chat, at, openerMembers(checkpoint), isMember);
  return spoke ? [`the opening of ${checkpoint.name || checkpoint.id} was dropped`, `${spoke} already spoke in this scene while it waited`] : null;
};
