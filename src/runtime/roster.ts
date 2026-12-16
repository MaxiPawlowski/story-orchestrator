import type { NormalizedStory } from "@engine/index";
import type { RosterHost } from "./hostPorts";
import { isRecord } from "@utils/guards";

// Roster ↔ ST group/chat resolution, shared by the manager, the coordinators and the talk host.

type RosterMember = NormalizedStory["roster"][number];

// `/comment` notes, hidden rows, `/sd` and tool rows are not a character's turn.
type ChatRow = { name?: string; is_user?: boolean; is_system?: boolean; extra?: { type?: unknown } };

export const rosterMemberName = (member: RosterMember): string => member.name ?? member.id;

export function enabledCharacterIds(story: NormalizedStory | null, host: RosterHost): string[] {
  if (!story) return [];
  const group = host.getActiveGroup();
  if (!group) return [];
  const disabled = new Set(group.disabled_members ?? []);
  return story.roster
    .filter((member) => {
      const memberId = host.resolveGroupMemberId(rosterMemberName(member));
      return memberId ? !disabled.has(memberId) : false;
    })
    .map((member) => member.id);
}

export function enabledCharacterNames(story: NormalizedStory | null, host: RosterHost): string[] {
  if (!story) return [];
  const enabled = new Set(enabledCharacterIds(story, host));
  const names = story.roster.filter((member) => enabled.has(member.id)).map(rosterMemberName);
  return names.length ? names : story.roster.map(rosterMemberName);
}

export function cardScopeOwners(story: NormalizedStory | null, host: RosterHost): string[] {
  const owners = enabledCharacterIds(story, host);
  if (!story) return owners;
  const speaker = activeSpeakerId(story, host);
  const text = host.chatRows().slice(-3).filter((row) => isRecord(row) && row.is_system !== true)
    .map((row) => isRecord(row) && typeof row.mes === "string" ? row.mes : "").join(" ").toLowerCase();
  const words = ` ${text.replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const rank = (owner: string) => {
    if (owner === speaker) return 0;
    const member = story.roster.find((member) => member.id === owner);
    const name = member ? rosterMemberName(member).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() : "";
    return name && words.includes(` ${name} `) ? 1 : 2;
  };
  return owners.sort((left, right) => rank(left) - rank(right));
}

export function activeSpeakerId(story: NormalizedStory | null, host: RosterHost): string | null {
  if (!story) return null;
  const enabled = new Set(enabledCharacterIds(story, host));
  if (!enabled.size) return null;
  const chat = host.chatRows();
  for (let index = chat.length - 1; index >= 0; index -= 1) {
    const entry = chat[index] as ChatRow | undefined;
    if (!entry || entry.is_user || entry.is_system === true || typeof entry.name !== "string" || !entry.name.trim()) continue;
    if (entry.name === host.systemUserName) continue;
    const type = entry.extra?.type;
    const match = rosterIdForName(story, entry.name);
    if (type !== undefined && type !== null && (type !== "narrator" || !match)) continue;
    return match && enabled.has(match) ? match : null;
  }
  return null;
}

export function namesForRosterId(story: NormalizedStory | null, id: string): string[] {
  const member = story?.roster.find((candidate) => candidate.id === id);
  return member ? [rosterMemberName(member), member.id] : [id];
}

export function omniscientNames(story: NormalizedStory): string[][] {
  return story.roster.filter((member) => member.view === "omniscient").map((member) => namesForRosterId(story, member.id));
}

export function nameForRosterId(story: NormalizedStory | null, id: string): string {
  const member = story?.roster.find((candidate) => candidate.id === id);
  return member ? rosterMemberName(member) : id;
}

export const speakerNames = (story: NormalizedStory | null, name: string): string[] => {
  const id = rosterIdForName(story, name);
  return id ? [name, ...namesForRosterId(story, id)] : [name];
};

export function rosterIdForName(story: NormalizedStory | null, name: string): string | null {
  if (!story) return null;
  const search = name.trim().toLowerCase();
  const match = story.roster.find((member) => rosterMemberName(member).trim().toLowerCase() === search);
  return match ? match.id : null;
}
