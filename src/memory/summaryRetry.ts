export const SHORTER_SHARE = 0.65;
export const WORDS_PER_TOKEN = 0.75;
export const SHORTER_MIN_WORDS = 40;

export type SummaryRetry = { kind: "keep"; names: string[] } | { kind: "shorter"; words: number };

export const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

export interface ShorterSize {
  budgetTokens: number;
  draft?: string | null;
  limitWords?: number;
}

export const shorterWords = ({ budgetTokens, draft, limitWords }: ShorterSize): number => {
  const drafted = draft ? wordCount(draft) : 0;
  const base = drafted >= SHORTER_MIN_WORDS ? drafted : Math.floor(budgetTokens * WORDS_PER_TOKEN);
  const bounded = limitWords ? Math.min(base, limitWords) : base;
  return Math.max(SHORTER_MIN_WORDS, Math.round(bounded * SHORTER_SHARE));
};

export const keepLine = (names: readonly string[]): string => `The last draft dropped names only the existing summary holds. Keep each of them: ${names.join(", ")}.`;

export const shorterLine = (words: number): string => `The last draft was cut off or ran too long. Write a shorter one: at most ${words} words, ending on a full sentence.`;

export const retryLine = (retry: SummaryRetry): string => (retry.kind === "keep" ? keepLine(retry.names) : shorterLine(retry.words));

export const withRetryLine = (prompt: string, retry: SummaryRetry | null): string => (retry ? `${prompt}\n\n${retryLine(retry)}` : prompt);

export const shorterRetry = (size: ShorterSize): { kind: "shorter"; words: number } => ({ kind: "shorter", words: shorterWords(size) });
