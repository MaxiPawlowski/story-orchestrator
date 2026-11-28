import type { ModelFinish } from "@services/STAPI";
import type { ExtractionReply, ModelAsk, ModelCall } from "./modelRoute";
import { stripReasoningBlocks } from "./parse";
import { MEMORY_RECAP_EXPIRATION, MEMORY_RECAP_TYPE } from "@memory/cleanContract";
import { STEP_READ_REMINDER } from "./stepRead";

export const FOCUSED_PASSES = ["deltas", "knowledge", "memory"] as const;
export type FocusedPass = (typeof FOCUSED_PASSES)[number];

export const ATTRIBUTION_RULE = "ATTRIBUTION: a FACT or MEMORY line states as true only what the transcript shows happening or the narration establishes. "
  + "What a character says, claims, reports, suspects or promises is written as theirs, naming them with a verb of saying in the same sentence "
  + "(\"Ana says the bridge is out\"), never as a plain fact. Something told in private is never a FACT: write it as a MEMORY line with "
  + "character=\"<roster id of the one who heard it>\", or leave it out.";

const LEAVE_OUT = "The other line kinds are read in separate passes; leave them out.";

export const FOCUS_LINES: Readonly<Record<FocusedPass, readonly string[]>> = {
  deltas: [`THIS PASS: write only DELTA lines and FACT lines (or NO_DELTA). ${LEAVE_OUT}`, ATTRIBUTION_RULE],
  knowledge: ["THIS PASS: write only knowledge lines ([knows], [unaware], [suspects], [believes], [hiding], [intends]) and [state:...] or [rel:...] lines. "
    + LEAVE_OUT],
  memory: ["THIS PASS: write only MEMORY lines, SCENE_BREAK or SCENE_NONE, and arc and promise lines ([arc], [resolved], [deferred], [promised] and their "
    + `follow-ups). ${LEAVE_OUT}`, ATTRIBUTION_RULE],
};

export const withFocus = (prompt: string, pass: FocusedPass): string => {
  const lines = FOCUS_LINES[pass].join("\n");
  const at = prompt.lastIndexOf("\nOutput:");
  return at < 0 ? `${prompt}\n${lines}` : `${prompt.slice(0, at)}\n${lines}${prompt.slice(at)}`;
};

export const CLEAN_FOCUS: Readonly<Record<FocusedPass, string>> = {
  deltas: `THIS PASS: write only DELTA lines (or NO_DELTA). ${LEAVE_OUT}`,
  knowledge: FOCUS_LINES.knowledge[0],
  memory: "THIS PASS: write only MEMORY lines (claim lines included), SCENE_BREAK or SCENE_NONE, and arc and promise lines ([arc], [resolved], [deferred], "
    + `[promised] and their follow-ups). ${LEAVE_OUT}`,
};

const endsWithLines = (text: string, lines: readonly string[]) => text.endsWith(`\n${lines.join("\n")}`);
const cut = (text: string, lines: readonly string[]) => text.slice(0, text.length - lines.join("\n").length - 1);

export const cleanPassPrompt = (prompt: string, pass: FocusedPass): string => {
  const at = prompt.lastIndexOf("\nOutput:");
  const body = at < 0 ? prompt : prompt.slice(0, at);
  const step = endsWithLines(body, [STEP_READ_REMINDER]);
  const unstepped = step ? cut(body, [STEP_READ_REMINDER]) : body;
  const recap = [MEMORY_RECAP_TYPE, MEMORY_RECAP_EXPIRATION].find((lines) => endsWithLines(unstepped, lines));
  const head = recap ? cut(unstepped, recap) : unstepped;
  const tail = pass === "deltas" ? [...(step ? [STEP_READ_REMINDER] : []), CLEAN_FOCUS.deltas]
    : pass === "knowledge" ? [CLEAN_FOCUS.knowledge] : [...(recap ?? []), CLEAN_FOCUS.memory];
  return `${head}\n${tail.join("\n")}\nOutput:`;
};

const KNOWLEDGE_LINE = /^\[(?:knows|unaware|suspects|believes|hiding|intends|retire|state:|rel:|rel-end:)/i;

export const keepsLine = (pass: FocusedPass, line: string): boolean => {
  if (pass === "deltas") return /^(?:DELTA|FACT|NO_DELTA)\b/i.test(line) || /^[a-z0-9_]+=/i.test(line);
  if (pass === "knowledge") return KNOWLEDGE_LINE.test(line);
  return /^(?:MEMORY|SCENE_BREAK|SCENE_NONE)\b/i.test(line) || (line.startsWith("[") && !KNOWLEDGE_LINE.test(line));
};

export const cleanKeepsLine = (pass: FocusedPass, line: string): boolean => {
  if (pass === "deltas") return /^(?:DELTA|NO_DELTA)\b/i.test(line) || /^[a-z0-9_]+=/i.test(line);
  if (pass === "knowledge") return KNOWLEDGE_LINE.test(line);
  return /^(?:MEMORY|SCENE_BREAK|SCENE_NONE)\b/i.test(line) || (line.startsWith("[") && !KNOWLEDGE_LINE.test(line));
};

const answerLines = (raw: string) => stripReasoningBlocks(raw).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

export const keptLines = (pass: FocusedPass, raw: string, clean = false): string[] =>
  answerLines(raw).filter((line) => (clean ? cleanKeepsLine : keepsLine)(pass, line));

export interface FocusedPassRecord {
  pass: FocusedPass;
  rawResponse: string;
  finish: ModelFinish;
  dropped?: number;
}

export interface FocusedReply extends ExtractionReply {
  passes: FocusedPassRecord[];
}

const joinedFinish = (finishes: readonly ModelFinish[]): ModelFinish => {
  if (finishes.includes("length")) return "length";
  return finishes.every((finish) => finish === "stop") ? "stop" : "unknown";
};

export const passPrompt = (prompt: string, pass: FocusedPass, clean = false): string => (clean ? cleanPassPrompt(prompt, pass) : withFocus(prompt, pass));

export const joinedPasses = (replies: ReadonlyArray<{ pass: FocusedPass; text: string }>, clean = false): string =>
  replies.flatMap(({ pass, text }) => keptLines(pass, text, clean)).join("\n");

export async function askFocused(model: ModelCall, prompt: string, ask: ModelAsk, clean = false): Promise<FocusedReply> {
  const replies: Array<{ pass: FocusedPass; reply: ExtractionReply }> = [];
  for (const pass of FOCUSED_PASSES) replies.push({ pass, reply: await model(passPrompt(prompt, pass, clean), ask) });
  const last = replies[replies.length - 1].reply;
  const dropped = (pass: FocusedPass, text: string) => answerLines(text).length - keptLines(pass, text, true).length;
  return {
    ...last,
    text: joinedPasses(replies.map(({ pass, reply }) => ({ pass, text: reply.text })), clean),
    finish: joinedFinish(replies.map(({ reply }) => reply.finish)),
    passes: replies.map(({ pass, reply }) => ({ pass, rawResponse: reply.text, finish: reply.finish, ...(clean ? { dropped: dropped(pass, reply.text) } : {}) })),
  };
}
