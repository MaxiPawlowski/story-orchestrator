import { budgetTimer } from "@judge/client";
import { JudgeBusyError, JudgePluginError } from "@judge/gate";
import { JUDGE_PROVIDER_IDS, type JudgeProviderId, type JudgeProviderStatus } from "@judge/providers";
import type { JudgeLane } from "@judge/lanes";
import type { JudgeRequest, JudgeResponse, JudgeTransport } from "@judge/types";
import type { LlamaComplete } from "@judge/llamaLogprob";
import { getContext } from "./context";
import { importSTModule } from "./modules";
import { couldNot, wrote, type WriteResult } from "@utils/writeResult";
import { isRecord } from "@utils/guards";

export const JUDGE_PLUGIN_ID = "story-orchestrator-judge";
export const JUDGE_PLUGIN_BASE = `/api/plugins/${JUDGE_PLUGIN_ID}`;
export const JUDGE_SECRET_KEY = "typesafe_api_key";

export interface JudgeStatus {
  configured: boolean;
  model: string | null;
  keySource: string | null;
  pluginVersion: string | null;
  maxInFlight?: number | null;
  providers?: Partial<Record<JudgeProviderId, JudgeProviderStatus>>;
}

const readProviders = (value: unknown): Partial<Record<JudgeProviderId, JudgeProviderStatus>> | undefined => (isRecord(value)
  ? Object.fromEntries(JUDGE_PROVIDER_IDS.map((id) => [id, value[id]]).filter((pair): pair is [JudgeProviderId, Record<string, unknown>] => isRecord(pair[1]))
    .map(([id, row]) => [id, {
      configured: row.configured === true,
      local: row.local === true,
      host: typeof row.host === "string" ? row.host : null,
      ...(typeof row.model === "string" ? { model: row.model } : {}),
      ...(typeof row.modelsDir === "string" ? { modelsDir: row.modelsDir } : {}),
      ...(typeof row.problem === "string" ? { problem: row.problem } : {}),
    }]))
  : undefined);

// public/scripts/secrets.js:349 — writes through /api/secrets/write, clears nothing we own, and the
// server never hands a non-exportable key back to the page (src/endpoints/secrets.js:568).
interface SecretsHostModule {
  writeSecret(key: string, value: string, label?: string, options?: { allowEmpty?: boolean }): Promise<string | null>;
}

const BUSY_STATUSES: ReadonlySet<number> = new Set([429, 529]);

const retryAfterMs = (value: string | null): number | null => {
  if (value === null || !/^\d+$/.test(value.trim())) return null;
  return Number(value.trim()) * 1000;
};

const headers = (): Record<string, string> => (getContext() as unknown as { getRequestHeaders: () => Record<string, string> }).getRequestHeaders();

export async function judgeStatus(): Promise<JudgeStatus | null> {
  try {
    const response = await fetch(`${JUDGE_PLUGIN_BASE}/status`, { method: "GET", headers: headers() });
    if (!response.ok) return null;
    const data = await response.json() as unknown;
    if (!isRecord(data)) return null;
    const providers = readProviders(data.providers);
    return {
      configured: data.configured === true,
      model: typeof data.model === "string" ? data.model : null,
      keySource: typeof data.keySource === "string" ? data.keySource : null,
      pluginVersion: typeof data.pluginVersion === "string" ? data.pluginVersion : null,
      maxInFlight: isRecord(data.limits) && typeof data.limits.maxInFlight === "number" ? data.limits.maxInFlight : null,
      ...(providers ? { providers } : {}),
    };
  } catch {
    return null;
  }
}

async function postToPlugin(path: string, body: unknown, signal?: AbortSignal, use?: string, lane?: JudgeLane): Promise<unknown> {
  const response = await fetch(`${JUDGE_PLUGIN_BASE}${path}`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": "text/plain;charset=UTF-8", "X-SO-Plugin": "1", ...(use ? { "X-SO-Judge-Use": use } : {}), ...(lane ? { "X-SO-Judge-Lane": lane } : {}) },
    body: JSON.stringify(body),
    signal,
  });
  if (BUSY_STATUSES.has(response.status)) throw new JudgeBusyError(response.status, retryAfterMs(response.headers.get("Retry-After")));
  if (!response.ok) throw new JudgePluginError(response.status);
  const data = await response.json() as unknown;
  const queued = response.headers.get("X-SO-Judge-Queue-Ms");
  return isRecord(data) && queued !== null && /^[0-9]+$/.test(queued) ? { ...data, queueMs: Number(queued) } : data;
}

const pluginSystemOne = (path: string): JudgeTransport => async (request: JudgeRequest, options) => {
  const controller = new AbortController();
  const stop = budgetTimer(options.timeoutMs, () => controller.abort());
  // The caller's epoch signal aborts the same controller, so a story load, restart or
  // chat change cancels the request in flight instead of paying for an answer nobody will use.
  const onEpochAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onEpochAbort);
  if (options.signal?.aborted) controller.abort();
  try {
    return await postToPlugin(path, request, controller.signal, options.use, options.lane) as JudgeResponse;
  } finally {
    stop();
    options.signal?.removeEventListener("abort", onEpochAbort);
  }
};

export const judgeTransport: JudgeTransport = pluginSystemOne("/systemone");

export const judgeLocalTransport: JudgeTransport = pluginSystemOne("/providers/systemone-local/systemone");

export const judgeRerankTransport: JudgeTransport = pluginSystemOne("/providers/rerank-local/systemone");

export const judgeLlamaComplete: LlamaComplete = (body, options) => postToPlugin("/providers/llama-logprob/completion", body, options.signal, options.use, options.lane);

export async function writeJudgeSecret(value: string): Promise<WriteResult> {
  const trimmed = value.trim();
  if (!trimmed) return couldNot("the key is empty");
  const secrets = await importSTModule<SecretsHostModule>("/scripts/secrets.js");
  return await secrets.writeSecret(JUDGE_SECRET_KEY, trimmed, "Story Orchestrator judge") ? wrote() : couldNot("SillyTavern refused to store the key");
}
