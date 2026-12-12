import { askJudge } from "@judge/client";
import { createJudgeBreaker, type JudgeBreaker, type JudgeBreakerState } from "@judge/breaker";
import type { JudgeDirectorDecision, JudgeDirectorInput } from "@judge/director";
import { directorJudgeEligible, directorOptionCount } from "@judge/directorEligible";
import { createJudgeGate, type JudgeGate } from "@judge/gate";
import { judgeLaneOf, type JudgeLane } from "@judge/lanes";
import { modelVerdict, DIRECTOR_TIMEOUT_MS } from "@judge/policy";
import type { JudgeDriftOffer } from "@judge/drift";
import { DEFAULT_JUDGE_PROVIDER, type JudgeProviderId } from "@judge/providers";
import { judgeRoute, providerCleared, type JudgeServedModels } from "@judge/readiness";
import { judgeUseActive, routedProvider, type JudgeSettings, type JudgeUseKey } from "@judge/settings";
import type { JudgeAnswer, JudgeCallRecord, JudgeFallback, JudgeRequest, JudgeResponse, JudgeResult, JudgeTransport } from "@judge/types";
import type { RunOwnership } from "./runToken";
import { traceLog } from "./traceLog";
import type { TurnStamp } from "./turnTrace";

export interface JudgeStatusLike {
  configured: boolean;
  maxInFlight?: number | null;
  providers?: Partial<Record<string, { configured: boolean }>>;
}

export interface JudgeRuntimeDeps {
  getSettings(): JudgeSettings;
  transport: JudgeTransport;
  providers?: Partial<Record<JudgeProviderId, JudgeTransport>>;
  status(): Promise<JudgeStatusLike | null>;
  record(record: JudgeCallRecord): void;
  context(): { boundary: number; messageId: number };
  // Optional: a caller that supplies none keeps today behaviour.
  ownership: RunOwnership;
  now?: () => number;
  gate?: JudgeGate;
  lanes?: () => boolean;
  drift?: (offer: JudgeDriftOffer) => void;
}

export interface JudgeAskOptions {
  timeoutMs?: number;
  summarize?: (answers: Record<string, JudgeAnswer> | null) => Record<string, number | string>;
  families?: string[];
  lane?: JudgeLane;
}

type AskedIn = { boundary: number; messageId: number } & Partial<TurnStamp>;

const usageOf = (result: JudgeResult) => ({
  ...(result.queueMs !== undefined ? { queueMs: result.queueMs } : {}),
  ...(result.usage?.input_tokens !== undefined ? { inputTokens: result.usage.input_tokens } : {}),
  ...(result.usage?.output_tokens !== undefined ? { outputTokens: result.usage.output_tokens } : {}),
  ...(result.usage?.cost !== undefined ? { cost: result.usage.cost } : {}),
});


export const JUDGE_STATUS_TTL_MS = 60_000;
export const JUDGE_PROBE_TIMEOUT_MS = 5000;

// Owns nothing persisted: the call ring lives in extras.judge and is written through `record`.
// Every call is recorded — a fallback included — so a threshold can be re-tuned from the ring.

interface JudgeSpanInput {
  asked: { turnId: string | null; cause?: string };
  use: string;
  provider: string;
  askedAt: number;
  endedAt: number;
  chatId: string | null | undefined;
  result: JudgeResult;
}

const judgeSpan = ({ asked, use, provider, askedAt, endedAt, chatId, result }: JudgeSpanInput) => {
  const cause = asked.cause ? { cause: asked.cause } : {};
  const span = traceLog.span({
    turnId: asked.turnId, ...cause, kind: "judge", name: use, route: provider, startedAt: askedAt, endedAt, ...(chatId ? { chatId } : {}),
    queueMs: Math.max(0, endedAt - askedAt - result.latencyMs), outcome: result.fallback ?? (result.cached ? "cached" : "ok"),
    tokens: { input: result.usage?.input_tokens ?? null, output: result.usage?.output_tokens ?? null },
  });
  return { turnId: asked.turnId, ...cause, spanId: span.spanId, queueMs: span.queueMs };
};

export class JudgeRuntime {
  private readonly cache = new Map<string, JudgeResponse>();
  private readonly unbilled = new Map<string | null, JudgeCallRecord[]>();
  private readonly providerCaches = new Map<JudgeProviderId, Map<string, JudgeResponse>>();
  private availability: { key: string; at: number; status: JudgeStatusLike | null } | null = null;
  private readonly served: JudgeServedModels = {};
  private readonly gate: JudgeGate;
  private readonly breakers = new Map<JudgeProviderId, JudgeBreaker>();
  private asking = 0;
  private readonly idleWaiters = new Set<() => void>();

  constructor(private readonly deps: JudgeRuntimeDeps) {
    this.gate = deps.gate ?? createJudgeGate();
  }

  enabled(): boolean {
    return this.deps.getSettings().enabled;
  }

  active(use: JudgeUseKey): boolean {
    return judgeUseActive(this.deps.getSettings(), use);
  }

  ridesWarden(use: JudgeUseKey): boolean {
    const settings = this.deps.getSettings();
    return judgeUseActive(settings, use) && providerCleared(routedProvider(settings, "warden"), use, this.served);
  }

  // variants are their own opt-in (count > 1), still behind the master switch.
  expansionSettings(): JudgeSettings["expansion"] | null {
    const settings = this.deps.getSettings();
    return settings.enabled ? settings.expansion : null;
  }

  invalidateStatus() {
    this.availability = null;
  }

  coolingFor(): number {
    return this.gate.coolingFor();
  }

  breakerState(provider: JudgeProviderId = DEFAULT_JUDGE_PROVIDER): JudgeBreakerState | null {
    return this.breakerFor(provider).current((this.deps.now ?? Date.now)());
  }

  private breakerFor(provider: JudgeProviderId): JudgeBreaker {
    const existing = this.breakers.get(provider);
    if (existing) return existing;
    const created = createJudgeBreaker();
    this.breakers.set(provider, created);
    return created;
  }

  private async currentStatus(): Promise<JudgeStatusLike | null> {
    const settings = this.deps.getSettings();
    const key = `${settings.enabled}:${settings.model}`;
    const now = (this.deps.now ?? Date.now)();
    if (this.availability && this.availability.key === key && now - this.availability.at < JUDGE_STATUS_TTL_MS) return this.availability.status;
    const status = await this.deps.status();
    if (typeof status?.maxInFlight === "number") this.gate.setCapacity(status.maxInFlight);
    this.availability = { key, at: now, status };
    return status;
  }

  private async available(provider: JudgeProviderId): Promise<boolean> {
    const status = await this.currentStatus();
    if (provider === DEFAULT_JUDGE_PROVIDER) return Boolean(status?.configured);
    return Boolean(this.deps.providers?.[provider]) && status?.providers?.[provider]?.configured === true;
  }

  private transportFor(provider: JudgeProviderId): JudgeTransport | null {
    return provider === DEFAULT_JUDGE_PROVIDER ? this.deps.transport : this.deps.providers?.[provider] ?? null;
  }

  private cacheFor(provider: JudgeProviderId): Map<string, JudgeResponse> {
    if (provider === DEFAULT_JUDGE_PROVIDER) return this.cache;
    const existing = this.providerCaches.get(provider);
    if (existing) return existing;
    const created = new Map<string, JudgeResponse>();
    this.providerCaches.set(provider, created);
    return created;
  }

  // For the settings self-test: works before the judge is switched on, and records nothing in a chat.
  // Calibration may name a model without mutating install settings — the exact run says which model
  // it asked for, and JudgeResult says which model actually answered.
  probe(request: JudgeRequest, model = this.deps.getSettings().model, provider: JudgeProviderId = DEFAULT_JUDGE_PROVIDER): Promise<JudgeResult> {
    const settings = this.deps.getSettings();
    const transport = this.transportFor(provider);
    if (!transport) {
      const sizes = { stateChars: JSON.stringify(request.state).length, questionCount: Object.keys(request.questions).length };
      return Promise.resolve({ ...sizes, answers: null, model: null, latencyMs: 0, fallback: "unavailable", cached: false });
    }
    const outgoing = provider === DEFAULT_JUDGE_PROVIDER ? { ...request, model } : request;
    return this.tracked(() => askJudge(transport, outgoing, { timeoutMs: Math.max(settings.timeoutMs, JUDGE_PROBE_TIMEOUT_MS), gate: this.gate, use: "probe" }));
  }

  get busy(): boolean { return this.asking > 0; }

  whenIdle(maxWaitMs: number): Promise<boolean> {
    if (this.asking === 0) return Promise.resolve(true);
    return new Promise((resolve) => {
      const done = (idle: boolean) => {
        clearTimeout(timer);
        this.idleWaiters.delete(onIdle);
        resolve(idle);
      };
      const onIdle = () => done(true);
      const timer = setTimeout(() => done(false), maxWaitMs);
      this.idleWaiters.add(onIdle);
    });
  }

  private async tracked<T>(call: () => Promise<T>): Promise<T> {
    this.asking += 1;
    try {
      return await call();
    } finally {
      this.asking -= 1;
      if (this.asking === 0) [...this.idleWaiters].forEach((wake) => wake());
    }
  }

  // So-judge reads the verdict here, so the harness and the page share one map.
  modelVerdict(requested: string | null | undefined, answered: string | null | undefined) {
    return modelVerdict(requested ?? this.deps.getSettings().model, answered);
  }

  servedModels(): JudgeServedModels {
    return { ...this.served };
  }

  private fallbackRecord(use: string, fallback: JudgeFallback, request: JudgeRequest | undefined, context: AskedIn): JudgeCallRecord {
    return {
      ...(context.turnId === undefined ? {} : { turnId: context.turnId }),
      ...(context.cause ? { cause: context.cause } : {}),
      at: new Date((this.deps.now ?? Date.now)()).toISOString(),
      boundary: context.boundary,
      messageId: context.messageId,
      use,
      model: null,
      latencyMs: 0,
      stateChars: request ? JSON.stringify(request.state).length : 0,
      questionCount: request ? Object.keys(request.questions).length : 0,
      fallback,
    };
  }

  recordFallback(use: string, fallback: JudgeFallback, request?: JudgeRequest, context: AskedIn = { ...this.deps.context(), ...traceLog.turnFor() }) {
    this.deps.record(this.fallbackRecord(use, fallback, request, context));
  }

  ask(use: string, request: JudgeRequest, options: JudgeAskOptions = {}): Promise<JudgeResult> {
    return this.tracked(() => this.askOnce(use, request, options));
  }

  private async askOnce(use: string, request: JudgeRequest, options: JudgeAskOptions): Promise<JudgeResult> {
    const settings = this.deps.getSettings();
    // The call belongs to the world it was ASKED in. Both the numbers it is stamped with and
    // the ring it lands in used to be read after the await, so a call started in one chat could be
    // recorded, with the other chat's boundary, in the other chat's ring — and builds its
    // cost and latency report out of these rings.
    const asked = { ...this.deps.context(), ...traceLog.turnFor() };
    const askedAt = (this.deps.now ?? Date.now)();
    const route = judgeRoute(settings, use, this.served);
    const provider = route.provider;
    const routed = { ...(provider === DEFAULT_JUDGE_PROVIDER ? {} : { provider }), ...(options.families?.length ? { families: options.families } : {}) };
    const refuse = (fallback: JudgeFallback): JudgeResult => ({
      answers: null,
      model: null,
      latencyMs: 0,
      stateChars: JSON.stringify(request.state).length,
      questionCount: Object.keys(request.questions).length,
      fallback,
      cached: false,
    });
    if (route.refused) {
      this.deps.record({ ...this.fallbackRecord(use, "uncalibrated", request, asked), ...routed });
      return refuse("uncalibrated");
    }
    const breaker = this.breakerFor(provider);
    const open = breaker.current(askedAt);
    if (open) {
      this.deps.record({ ...this.fallbackRecord(use, "unavailable", request, asked), ...routed, breaker: open });
      return refuse("unavailable");
    }
    const token = this.deps.ownership.mint();
    const transport = this.transportFor(provider);
    if (!transport || !(await this.available(provider))) {
      const owned = token ? this.deps.ownership.check(token) : undefined;
      if (!owned || owned.ok) this.deps.record({ ...this.fallbackRecord(use, "unavailable", request, asked), ...routed });
      return refuse("unavailable");
    }
    const outgoing = provider === DEFAULT_JUDGE_PROVIDER ? { ...request, model: settings.model } : request;
    const lane = this.deps.lanes?.() === false ? "path" : options.lane ?? judgeLaneOf(use);
    const result = await askJudge(transport, outgoing, {
      timeoutMs: options.timeoutMs ?? settings.timeoutMs,
      cache: this.cacheFor(provider),
      gate: this.gate,
      use,
      lane,
      // A story load, restart or chat change cancels this request in flight rather
      // than paying for an answer the token check below will refuse anyway.
      ...(this.deps.ownership.signal ? { signal: this.deps.ownership.signal() } : {}),
      ...(this.deps.now ? { now: this.deps.now } : {}),
    });
    if (result.fallback === "error") this.invalidateStatus();
    const outcome = { answered: Boolean(result.answers), ...(result.fallback ? { fallback: result.fallback } : {}), ...(result.status !== undefined ? { status: result.status } : {}) };
    const tripped = breaker.observe(outcome, (this.deps.now ?? Date.now)());
    if (provider !== DEFAULT_JUDGE_PROVIDER && result.model) {
      this.served[provider] = result.model;
      if (!route.keys.every((key) => providerCleared(provider, key, this.served))) {
        const owned = token ? this.deps.ownership.check(token) : undefined;
        if (!owned || owned.ok) this.deps.record({ ...this.fallbackRecord(use, "model-mismatch", request, asked), model: result.model, latencyMs: result.latencyMs, ...routed });
        return { ...refuse("model-mismatch"), model: result.model, latencyMs: result.latencyMs };
      }
    }
    const endedAt = (this.deps.now ?? Date.now)();
    const traced = judgeSpan({ asked, use, provider, askedAt, endedAt, chatId: token?.chatId, result });
    const record: JudgeCallRecord = {
      at: new Date(endedAt).toISOString(),
      ...traced,
      boundary: asked.boundary,
      messageId: asked.messageId,
      use,
      model: result.model,
      latencyMs: result.latencyMs,
      stateChars: result.stateChars,
      questionCount: result.questionCount,
      ...(result.fallback ? { fallback: result.fallback } : {}),
      ...(result.cached ? { cached: true } : {}),
      ...(result.status !== undefined ? { status: result.status } : {}),
      ...(tripped ? { breaker: tripped } : {}),
      lane,
      ...usageOf(result),
      ...routed,
    };
    // A call whose chat, story or session moved while it ran is not this chat's to record. The
    // answer is still returned — the caller has its own ownership check at ITS write edge, and
    // silently returning null here would look like a judge failure rather than a switch. It was
    // still paid for: the chat that asked is charged, now if it is still open,
    // otherwise on its next recorded call in this page session.
    const owned = token ? this.deps.ownership.check(token) : undefined;
    if (token && owned && owned.ok === false) {
      this.charge({ ...record, discarded: owned.reason }, token.chatId);
      return { ...result, discarded: owned.reason };
    }
    this.settleUnbilled(token?.chatId);
    this.deps.record({ ...record, ...(options.summarize ? { p: options.summarize(result.answers) } : {}) });
    this.offerDrift({ chatId: token?.chatId ?? null, at: record.at, boundary: asked.boundary, messageId: asked.messageId, use, routed, request, result });
    return result;
  }

  private offerDrift({ routed, result, ...call }: { chatId: string | null; at: string; boundary: number; messageId: number; use: string; routed: object; request: JudgeRequest; result: JudgeResult }) {
    if (!this.deps.drift || !result.answers || !result.model || result.cached || result.fallback) return;
    this.deps.drift({ ...call, ...routed, model: result.model, latencyMs: result.latencyMs, answers: result.answers });
  }

  private charge(record: JudgeCallRecord, askedIn: string | null) {
    if (this.deps.ownership.mint().chatId === askedIn) {
      this.deps.record(record);
      return;
    }
    this.unbilled.set(askedIn, [...(this.unbilled.get(askedIn) ?? []), record]);
  }

  private settleUnbilled(chatId: string | null | undefined) {
    if (chatId === undefined) return;
    const owed = this.unbilled.get(chatId);
    if (!owed) return;
    this.unbilled.delete(chatId);
    owed.forEach((record) => this.deps.record(record));
  }

  // null means "take today's chain": the flag is off, the pool is not eligible, or the call failed.
  async director(input: JudgeDirectorInput): Promise<JudgeDirectorDecision | null> {
    if (!this.active("director")) return null;
    if (directorOptionCount(input.candidates, input.allowSilence, input.allowHandBack) < 2) return null;
    if (!directorJudgeEligible(input.candidates, input.allowSilence, input.allowHandBack)) {
      this.recordFallback("director", "no-roles");
      return null;
    }
    const { buildDirectorRequest, decideDirector, directorRecordP } = await import("@judge/director");
    const result = await this.ask("director", buildDirectorRequest(input), {
      timeoutMs: Math.min(this.deps.getSettings().timeoutMs, DIRECTOR_TIMEOUT_MS),
      summarize: (answers) => directorRecordP(answers, answers ? decideDirector(answers, input) : null),
    });
    return result.answers ? decideDirector(result.answers, input) : null;
  }
}
