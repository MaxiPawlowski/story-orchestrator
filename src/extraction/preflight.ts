import type { ContextLimit } from "./inputBudget";

export const PREFLIGHT_MAX_REQUESTS = 3;
export const PREFLIGHT_LIMIT_SHARE = 0.5;

export interface Preflight {
  requests: number;
  tokens: number;
  /** The judgment-model calls the run adds, when a judge use rides on it. */
  judgeCalls?: number;
  covered?: { count: number; of: number };
}

export const withJudgeCalls = (preflight: Preflight, verifying: boolean): Preflight => (verifying ? { ...preflight, judgeCalls: preflight.requests } : preflight);

export type PreflightConfirm = (preflight: Preflight) => Promise<boolean>;

export const preflightNeeded = (preflight: Preflight, contextLimit: ContextLimit): boolean =>
  preflight.requests > PREFLIGHT_MAX_REQUESTS || preflight.tokens > contextLimit.value * PREFLIGHT_LIMIT_SHARE;

const coveredNote = (preflight: Preflight): string => (preflight.covered?.count
  ? ` ${preflight.covered.count} of ${preflight.covered.of} ${preflight.covered.of === 1 ? "message is" : "messages are"} already covered by an earlier memorize pass.`
  : "");

export const preflightMessage = (preflight: Preflight, profile: string): string =>
  `${preflight.requests} ${preflight.requests === 1 ? "request" : "requests"}, about ${Math.round(preflight.tokens).toLocaleString("en-US")} tokens to ` +
    `${profile}${preflight.judgeCalls ? `, and about ${preflight.judgeCalls} judge ${preflight.judgeCalls === 1 ? "call" : "calls"} to TypeSafe` : ""}.${coveredNote(preflight)} Send them?`;
