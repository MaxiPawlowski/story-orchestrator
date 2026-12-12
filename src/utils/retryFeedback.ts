export const RETRY_ISSUES_MAX = 16;
export const RETRY_ISSUE_CHARS = 160;

const flatten = (issue: string): string => issue.replace(/\s+/g, " ").trim();

const clip = (text: string): string => (text.length > RETRY_ISSUE_CHARS ? `${text.slice(0, RETRY_ISSUE_CHARS - 1)}…` : text);

export const boundRetryIssues = (issues: readonly string[]): string[] => {
  const shown = issues.map(flatten).filter(Boolean);
  const kept = shown.length > RETRY_ISSUES_MAX ? shown.slice(0, RETRY_ISSUES_MAX - 1) : shown;
  const quoted = kept.map((issue) => JSON.stringify(clip(issue)));
  return shown.length > RETRY_ISSUES_MAX ? [...quoted, `(${shown.length - kept.length} more issues not shown)`] : quoted;
};

export const retryIssueText = (issues: readonly string[]): string => boundRetryIssues(issues).join("; ");
