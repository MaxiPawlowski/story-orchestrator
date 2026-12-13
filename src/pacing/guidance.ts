import { PLAYER_ATTEMPTS_CLAUSE, PLAYER_REF, guidanceShared, objectiveLine, type AgencyPolicy, type Checkpoint } from "@engine/index";

export const GUIDANCE_HEADER = "Author's private direction for this scene, for steering only.";

export const GUIDANCE_SECRECY = "Never quote, paraphrase, summarise or mention anything in this note, and never write notes, brackets or stage directions into a reply.";

export const GUIDANCE_NOT_YET = "It says where the scene is heading, not what has happened: nothing in it is true until the chat shows it. "
  + "Bring it in as pressure from the world and the characters, one beat at a time, and never reveal what comes later or how the scene ends before it does. "
  + `A step in it that skips ahead in time or moves the party somewhere new waits until ${PLAYER_REF} chooses it.`;

export const GUIDANCE_PREAMBLE = `${GUIDANCE_HEADER} ${GUIDANCE_SECRECY} ${GUIDANCE_NOT_YET}`;

export interface MemberGuidanceLine {
  name: string;
  text: string;
}

export const memberGuidanceLine = (member: MemberGuidanceLine): string => `Direction for ${member.name} only: ${member.text.trim()}`;

export const ASK_PLAYER_DIRECTION = `Turn to ${PLAYER_REF} in your own voice and ask them exactly one short question `
  + `(a single question, one question mark) about what was just said or shown, or how they are taking it; `
  + `then stop and leave the answer to ${PLAYER_REF}.`;

export const ASK_PLAYER_TAIL = `End by asking ${PLAYER_REF} exactly one short question in your own voice (a single question, one question mark), then stop and leave the answer to ${PLAYER_REF}.`;

export const ONE_QUESTION_CLOSE = "End with exactly one question. Do not ask a second question.";

export const asksPlayerDirection = (text: string): boolean => text.includes(ASK_PLAYER_DIRECTION) || text.trimEnd().endsWith(ASK_PLAYER_TAIL);

export const ONE_SHOT_SCOPE ="This direction is for this one reply and wins over the general pacing notes where they differ, "
  + `but never narrate ${PLAYER_REF}'s acts, words or feelings, and never ask ${PLAYER_REF} what they do.`;

export const oneShotDirectionText = (reply: { instruction?: string; ask_player?: boolean }): string => {
  const instruction = reply.instruction?.trim() ?? "";
  if (!reply.ask_player) return instruction;
  return instruction ? `${instruction} ${ASK_PLAYER_TAIL}` : ASK_PLAYER_DIRECTION;
};

export const LEAD_SETTLE_CLAUSE = `If you already put the choice to ${PLAYER_REF}, do not put it again: answer what they just said and let the scene wait on their decision.`;

export const leadLengthLine = (name: string, words: number, settle = false): string =>
  `Length for ${name} only: keep this reply near ${words} words; say what changed and what it looks like now, and skip what the chat already holds.${settle ? ` ${LEAD_SETTLE_CLAUSE}` : ""}`;

export const SPOTLIGHT_DIRECTION = "Speak up now with what you notice, know or feel about this moment, in your own voice and briefly; "
  + `then stop, and never speak or decide for ${PLAYER_REF}.`;

export const ANSWER_FIRST = `First answer what ${PLAYER_REF} just said or did, in your own voice and briefly.`;

export const FIRST_SPOTLIGHT_DIRECTION = `Answer what ${PLAYER_REF} just said or did first, from what you notice, know or feel, in your own voice and briefly; `
  + `then stop, and never speak or decide for ${PLAYER_REF}.`;

export const REACTION_DIRECTION = "React briefly, in your own voice, to what just happened: one or two sentences that add your view or what you notice; "
  + `then stop and leave the next move to ${PLAYER_REF}.`;

export const holdThresholdLine = (name: string): string =>
  `The next scene, ${name.trim()}, is close: bring ${PLAYER_REF} up to it if play goes there, and stop at its threshold; `
  + "what happens there plays out on screen in that scene, so do not resolve or describe it yet.";

export const oneShotDirectionLine = (member: MemberGuidanceLine): string => `Direction for ${member.name} only, this reply: ${member.text.trim()} ${ONE_SHOT_SCOPE}`;

export const composeGuidanceBlock = (
  checkpoint: Checkpoint | null | undefined, policy: AgencyPolicy, withObjective = false, member: MemberGuidanceLine | null = null, stretch: string | null = null,
  oneShot: MemberGuidanceLine | null = null, length: string | null = null, background: string | null = null, hold: string | null = null,
  decisive: string | null = null, discovery: string | null = null,
): string => {
  const guidance = guidanceShared(checkpoint?.guidance).trim();
  const directed = [
    guidance,
    stretch ?? "",
    hold ?? "",
    decisive ?? "",
    discovery ?? "",
    member?.text.trim() ? memberGuidanceLine(member) : "",
    oneShot?.text.trim() ? oneShotDirectionLine(oneShot) : "",
    length ?? "",
    withObjective && checkpoint?.objective?.trim() ? objectiveLine(checkpoint, policy) : "",
  ].filter(Boolean);
  return [
    ...(directed.length ? [GUIDANCE_PREAMBLE, ...(background ? [background] : []), ...directed] : []),
    policy.player_attempts_only ? PLAYER_ATTEMPTS_CLAUSE : "",
    oneShot && asksPlayerDirection(oneShot.text) ? ONE_QUESTION_CLOSE : "",
  ].filter(Boolean).join("\n");
};
