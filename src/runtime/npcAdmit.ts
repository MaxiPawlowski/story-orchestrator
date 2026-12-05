import type { NpcReplyEffect, NpcReplyTrigger } from "@engine/index";
import { needsCast } from "./effectSteps";
import { memberSpeaks, playerHasSpoken } from "./npcSpeak";

export interface AdmitHost {
  openingPosts: () => boolean;
  lastSpeakerIs: (member: string) => boolean;
  journal?: (summary: string, note?: string) => void;
}

export const speakerNameIs = (name: string, member: string, speakerNames?: (name: string) => string[]): boolean => {
  const ref = member.trim().toLowerCase();
  return Boolean(name) && (speakerNames?.(name) ?? [name]).some((entry) => entry.trim().toLowerCase() === ref);
};

export const admitsReply = (reply: NpcReplyEffect, trigger: NpcReplyTrigger, aliases: string[], host: AdmitHost): boolean => {
  if (reply.enabled === false) return false;
  if (reply.new_chat_only && (trigger !== "onEnter" || !host.openingPosts() || playerHasSpoken())) return false;
  if (trigger === "afterSpeak" && reply.after_member && !aliases.includes(reply.after_member.trim().toLowerCase())) return false;
  if (trigger === "afterSpeak" && !reply.after_member && host.lastSpeakerIs(reply.member)) return false;
  if (trigger === "onEnter" && reply.after_member && !host.lastSpeakerIs(reply.after_member)) return false;
  if (!needsCast(reply) || memberSpeaks(reply.member)) return true;
  host.journal?.(`${reply.member}'s line was skipped`, "the member is not switched on in this group");
  return false;
};
