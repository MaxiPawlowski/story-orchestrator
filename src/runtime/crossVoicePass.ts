import { castCardName, type NormalizedStory } from "@engine/index";
import { trimActedSentences } from "@talk/actedSentences";
import { NAMED_SHAPES, QUOTE_SHAPES, crossVoiceHits, partyNames, trimCrossVoice, trimSaidLines, type VoiceParty } from "@talk/crossVoice";
import type { WriteResult } from "@utils/writeResult";
import { visibleReplyText } from "./emptyReply";

export interface CrossVoiceReply {
  mes: string;
  reasoning: string;
  isUser: boolean;
  name?: string;
}

export interface CrossVoiceDeps {
  enabled: () => boolean;
  storyChat: () => boolean;
  story: () => NormalizedStory | null;
  player: () => string;
  selfVoiced?: () => readonly string[] | null;
  read: (messageId: number) => CrossVoiceReply | null;
  write: (messageId: number, text: { mes: string; reasoning: string }) => WriteResult;
  journal: (summary: string, note: string, messageId: number) => void;
}

export const CROSS_VOICE_TRIMMED = "A reply went on to write another character's lines; it was cut where they began";

export const CROSS_VOICE_LEAD_TRIMMED = "A reply opened with another character's lines; only that part was removed";

export const CROSS_VOICE_SAID_TRIMMED = "A reply wrote lines for a character who speaks on their own turn; those lines were removed";

export const CROSS_VOICE_ACTED_TRIMMED = "A narrator reply acted for a character who plays their own turn; those sentences were removed";

export const CROSS_VOICE_KEPT = "A reply was written under another character's name; it was kept as written";

const fold = (text: string) => text.trim().toLowerCase();

export const voiceParties = (story: NormalizedStory, speaker: string, player: string): { self: string[]; others: VoiceParty[]; narrates: boolean } => {
  const roster = story.roster ?? [];
  const own = roster.find((member) => fold(castCardName(member)) === fold(speaker));
  const self = own ? partyNames(castCardName(own), own.aliases ?? []) : partyNames(speaker);
  const others: VoiceParty[] = roster.filter((member) => member !== own).map((member) => ({ id: member.id, names: partyNames(castCardName(member), member.aliases ?? []) }));
  if (player.trim() && fold(player) !== fold(speaker)) others.push({ id: "player", names: partyNames(player), player: true });
  return { self, others, narrates: own?.view === "omniscient" };
};

export const speakingParties = (others: readonly VoiceParty[], selfVoiced: readonly string[] | null | undefined): VoiceParty[] => {
  const ids = new Set(selfVoiced ?? []);
  return others.filter((party) => !party.player && ids.has(party.id));
};

interface Cut {
  text: string;
  removed: number;
  summary: string;
  player: boolean;
}

const headerCut = (text: string, self: string[], others: VoiceParty[]): Cut | "kept" | null => {
  if (!crossVoiceHits(text, self, others).some((hit) => hit.kind === "header")) return null;
  const trim = trimCrossVoice(text, self, others);
  if (!trim) return "kept";
  return { text: trim.text, removed: trim.removed, summary: trim.cut === "lead" ? CROSS_VOICE_LEAD_TRIMMED : CROSS_VOICE_TRIMMED, player: trim.hit.player };
};

const saidCut = (text: string, self: string[], others: VoiceParty[], narrates: boolean): Cut | null => {
  const trim = trimSaidLines(text, self, others, narrates ? QUOTE_SHAPES : NAMED_SHAPES);
  return trim ? { text: trim.text, removed: trim.removed, summary: CROSS_VOICE_SAID_TRIMMED, player: trim.hit.player } : null;
};

const actedCut = (text: string, self: string[], others: VoiceParty[]): Cut | null => {
  const trim = trimActedSentences(text, self, others);
  return trim ? { text: trim.text, removed: trim.removed, summary: CROSS_VOICE_ACTED_TRIMMED, player: false } : null;
};

export const crossVoicePass = (deps: CrossVoiceDeps) => (messageId: number): void => {
  if (!deps.enabled() || !deps.storyChat()) return;
  const story = deps.story();
  const reply = deps.read(messageId);
  if (!story || !reply || reply.isUser || !reply.name || !visibleReplyText(reply.mes)) return;
  const { self, others, narrates } = voiceParties(story, reply.name, deps.player());
  if (!others.length) return;
  const header = headerCut(reply.mes, self, others);
  if (header === "kept") {
    deps.journal(CROSS_VOICE_KEPT, `message ${messageId}: cutting at the other name would leave too little of the reply`, messageId);
    return;
  }
  const speaking = speakingParties(others, deps.selfVoiced?.());
  const said = saidCut(header ? header.text : reply.mes, self, speaking, narrates);
  const acted = narrates ? actedCut((said ?? header)?.text ?? reply.mes, self, speaking) : null;
  const cuts = [header, said, acted].filter((cut): cut is Cut => cut !== null);
  const last = cuts.at(-1);
  if (!last) return;
  if (!deps.write(messageId, { mes: last.text, reasoning: reply.reasoning }).ok) return;
  for (const cut of cuts) deps.journal(cut.summary, `message ${messageId}: ${cut.removed} characters written as ${cut.player ? "you" : "another member"} removed`, messageId);
};
