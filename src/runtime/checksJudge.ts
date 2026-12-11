import type { JudgeBreakerReason } from "@judge/breaker";
import type { Check } from "./checks";

const BREAKER_COPY: Record<JudgeBreakerReason, string> = {
  quota: "The judge's provider answered Payment Required: the account is out of credit. Top it up, then the judge comes back by itself",
  auth: "The judge's provider refused the API key. Save a valid key under Judge",
  errors: "The judge failed several calls in a row",
};

export const JUDGE_UNAVAILABLE_CHECK: Check = {
  id: "judge-unavailable", area: "judge", scope: "install", audience: "author", feature: "judge", severity: "degrades",
  detect: (snapshot) => {
    const breaker = snapshot.judgeBreaker;
    if (!breaker) return null;
    const until = new Date(breaker.until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return {
      consequence: "The judge stopped answering, so every judge use takes its usual path without it until the judge is asked again.",
      detail: `${BREAKER_COPY[breaker.reason]}${breaker.status !== undefined ? ` (HTTP ${breaker.status})` : ""}. No judge calls are sent until ${until}, then one call tries again.`,
      target: { kind: "setting", id: "so-judge-key" },
    };
  },
};
