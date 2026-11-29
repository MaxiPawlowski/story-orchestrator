import { readTokenUsage } from "./tokenUsage";

describe("token usage from a model answer", () => {
  it("reads OpenAI-style usage first", () => {
    expect(readTokenUsage({ usage: { prompt_tokens: 5, completion_tokens: 6, cost: 0.01 }, tokens_evaluated: 1 })).toEqual({ input: 5, output: 6, costUsd: 0.01 });
    expect(readTokenUsage({ usage: { input_tokens: 7, output_tokens: 8 } })).toEqual({ input: 7, output: 8, costUsd: null });
  });

  it("reads llama-server /completion counts, which ST passes through unchanged", () => {
    expect(readTokenUsage({ content: "x", tokens_evaluated: 900, tokens_predicted: 40 })).toEqual({ input: 900, output: 40, costUsd: null });
  });

  it("falls back to llama-server timings, counting cached prompt tokens as input", () => {
    expect(readTokenUsage({ timings: { prompt_n: 12, cache_n: 88, predicted_n: 3 } })).toEqual({ input: 100, output: 3, costUsd: null });
    expect(readTokenUsage({ timings: { prompt_n: 12, predicted_n: 3 } })).toEqual({ input: 12, output: 3, costUsd: null });
  });

  it("reads Ollama counts", () => {
    expect(readTokenUsage({ prompt_eval_count: 30, eval_count: 9 })).toEqual({ input: 30, output: 9, costUsd: null });
  });

  it("reports unknown, never zero, when nothing is counted", () => {
    expect(readTokenUsage({ content: "x" })).toEqual({ input: null, output: null, costUsd: null });
    expect(readTokenUsage(null)).toEqual({ input: null, output: null, costUsd: null });
    expect(readTokenUsage({ tokens_evaluated: -1, tokens_predicted: "4" })).toEqual({ input: null, output: null, costUsd: null });
  });
});
