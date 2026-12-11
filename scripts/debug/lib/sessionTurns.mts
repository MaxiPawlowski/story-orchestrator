export const nextScriptLine = (lines: readonly string[], at: number): string => lines[((at % lines.length) + lines.length) % lines.length];

export function turnsStop({ played, maxTurns, boundary, untilBoundary }: { played: number; maxTurns: number; boundary: number | null; untilBoundary: number | null }): string | null {
  if (untilBoundary !== null && boundary !== null && boundary >= untilBoundary) return `boundary ${boundary} reached ${untilBoundary}`;
  if (played >= maxTurns) return untilBoundary === null ? `played ${played} line(s)` : `--max-turns ${maxTurns} ran out before boundary ${untilBoundary}`;
  return null;
}

export function rowBoundary(row: unknown, previous: number | null): number | null {
  const boundary = (row as { boundary?: unknown } | null)?.boundary;
  if (typeof boundary === 'number' && Number.isFinite(boundary)) return boundary;
  const to = (boundary as { to?: unknown } | null)?.to;
  return typeof to === 'number' && Number.isFinite(to) ? to : previous;
}

export const KEPT_TURN_PROBLEM = /^no reply( text)?:/;

export const DEFAULT_MAX_KEPT_STREAK = 3;

export function turnOutcome(row: unknown): 'ok' | 'kept' | 'failed' {
  const value = row as { ok?: unknown; problems?: unknown } | null;
  if (!value) return 'failed';
  if (value.ok !== false) return 'ok';
  const problems = Array.isArray(value.problems) ? value.problems.map(String) : [];
  return problems.length > 0 && problems.every((problem) => KEPT_TURN_PROBLEM.test(problem)) ? 'kept' : 'failed';
}

export function keptStreakStop(streak: number, maxStreak: number): string | null {
  return streak >= maxStreak ? `${streak} turn(s) in a row came back with no reply text (backend down?)` : null;
}
