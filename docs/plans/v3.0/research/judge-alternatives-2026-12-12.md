# Judge alternatives: research note, 2026-12-12

Scope: what is new since the prior judge research (v2.2 01, v2.4 07, v2.6 12 survey and matrix, v2.8 14), and what could stand in for TypeSafe Jev while the account answers 402 (no credit, every lane since 2026-12-08 00:17Z, `v3.0/86` §1). Read-only: nothing was downloaded, no sign-ups. URLs were read 2026-12-12 unless a date is given. "Unverified" means I found no primary source for the claim.

## 0. Prior state (not redone)

- **2026-09-30, v2.6 12 Phase 0/A:** the provider seam was built (`typesafe`, `llama-logprob`). Survey families were Jev on other hosts, logprob LLMs, NLI, reward models and CLI harness models.
- **2026-10-03, v2.6 12 Phase B:** Artemis-logprob met the floor ×2 on 6 uses on an idle pod. It was then withdrawn after T6-2: under play load the routed uses answered typed, warden and stall 0/96, and memoryPairs 26/58. Lesson: **a judge that shares the RP model's GPU slot fails.** The NLI column was deferred by the owner.
- **2026-10-03, v2.8 14 research (jevbench v1.4.2.2):**
  - NLI and zero-shot classifiers scored 0.46–0.71 on the judge tier, against 0.88–0.95 for 4B decision models.
  - Decided order: A1 local systemone, then A2 NLI, then A3 logprob on its own slot.
  - Cloud LLMs offline only (A4).
  - Same-Jev hosts (A5) deferred to v3.0 §05.5, with the reopen trigger "TypeSafe changes price, limits or availability". **The 402 is that trigger, in practice.**
  - MCA §2.3: no distilling from Jev answers.
- **2026-10-10 / 10-14, decider-4b v2.1 Q4_K_M:**
  - Only memory-pairs passed (pod, then 3090 full offload).
  - Hardware is not the limit, accuracy is: scene, lore, agency, critic and backgrounds miss, with high option-order flips.
  - On CPU it is 25–60× slower and every use misses its budget.
  - Owner deferred the local judge to v3.0 on 2026-10-14. Plumb-4B is named as the reopen candidate.

## (a) What changed since then

1. **TypeSafe Jev 1.14** (`jev-1.14.0`), released 2026-10-14 ([docs.typesafe.ai/models](https://docs.typesafe.ai/models)).
   - Same price: $0.042 per M input tokens, output free.
   - Context 64k per request / 32k per question; 262k with the `TypeSafe-Danger-Zone-Long-Context` header.
   - Adds image input and a `box` question type.
   - `jev-latest` now points to 1.14.
   - jevbench's live board shows 1.14 slightly *below* 1.13: Capability 75.0 vs 77.1 ([benchmarkheaven.com/jev-models](https://benchmarkheaven.com/jev-models), v1.8.32, 2026-12-12).
   - Our rows pin `jev-1.13.0`, so nothing moves unless we re-pin.
   - Still: no free tier, no open weights, no published self-host ([typesafe.ai](https://typesafe.ai), page dated 2026-12-04). A "$5 free credit" figure appears only on secondary blogs (unverified).
2. **The System One wire is now a multi-vendor standard.** OpenRouter's Decisions API (`POST /api/alpha/decisions`, same `{model, state, questions}` body) serves `typesafe/jev-1.14`, `cloudflare/clef-flash`, `inception/mercury-decide`, `liquid/d1.2` and `d1.2-ultra` ([OpenRouter decisions guide](https://openrouter.ai/docs/guides/features/decisions.md)). Jev 1.13 itself is also on OpenRouter at TypeSafe's price ([openrouter.ai/typesafe/jev-1.13/api](https://openrouter.ai/typesafe/jev-1.13/api)). Vercel AI Gateway lists it too ([vercel.com](https://vercel.com/ai-gateway/models/typesafe-ai/jev)).
3. **Cloudflare Clef / Clef-flash**, open weights under Apache-2.0, released 2026-10-01, blog updated 2026-12-01 ([blog.cloudflare.com/clef-decision-models](https://blog.cloudflare.com/clef-decision-models/)).
   - Backbones: Clef is Qwen3.8-27B, Clef-flash is Qwen3.5-9B, each with a schema head.
   - Latency in Cloudflare's own tests: Clef-flash median 38.8 ms / p95 122.4 ms, against Jev at 524 ms in the same harness.
   - Vendor claim: beats Jev on 7 of 10 Decision Index benchmarks.
   - Hosted price for clef-flash: $0.0342 per M (DeepInfra) or $0.038 (Cloudflare, Prime Intellect), output free ([openrouter.ai/cloudflare/clef-flash](https://openrouter.ai/cloudflare/clef-flash)).
   - Self-host: SGLang serves `/v1/systemone` natively ([HF Cloudflare/clef-flash](https://huggingface.co/Cloudflare/clef-flash)).
4. **Liquid d1-2B** (1.92B, LFM3 backbone), LFM Open License v1.0 ([HF LiquidAI/d1-2B](https://huggingface.co/LiquidAI/d1-2B), LFM3 announced 2026-10-27).
   - Answers in one forward pass, many questions per state (`system_one_batch`).
   - Context 128k; the card says answers get less reliable past 64k.
   - Speed: 5.7 ms per decision on H100; 52 ms for a 5k-token state.
   - Runs through Transformers with its own model code; no GGUF path documented.
   - Hosted as `liquid/d1.2` at $0.02 per M input ([openrouter.ai/liquid/d1.2](https://openrouter.ai/liquid/d1.2)).
5. **jevbench moved to method v1.8, with a crowded field.**
   - The board is now led by 27–31B decision fine-tunes, e.g. Torchcast Decision 31B at Capability 89.5. All too big to sit beside Artemis.
   - The best ≤ 5B entries now edge past Jev's reference row:
     - Torchcast Decision 4B v1.3: 77.5, Apache-2.0, custom server, no GGUF ([HF](https://huggingface.co/torchcast-ai/torchcast-decision-4b)).
     - Jeff-1.1-Qwen-4B: 77.3, CC BY-NC 4.0, 8k input, about 9 GB bf16 ([HF](https://huggingface.co/jgeuter/Jeff-1.1-Qwen-4B)).
     - H2O-Lightning-4B v1.1: 75.0.
     - Cue-Reflex-4B: 64.7, but the board's highest C column at 87.4.
   - Plumb-4B (65.3) and decider-4b v2 (64.9) have fallen to rank ~110.
   - Caveat: the page's column semantics are muddled; the "C" column is labelled "Cost Score" but the text says Calibration. Rank order only.
6. **Featherless "Simple Jev"**, Apache-2.0 ([README](https://raw.githubusercontent.com/featherless-ai/simple-jev/main/README.md)).
   - A server that serves `/v1/systemone` over *any* HF model by reading answer-token logits, with the shared prefix prefilled once per request.
   - This is exactly the "A3 batched" design our llama-logprob provider lacked.
   - Its own README says the output is "not calibrated probabilities of correctness."
   - Transformers backend only (no llama.cpp).
   - Hosted from $0.03 per M (trade press, Sep 2026; unverified on a primary page).
7. **Logprob-capable hosted APIs:**
   - Cerebras: `logprobs` with `top_logprobs` up to 20, plus `json_schema` ([inference-docs.cerebras.ai](https://inference-docs.cerebras.ai/api-reference/chat-completions)).
   - Fireworks: logprobs, default max 5, plus `json_schema` and `grammar` ([docs.fireworks.ai](https://docs.fireworks.ai/api-reference/post-chatcompletions)).
   - **Groq returns 400 on `logprobs`/`top_logprobs`** ([console.groq.com/docs/openai](https://console.groq.com/docs/openai)).
   - DeepInfra and Together logprob support: unverified.
   - Cheapest small chat models on DeepInfra: Llama-3.1-8B at $0.02 / $0.04 per M, Qwen3.5-9B at $0.10 / $0.15 ([deepinfra.com/pricing](https://deepinfra.com/pricing)).
   - These are worse than (2): one request per question means the per-question call fan-out that already killed llama-logprob on lore (42–64 questions per call).
8. **Rerankers for loreSelect.**
   - jina-reranker-v3.5 (0.6B, listwise, one forward pass over many documents, 131k context). Vendor numbers: BEIR 63.20 vs 56.94 for Qwen3-Reranker-0.6B. CC BY-NC 4.0 (fine for a private single user). GGUF exists via its own wrapper ([HF](https://huggingface.co/jinaai/jina-reranker-v3.5), paper 2026-07-20).
   - Qwen3-Reranker-0.6B GGUF works on llama.cpp `/v1/rerank`, but only with "fixed" conversions; early ones returned near-zero scores ([HF cicaba fixed](https://huggingface.co/cicaba/Qwen3-Reranker-0.6B-GGUF-llamacpp-fixed)).
   - Note: jevbench v1.4.2.2 scored Qwen3-Reranker-4B at 0.877 on the judge tier. Fine for ranking, weak for yes/no judgments.
9. **NLI:** nothing new that changes the 2026-10-03 verdict (weak on judge-shaped items). Not re-surveyed in depth.

## (b) Candidates

| Name | Kind | How it answers | Latency | Cost | Fit per use | Risks |
|---|---|---|---|---|---|---|
| Jev 1.13 via OpenRouter | hosted | native System One (same model) | ~ TypeSafe + one hop (unmeasured) | $0.042/M in, same as TypeSafe | all uses; existing rows *should* carry over if the served id maps to `jev-1.13.0` | same vendor behind it; OpenRouter credit; model-id mapping in the mismatch guard; US routing (EU region "not available") |
| Clef-flash (hosted: Cloudflare / DeepInfra via OpenRouter) | hosted | native System One, schema head (softmax per question) | vendor: 39 ms p50 / 122 ms p95 | $0.034–0.038/M | all, tier 1–2 first; lore budget plausible (one forward pass per state) | new p-scale, so per-provider thresholds on a tuning split; vendor-only benchmarks; data policy per host unread |
| Clef-flash (local, SGLang) | local | native `/v1/systemone` | unmeasured on a 3090 | download ~18 GB bf16 | Vast box / test suites only | 9B bf16 does not fit beside Artemis; community GGUFs likely drop the schema head (unverified, treat as unusable) |
| Liquid d1-2B / `liquid/d1.2` | local or hosted | native, batched questions in one pass | 5.7 ms per question on H100; 52 ms for a 5k state | ~4 GB bf16 / $0.02/M hosted | all; lore and loreSelect plausible; local beside Artemis only if ~4–5 GB is free, else CPU (unmeasured) | LFM licence (private use fine; verify terms); Transformers only (Python server); vendor benchmark only |
| Torchcast Decision 4B v1.3 | local | TypeSafe-compatible via its own package | 32 ms median on an A40 | ~10 GB bf16 | all; best small entry on jevbench | custom server; no GGUF; does not fit beside Artemis; head/tail truncation past 16k tokens |
| Jeff-1.1-Qwen-4B | local | decision head, own serving code | 49 ms on H200 | ~9 GB, ≥16 GB GPU stated | all | CC BY-NC; 8k input cap (warden states can exceed it); same VRAM problem |
| Simple Jev server + Qwen3.5-4B or Gemma-4-12B | local | logits over answer labels, prefix shared | unmeasured | 8–24 GB | the A3 "batched logprob" arm, done properly | uncalibrated by design (own README); Transformers only |
| jina-reranker-v3.5 / Qwen3-Reranker-0.6B | local | relevance score (listwise / pointwise) | unmeasured; 0.6B | ~0.6–1.2 GB VRAM or CPU | **loreSelect only** (64 entries in one pass) | needs a mapping from score to `LORE_MIN_P`; CC BY-NC (jina); GGUF conversion traps (Qwen) |
| Cerebras / Fireworks logprob chat | hosted | one-token logprob per question | one call per question | per token | memory-pairs-style 1–2 question uses only | Groq unusable; call fan-out on lore and director; verbalized fallback is off the table |
| decider-4b, Plumb-4B | local | native | measured: decider 102 ms p50 on 3090 | 2.7–8 GB | memory-pairs only (decider) | superseded on jevbench; decider failed every other floor |

Uses note: beatSame, divergence, directorCritic and wardenVoice are not in the v2.6 census. Their fixtures were added later (`beat-same.json` 80 rows, `divergence.json` 64, `director-critic.json` 49, `warden-voice.json` 40), with TypeSafe goldens `*.run1/run2.json`.

## (c) Ranking

1. **Clef-flash, hosted (via OpenRouter Decisions or Cloudflare Workers AI).**
   - Same wire, cheaper than Jev, open weights, so there is an exit path to self-host on Vast.
   - Fastest published latency, which matters most for loreSelect and director on the 1.5 s reply path.
   - Needs a hosted provider row: a TypeSafe-shaped client with a different URL and key. Not `systemone-local`, which is loopback-only.
2. **Liquid d1-2B: local where it fits, hosted `liquid/d1.2` otherwise.**
   - The only strong decision model small enough to plausibly share the 3090 with Artemis, or to run on CPU.
   - Batches every question of a state in one pass, which addresses the per-question failure that killed llama-logprob.
   - Measure its CPU latency before anything else.
3. **Jev 1.13 via OpenRouter (A5 reopened).**
   - Cheapest path back to today's calibrated behaviour, *if* the OpenRouter balance is the thing that is funded.
   - It does not fix the dependency on one vendor's model, and costs the same.
   - Only needs equivalence checks on a couple of uses (stall, agency per v2.8 14), not full re-calibration.
4. **Reranker for loreSelect (jina-reranker-v3.5, or a fixed Qwen3-Reranker-0.6B GGUF on llama.cpp).**
   - A different contract (a score per entry), but loreSelect is the use every per-question provider failed on budget (23–35 ms per question allowed).
   - Small enough to sit beside Artemis.
5. **Torchcast Decision 4B v1.3 on the Vast box**, as a local ceiling column for test suites. Not a play-time route on this PC (VRAM).

Not recommended: Groq (no logprobs); per-question logprob chat APIs (fan-out); NLI (unchanged verdict); the 27–31B leaders (VRAM, and Artemis owns the slot).

## (d) Test plan sketch

Use the existing pieces unchanged:
- **Matrix runner:** `scripts/spike/typesafe/matrix.mts`, serial, with `--runs 2 --rotate --holdout` and a preregistration note per arm under `test/measurements/…`.
- **Floors and twins:** each fixture's floors are never retuned; held-out twins must also pass.
- **Thresholds:** per-provider thresholds are fitted only on a tuning split and frozen before held-out rows are read.
- **Budget:** p95 within the use's budget.
- **Load:** the RP play-load check before a row is routable (≥ 95 % answered, p95 inside budget, ST reply latency moves ≤ 10 %).
- **Rows:** `JUDGE_READINESS_BY_PROVIDER[<provider>][use]` with `measuredOn` set to the served model id.
- **Licence:** gold labels only (MCA §2.3). TypeSafe cannot be re-run while it returns 402, so the comparison column is the recorded goldens (`test/goldens/judge/*.calibration.json`, `*.run1/run2.json`).

**Calibrate first: the 9 live uses, cheapest and highest-value first.**
1. Tier 1, yes/no on one text:
   - houseRules: `house-rules` 20 rows, `adolion-house-rules` 25. Private campaign text: hosted arms only after checking the provider's retention terms, or skip the adolion fixture for hosted arms.
   - wardenVoice: `warden-voice` 40.
   - warden / continuity: `continuity` 23 + holdout 5.
   - beatSame: `beat-same` 80, p95 ≤ 3000 ms.
   - directorCritic: `director-critic` 49.
2. Tier 2, choice:
   - director: `director` 25, floor 0.85, 1500 ms.
   - divergence: `divergence` 64, p95 ≤ 4000.
   - typedExtraction: `typed` 55, answered ≥ 0.95.
3. Tier 3, ranking:
   - lore / loreSelect: `lore` 11 + `lore-holdout` 4, `lore-relevance` 17 (precision@4 ≥ 0.85, tie rate ≤ 0.05), 1500 ms.
   - The lore twin has only 4 rows, below the ≥ 20-row rule: write a bigger twin before a lore row counts.
4. memory-pairs: keep as the cross-provider sanity row (decider already passes it).

**Per-candidate needs:**

| Candidate | Key or account | Download | VRAM / where | Code |
|---|---|---|---|---|
| Clef-flash hosted | OpenRouter key (or Cloudflare account and token); owner enters it in ST secrets | none | none | new hosted provider id in `judge/providers.ts` + plugin `PROVIDERS` row (URL, key name, model id), served-id mapping; privacy notice row |
| `liquid/d1.2` hosted | OpenRouter key | none | none | same provider row, other model id |
| Jev 1.13 via OpenRouter | OpenRouter key | none | none | same row; map the served id to `jev-1.13.0` or record new rows |
| d1-2B local | none | ~4 GB bf16 + Python env (owner OK + `df -h /c`, models under `C:/dev/models`) | 3090 beside Artemis if ≥ ~5 GB free (measure), else CPU; tray entry required | small adapter in `scripts/local/judgeServer.py` (`system_one_batch` backend); `systemone-local` URL |
| Clef-flash / Torchcast 4B local | none | ~18 GB / ~10 GB | Vast box (one 3090 each) through the existing tunnel pattern | SGLang `/v1/systemone` works as is with `systemone-local`; Torchcast needs a proxy backend |
| Reranker | none | ~0.6–1.2 GB | 3090 beside Artemis, or CPU | new contract (`rerank`) or a mapping to Noul p, scoped to loreSelect; needs its own preregistered mapping |

**Order:**
1. Hosted Clef-flash and d1.2 on tier 1 and tier 2, ×2 with rotation: about 200 requests per pass, a few cents.
2. Lore tier, once the twin is bigger.
3. d1-2B CPU and 3090-headroom latency probe.
4. Reranker on lore-relevance.
5. Play-load check on whatever passes.

## Unresolved questions

- Does the owner want a second hosted vendor (an OpenRouter key) at all, or a local-only route?
- Can `houseRules` and other Adolion-derived fixtures go to a hosted non-TypeSafe provider? Check each host's retention terms first.
- Re-pin to Jev 1.14 when TypeSafe is topped up, or stay on 1.13?
- How much VRAM is actually free beside Artemis at 32k context? Needed before choosing between d1-2B on the GPU and on the CPU.
