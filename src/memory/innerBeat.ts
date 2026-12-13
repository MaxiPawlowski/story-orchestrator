import { isMetaCommentary } from "./innerRender";

export interface InnerBeatPromptInput {
  storyTitle: string;
  memberName: string;
  memberRole?: string;
  checkpointName: string;
  objective: string;
  agency: string;
  steering: string;
  privateRows: string;
  window: Array<{ speaker: string; text: string }>;
  narrator?: boolean;
  selfVoiced?: string[];
  recentBeats?: string[];
  decisive?: boolean;
}

export interface ParsedInnerBeat {
  beat: string;
  tone?: string;
}

export type BeatViolation = "first-person" | "names-member" | "repeats";

export const INNER_BEAT_MAX_TOKENS = 96;

export const OPEN_STRETCH_SCENE = "free play, no task: the player leads";
export const INNER_BEAT_MAX_CHARS = 240;
export const INNER_RECENT_BEATS = 2;
export const BEAT_REPEAT_OVERLAP = 0.6;

export const NO_INVENTED_THREAT = "Never invent a danger, enemy or threat the transcript does not show. When none is present, keep the move personal and low-key: "
  + "talk, notice, offer, ask, decide.";

const listed = (names: string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

export const decisiveAimLine = (name: string): string =>
  `This scene turns on the player's own decisive act: ${name} may help set it up, but leaves the act that settles it to the player.`;

const aimLines = (input: InnerBeatPromptInput): string[] => {
  if (!input.narrator) {
    return [
      `Decide what ${input.memberName} is trying to do in their next reply, from their own point of view.`,
      `Use only what ${input.memberName} wants and knows below. Never decide what the player does, says or feels.`,
      ...(input.decisive ? [decisiveAimLine(input.memberName)] : []),
    ];
  }
  const others = (input.selfVoiced ?? []).filter(Boolean);
  return [
    `${input.memberName} narrates the world. Decide what the world does next in ${input.memberName}'s reply: the place, events, and people nobody else plays.`,
    ...(others.length ? [`${listed(others)} speak for themselves: never name them, and never decide what they say or do.`] : []),
    "Write it in the third person, never as I or we. Never decide what the player does, says or feels.",
  ];
};

const rotationLines = (input: InnerBeatPromptInput): string[] => {
  const recent = (input.recentBeats ?? []).filter(Boolean).slice(-INNER_RECENT_BEATS);
  return recent.length
    ? ["", `${input.narrator ? "The world's" : `${input.memberName}'s`} last moves:`, ...recent.map((beat) => `- ${beat}`),
      "Choose a different kind of move from these, not the same action again."]
    : [];
};

export function renderInnerBeatPrompt(input: InnerBeatPromptInput): string {
  return [
    "[PRIVATE NOTE TASK — do NOT continue the roleplay. Output only the lines asked for.]",
    `Story: ${input.storyTitle}`,
    `Scene: ${input.checkpointName} — ${input.objective}`,
    ...(input.steering ? [`Pacing: ${input.steering}`] : []),
    "Rules of play:",
    input.agency,
    "",
    ...(input.memberRole?.trim() ? [`${input.memberName}'s role in this story: ${input.memberRole.trim()}`] : []),
    ...aimLines(input),
    NO_INVENTED_THREAT,
    ...(input.privateRows ? ["", `${input.memberName}'s private aims and knowledge:`, input.privateRows] : []),
    ...rotationLines(input),
    "",
    "Recent transcript:",
    ...input.window.map((message) => `${message.speaker}: ${message.text}`),
    "",
    "Answer with exactly these lines:",
    input.narrator
      ? "BEAT: <one sentence in the third person: what happens in the world next>"
      : `BEAT: <one sentence: what ${input.memberName} is trying to do next>`,
    "TONE: <one word>",
  ].join("\n");
}

export const INNER_BEAT_REPAIR = "Your answer did not follow the format. Answer again with exactly one line `BEAT: <one sentence>` and optionally `TONE: <one word>`.";

const VIOLATION_REPAIR: Record<BeatViolation, string> = {
  "first-person": "Your beat was written in the first person. Answer again in the third person, never as I or we.",
  "names-member": "Your beat named a character who speaks for themselves. Answer again about the world only, without naming them.",
  repeats: "Your beat repeats a recent move. Answer again with a different kind of move.",
};

export const beatRepair = (violation: BeatViolation): string => `${VIOLATION_REPAIR[violation]} Use exactly one line \`BEAT: <one sentence>\` and optionally \`TONE: <one word>\`.`;

const clean = (value: string) => value.trim().replace(/^["'*_`]+|["'*_`]+$/g, "").trim();

export function parseInnerBeat(raw: string): ParsedInnerBeat | null {
  let beat = "";
  let tone = "";
  for (const line of raw.split(/\r?\n/)) {
    const beatMatch = line.match(/^\s*BEAT\s*[:=]\s*(.+)$/i);
    if (beatMatch && !beat) beat = clean(beatMatch[1]);
    const toneMatch = line.match(/^\s*TONE\s*[:=]\s*(.+)$/i);
    if (toneMatch && !tone) tone = clean(toneMatch[1]).split(/\s+/)[0] ?? "";
  }
  if (!beat || beat.length > INNER_BEAT_MAX_CHARS || isMetaCommentary(beat)) return null;
  return { beat, ...(tone ? { tone: tone.toLowerCase() } : {}) };
}

const FIRST_PERSON = /\bI\b|\bI['’](m|ll|ve|d)\b|\b(me|my|mine|myself|we|we['’](ll|re|ve|d)|us|our|ours|ourselves|let['’]s)\b/i;

const STOP = new Set([
  "the", "and", "for", "from", "with", "her", "his", "their", "them", "him", "she", "they", "you", "your", "that", "this", "into", "onto",
  "before", "after", "about", "what", "when", "will", "would", "could", "should", "while", "then", "than", "there", "here", "now", "next",
  "trying", "tries", "try", "wants", "want", "more", "again", "keep", "keeps", "make", "makes", "get", "gets",
]);

const stem = (word: string) => {
  const suffix = /(ing|ed|es|s)$/.exec(word)?.[1] ?? "";
  return suffix && word.length - suffix.length >= 3 ? word.slice(0, -suffix.length) : word;
};

const words = (text: string) => new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
  .filter((word) => word.length >= 3 && !STOP.has(word)).map(stem));

export const beatOverlap = (left: string, right: string): number => {
  const a = words(left);
  const b = words(right);
  if (!a.size || !b.size) return 0;
  const shared = [...a].filter((word) => b.has(word)).length;
  return shared / Math.min(a.size, b.size);
};

export interface BeatRules {
  narrator: boolean;
  namesMember: (text: string) => string[];
  recentBeats: string[];
}

export const beatViolation = (beat: string, rules: BeatRules): BeatViolation | null => {
  const spoken = beat.replace(/"[^"]*"|“[^”]*”/g, " ");
  if (rules.narrator && FIRST_PERSON.test(spoken)) return "first-person";
  if (rules.narrator && rules.namesMember(beat).length) return "names-member";
  if (rules.recentBeats.some((recent) => beatOverlap(beat, recent) >= BEAT_REPEAT_OVERLAP)) return "repeats";
  return null;
};
