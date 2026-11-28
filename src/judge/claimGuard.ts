import { noul, noulAnswer } from "./questions";
import type { JudgeAnswer, JudgeRequest } from "./types";

export const CLAIM_GUARD_CRITERIA = {
  true: "The note turns what a character says, believes, suspects, accuses, promises or tells another in private into a plain statement of fact, "
    + "and the narration never shows it to be true",
  false: "The narration or what visibly happens shows the note to be true, or the note itself names who says or believes it",
} as const;

export interface ClaimGuardInput {
  storyTitle: string;
  cast: string[];
  transcript: Array<{ id: string; speaker: string; text: string }>;
  lines: string[];
}

export function buildClaimGuardRequest(input: ClaimGuardInput): JudgeRequest {
  return {
    state: { story: { title: input.storyTitle, cast: input.cast }, transcript: input.transcript },
    questions: Object.fromEntries(input.lines.map((line, index) => [
      `line:${index}`,
      noul(`This note is about to be stored as an established fact of the story: "${line}". Is it only a character's claim or private telling in \`transcript\`, `
        + "written as if it were true? Use `story` only as background for names and places.", { ...CLAIM_GUARD_CRITERIA }),
    ])),
  };
}

export const readClaimGuard = (answers: Record<string, JudgeAnswer>, count: number): Array<number | null> =>
  Array.from({ length: count }, (_, index) => noulAnswer(answers, `line:${index}`));

export const claimGuardDemotes = (p: number | null, threshold: number): boolean => p !== null && p >= threshold;
