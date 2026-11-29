import { moveOwnNameIntoAction } from "@talk/ownNameLead";
import type { WriteResult } from "@utils/writeResult";
import { visibleReplyText } from "./emptyReply";

export interface OwnNameReply {
  mes: string;
  reasoning: string;
  isUser: boolean;
  name?: string;
}

export interface OwnNameDeps {
  enabled: () => boolean;
  storyChat: () => boolean;
  read: (messageId: number) => OwnNameReply | null;
  write: (messageId: number, text: { mes: string; reasoning: string }) => WriteResult;
  journal: (summary: string, note: string, messageId: number) => void;
}

export const OWN_NAME_MOVED = "A reply began with its speaker's name outside the action; the name was moved inside it";

export const ownNamePass = (deps: OwnNameDeps) => (messageId: number): void => {
  if (!deps.enabled() || !deps.storyChat()) return;
  const reply = deps.read(messageId);
  if (!reply || reply.isUser || !reply.name || !visibleReplyText(reply.mes)) return;
  const mes = moveOwnNameIntoAction(reply.mes, reply.name);
  if (mes === null || mes === reply.mes) return;
  if (!deps.write(messageId, { mes, reasoning: reply.reasoning }).ok) return;
  deps.journal(OWN_NAME_MOVED, `message ${messageId}`, messageId);
};
