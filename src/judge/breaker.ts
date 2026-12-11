import { JUDGE_BREAKER_COOL_MS, JUDGE_BREAKER_ERRORS, JUDGE_FINAL_COOL_MS } from "./policy";
import type { JudgeFallback } from "./types";

export type JudgeBreakerReason = "quota" | "auth" | "errors";

export interface JudgeBreakerState {
  reason: JudgeBreakerReason;
  until: string;
  status?: number;
}

export interface JudgeBreaker {
  current(now: number): JudgeBreakerState | null;
  observe(outcome: { answered: boolean; fallback?: JudgeFallback; status?: number }, now: number): JudgeBreakerState | null;
}

const FINAL: Partial<Record<JudgeFallback, JudgeBreakerReason>> = { quota: "quota", auth: "auth" };

export function createJudgeBreaker({ errors = JUDGE_BREAKER_ERRORS, coolMs = JUDGE_BREAKER_COOL_MS, finalMs = JUDGE_FINAL_COOL_MS } = {}): JudgeBreaker {
  let open: (JudgeBreakerState & { untilMs: number }) | null = null;
  let failures = 0;
  const trip = (reason: JudgeBreakerReason, ms: number, now: number, status?: number) => {
    open = { reason, until: new Date(now + ms).toISOString(), untilMs: now + ms, ...(status !== undefined ? { status } : {}) };
    return breakerView(open);
  };
  return {
    current(now) {
      if (open && open.untilMs <= now) {
        failures = open.reason === "errors" ? errors - 1 : 0;
        open = null;
      }
      return open ? breakerView(open) : null;
    },
    observe({ answered, fallback, status }, now) {
      if (answered) {
        failures = 0;
        open = null;
        return null;
      }
      const final = fallback ? FINAL[fallback] : undefined;
      if (final) return trip(final, finalMs, now, status);
      if (fallback !== "error") return null;
      failures += 1;
      return failures >= errors ? trip("errors", coolMs, now, status) : null;
    },
  };
}

const breakerView = ({ reason, until, status }: JudgeBreakerState): JudgeBreakerState => ({ reason, until, ...(status !== undefined ? { status } : {}) });
