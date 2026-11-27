import { isOocText, type NormalizedStory, type PrimitiveValue, type Quality } from "@engine/index";
import { applyCommitEvidence, commitPattern } from "@extraction/commitGuard";
import { termPresent } from "@utils/termPresent";

export interface TriedTopic {
  member: string;
  memberName: string;
  topic: string;
  keys: string[];
  firstCue: string | null;
}

export interface TriedEvidence {
  key: string;
  value: string;
  passes: boolean;
  reason: string | null;
}

export interface TriedLine {
  outOfCharacter: boolean;
  topics: TriedTopic[];
  evidence: TriedEvidence[];
}

export type TryLineStory = Pick<NormalizedStory, "life" | "roster" | "qualities" | "qualityByKey" | "transitions">;

const guardedValues = (quality: Quality): PrimitiveValue[] => {
  const pattern = quality.commit_evidence;
  if (pattern === undefined) return [];
  const values: PrimitiveValue[] = quality.type === "enum" ? quality.values ?? [] : quality.type === "bool" ? [true, false] : [];
  return values.filter((value) => commitPattern(quality, value) !== undefined && (typeof pattern === "object" || value !== false));
};

const triedTopics = (story: TryLineStory, line: string): TriedTopic[] => (story.life?.members ?? []).flatMap((member) => (member.topics ?? []).flatMap((topic) => {
  const keys = topic.keys.filter((key) => termPresent(line, key));
  if (!keys.length) return [];
  const memberName = story.roster.find((entry) => entry.id === member.id)?.name?.trim() || member.id;
  return [{ member: member.id, memberName, topic: topic.id, keys, firstCue: topic.tiers[0]?.cue ?? null }];
}));

const triedEvidence = (story: TryLineStory, line: string): TriedEvidence[] => story.qualities.flatMap((quality) => guardedValues(quality).map((value) => {
  const delta = { delta: { q: quality.key, v: value, source: "extractor" as const }, evidence: line };
  const result = applyCommitEvidence(story, [delta], () => [{ messageId: 0, text: line, isUser: true }]);
  const held = result.held[0];
  return { key: quality.key, value: String(value), passes: !held, reason: held ? held.reason ?? null : null };
}));

export const tryLine = (story: TryLineStory, text: string): TriedLine => {
  const line = text.trim();
  if (!line) return { outOfCharacter: false, topics: [], evidence: [] };
  const outOfCharacter = isOocText(line);
  return outOfCharacter ? { outOfCharacter, topics: [], evidence: [] } : { outOfCharacter, topics: triedTopics(story, line), evidence: triedEvidence(story, line) };
};
