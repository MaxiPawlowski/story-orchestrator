export const DRAFT_MIN_CHARS = 150;
export const DRAFT_LINE_MIN_CHARS = 60;

const BULLET = /^\s*(?:[*\-•]|\d+[.)])\s+/;
const LABEL = /^\*{0,2}[A-Za-z][\w'’()&/-]*(?: [\w'’()&/-]+){0,3}\*{0,2}:\*{0,2}(?:\s|$)/;
const QUOTED = /"[^"\n]+"|“[^”\n]+”/;
const ITALIC = /\*[^*\s][^*\n]*\*/;

const draftLine = (line: string): boolean => !LABEL.test(line) && (line.length >= DRAFT_LINE_MIN_CHARS || QUOTED.test(line));

export function draftFromThought(thought: string): string | null {
  const lines = thought.split(/\r?\n/).map((line) => line.replace(BULLET, "").trim());
  const block: string[] = [];
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index];
    if (!line) continue;
    if (!draftLine(line)) break;
    block.unshift(line);
  }
  const text = block.join("\n\n");
  if (text.length < DRAFT_MIN_CHARS || !block.some((line) => QUOTED.test(line) || ITALIC.test(line))) return null;
  return text;
}
