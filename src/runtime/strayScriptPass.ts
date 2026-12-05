import { repairGluedCapitals } from "../polish/gluedCapital";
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

export const GLUED_CAPITAL_REMOVED = "A reply carried a stray capital letter stuck to the end of a word; it was taken out";

export const strayScriptPass = (deps: StrayScriptDeps) => (messageId: number): void => {
  if (!deps.enabled() || !deps.storyChat()) return;
  const reply = deps.read(messageId);
  if (!reply || reply.isUser || !visibleReplyText(reply.mes)) return;
  const script = repairStrayScript(reply.mes);
  const glued = repairGluedCapitals(script?.text ?? reply.mes);
  const mes = glued?.text ?? script?.text ?? reply.mes;
  if (mes === reply.mes) return;
  if (!deps.write(messageId, { mes, reasoning: reply.reasoning }).ok) return;
  if (script) deps.journal(STRAY_SCRIPT_REMOVED, `message ${messageId}: ${script.runs} run(s), ${script.glosses} gloss(es) kept`, messageId);
  if (glued) deps.journal(GLUED_CAPITAL_REMOVED, `message ${messageId}: ${glued.tokens} letter(s)`, messageId);
};
