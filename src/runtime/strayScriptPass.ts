import { repairStrayScript } from "../polish/strayScript";
import type { WriteResult } from "@utils/writeResult";
import { visibleReplyText } from "./emptyReply";

export interface StrayScriptReply {
  mes: string;
  reasoning: string;
  isUser: boolean;
  name?: string;
}

export interface StrayScriptDeps {
  enabled: () => boolean;
  storyChat: () => boolean;
  read: (messageId: number) => StrayScriptReply | null;
  write: (messageId: number, text: { mes: string; reasoning: string }) => WriteResult;
  journal: (summary: string, note: string, messageId: number) => void;
}

export const STRAY_SCRIPT_REMOVED = "A reply carried a stray word in another script inside English prose; it was taken out, its English gloss kept";

export const strayScriptPass = (deps: StrayScriptDeps) => (messageId: number): void => {
  if (!deps.enabled() || !deps.storyChat()) return;
  const reply = deps.read(messageId);
  if (!reply || reply.isUser || !visibleReplyText(reply.mes)) return;
  const result = repairStrayScript(reply.mes);
  if (!result || result.text === reply.mes) return;
  if (!deps.write(messageId, { mes: result.text, reasoning: reply.reasoning }).ok) return;
  deps.journal(STRAY_SCRIPT_REMOVED, `message ${messageId}: ${result.runs} run(s), ${result.glosses} gloss(es) kept`, messageId);
};
