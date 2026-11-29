import { isRecord } from "./guards";

export interface TokenUsage {
  input: number | null;
  output: number | null;
  costUsd: number | null;
}

const count = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null);

const sum = (left: number | null, right: number | null): number | null => (left === null ? null : left + (right ?? 0));

export function readTokenUsage(json: unknown): TokenUsage {
  const body = isRecord(json) ? json : {};
  const usage = isRecord(body.usage) ? body.usage : {};
  const timings = isRecord(body.timings) ? body.timings : {};
  return {
    input: count(usage.prompt_tokens) ?? count(usage.input_tokens) ?? count(body.tokens_evaluated) ?? sum(count(timings.prompt_n), count(timings.cache_n))
      ?? count(body.prompt_eval_count),
    output: count(usage.completion_tokens) ?? count(usage.output_tokens) ?? count(body.tokens_predicted) ?? count(timings.predicted_n) ?? count(body.eval_count),
    costUsd: count(usage.cost),
  };
}
