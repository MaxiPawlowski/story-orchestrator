const MAX_CELLS = 2_000_000;

const wordsOf = (text: string): string[] => text.split(/\s+/).filter(Boolean);

const trimmedMiddle = (before: string[], after: string[]): { before: string[]; after: string[] } => {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let end = 0;
  while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1;
  return { before: before.slice(start, before.length - end), after: after.slice(start, after.length - end) };
};

const wordDistance = (before: string[], after: string[]): number => {
  if (!before.length || !after.length) return Math.max(before.length, after.length);
  if (before.length * after.length > MAX_CELLS) return Math.max(before.length, after.length);
  let previous = Array.from({ length: after.length + 1 }, (_, index) => index);
  for (let row = 1; row <= before.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= after.length; column += 1) {
      const swap = previous[column - 1] + (before[row - 1] === after[column - 1] ? 0 : 1);
      current.push(Math.min(previous[column] + 1, current[column - 1] + 1, swap));
    }
    previous = current;
  }
  return previous[after.length];
};

export const editShare = (before: string | null, after: string): number | null => {
  if (before === null) return null;
  const left = wordsOf(before);
  const right = wordsOf(after);
  const longest = Math.max(left.length, right.length);
  if (!longest) return 0;
  const middle = trimmedMiddle(left, right);
  return Math.round((wordDistance(middle.before, middle.after) / longest) * 1000) / 1000;
};
