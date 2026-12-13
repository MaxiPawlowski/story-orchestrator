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

## Local strategy (owner 2026-12-12: "la idea es que corramos el modelo localmente")

Budget today (controller config `C:\dev\tools\story-orchestrator-local\config.json`): one 3090, 24,576 MiB. Artemis 31B
Q4_K_M on profile `fast` (32K context, `--n-gpu-layers auto`, MTP drafter) is estimated at 20,500 MiB, plus the controller's
1,024 MiB GPU reserve: about 3 GiB left, before Windows/desktop use (~1.7 GiB measured idle with no model loaded). The
controller already has the machinery for sharing: profile `sharing` (40 layers on GPU, ~15.5 GB) for ComfyUI, `streamImages`,
the GPU broker, idle restore.

Options, cheapest first (all to be measured, none assumed):
- L1 resident small judge in the free slot. Fits only if the judge is ~2 GB with its runtime: d1-2B in 8-bit (~2 GB) or a
  llama.cpp GGUF if its architecture is supported there (LFM2-family; the decision head must survive conversion), or the
  0.6B reranker (~0.6-1.2 GB) for `loreSelect`. No change to Artemis.
- L2 move a few Artemis layers to RAM permanently (owner's idea): a new profile like `sharing` but with N layers off GPU
  (`--n-gpu-layers all-N`, each layer ~0.3 GB at Q4_K_M), freeing ~1 GB per 3 layers for a resident judge. Cost: decode
  tok/s, measured for N = 4, 8, 12. Prompt cache unaffected.
- L3 shrink Artemis' other VRAM: q8_0 KV cache, or the MTP drafter off (frees its weights + KV, costs decode speed). Both are
  output/speed-changing and go through the controller regression list (`research/feature-impact-controller.md`); q8 KV is
  rating-gated (prior research C7).
- L4 judge on CPU from RAM (no VRAM at all): fine for off-path uses (director critic, divergence, typed reads, house rules)
  if a 2-4K-token prompt answers in < ~2 s; not for `loreSelect` (1.5 s budget per turn).
- L5 swap: judge weights pinned in RAM, copied to VRAM per call. Only works if that VRAM is free at the moment: llama.cpp
  cannot release Artemis layers without a reload, so a per-call swap means L2 (permanent room) or an Artemis reload
  (seconds; rejected for per-turn uses). Kept only as a burst mode between turns, if L1/L2 fail.
Likely shape (Claude, to be confirmed by S1-S3): L1 or L2 for the per-turn uses (`loreSelect`, warden voice), L4 for the
off-path uses, decided per use by measured latency.

Measurement spike (GPU, only while the owner is not playing; owner OK + download space check first):
- S1 exact free VRAM with `fast` loaded at 32K, idle and mid-generation (nvidia-smi + controller telemetry).
- S2 d1-2B footprint and latency: GPU bf16 / 8-bit, CPU; per use prompt sizes; batch of questions per request.
- S3 Artemis decode/prefill tok/s at N = 0, 4, 8, 12 layers off GPU, and with q8 KV / drafter off (no rating claims from
  speed alone).
Then the calibration rows (above) for whichever local mode fits.

## Unresolved questions (owner)

- Hosted arms (OpenRouter key) only as a comparison column, or skip them entirely (owner prefers local)?
- May campaign-derived fixtures (house-rules 25) go to a non-TypeSafe host (check retention terms first), or skip them there?
- Downloads: d1-2B (~4 GB) and a reranker (~1 GB) for the local arms, and the S1-S3 spike on the 3090 (when?)
- Jev pin: stay on 1.13 (calibrated) or re-pin to 1.14 (jevbench slightly lower)?
- Top up TypeSafe meanwhile (fallbacks until any row passes), or wait for this plan?

## Gate record

- 2026-12-12, Claude: downloads (owner OK): `C:\dev\models\judge\d1-2B` (LiquidAI official, 3.8 GB safetensors + remote
  code), `C:\dev\models\judge\qwen3-reranker-0.6b` (cicaba fixed Q8_0 GGUF, 639 MB, sha256 matches SHA256SUMS). d1-2B remote
  code read before running: no subprocess/socket/exec/eval, one env read; runs with HF_HUB_OFFLINE. Env
  `C:\dev\tools\judge-local\venv` (torch 2.11 cu128; the remote code needs transformers 5.19.0 exactly and kernels 0.19.1:
  5.27 and a missing/newer `kernels` both fail at import with `apply_rotary_pos_emb ... use_kernelized_func`).
- S2 CPU (fp32, ~9.6 GB RAM, PC busy with gates + two agents, so an upper bound): median per request 8.1 s (500-token state,
  2 questions), 7.9 s (6), 12.0 s (11); 20.4-22.3 s at 2,000 tokens; 34.3-37.4 s at 4,000. Extra questions are nearly free
  (one pass), state length dominates. Verdict: L4 (judge on CPU) is out for every use, off-path ones included; d1-2B needs the
  GPU (L1/L2). GPU S1-S3 pending (GPU lent to plan 89 renders).
- S1 (2026-12-12, GPU lent back by plan 89): Artemis loaded by the controller (`fast`, 32K, MTP draft) = 23,377 of 24,576
  MiB used (desktop baseline ~2.0 GB): the auto fit fills the card to the 1 GiB reserve, so L1 (a free slot beside Artemis
  as configured) does not exist. Any resident judge needs room made (L2 layers to RAM, or L3).
- S2 GPU alone (bf16, d1-2B; flash attention is absent from the Windows torch build and the model calls the flash kernel
  directly on Ampere: the harness forces the model's own non-flash path `attention._fused = False`, no model file edited):
  weights 3,661 MiB, load 6 s. Median per request: 83 ms (500-token state, 2-11 questions), 146-165 ms (2,000), 336-357 ms
  (4,000). Peak memory 3.8 GB (500), 4.3-4.4 GB (2,000), 5.7-6.0 GB (4,000: the non-flash path grows with the state).
  Answers identical in kind to the CPU run (same picks, P(yes) within 0.01). Verdict: fast enough for every use incl.
  `loreSelect` (1.5 s); needs ~4-4.5 GB of VRAM for states up to ~2K tokens. Next: S3 (Artemis tok/s with layers off GPU)
  to price ~4.5 GB of room (~15 layers at ~0.3 GB) vs the 8-bit/shorter-state alternatives.
- S3 (2026-12-12, stock llama-bench b11888 cu12.4, no MTP drafter, flash attention on, pp2048 / tg128, 2 reps; Artemis
  Q4_K_M = 60 layers, 18.7 GB file, ~0.31 GB per layer; PC also running another session's CPU gates, so absolute numbers
  are pessimistic, the ratio is the point):
  - all 61 on GPU: prefill 1,230 tok/s, decode 36.5 tok/s
  - 4 layers in RAM: 718 / 10.8 (decode -70 %)
  - 8: 541 / 6.4 · 12: 421 / 4.6 · 16: 345 / 3.5
  Verdict: L2 (layers to RAM) is out — a dense 31B decode is bound by the slowest layer's memory bandwidth, and even 4 layers
  (~1.2 GB) cost 70 % of the reply speed. With L1 (no free slot) and L4 (CPU, 8-37 s) also out, d1-2B cannot be a resident
  judge during play as configured. Left: L3 (q8 KV, MTP drafter off, shorter context: unmeasured VRAM, rating-gated / speed
  cost), the 0.6B reranker for `loreSelect` only (~0.7 GB, may fit in the reserve: measure), judging only while Artemis is
  idle/unloaded (calibration and authoring passes), or a second GPU. Owner decision needed.
- L3 (2026-12-12 ~22:00, owner request relayed by the plan 93 session; stopped at the owner's "pausemos el trabajo fuerte de
  gpu"): the controller's real args (`nativeArgs`, profile `fast`) already set `--cache-type-k/v q8_0`, so a "q8 KV" arm
  frees nothing. `bench-controller text` arms (corpus `bench-controller/corpus.json`; temporary `kvq8`/`nomtp` modifiers in
  the v3.0-92-local worktree only) were all cut after 2-3 requests by the harness' RAM floor (other sessions' gates + a CPU
  calibration): decode with MTP 29.8-32.1 tok/s, without MTP 19.5-22.1 (about -33 %). Drafter off is not acceptable.
  So d1-2B cannot be resident beside Artemis on this card.
- Reranker 0.6B Q8 on GPU beside Artemis (owner config, 23,666 MiB used): loads, VRAM 23,870 -> peak 24,048 of 24,576 MiB
  (inside the controller's 1 GiB reserve); 64-entry rerank 733 ms cold / 587 ms warm (inside the 1.5 s `loreSelect` budget).
  Artemis speed probe in that state invalid (decode read 0.0; prefill 563 -> 81 tok/s suggests a shared-memory spill), so not
  proven safe. Morning measure (if quick, after the plan 93 smoke) or CPU reranker (worker measuring tonight).

### Local build (B2-B4), branch `v3.0-92-local`, 2026-12-12 (Claude)

Owner 2026-12-12: the judge runs locally; hosted arms not wanted for now, so **B1 (`openrouter-decisions`) is not built**.
No model was run (GPU lent to another session; CPU d1 already measured above and ruled out, so no CPU smoke load).

Decisions (Claude, from the code):
- **B2 d1-2B is a model under `systemone-local`, not a new provider.** The plugin's `systemone-local` is model-agnostic (served
  id from `/health`), readiness rows already bind provider × served model × use, and only one local slot fits beside
  Artemis anyway, so d1 and decider-4b share port 8095 / `SO_JUDGE_LOCAL_URL` (one at a time; `judge.mjs start` refuses when
  another model holds the port). Served id `d1-2B-b5e57368-<dtype>` (model.safetensors sha256 prefix + dtype, so a bf16 row
  never clears fp32). The decider memory-pairs row therefore never clears d1 (`uncalibrated` before sending,
  `model-mismatch` after an answer); every use stays refused until a d1 row passes. Follow-up when a d1 row passes:
  `ROUTED_READINESS` is keyed by provider, so two models under `systemone-local` need per-model rows then.
- **B3 the reranker is its own provider `rerank-local`** (plugin 1.11.0, `SO_JUDGE_RERANK_URL`, loopback only), offered in
  the UI and kept by `sanitizeJudgeSettings` for `loreSelect` only (`JudgeProviderInfo.routes`); the plugin refuses any
  `x-so-judge-use` but `lore` and any non-noul question before sending. Same System One contract, so `loreSelect` needed
  no runtime change. Server: `judgeServer.py --backend rerank` in front of a stock llama-server
  (`llama-b11889-cuda12.4`, `--embedding --pooling rank --reranking`, ctx/batch/ubatch 8192, `-ngl` from
  `SO_JUDGE_LOCAL_GPU_LAYERS`) on 8097/8098; each question's instructions is a document, the rendered state the query.
  Score -> P(needed) through an isotonic (PAV) map fitted on the tuning split only (`scripts/local/rerankMap.mjs`,
  `scripts/spike/typesafe/rerank-fit.mts`: refuses a held-out fixture, a mapped run, < 20 scores or one class); no map =
  the raw score (the fixed GGUF already answers 0-1). The served id names the map (`...+raw`, `...+iso-<hash>`), so a
  calibration row binds to the map too; answers carry the raw `scores`.
- **B4 lore held-out twin: 22 rows** (4 recorded LH* + 18 neutral LN*, invented world pool `holdout-neutral`, 28 entries,
  34 needed labels). Labelled by the existing rule before any model saw them: needed = the next reply needs the entry's
  specific facts; world overview never needed; no window uses a word of a needed entry's title (asserted in
  `src/judge/lore.test.ts`). The TypeSafe golden replay now covers the LH* rows only; the LN* rows are owed a run.
  Note: `promote.mts lore-holdout` would rewrite the file from the spike data and drop the LN* rows.
- Matrix: arm `rerank-local` (lore, lore-exclusive only; sends `x-so-judge-use: lore`; calls.jsonl keeps `scores`); d1 runs
  as arm `systemone-local` (told apart by served id).
- `judgeModels.mjs`: entries `d1-2b` (venv `C:/dev/tools/judge-local/venv`, folder `C:/dev/models/judge/d1-2B`, offline env,
  `SO_JUDGE_D1_DEVICE`/`SO_JUDGE_D1_DTYPE`, drops to CPU while the controller runs unless `SO_JUDGE_LOCAL_GPU_FORCE=1`) and
  `qwen3-reranker-0.6b` (`SO_JUDGE_RERANK_PORT/LLAMA/MAP`); both `manual` (setup never installs or upgrades the pinned
  transformers 5.19.0 / kernels 0.19.1).
- Tray: two entries added to `C:/dev/tray/items/story-orchestrator.json` (status OK, backup
  `C:/dev/backups/story-orchestrator/tray-story-orchestrator-2026-12-12-plan92.json`); they call scripts that exist on master
  only after this branch merges. Reserved ports 8097/8098 in `laneRange.mts`. Guide `setup/judge.md` + plugin README updated.

Checks: `python scripts/local/judgeServer.py --self-test` ok; node:test scripts/local judge + plugin 80/80, laneRange 6/6;
jest judge/lore/rerank/local-provider green; matrix `--dry` for rerank-local ok and refuses `--use director`; rerank-fit run
on synthetic scores wrote a 6-point map the Python server loads. `npm run gates:quick` first run RED (3 lines over 200
chars: lint + codeHealth S5), fixed and re-checked (eslint, codeHealth + architecture green). Full `npm run gates` (affected, no
`--resume`) on 99b6cb3cb: all green in 716 s (build, test:debug, test-storybook:ci, test:replay, typecheck, lint,
typecheck:test, debug:typecheck, test:release, test:plugin, test 5118 passed / 2 skipped).

Owed:
- S1-S3 GPU spike (owner not playing): free VRAM beside Artemis at 32K; d1-2B GPU bf16 footprint/latency per use; reranker
  latency on GPU and CPU for a 64-entry lore request against the 1.5 s budget; Artemis layers off GPU.
- Calibration rows (GPU, preregistration notes first): d1-2B tier 1-3 (`--arm systemone-local`, served `d1-2B-b5e57368-bfloat16`);
  reranker: raw run on `lore` -> `rerank-fit.mts` -> restart with the map -> `lore` holdout (22 rows) + `lore-relevance`
  (the matrix has no lore-relevance use yet; run through the judge harness) + play-load check.

### Reranker calibration on CPU (loreSelect / lore), 2026-12-12 evening (Claude, coordinator request for the playtest)

GPU unavailable; everything on CPU (`-ngl 0`, llama-server b11889, 8 threads, PC shared with other agents). Notes committed
before each run: `test/measurements/v3.0/92-local-judge/prereg-rerank-tuning.json` (33dca8410),
`prereg-rerank-holdout.json` + map (cb323bd97). Floors and budget unchanged from the fixtures / matrix.

Latency (loreSelect budget 1500 ms per turn):
- Screen straight to llama-server, one real 64-entry lore request (20,758 tokens, about 324 per entry): 1 doc 0.6 s, 8 docs
  4.3 s, 64 docs 35.4 s (busy PC). In the matrix runs one 64-entry request took 11.6-14.8 s (p50 11.8-14.1 s, p95 12.1-26.6 s).
  CPU is ~10-20x over the budget: **MISS** whatever the accuracy. Prefill-bound (~1.5-1.8 ms/token); a GPU slot is the only
  way the budget could hold.

Accuracy (all runs: 2 runs + 1 rotated pass, identical answers every pass, 0 fallbacks, 0 flips):
- Raw (`+raw`) on `lore` (tuning): recall 12/30 (0.40, floor 0.80), precision 12/33 (0.36, floor 0.70), decision AUROC 0.79.
  **MISS.**
- Map `iso-7ed1fa8b` fitted on the raw tuning scores (465 scores, 30 needed, 9 points; only raw > 0.99 reaches p >= 0.6).
- Mapped on `lore` (in-sample, not counted): recall 8/30, precision 8/9.
- Mapped on `lore-holdout` (22 rows, first time asked): recall 4/48 (0.08, floor 0.80), precision 4/4 (1.00, floor 0.70),
  AUROC 0.68. **MISS** (recall).
- `lore-relevance` (17 rows, noul arm only, ordering only, `scripts/spike/typesafe/rerank-relevance.mts`): precision@4
  0.2353 both runs (floor 0.85), tie rate 0 (floor 0.05), nDCG@4 0.56, turn p50 11.7 s / p95 13.3-15.5 s. **MISS.** A first
  attempt asked nothing (the runner ignored the fixture's `poolsFrom`, every case had 0 candidates); fixed with a guard
  that refuses an empty pool, rerun; the empty attempt is not a result.

Verdict: no row passes, so no calibration row was added; `rerank-local` stays refused (`uncalibrated`) for loreSelect.
The ranking itself is weak (AUROC 0.68-0.79, precision@4 0.24), not just the threshold: a better map cannot fix it.
Arm shape not tried (would need a new note, not a retune of this one): document = the entry text alone (not the whole
noul instruction), query = the transcript as text with a task instruction in Qwen3-Reranker's format. Worth one GPU try
only if the GPU spike shows a slot; otherwise the reranker is dropped for loreSelect.

Defects found and fixed on the way: `judge.mjs start` reported the reranker up before llama-server had loaded (the judge
server's `/health` now reads the upstream's, test added); local providers had a fixed 10 s plugin timeout and a 30 s
judge-server timeout (now `SO_JUDGE_LOCAL_TIMEOUT_MS` in the plugin, `SO_JUDGE_RERANK_TIMEOUT_S` → `--upstream-timeout`;
defaults unchanged); the isotonic map clamped ties past its last point, which would have tied top entries (now
(1-1e-6)·map + 1e-6·raw, fixed in f92b48086 before any tuning result was read).

Summaries: `test/measurements/v3.0/92-local-judge/cpu-2026-12-12-*.json`.
