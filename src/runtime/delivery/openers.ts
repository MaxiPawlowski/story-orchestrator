export const OPENER_WINDOW = 6;
export const OPENER_MIN = 2;
export const OPENER_LIST_MAX = 4;
export const OPENER_MAX_WORDS = 8;

const QUOTE = /"([^"]+)"|“([^”]+)”/;
const FIRST_SENTENCE = /^.*?(?:[.!?…]+(?=\s|$)|[,—–-]+(?=\s|$)|$)/;

export const openerOf = (text: string): string | null => {
  const match = QUOTE.exec(text);
  const spoken = (match?.[1] ?? match?.[2] ?? "").trim();
  const first = (spoken.match(FIRST_SENTENCE)?.[0] ?? "").trim().replace(/[,—–-]+$/, "…");
  const words = first.split(/\s+/).filter(Boolean);
  if (!words.length || !/[A-Za-z0-9]/.test(first)) return null;
  return words.length > OPENER_MAX_WORDS ? `${words.slice(0, OPENER_MAX_WORDS).join(" ")}…` : first;
};

export const openerFrame = (opener: string): string => (opener.toLowerCase().replace(/’/g, "'").match(/[a-z0-9']+/g) ?? []).slice(0, 2).join(" ");

export const recentOpeners = (replies: readonly string[]): string[] => {
  const openers = replies.slice(-OPENER_WINDOW).map(openerOf).filter((opener): opener is string => opener !== null).reverse();
  if (openers.length < OPENER_MIN) return [];
  const frames = new Set<string>();
  return openers.filter((opener) => {
    const frame = openerFrame(opener);
    if (!frame || frames.has(frame)) return false;
    frames.add(frame);
    return true;
  }).slice(0, OPENER_LIST_MAX);
};
