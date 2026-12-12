export type EmptyLabelRule = "empty-before-comma" | "empty-after-colon" | "empty-label-line";

export interface EmptyLabel {
  rule: EmptyLabelRule;
  line: number;
  text: string;
}

const INLINE_RULES: ReadonlyArray<readonly [EmptyLabelRule, RegExp]> = [
  ["empty-before-comma", /\(\s*,/],
  ["empty-after-colon", /:\s*[,.)]/],
];

const LABEL_LINE = /^\s*(?:[-*\u2022]\s*)?\p{L}[^:\n]{0,48}:\s*$/u;

export const emptyLabels = (text: string): EmptyLabel[] => {
  const lines = text.split(/\r?\n/);
  return lines.flatMap((line, index) => {
    const inline = INLINE_RULES.filter(([, pattern]) => pattern.test(line)).map(([rule]) => ({ rule, line: index + 1, text: line }));
    const next = lines[index + 1];
    const bare = LABEL_LINE.test(line) && (next === undefined || next.trim() === "") ? [{ rule: "empty-label-line" as const, line: index + 1, text: line }] : [];
    return [...inline, ...bare];
  });
};
