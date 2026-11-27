import { foldTerm } from "@utils/termPresent";
import { NEEDLE_FAMILIES, narrationOf } from "./measures";

export const PROSE_REPAIR_VERSION = 1;

export const DASH_BUDGET = 1;

export const GAZE_BUDGET = 0;

export interface ProseRepairResult {
  text: string;
  found: number;
  repaired: number;
}

interface Edit {
  start: number;
  end: number;
  text: string;
}

const applyEdits = (text: string, edits: readonly Edit[]): string => {
  let out = text;
  for (const edit of [...edits].sort((a, b) => b.start - a.start)) out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
  return out;
};

const spokenMask = (text: string): boolean[] => {
  const narration = narrationOf(text);
  return text.split("").map((char, index) => narration[index] !== char || char === "\"" || char === "“" || char === "”");
};

const touchesSpeech = (mask: readonly boolean[], start: number, end: number): boolean => mask.slice(start, end).some(Boolean);

const DASH = /[ \t]*(?:—|–|--)[ \t]*/g;

const EDGE_BEFORE = /[\n*"“”_([]/;

const EDGE_AFTER = /[\n*"“”_)\].,!?;:…'’]/;

const SENTENCE_END = /[.!?…\n]/;

const SUBJECTS = new Set([
  "he", "she", "they", "we", "i", "you", "it", "there",
  "he's", "she's", "they're", "we're", "i'm", "you're", "it's", "there's", "he'd", "she'd", "they'd", "i'd", "we'd", "you'd",
]);

interface DashUse {
  start: number;
  end: number;
  repairable: boolean;
}

const AUXILIARIES = new Set([
  "is", "are", "was", "were", "has", "have", "had", "isn't", "aren't", "wasn't", "weren't", "hasn't", "hadn't",
  "will", "would", "could", "can", "should", "must", "won't", "wouldn't", "couldn't", "can't", "does", "did", "doesn't", "didn't",
]);

const RELATIVES = new Set(["that", "which", "who", "whom", "whose", "where", "when", "while", "if", "as", "than", "what", "how"]);

const opensClause = (text: string, from: number): boolean => {
  const segment = text.slice(from).split(/[,;:.!?…\n*"“”—–]|--/)[0];
  const words = (segment.match(/[A-Za-z]+(?:['’][a-z]+)?/g) ?? []).map((word) => word.replace("’", "'").toLowerCase());
  if (!words.length) return false;
  if (SUBJECTS.has(words[0])) return true;
  if (AUXILIARIES.has(words[0])) return /^[^.!\n]*\?/.test(text.slice(from));
  for (const word of words.slice(1, 6)) {
    if (RELATIVES.has(word)) return false;
    if (AUXILIARIES.has(word)) return true;
  }
  return false;
};

const dashUses = (text: string, mask: readonly boolean[]): DashUse[][] => {
  const found: DashUse[] = [];
  for (const match of text.matchAll(DASH)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const core = start + match[0].search(/[—–-]/);
    if (mask[core]) continue;
    const before = text[start - 1] ?? "\n";
    const after = text[end] ?? "\n";
    const digits = /\d/.test(before) && /\d/.test(after);
    found.push({ start, end, repairable: !digits && !EDGE_BEFORE.test(before) && !EDGE_AFTER.test(after) && !mask[start - 1] && !mask[end] });
  }
  const uses: DashUse[][] = [];
  for (let index = 0; index < found.length; index += 1) {
    const first = found[index];
    const second = found[index + 1];
    const between = second ? text.slice(first.end, second.start) : "";
    if (first.repairable && second?.repairable && between.trim() && !SENTENCE_END.test(between) && !touchesSpeech(mask, first.end, second.start)) {
      uses.push([first, second]);
      index += 1;
    } else uses.push([first]);
  }
  return uses;
};

const dashReplacement = (text: string, use: DashUse, paired: boolean): Edit => {
  const before = text[use.start - 1] ?? "";
  if (/[,;]/.test(before)) return { start: use.start, end: use.end, text: " " };
  if (!paired && opensClause(text, use.end)) {
    const head = text[use.end];
    return { start: use.start, end: use.end + 1, text: `. ${head.toUpperCase()}` };
  }
  return { start: use.start, end: use.end, text: ", " };
};

export function repairDashes(text: string, budget = DASH_BUDGET): ProseRepairResult {
  const mask = spokenMask(text);
  const uses = dashUses(text, mask);
  let left = Math.max(0, budget - uses.filter((use) => !use[0].repairable).length);
  const edits: Edit[] = [];
  let repaired = 0;
  for (const use of uses) {
    if (!use[0].repairable) continue;
    if (left > 0) {
      left -= 1;
      continue;
    }
    for (const dash of use) edits.push(dashReplacement(text, dash, use.length === 2));
    repaired += use.length;
  }
  const found = uses.reduce((sum, use) => sum + use.length, 0);
  return { text: edits.length ? applyEdits(text, edits) : text, found, repaired };
}

const GAZE_NEEDLES = NEEDLE_FAMILIES.find((family) => family.id === "gaze")?.needles ?? [];

const gazeHits = (span: string): number => {
  const folded = foldTerm(span).toLowerCase();
  return GAZE_NEEDLES.reduce((sum, needle) => sum + (folded.match(new RegExp(needle.source, "giu")) ?? []).length, 0);
};

const POSSESSIVE = "(?:his|her|their|its|your|my|our)";

const GAZE_STATES = [
  "fixed", "locked", "trained", "glued", "narrowed", "lowered", "downcast", "hooded", "sharp", "hard", "cold", "steady", "steely",
  "flat", "distant", "unreadable", "unwavering", "unblinking", "unfocused", "intent", "never", "still", "already", "level",
  "on", "upon", "toward", "towards", "to", "across", "between", "over", "from",
].join("|");

const ABSOLUTE = new RegExp(
  `,[ \\t]+(?:(?:${POSSESSIVE}[ \\t]+(?:[a-z][\\w'-]*[ \\t]+){0,2})?(?:gaze|eyes|stare)[ \\t]+(?:[a-z]+ing|${GAZE_STATES})\\b`
  + `|(?:staring|gazing)[ \\t]+(?:at|into|up|down|out|off|after|toward|towards|past|through)\\b`
  + `|meeting[ \\t]+(?:${POSSESSIVE}|[A-Z][\\w'-]*(?:'s|’s))[ \\t]+(?:gaze|eyes|stare)\\b)`,
  "g",
);

const PHRASE_END = /[,;.!?…*\n"“”_]|—|–|--/;

const CONTINUES = /^,[ \t]+(?:then|and then|or|before|toward|towards|to|back|from|between|across|over|until)\b/i;

const clauseBefore = (text: string, at: number): string => {
  const head = text.slice(0, at);
  const cut = Math.max(...[".", "!", "?", "…", "\n", "*", "\"", "“", "”"].map((mark) => head.lastIndexOf(mark)));
  return head.slice(cut + 1);
};

const endsAsQuestion = (text: string, from: number): boolean => text.slice(from).match(/[.!?…\n]/)?.[0] === "?";

const phraseEnd = (text: string, from: number): number => {
  const rest = text.slice(from);
  const stop = rest.search(PHRASE_END);
  return stop < 0 ? text.length : from + stop;
};

export function repairGaze(text: string, budget = GAZE_BUDGET): ProseRepairResult {
  const mask = spokenMask(text);
  const narration = narrationOf(text);
  const found = gazeHits(narration);
  const candidates: Edit[] = [];
  for (const match of text.matchAll(ABSOLUTE)) {
    const start = match.index ?? 0;
    let end = phraseEnd(text, start + 1);
    while (text[end] === "," && CONTINUES.test(text.slice(end))) end = phraseEnd(text, end + 1);
    const terminator = text.slice(end, end + 2);
    if (/^(?:—|–|--)/.test(terminator)) continue;
    const span = text.slice(start, end);
    if (touchesSpeech(mask, start, end) || endsAsQuestion(text, start) || gazeHits(span) === 0) continue;
    if ((clauseBefore(text, start).match(/[A-Za-z]+/g) ?? []).length < 3) continue;
    if (candidates.some((edit) => start < edit.end)) continue;
    candidates.push({ start, end, text: "" });
  }
  const covered = candidates.reduce((sum, edit) => sum + gazeHits(text.slice(edit.start, edit.end)), 0);
  let left = Math.max(0, budget - (found - covered));
  const edits: Edit[] = [];
  let repaired = 0;
  for (const edit of candidates) {
    if (left > 0) {
      left -= 1;
      continue;
    }
    edits.push(edit);
    repaired += gazeHits(text.slice(edit.start, edit.end));
  }
  return { text: edits.length ? applyEdits(text, edits) : text, found, repaired };
}
