import type { Checkpoint, StoryTalkDefaults, TalkControl, TalkProfileName } from "@engine/index";

export const LIVING_TALK_FALLBACK: TalkProfileName = "conversation";

const sceneProfile = (profile: TalkProfileName | undefined): TalkProfileName | undefined => (profile === "opening" ? LIVING_TALK_FALLBACK : profile);

const lower = (value: string) => value.trim().toLowerCase();

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const talkMembers = (control: TalkControl | undefined): string[] => {
  if (!control) return [];
  const by = control.address_player && Array.isArray(control.address_player.by) ? control.address_player.by : [];
  return [...new Set([
    ...(control.speakers ?? []).map((speaker) => speaker.member), ...(control.lead ? [control.lead] : []),
    ...(control.spotlight ? control.spotlight.members ?? [] : []), ...(control.reaction ? control.reaction.members ?? [] : []), ...by,
  ])];
};

export function pruneTalk(control: TalkControl, absent: readonly string[]): TalkControl {
  const gone = new Set(absent.map(lower).filter(Boolean));
  if (!gone.size) return control;
  const here = (member: string) => !gone.has(lower(member));
  const next: TalkControl = JSON.parse(JSON.stringify(control)) as TalkControl;
  if (next.speakers) {
    next.speakers = next.speakers.filter((speaker) => here(speaker.member));
    if (!next.speakers.length) delete next.speakers;
  }
  if (next.lead && !here(next.lead)) delete next.lead;
  if (next.spotlight && next.spotlight.members) next.spotlight = { ...next.spotlight, members: next.spotlight.members.filter(here) };
  if (next.reaction && next.reaction.members) next.reaction = { ...next.reaction, members: next.reaction.members.filter(here) };
  if (next.address_player && Array.isArray(next.address_player.by)) {
    const by = next.address_player.by.filter(here);
    next.address_player = by.length ? { ...next.address_player, by } : { ...next.address_player, by: "relevant_member" };
  }
  if (next.chain && next.chain.sequence) next.chain = { ...next.chain, sequence: next.chain.sequence.filter(here) };
  const instruction = typeof next.director === "object" ? next.director.instruction : undefined;
  if (instruction && [...gone].some((name) => new RegExp(`\\b${escape(name)}\\b`, "i").test(instruction))) next.director = true;
  return next;
}

export function livingTalkControl(source: Checkpoint | undefined, defaults: StoryTalkDefaults | undefined, absent: readonly string[] = []): TalkControl {
  const inherited = source?.talk_control;
  if (!inherited) return { profile: sceneProfile(defaults?.profile) ?? LIVING_TALK_FALLBACK };
  const control = JSON.parse(JSON.stringify(inherited)) as TalkControl;
  const profile = sceneProfile(control.profile);
  if (profile) control.profile = profile;
  if (control.chain && control.chain.mode === "scripted") {
    const chain = { ...control.chain };
    delete chain.mode;
    delete chain.sequence;
    control.chain = chain;
  }
  return pruneTalk(control, absent);
}

export const inheritsTalk = (checkpoint: Checkpoint, expected: TalkControl): boolean => {
  const kept = new Set(talkMembers(checkpoint.talk_control).map(lower));
  const dropped = talkMembers(expected).filter((member) => !kept.has(lower(member)));
  const pruned = pruneTalk(expected, dropped);
  const quieted = checkpoint.talk_control?.director === true && typeof pruned.director === "object" ? { ...pruned, director: true } : pruned;
  return JSON.stringify(checkpoint.talk_control ?? null) === JSON.stringify(quieted);
};
