import { repairDashes, repairGaze, type ProseRepairResult } from "../polish/proseRepair";
import type { WriteResult } from "@utils/writeResult";
import { visibleReplyText } from "./emptyReply";

export type ProseRepairKind = "gaze" | "dash";

export interface ProseRepairReply {
  mes: string;
  reasoning: string;
  isUser: boolean;
  name?: string;
}

export interface ProseRepairDeps {
  enabled: () => boolean;
  storyChat: () => boolean;
  read: (messageId: number) => ProseRepairReply | null;
  write: (messageId: number, text: { mes: string; reasoning: string }) => WriteResult;
  repaired?: (kind: ProseRepairKind, messageId: number, result: ProseRepairResult) => void;
}

const REPAIRS: Record<ProseRepairKind, (text: string) => ProseRepairResult> = { gaze: (text) => repairGaze(text), dash: (text) => repairDashes(text) };

export const proseRepairPass = (kind: ProseRepairKind, deps: ProseRepairDeps) => (messageId: number): void => {
  if (!deps.enabled() || !deps.storyChat()) return;
  const reply = deps.read(messageId);
  if (!reply || reply.isUser || !reply.name || !visibleReplyText(reply.mes)) return;
  const result = REPAIRS[kind](reply.mes);
  if (!result.repaired || result.text === reply.mes) return;
  if (!deps.write(messageId, { mes: result.text, reasoning: reply.reasoning }).ok) return;
  deps.repaired?.(kind, messageId, result);
};
