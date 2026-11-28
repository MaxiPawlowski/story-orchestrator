import { checkPushedKey, isInCharacterPlayerLine, pushableChecks, type DerivedQualityView, type NormalizedStory, type PrimitiveValue } from "@engine/index";
import { IN_CHAT_COPY } from "@features/inChatCopy";
import { isRecord } from "@utils/guards";
import { checkLabel } from "./storyCheckDraws";

let read: () => boolean = () => true;

export const setPushSwitch = (next: () => boolean): void => { read = next; };

export const checkPushOn = (): boolean => read();

const fold = (text: string): string => text.toLowerCase().replace(/\s+/g, " ").trim().replace(/[.!?…\s]+$/u, "");

export const isPushLine = (text: string, label: string): boolean => {
  const line = fold(IN_CHAT_COPY.pushText(label));
  return line.length > 0 && fold(text).startsWith(line);
};

const playerLines = (chat: readonly unknown[], from: number, to: number): string[] =>
  chat.slice(Math.max(0, from + 1), Math.max(0, to + 1)).filter(isInCharacterPlayerLine)
    .map((row) => (isRecord(row) && typeof row.mes === "string" ? row.mes : ""));

export const pushWrites = (story: NormalizedStory | null, view: DerivedQualityView, chat: readonly unknown[], on: boolean): Array<{ q: string; v: PrimitiveValue }> => {
  if (!story || !on || view.windowFrom === undefined) return [];
  const lines = playerLines(chat, view.windowFrom, view.lastMessageId);
  if (!lines.length) return [];
  return pushableChecks(story, view).filter((check) => lines.some((line) => isPushLine(line, checkLabel(story, check))))
    .map((check) => ({ q: checkPushedKey(check.id), v: view.boundary + 1 }));
};

export const withPushes = (view: DerivedQualityView, writes: ReadonlyArray<{ q: string; v: PrimitiveValue }>): DerivedQualityView =>
  (writes.length ? { ...view, values: { ...view.values, ...Object.fromEntries(writes.map((write) => [write.q, write.v])) } } : view);
