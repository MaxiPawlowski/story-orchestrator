import { laneReserve, type JudgeLane } from "./lanes";
import { JUDGE_BUSY_RETRY_MS, JUDGE_DEFAULT_MAX_IN_FLIGHT } from "./policy";

export class JudgeBusyError extends Error {
  constructor(readonly status: number, readonly retryAfterMs: number | null = null) {
    super(`judge plugin busy (${status})`);
    this.name = "JudgeBusyError";
  }
}

export class JudgeGateCancelledError extends Error {
  constructor() {
    super("judge call cancelled while queued");
    this.name = "AbortError";
  }
}

export const isJudgeBusy = (error: unknown): error is JudgeBusyError => error instanceof JudgeBusyError;

export class JudgePluginError extends Error {
  constructor(readonly status: number) {
    super(`judge plugin ${status}`);
    this.name = "JudgePluginError";
  }
}

type PluginFallback = "timeout" | "unavailable" | "auth" | "too-large" | "quota";

const PLUGIN_FALLBACKS: Readonly<Record<number, PluginFallback>> = { 504: "timeout", 409: "unavailable", 401: "auth", 402: "quota", 413: "too-large" };

export const judgeErrorStatus = (error: unknown): number | undefined => (error instanceof JudgePluginError || error instanceof JudgeBusyError ? error.status : undefined);

export const pluginFallback = (error: unknown): PluginFallback | null => (error instanceof JudgePluginError ? PLUGIN_FALLBACKS[error.status] ?? null : null);

export interface JudgeGate {
  acquire(signal?: AbortSignal, lane?: JudgeLane): Promise<() => void>;
  setCapacity(capacity: number): void;
  capacity(): number;
  inFlight(): number;
  queued(): number;
  backoff(attempt: number, signal?: AbortSignal): Promise<void>;
  coolFor(ms: number): void;
  coolingFor(): number;
}

interface Waiter {
  grant: (release: () => void) => void;
  lane: JudgeLane;
  signal?: AbortSignal;
  onAbort?: () => void;
}

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) {
    reject(new JudgeGateCancelledError());
    return;
  }
  const onAbort = () => { clearTimeout(timer); reject(new JudgeGateCancelledError()); };
  const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, ms);
  signal?.addEventListener("abort", onAbort, { once: true });
});

const validCapacity = (value: number) => (Number.isFinite(value) && value >= 1 ? Math.floor(value) : JUDGE_DEFAULT_MAX_IN_FLIGHT);

export function createJudgeGate(options: { capacity?: number; retryMs?: number; wait?: (ms: number, signal?: AbortSignal) => Promise<void>; now?: () => number } = {}): JudgeGate {
  let limit = validCapacity(options.capacity ?? JUDGE_DEFAULT_MAX_IN_FLIGHT);
  let running = 0;
  let coolUntil = 0;
  const now = options.now ?? Date.now;
  const waiting: Waiter[] = [];
  const wait = options.wait ?? sleep;
  const retryMs = options.retryMs ?? JUDGE_BUSY_RETRY_MS;

  const release = () => {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      running -= 1;
      drain();
    };
  };

  const fits = (lane: JudgeLane) => running < limit - (lane === "background" ? laneReserve(limit) : 0);

  const nextIndex = () => {
    const path = waiting.findIndex((waiter) => waiter.lane === "path");
    if (path >= 0) return fits("path") ? path : -1;
    return waiting.length && fits("background") ? 0 : -1;
  };

  const drain = () => {
    for (let index = nextIndex(); index >= 0; index = nextIndex()) {
      const [next] = waiting.splice(index, 1);
      if (next.onAbort) next.signal?.removeEventListener("abort", next.onAbort);
      running += 1;
      next.grant(release());
    }
  };

  return {
    acquire(signal, lane = "path") {
      if (signal?.aborted) return Promise.reject(new JudgeGateCancelledError());
      const ahead = lane === "path" ? waiting.some((waiter) => waiter.lane === "path") : waiting.length > 0;
      if (fits(lane) && !ahead) {
        running += 1;
        return Promise.resolve(release());
      }
      return new Promise((resolve, reject) => {
        const waiter: Waiter = { grant: resolve, lane, ...(signal ? { signal } : {}) };
        if (signal) {
          waiter.onAbort = () => {
            const index = waiting.indexOf(waiter);
            if (index >= 0) waiting.splice(index, 1);
            reject(new JudgeGateCancelledError());
          };
          signal.addEventListener("abort", waiter.onAbort, { once: true });
        }
        waiting.push(waiter);
      });
    },
    setCapacity(capacity) {
      limit = validCapacity(capacity);
      drain();
    },
    capacity: () => limit,
    inFlight: () => running,
    queued: () => waiting.length,
    backoff: (attempt, signal) => wait(retryMs * attempt, signal),
    coolFor(ms) {
      if (Number.isFinite(ms) && ms > 0) coolUntil = Math.max(coolUntil, now() + ms);
    },
    coolingFor: () => Math.max(0, coolUntil - now()),
  };
}
