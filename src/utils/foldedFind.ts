import { foldTerm } from "./termPresent";

export interface FoldedText {
  folded: string;
  starts: number[];
  ends: number[];
}

const SEGMENT = /\P{M}\p{M}*|\p{M}+/gu;

export const foldWithMap = (text: string): FoldedText => {
  const starts: number[] = [];
  const ends: number[] = [];
  let folded = "";
  for (const match of text.matchAll(SEGMENT)) {
    const at = match.index ?? 0;
    const piece = foldTerm(match[0]);
    for (let index = 0; index < piece.length; index += 1) {
      starts.push(at);
      ends.push(at + match[0].length);
    }
    folded += piece;
  }
  return { folded, starts, ends };
};

export const foldedSpans = (text: string, needle: string): Array<[number, number]> => {
  const target = foldWithMap(needle).folded;
  if (!target) return [];
  const map = foldWithMap(text);
  const found: Array<[number, number]> = [];
  for (let at = map.folded.indexOf(target); at >= 0; at = map.folded.indexOf(target, at + 1)) {
    const last = at + target.length - 1;
    const splitsHead = at > 0 && map.starts[at - 1] === map.starts[at];
    const splitsTail = last + 1 < map.folded.length && map.starts[last + 1] === map.starts[last];
    if (!splitsHead && !splitsTail) found.push([map.starts[at], map.ends[last]]);
  }
  return found;
};

export const foldedFind = (text: string, needle: string): [number, number] | null => foldedSpans(text, needle)[0] ?? null;
