import type { NormalizedStory } from "@engine/index";
import { CLAIM_TYPE } from "@memory/cleanContract";
import { reattributedClaim } from "@memory/cleanContractText";
import type { ParsedMemoryLine } from "@memory/types";
import { evidenceSources } from "./evidence";
import type { SharedReadWindow } from "./types";

export const CLAIM_SPEAKER_UNKNOWN = "claim speaker unknown";

const nameKey = (value: string) => value.trim().toLowerCase();

export function claimSpeaker(line: Pick<ParsedMemoryLine, "evidence" | "speaker">, window: SharedReadWindow, roster: NormalizedStory["roster"]): string | null {
  const [first] = evidenceSources(line.evidence, window.messages);
  const said = window.messages.find((message) => message.messageId === first);
  if (said) return said.speaker;
  const raw = nameKey(line.speaker ?? "");
  if (!raw) return null;
  const names = [...window.messages.map((message) => message.speaker), ...roster.flatMap((member) => [member.name ?? member.id, member.id])];
  return names.find((name) => nameKey(name) === raw) ?? null;
}

export function attributeClaims(lines: readonly ParsedMemoryLine[], window: SharedReadWindow, roster: NormalizedStory["roster"]) {
  const rejected: Array<{ line: string; reason: string }> = [];
  const kept = lines.flatMap((line) => {
    if (line.type !== CLAIM_TYPE) return [line];
    const speaker = claimSpeaker(line, window, roster);
    if (!speaker) {
      rejected.push({ line: `MEMORY type=claim speaker="${line.speaker ?? ""}" ${line.text}`, reason: CLAIM_SPEAKER_UNKNOWN });
      return [];
    }
    return [{ ...line, speaker, text: reattributedClaim(line.text, line.speaker ?? speaker, speaker) }];
  });
  return { lines: kept, rejected };
}
