import type { JudgeDriftOffer, JudgeDriftSample } from "@judge/drift";
import type { JudgeDriftDecision } from "@judge/driftSample";
import type { RunOwnership } from "./runToken";

export interface JudgeDriftHostDeps {
  on(): boolean;
  ownership: RunOwnership;
  store(sample: JudgeDriftSample | "too-large"): void;
  decide?: (offer: JudgeDriftOffer) => Promise<JudgeDriftDecision>;
  defer?: (run: () => void) => void;
}

const lazyDecide = async (offer: JudgeDriftOffer): Promise<JudgeDriftDecision> => (await import("@judge/driftSample")).judgeDriftSampler.offer(offer);

export async function sampleJudgeDrift(deps: JudgeDriftHostDeps, offer: JudgeDriftOffer): Promise<JudgeDriftDecision | "moved"> {
  const token = deps.ownership.mint();
  if (token.chatId !== offer.chatId) return "moved";
  const decision = await (deps.decide ?? lazyDecide)(offer);
  if (decision === "skip" || decision === "capped") return decision;
  if (!deps.ownership.check(token).ok) return "moved";
  deps.store(decision);
  return decision;
}

export const judgeDriftSink = (deps: JudgeDriftHostDeps) => (offer: JudgeDriftOffer): void => {
  if (!deps.on()) return;
  (deps.defer ?? ((run) => { setTimeout(run, 0); }))(() => { sampleJudgeDrift(deps, offer).catch(() => undefined); });
};
