import {
  driftKey, driftPicked, JUDGE_DRIFT_RATE, JUDGE_DRIFT_REQUEST_CHARS, JUDGE_DRIFT_SESSION_CAP, JUDGE_DRIFT_USE_CAP,
  type JudgeDriftOffer, type JudgeDriftSample,
} from "./drift";

export interface JudgeDriftSamplerOptions {
  rate?: number;
  sessionCap?: number;
  useCap?: number;
  requestChars?: number;
}

export type JudgeDriftDecision = JudgeDriftSample | "too-large" | "skip" | "capped";

const DRIFT_SKIPPED_USES: ReadonlySet<string> = new Set(["probe"]);

export class JudgeDriftSampler {
  private taken = 0;
  private readonly perUse = new Map<string, number>();
  private readonly rate: number;
  private readonly sessionCap: number;
  private readonly useCap: number;
  private readonly requestChars: number;

  constructor(options: JudgeDriftSamplerOptions = {}) {
    this.rate = options.rate ?? JUDGE_DRIFT_RATE;
    this.sessionCap = options.sessionCap ?? JUDGE_DRIFT_SESSION_CAP;
    this.useCap = options.useCap ?? JUDGE_DRIFT_USE_CAP;
    this.requestChars = options.requestChars ?? JUDGE_DRIFT_REQUEST_CHARS;
  }

  takenThisSession(): number {
    return this.taken;
  }

  offer(offer: JudgeDriftOffer): JudgeDriftDecision {
    if (DRIFT_SKIPPED_USES.has(offer.use) || !offer.chatId) return "skip";
    const requestText = JSON.stringify({ state: offer.request.state, questions: offer.request.questions });
    const key = driftKey(offer, requestText);
    if (!driftPicked(key, this.rate)) return "skip";
    if (this.taken >= this.sessionCap || (this.perUse.get(offer.use) ?? 0) >= this.useCap) return "capped";
    if (requestText.length > this.requestChars) return "too-large";
    this.taken += 1;
    this.perUse.set(offer.use, (this.perUse.get(offer.use) ?? 0) + 1);
    const copy = JSON.parse(requestText) as JudgeDriftSample["request"];
    return {
      key,
      at: offer.at,
      boundary: offer.boundary,
      messageId: offer.messageId,
      use: offer.use,
      ...(offer.families?.length ? { families: [...offer.families] } : {}),
      ...(offer.provider ? { provider: offer.provider } : {}),
      model: offer.model,
      latencyMs: offer.latencyMs,
      request: copy,
      answers: JSON.parse(JSON.stringify(offer.answers)) as JudgeDriftSample["answers"],
    };
  }
}

export const judgeDriftSampler = new JudgeDriftSampler();
