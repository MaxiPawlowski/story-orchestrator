# v3.0 92 — Judge alternatives to TypeSafe: test plan (2026-12-12)

Owner 2026-12-12: "investiguemos en internet alternativas del modelo de typesafe ... prepara un plan para probar". TypeSafe
answers 402 (no credit) since 2026-12-08, so every judge use runs on its fallback. Research (Claude subagent, web, primary
sources with dates; vendor numbers unverified): `research/judge-alternatives-2026-12-12.md`. Prior decisions kept: v2.6 12
(open judge, provider matrix), v2.7 12 (model choice), 2026-10-03 `llama-logprob` withdrawn (0/96 in play, shares Artemis'
slot), NLI too weak (0.46-0.71), decider-4b memory-pairs only, local judge deferred to v3.0 with Plumb-4B (now ~rank 110).

## Candidates (ranked, Claude)

1. Cloudflare **Clef-flash**, hosted (OpenRouter Decisions API or Cloudflare): same request shape as Jev, Apache-2.0 weights
   (exit: self-host on Vast via SGLang `/v1/systemone`), vendor latency 39 ms median vs Jev 524 ms, ~$0.034-0.038 / M input.
2. Liquid **d1-2B**: 1.9B, all questions of a request in one pass; local (3090 slot beside Artemis if ~4-5 GB free, else CPU,
   unmeasured) or hosted `liquid/d1.2` (~$0.02 / M). Transformers only, LFM Open License.
3. **Jev 1.13 via OpenRouter**: same model, other host; quickest return to calibrated behaviour; only an equivalence check.
   Does not remove the single-vendor dependence.
4. **Reranker for `loreSelect`** (Qwen3-Reranker-0.6B "fixed" GGUF on llama.cpp; jina v3.5 is non-commercial): every
   per-question provider missed that use's 1.5 s budget.
5. Ceiling column on the Vast box: Clef-flash self-hosted (~18 GB) or Torchcast Decision 4B (~10 GB, Apache-2.0).
Not pursued: Groq (no logprobs), per-question logprob chat APIs, NLI, 27-31B judges (no room beside Artemis).

## Build (CPU, before any run)

- B1 provider `openrouter-decisions` in `server-plugin/story-orchestrator-judge` (hosted, key from ST secrets only, model id
  per use, same answer contract and `model-mismatch` rule; size limits and 429 handling like `typesafe`).
- B2 `d1-local` backend in the local judge server (`judgeServer.py`), loopback only, like `systemone-local`.
- B3 reranker score contract for `loreSelect` (score -> relevance probability via a fitted map), behind its own provider.
- B4 a larger `lore` held-out twin (>= 20 rows; today 4) so a lore row can count.
Unit tests for each (fake upstream), no calibration claim from them.

## Runs (calibration rows, existing protocol)

Runner `scripts/spike/typesafe/matrix.mts --runs 2 --rotate --holdout`, preregistration note per arm, floors and held-out
twins unchanged, thresholds fitted on the tuning split only, then the play-load check. Baseline = recorded TypeSafe goldens
(TypeSafe cannot be re-run while 402).
- Tier 1: house-rules (20 + campaign 25), warden-voice (40), continuity (23 + 5), beat-same (80), director-critic (49).
- Tier 2: director (25), divergence (64), typed (55).
- Tier 3: lore (after B4), lore-relevance (17) — reranker arm.
Order: Clef-flash hosted and Jev-via-OpenRouter (cheap, minutes) -> d1.2 hosted -> d1-2B local VRAM/latency beside Artemis at
32K (GPU, owner not playing) -> Vast ceiling column with the next suite. A provider is routed for a use only after its row
passes (unchanged rule).

Cost estimate (vendor prices): a full tier 1-3 pass is ~400 rows x 2 runs x ~2 K tokens ≈ 1.6 M input tokens ≈ $0.06 per
hosted model. Downloads: d1-2B ~4 GB (C:\dev\models), reranker ~0.6-1.2 GB (owner OK + space check per AGENTS.md).

## Unresolved questions (owner)

- Add an OpenRouter account/key (typed into ST secrets by the owner) for the hosted arms?
- May campaign-derived fixtures (house-rules 25) go to a non-TypeSafe host (check retention terms first), or skip them there?
- Downloads: d1-2B (~4 GB) and a reranker (~1 GB) for the local arms?
- Jev pin: stay on 1.13 (calibrated) or re-pin to 1.14 (jevbench slightly lower)?
- Top up TypeSafe meanwhile (fallbacks until any row passes), or wait for this plan?

## Gate record

(pending)
