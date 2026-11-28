export const DECORATIVE_SPACE = /[\u00a0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u2060\u3000\ufeff]/;

export const foldJsonSpaces = (text: string): string => {
  if (!DECORATIVE_SPACE.test(text)) return text;
  let out = "";
  let inString = false;
  let escaped = false;
  for (const char of text) {
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === "\"") inString = false;
      out += char;
      continue;
    }
    if (char === "\"") inString = true;
    out += DECORATIVE_SPACE.test(char) ? " " : char;
  }
  return out;
};

export const normalizeJsonText = (raw: string): string => {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) return foldJsonSpaces(fenced[1]).trim();
  const embedded = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  return foldJsonSpaces(embedded ? embedded[1] : trimmed).trim();
};
