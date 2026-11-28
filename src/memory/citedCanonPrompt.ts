import type { CanonCheckpoint } from "./canon";
import { CANON_WORD_LIMIT } from "./canon";
import { citationNumbers, citedRowLines, withoutCitations } from "./citations";
import { CANON_PARTS, type CanonPart, type CanonRow, type CanonStatement } from "./citedCanon";

export interface CitedCanonInput {
  storyTitle: string;
  checkpoint: CanonCheckpoint | null;
  rows: readonly CanonRow[];
  previous: readonly CanonStatement[];
  count: number;
}

export const CITED_CANON_HEADER = "Write plain TEXT ONLY. Do NOT continue the roleplay or speak as any character. You are writing a document.";

const PART_LINES: Record<CanonPart, string> = {
  happened: "happened = a key event or resolved thread, in past tense",
  state: "state = where things stand now, at the current checkpoint: an open tension, an active goal",
  fact: "fact = a durable truth about a character or the world",
};

const previousLine = (statement: CanonStatement, numbers: ReadonlyMap<string, number>): string =>
  `${statement.part} | ${statement.text} [${statement.cites.map((id) => `r${numbers.get(id)}`).join(", ")}]`;

export function buildCitedCanonPrompt(input: CitedCanonInput): string {
  const numbers = new Map(input.rows.map((row, at) => [row.id, at + 1]));
  const previous = input.previous.filter((statement) => statement.cites.every((id) => numbers.has(id)));
  return [
    CITED_CANON_HEADER,
    `Write the canon of the story below: at most ${input.count} short statements of what is true, each resting on the numbered notes.`,
    "Base everything strictly on the notes. Do not invent facts. The notes are listed oldest first.",
    "Write one statement per line, in this form:",
    "happened | One sentence. [r1, r3]",
    `Each line starts with its part: ${CANON_PARTS.map((part) => PART_LINES[part]).join("; ")}.`,
    "End every statement with the numbers of the notes it rests on, in brackets, like [r1, r3]. A statement without a note number, or with a number not listed, is removed.",
    "Rules:",
    "- Start from the previous canon below: keep each of its statements that still holds, as written, so a corrected fact stays corrected. Change one only when a newer note says otherwise.",
    "- One thing gets one statement, ending on how it stands now.",
    "- State a lasting condition as of the newest note about it.",
    "- A lasting change between characters counts; the mood of one scene does not.",
    `Keep the whole canon to at most ${CANON_WORD_LIMIT} words. Output only the statement lines. No preamble, no headings.`,
    "",
    `STORY: ${input.storyTitle}`,
    ...(input.checkpoint ? [`CURRENT CHECKPOINT: ${input.checkpoint.name}${input.checkpoint.objective ? ` — ${input.checkpoint.objective}` : ""}`] : []),
    "",
    "NOTES:",
    ...(input.rows.length ? citedRowLines(input.rows.map((row) => row.text.replace(/\s+/g, " ").trim())) : ["(none)"]),
    "",
    "PREVIOUS CANON:",
    ...(previous.length ? previous.map((statement) => previousLine(statement, numbers)) : ["(none)"]),
    "",
    "Output:",
  ].join("\n");
}

export interface CitedCanonParse {
  statements: CanonStatement[];
  written: number;
  dropped: { unlabelled: number; uncited: number; unknown: number; repeated: number; over: number };
}

const LINE = /^\s*(?:[-*•]\s*|\d+[.)]\s*)?\**(happened|state|fact)s?\**\s*[|:]\s*(.+?)\s*$/i;

export function parseCitedCanon(reply: string, rows: readonly CanonRow[], limit: number): CitedCanonParse {
  const dropped = { unlabelled: 0, uncited: 0, unknown: 0, repeated: 0, over: 0 };
  const statements: CanonStatement[] = [];
  let written = 0;
  for (const line of reply.split(/\r?\n/)) {
    const match = LINE.exec(line);
    const numbers = citationNumbers(line);
    if (!match) {
      if (numbers.length) { written += 1; dropped.unlabelled += 1; }
      continue;
    }
    written += 1;
    const text = withoutCitations(match[2]).replace(/^["“]|["”]$/g, "").trim();
    if (!numbers.length || !/\w/.test(text)) { dropped.uncited += 1; continue; }
    if (numbers.some((number) => !Number.isInteger(number) || number < 1 || number > rows.length)) { dropped.unknown += 1; continue; }
    if (statements.some((statement) => statement.text.toLowerCase() === text.toLowerCase())) { dropped.repeated += 1; continue; }
    if (statements.length >= limit) { dropped.over += 1; continue; }
    statements.push({ part: match[1].toLowerCase() as CanonPart, text, cites: [...new Set(numbers)].map((number) => rows[number - 1].id) });
  }
  return { statements, written, dropped };
}
