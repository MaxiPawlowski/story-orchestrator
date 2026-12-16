# Reply and read model fit, 2026-12-13

Owner asked whether the current harness favors a generalist. Codex recommendation only.
Keep the current baseline. No change or run approved by this review.

[v2.7 12](../v2.7/12-model-choice.md) records a blind tie between Artemis v1.1 and v1.2,
with working thinking favoring v1.1. Those experiments do not establish the effect of
specialization under today's harness. [87](87-product-direction-2026-12-11.md) reports
strong voices alongside state and timing failures. Check what the model saw first.

Compare [Artemis v1.1](https://huggingface.co/TheDrummer/Artemis-31B-v1.1) with its
[instruction-tuned parent](https://huggingface.co/google/gemma-4-31B-it). Pair prompts
from the same points across chats. Match quantization, template, context, thinking,
inner voice, budgets and judge availability. Verify the served prompt and effective
settings. Separate fixed settings from any later per-model tuning on held-out points.

- Replay identical read windows through each model. Score grounded state changes,
  unsupported claims, audience errors, missed facts, refusals, format and latency.
- Blind-rate replies on identical frozen states. Cross model with full vs reduced
  optional prose direction. Keep facts, safety, audience, agency and state identical.
  Compare the change in preference between harness conditions. Track character voice,
  subtext, initiative, player agency, continuity, guidance adherence and refusals.
- Confirm promising results in multi-turn play on isolated lanes. Include active context
  near the local limit and report p50/p95 wait, cache behavior and VRAM. A split winner
  needs an affordable routing strategy on one 3090. Do not assume two resident 31B models.

## Qwen 4 candidate, 2026-12-13

Owner proposed Qwen 4 plus an RP adapter. Codex recommends testing a single resident
[Qwen/Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B) with explicit adapter
selection per request. This tests the deployment choice. The parent comparison above
remains the cleanest way to isolate the Artemis fine-tune.

- Use stock Qwen for reads, ledger, summaries, director and inner beats. Keep thinking
  and inner voice on. Test the final visible reply with no adapter, then
  [StyleTune r256](https://huggingface.co/nchapman/Qwen4-35B-A3B-StyleTune-LoRA)
  at 1.0, then [BaseRP](https://huggingface.co/nkpz/Qwen4-BaseRP-0.1-LoRA) at 0.85.
  StyleTune changes the output head, including token selection during thinking.
  Compare r512 if the lighter version looks promising. Avoid stacking during attribution.
- [AntiSlop v2](https://huggingface.co/Sypher760/Qwen4-35B-A3B-AntiSlop-LoRA)
  mainly targets surface habits. Reserve it for observed problems.
  [Unbound 1.4](https://huggingface.co/nokeepai/Qwen4-35B-A3B-Unbound-LoRA)
  reconstructs from their 1.3 BF16 in q4lora format. Exclude from the stock adapter test.
- [GGML Q4_K_M](https://huggingface.co/ggml-org/Qwen4-35B-A3B-GGUF) is 32.9 GB on disk.
  Lazy n-gram access makes residency a measurement. Check admission, RAM, disk activity,
  32,768 context, GPU reserve, TTFT and full round latency, initially without a drafter.
  Use the Qwen template. Verify effective thinking and stop tokens on Text Completion.
- Local source inspected at C:/dev/tools/src/llama.cpp-b11888-so6, src/models/qwen4exp.cpp
  lines 572 and 666, tools/server/server-context.cpp lines 2068 and 2127–2143 and
  server-common.cpp lines 284–306. The output head uses build_lora_mm. The explicit
  adapter change path can clear a slot. Omission takes a separate path. With adapters
  loaded inactive, send an explicit zero scale for base requests. Include model, adapter
  and scale in cache identity. Check base → RP → base and alternating speakers against
  cold controls with a shared long prefix. Test both cache isolation and reuse on the
  actual binary through the controller before interpreting performance or quality.

## Gate record

- 2026-12-13 Codex. Documentation-only assessment. No downloads, model runs or changes
  to the playtest. Relative reference paths checked. No build gates required.
