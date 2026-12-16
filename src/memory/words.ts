const STOP_WORDS: ReadonlySet<string> = new Set((
  "a an the and or of to in on at is was were his her their its as by with for he she they it that this be are has have had " +
  "him them who what why how when where which not no from into about but so do does did will would can could should all any"
).split(" "));

const stem = (word: string): string => {
  const bare = word.replace(/'s$/, "").replace(/'$/, "");
  return bare.length > 3 && bare.endsWith("s") && !bare.endsWith("ss") ? bare.slice(0, -1) : bare;
};

export const contentWords = (text: string): Set<string> =>
  new Set(text.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).map(stem).filter((word) => word !== "" && !STOP_WORDS.has(word)));

export const sharedCount = (a: ReadonlySet<string>, b: ReadonlySet<string>): number => [...a].filter((word) => b.has(word)).length;

export const wordSimilarity = (a: ReadonlySet<string>, b: ReadonlySet<string>): number => {
  if (a.size === 0 || b.size === 0) return 0;
  const shared = sharedCount(a, b);
  return shared / (a.size + b.size - shared);
};

export const wordOverlap = (a: ReadonlySet<string>, b: ReadonlySet<string>): number =>
  (a.size === 0 || b.size === 0 ? 0 : sharedCount(a, b) / Math.min(a.size, b.size));

export const RESTATE_MIN_SHARED_WORDS = 2;
export const RESTATE_MIN_COVERAGE = 0.6;

export const restatesWords = (words: ReadonlySet<string>, text: ReadonlySet<string>): boolean => {
  if (words.size < RESTATE_MIN_SHARED_WORDS) return false;
  const shared = sharedCount(words, text);
  return shared >= Math.max(RESTATE_MIN_SHARED_WORDS, Math.round(words.size * RESTATE_MIN_COVERAGE));
};

export const NEGATION = /\b(?:not|no|never|nobody|none|nothing|nowhere|neither|nor|cannot)\b|n['’]t\b/;

const NUMBER_WORDS = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen "
  + "twenty thirty forty fifty sixty seventy eighty ninety hundred thousand dozen half").split(" ");

const NUMBER = new RegExp(`\\b(?:\\d+(?:[.,]\\d+)?|${NUMBER_WORDS.join("|")})\\b`, "g");

const numbersOf = (text: string): string => [...text.toLowerCase().matchAll(NUMBER)].map((match) => match[0]).sort().join(" ");

const tokensOf = (text: string): string[] => text.replace(/[^\p{L}\p{N}'’ ]+/gu, " ").split(/\s+/).filter(Boolean);

const namePositions = (tokens: readonly string[]): Map<string, number> => {
  const at = new Map<string, number>();
  tokens.forEach((token, index) => {
    const name = token.toLowerCase().replace(/['’]s?$/, "");
    if (/^\p{Lu}/u.test(token) && name !== "i" && !STOP_WORDS.has(name) && !at.has(name)) at.set(name, index);
  });
  return at;
};

const between = (tokens: readonly string[], from: number, to: number): Set<string> =>
  contentWords(tokens.slice(Math.min(from, to) + 1, Math.max(from, to)).join(" "));

const swappedNames = (a: string, b: string): boolean => {
  const tokens = [tokensOf(a), tokensOf(b)];
  const [first, second] = tokens.map(namePositions);
  const shared = [...first.keys()].filter((name) => second.has(name));
  return shared.some((x, index) => shared.slice(index + 1).some((y) => {
    const [ax, ay, bx, by] = [first.get(x), first.get(y), second.get(x), second.get(y)].map((at) => at ?? -1);
    return ax < ay !== bx < by && sharedCount(between(tokens[0], ax, ay), between(tokens[1], bx, by)) > 0;
  }));
};

const NEGATED_SPAN = 3;

const negatedWords = (text: string): Set<string> => {
  const tokens = text.toLowerCase().replace(/[^a-z0-9'’ ]+/g, " ").split(/\s+/).filter(Boolean);
  return new Set(tokens.flatMap((token, at) => (NEGATION.test(token) ? tokens.slice(at + 1, at + 1 + NEGATED_SPAN).map(stem) : [])));
};

const negates = (negated: ReadonlySet<string>, other: string): boolean => {
  const words = contentWords(other);
  return [...negated].some((word) => words.has(word));
};

const flippedPolarity = (a: string, b: string): boolean => {
  const negated = [negatedWords(a), negatedWords(b)];
  if (negated[0].size && negated[1].size) return false;
  return negated[0].size ? negates(negated[0], b) : negates(negated[1], a);
};

export const differentClaims = (a: string, b: string): boolean => {
  if (flippedPolarity(a, b)) return true;
  const numbers = [numbersOf(a), numbersOf(b)];
  return (Boolean(numbers[0]) && Boolean(numbers[1]) && numbers[0] !== numbers[1]) || swappedNames(a, b);
};
