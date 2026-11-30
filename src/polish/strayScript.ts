export const STRAY_SCRIPT_MIN_LATIN = 40;

export const STRAY_SCRIPT_LATIN_PER_CHAR = 10;

export interface StrayScriptResult {
  text: string;
  runs: number;
  glosses: number;
}

const LETTERS = "\u1100-\u11FF\u2E80-\u2FDF\u3005-\u3007\u3021-\u3029\u3031-\u3035\u3040-\u30FF\u3130-\u318F\u31F0-\u31FF"
  + "\u3400-\u4DBF\u4E00-\u9FFF\uA960-\uA97F\uAC00-\uD7AF\uD7B0-\uD7FF\uF900-\uFAFF\uFF66-\uFFDC\u{20000}-\u{3134F}";
const MARKS = "\u3000-\u3004\u3008-\u3020\u3030\u303D-\u303F\uFF01-\uFF07\uFF0A-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65";
const RUN = new RegExp(`[${LETTERS}${MARKS}]+`, "gu");
const LETTER = new RegExp(`[${LETTERS}]`, "gu");
const LATIN = /[A-Za-z\u00C0-\u024F]/g;
const GLOSS = /^[ \t]*[(\uFF08]([^()\uFF08\uFF09\n]{1,80})[)\uFF09]/u;
const GLOSS_LATIN = /[A-Za-z]/;
const SPACE_BEFORE = /[\p{L}\p{N},;:.!?]$/u;
const WORD_AFTER = /^[\p{L}\p{N}]/u;
const PUNCT_AFTER = /^[,.;:!?)\]…]/u;

const count = (text: string, pattern: RegExp) => (text.match(pattern) ?? []).length;

const join = (left: string, middle: string, right: string): string => {
  if (middle) return (left && SPACE_BEFORE.test(left) ? `${left} ` : left) + middle + (WORD_AFTER.test(right) ? ` ${right}` : right);
  if (!left) return right.replace(/^[ \t]+/, "");
  if (!right.trim()) return left.replace(/[ \t]+$/, "") + right;
  if (/[ \t]$/.test(left) && /^[ \t]/.test(right)) return left + right.replace(/^[ \t]+/, "");
  if (/[ \t]$/.test(left) && PUNCT_AFTER.test(right)) return left.replace(/[ \t]+$/, "") + right;
  return SPACE_BEFORE.test(left) && WORD_AFTER.test(right) ? `${left} ${right}` : left + right;
};

export const repairStrayScript = (text: string): StrayScriptResult | null => {
  const runs = [...text.matchAll(RUN)].filter((match) => count(match[0], LETTER) > 0);
  if (!runs.length) return null;
  const letters = runs.reduce((sum, match) => sum + count(match[0], LETTER), 0);
  const latin = count(text, LATIN);
  if (latin < STRAY_SCRIPT_MIN_LATIN || letters * STRAY_SCRIPT_LATIN_PER_CHAR > latin) return null;
  let out = text;
  let glosses = 0;
  for (const match of [...runs].reverse()) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const gloss = GLOSS.exec(out.slice(end));
    const kept = gloss && GLOSS_LATIN.test(gloss[1]) && count(gloss[1], LETTER) === 0 ? gloss[1].trim() : "";
    if (kept) glosses += 1;
    out = join(out.slice(0, start), kept, out.slice(kept && gloss ? end + gloss[0].length : end));
  }
  return out === text ? null : { text: out, runs: runs.length, glosses };
};
