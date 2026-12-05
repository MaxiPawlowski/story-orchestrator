export interface GluedCapitalResult {
  text: string;
  tokens: number;
}

const GLUED = /(?<![\p{L}\p{N}'’-])(\p{Ll}{3,})\p{Lu}(?:([ \t]+)(?=\1(?!\p{L}))|(?=[\s.,;:!?…"”*)\]—–]|$))/gu;

export const repairGluedCapitals = (text: string): GluedCapitalResult | null => {
  let tokens = 0;
  const out = text.replace(GLUED, (_match, word: string, doubled?: string) => {
    tokens += 1;
    return doubled ? "" : word;
  });
  return tokens ? { text: out, tokens } : null;
};
