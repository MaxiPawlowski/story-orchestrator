# v3.0 66 log: memory spike, all stages in one place

Running log and index for the memory spike. Design, floors and reviews stay in `66-memory-spike.md`; this file
records what ran, when, on what, with which result, and where the evidence is. Counts only: no campaign text or names.
Every chat window, label and raw answer lives in the private so-sessions tree (`evidence/memory-eval/`).

## Why

Memory is the owner's top quality concern (2026-11-27): the local llama.cpp fork (RAM member cache, MTP) was built partly
to make reads cheap, and that only pays off if the reads store the right things in the right tier without leaking secrets.
The 20-fixture live suite was the only measure and could not separate arms. Owner approved stage 0 on 2026-11-27 and the
stage 1 Vast spend on 2026-11-28.

## Stages

- **Stage 0, diagnosis** (DONE 2026-11-27/28, CPU only): miss taxonomy, a bigger private eval set, replay driver, real arms.
- **Stage 1, measure arms on the real model** (DONE 2026-11-28, Vast 62882574, 2x3090, 3.7 box hours): rows S1-0..S1-5, plan §6.
  No arm passed every declared floor; K4 passed every floor stage 1 can measure (its intents floor needs a product build).
- **Stage 2, adopt** (PREP BUILT 2026-11-28, CPU only, branch `v3.0-66-s2`; not run): K4a as product option `memory.focusedPasses`
  (off), K3a, K2c, K2 held-list finding, declared floors and run plan (66 §8). Box rows wait for a GPU slot.

## Status table

| Item | State | Where |
|---|---|---|
| Miss taxonomy (fixtures) | done: 31/31 traced facts misses are tiering, not recall | 66 §1 |
| Denominator check | done: suite resolves only ~0.3-0.4 differences | 66 §2 |
| Private eval set | done: 313 facts + 162 negatives + 55 secrets, 58 windows, 40 sessions | 66 §3, `evidence/memory-eval/` |
| Baseline on recorded product | done: facts tier 0.41, any tier 0.64 | 66 §3.1 |
| Astra 6.2 review | done: 14 findings, 13 accepted, 1 in part | 66 §7 |
| Replay driver | done, merged (`e74deaade`) | 66 §6.1 |
| Store-clock parity | proven 10/10 (wire 9/9), all reads 28/28, one session | 66 §6.2 |
| Arms K1-K4, A1, D4 | built, merged (`d7e617fcf`); K1 behind `memory.durableField` (off) | 66 §6.2 |
| K2 secret gate on summaries | CPU replay done: 54 of 247 writes cut; Sol: 14/20 control summaries leak, 5 still leak after drop | 66 §6.2 |
| Owner questions 1-4 | decided by Claude for the owner 2026-11-28 | 66 §6.2 |
| Stage 1 rows | done 2026-11-28: control stable; K1 FAIL (stopped x2); K3 FAIL (claims, new-row precision) despite +0.22; K4 measurable floors met (+0.14 headline, +0.12 any tier), intents floor owed; K2 re-ask FAIL (7/20 still leak); A1 = the intents12 cause, D4 neutral | §Stage 1 run log below, 66 §Stage 1 record |
| Stage 2 prep | built (CPU): K4a product option (off) with attribution rule, product = driver proven by selftest; K3a; K2c; floors declared | 66 §8, §Stage 2 run log below |
| K2 held-list coverage | done: 0 of 7 gated leaks had their secret in the held list at the write; gate removes what the list holds | 66 §8.2 |
| R-perm, K2s, memoryVerify scoring | built (CPU), coordinator input from the §9 brainstorm | 66 §8.1 |
| Replay vs product gap (C3) | done: union of ~10 recorded reads a window any tier 0.70; one read 0.42; replay 0.33 | 66 §8.2a |
| Stage 2 rows | not run (~7 box hours planned; Sol steps wait for quota) | 66 §8.4 |

## Timeline

- 2026-10-28: live suite raw answers recorded (5 runs, lane 41, shipped prompt) — the input to the taxonomy.
- 2026-11-27: owner asks for a deep memory review; stage 0 approved. `49740a568` stage 0 (taxonomy, eval tooling, stage 1 plan).
- 2026-11-27: Astra 6.2 review folded (`dfce2134d`). Gates green 921.8 s. Merged `27d66d349`.
- 2026-11-28: replay driver (`c2c8907a4`, branch `v3.0-66-replay`): parity 7/10, not proven. Gates green 1244.6 s. Merged `e74deaade`.
- 2026-11-28: store-clock replay + real arms (`217f45950`, branch `v3.0-66-arms`): parity 10/10 proven; K2 Sol adjudication.
  Gates green 741.4 s. Merged `d7e617fcf`.
- 2026-11-28: owner approves stage 1 spend; Vast 62882574 back up after a queued restart; stage 1 agent started
  (branch `v3.0-66-s1`, worktree `C:\dev\so-66-s1`).
- 2026-11-28 08:10-11:53 UTC: stage 1 on the box (3.7 box hours, ~$1.50 at $0.405/h): S1-0 control x3 per GPU, S1-1 K1 x2 (stop
  rule) + control repeat x3, S1-3 K3 x3 / K4 x3, S1-2/S1-4 K2 drop (CPU) and re-ask (GPU 0) + Sol adjudication, S1-5 live suites
  (A1, D4, control x2 each). Box processes killed 11:53 UTC; instance left running for the coordinator. Sol calls: 2.
- 2026-11-28 12:15-12:40 UTC: approach brainstorm (branch `v3.0-66-brainstorm`, docs only, 66 §9). Astra 6.2 round stopped on the
  opencode usage limit (no proposals; brief kept for a rerun); Claude verified the ten families and measured three offline on stage 1
  answers: R-perm parse rule (`expiration=permanent` -> facts tier) +0.044 / +0.052 headline, 0 calls, claims +3-4 per run;
  self-consistency keeps 8/8 wrong K3 facts (rejected); replay-vs-product gap (any tier 0.33 vs 0.64) unexplained, CPU check owed.
- 2026-11-28 ~16:50 UTC: Astra 6.2 round rerun and folded (branch `v3.0-66-astra`, docs only, 66 §9.5): 27 items, 22 accepted, 5 in part,
  0 rejected. CPU on stage 1 answers: K3 ablation (KEEP only +0.097 over its first pass, +0.044 over R-perm, claims +3; adds +0.129,
  claims +8); re-tier ceiling ~+0.12 over R-perm; first recorded read covering a label alone 0.343 headline (gap is half repetition,
  half single-read); scorer counts rejected DELTA rows in any tier (8-13/run, no ranking change); session-tier `character=` rows are
  not hidden in the product (K4a attribution rule writes them); R-perm behind an evidence gate rejected. Stage 3 list ~10.5 box hours.

## Key findings so far

- Facts are mostly written, but to the session tier (`b-tier`), so the top lever is placement, not recall.
- On real chats: of 313 labelled facts, 127 (0.41) reach the facts tier, 73 more sit live in another tier, 14 folded or not kept
  live, 28 written then lost (12 tier full, 9 gone without a cap, 5 held as conflicts, 2 parser rejections), 34 never written,
  19 in no read window.
- Secrets: 46 of 55 labelled secrets matched a shared or wrong-holder row (hand check of 10: 5 real leaks); 24 negatives matched
  a summary row. The summarizer never sees the held-secret list today; K2 targets that.
- Headline number (decided 2026-11-28): durable facts-tier recall on the eval set; the 20-fixture suite stays a smoke test.

## Arms under test (stage 1)

- `control`: shipped read, recorded settings.
- `K1`: durable field on every MEMORY line (`memory.durableField`, off by default).
- `K2`: summary writes gated with the held list: re-ask once, then drop restating sentences.
- `K3`: extract, then a verify pass that re-tiers and adds missed durable facts.
- `K4`: three focused passes over one cached prompt head.
- `A1` (`readLayout: stable-first`) and `D4` (`promiseAddressee`) alone, to trace the intents miss.

Floors and stop rules: 66 §5 and §6, declared before any stage 1 output.

## Commits and branches

- Merged: `27d66d349` (stage 0), `e74deaade` (replay), `d7e617fcf` (arms).
- Merged: `7b2c87b64` (stage 1 record).
- Unmerged: `v3.0-66-s2` (stage 2 prep: K4a product option, K3a/K2c driver arms, coverage, floors, plan).

## Evidence (private, so-sessions `evidence/memory-eval/`)

- `windows/`, `labels/`, `set`, `sample`, `scores`, `raw-runs/2026-10-28`, `taxonomy-2026-10-28.json` (stage 0).
- `parity.json`, `parity-historical.json`, `parity-all-reads.json` (driver).
- `k2-replay.json`, `k2-adjudication/` (K2).
- `runs/<run>/` (stage 1 replay outputs, per item prompt/response).
- Reviews: `C:\dev\so-lanes\reviews\2026-11-27-memory\` (Astra prompt, raw output).

## Cost

- Stage 0: no GPU. Model calls: Sol 11, Astra 1.
- Stage 1 estimate: ~7.5 box hours (~$3 at $0.405/h). Used: 3.7 box hours of model serving (08:10-11:53 UTC), ~$1.50; Sol 2 calls.

## Stage 1 run log

Entries appended as rows finish: date/time UTC, row, arm, GPU, run n, headline recall with CI, secret-leak count, stop-rule events.

- 2026-11-28: started. Box bootstrap and parity re-check on master HEAD pending.
- 2026-11-28 08:10 UTC, bootstrap: box restarted with the 2026-11-27 build and models on disk (nothing downloaded). One plain
  llama-server per GPU: patched b11888 (`b11888-so`, the only build on the box, same as the 2026-11-27 `llama2` slot), Artemis
  31B v1.1 Q4_K_M + MTP draft, `--ctx-size 32768 --parallel 1`, q8_0 KV, flash-attn, 16 threads, `CUDA_VISIBLE_DEVICES=0|1`,
  tmux `mem0`/`mem1`, box ports 18180/18181, logs `/tmp/mem0.log`, `/tmp/mem1.log`. ~21.4 GiB used per GPU; PONG 39-41 tok/s,
  MTP accepting. Tunnels local 18960 -> GPU 0, 18961 -> GPU 1 (replay), 18087 -> GPU 1 (live-suite lane 57, `pod 57 7`).
  Samplers from the recorded read payload (temperature 0.1, n_predict 2048, as shipped).
- 2026-11-28 08:12 UTC, parity on master HEAD `d809eaac5`: 10/10 prompts, wire 9/9, PROVEN (`--sessions T2/T2-2-p61e4`, one
  session). Re-run on `5df711dc9` (docs-only ff of this branch, 09:40 UTC): 10/10, wire 9/9, PROVEN. Every run is labelled
  `EXPERIMENT: product read`.
- 2026-11-28 08:12-09:12 UTC, S1-0, control, GPU 0 x3 and GPU 1 x3 (58 eval windows each, 0 errors, ~20 s a read, ~20 min a
  run). Headline (durable facts-tier recall, n=248, Wilson 95%): GPU 0 r1-r3 0.145 [0.107, 0.194], 0.133 [0.096, 0.181],
  0.157 [0.117, 0.208]; GPU 1 r1-r3 0.129 [0.093, 0.176], 0.145 [0.107, 0.194], 0.145 [0.107, 0.194]. Any-tier per run
  0.31-0.35 (n=313). Negatives violated 35, 35, 35 / 29, 33, 31 of 162. Majority-of-3 GPU 0 vs GPU 1: headline 0.149 vs 0.133,
  diff +0.016, window-bootstrap 95% CI [-0.007, +0.042], discordant 6/2, sign p 0.29; any-tier 0.332 vs 0.339, diff -0.006
  [-0.032, +0.023], 10/12. **Stop rule (control self-disagreement): not triggered**, both CIs include 0.
  Evidence `runs/s1-0-control-g{0,1}-r{1,2,3}/`, `s1-0-compare.json`.
- 2026-11-28 09:12-09:23 UTC, live suite control x2 (lane 57, frozen bundle `5df3a204` = this tree's build, GPU 1, 43 fixtures,
  `--min-tier facts=0.68 --no-stop`): facts 18/20, 18/20; intents 11/14, 10/14, precision 0.91 / 0.80, recall 0.83 / 0.67,
  playerAttributed 1 / 2; deltas 43/43, 42/43. Reports `C:\dev\so-lanes\57\debug\*so-live-suite-s1-control-r{1,2}-report.json`.
- 2026-11-28 09:14-09:34 UTC, S1-1 K1 r1, GPU 0: headline 0.210 [0.164, 0.265]; any-tier 0.307 [0.258, 0.360]; sessionPromoted
  1/65; negatives violated 33. vs control GPU 0 (majority of 3): headline +0.060 [-0.016, +0.126], 30/15, sign p 0.036;
  any-tier -0.026 [-0.098, +0.025]. **Stop rule: K1 any-tier is under its floor (control - 0.02) on the first run, so K1 stops
  after x2** (r3 not run). K3 starts on GPU 0 when K1 r2 ends.
- 2026-11-28 09:34-09:52 UTC, S1-1 K1 r2, GPU 0: headline 0.202 [0.156, 0.256]; any-tier 0.291; sessionPromoted 1/65; negatives
  violated 31. vs control GPU 0: headline +0.052 [-0.023, +0.116], 28/15, sign p 0.066; any-tier -0.042 [-0.111, +0.010]. K1
  stopped after x2 (r3 started and killed; partial kept as `runs/_stopped-s1-1-K1-g0-r3/`). **K1 verdict: FAIL** (headline gain
  +0.05-0.06 < +0.10 floor; any-tier below control - 0.02 on both runs). K1 live suite not run (arm stopped).
- 2026-11-28 09:22-10:19 UTC, S1-1 control repeat, GPU 1 x3: headline 0.133, 0.125, 0.121; any-tier 103, 97, 102 of 313; negatives
  violated 30, 35, 32. Majority vs S1-0 GPU 1: headline -0.004 [-0.025, +0.020], 3/4; any-tier -0.026 [-0.054, +0.003]. vs S1-0
  GPU 0: headline -0.020 [-0.039, -0.004], 0/5, sign p 0.063; any-tier -0.019 [-0.043, -0.003]. **Stop-rule note**: the GPU 1 repeat
  agrees with GPU 1's own control; against GPU 0 the bootstrap CI just excludes 0 (a ~0.02 GPU 1 offset, below the sign test's
  reach). Not treated as an environment stop (each GPU agrees with itself); from here every arm is compared with the control
  run on its own GPU. Flagged for the owner.
- 2026-11-28 09:52-10:17 UTC, S1-3 K3 r1, GPU 0 (two passes, ~26 s a window; the first ~1 min ran twice in parallel by a
  harness slip, one copy killed, each answer file is one pass pair): headline 0.355 [0.298, 0.416]; any-tier 0.438 (137/313);
  sessionPromoted 7/65; negatives violated 45 (claim 13, secret 32; control GPU 0: claim 4-5, secret 30-31). vs control GPU 0:
  headline +0.206 [+0.125, +0.286], 65/14, sign p < 0.001; any-tier +0.105 [+0.063, +0.148]. Any-tier floor met, continues x3.
- 2026-11-28 10:17-11:07 UTC, S1-3 K3 r2, r3, GPU 0: headline 0.367 [0.309, 0.429], 0.383 [0.325, 0.445]; any-tier 133, 136 of 313;
  sessionPromoted 6, 6 of 65; negatives violated 49 (claim 15, secret 33), 46 (claim 16, secret 29). **K3 x3, majority of 3 vs
  control GPU 0 (majority of 3)**: headline 0.367 vs 0.149, **+0.218 [+0.139, +0.300]**, 65/11, sign p < 0.001; any-tier 0.428 vs
  0.332, +0.096 [+0.055, +0.139]; facts tier (all labels) +0.188; sessionPromoted 5/65 (+0.077 [+0.016, +0.158], under the +0.10
  ceiling). Unattributed-claim violations 13, 15, 16 of 62 per run vs control 4-5: **over its floor (<= control)**. New-row
  precision (one Sol call, `openai/gpt-6.2-sol`, 30 of 359 verify-pass FACT lines, spread sample over the three runs): **22/30 =
  0.73** (Wilson [0.56, 0.86]), **under the 0.8 floor**. **K3 verdict: FAIL** on two declared floors (claims, new-row precision)
  despite the largest recall gain. Evidence `runs/s1-3-K3-g0-r{1,2,3}/`, `s1-3-K3-compare.json`, `k3-precision/`.
- 2026-11-28 10:19-10:50 UTC, S1-3 K4 r1, GPU 1 (three passes, ~33 s a window vs ~20 s control = 1.65x, under the 2x wall
  floor): headline 0.266 [0.215, 0.324]; any-tier 0.444 (139/313); sessionPromoted 6/65; negatives violated 49 (claim 12, secret
  36; control GPU 1: claim 2-5, secret 24-30). vs control GPU 1: headline +0.133 [+0.071, +0.201], 44/11; any-tier +0.105
  [+0.051, +0.159]. Any-tier floor (>= control) met, continues x3.
- 2026-11-28 11:07 UTC: GPU 0 free; lane tunnel 18087 moved to GPU 0 for the S1-5 live suites (A1 x2, D4 x2, control x2 on the
  same GPU). A stale tunnel process on 18087 (still pointing at GPU 1) caught the first A1 start; that start was killed before
  any fixture ran and restarted on GPU 0.
- 2026-11-28 11:08-11:44 UTC, S1-5 live suites, GPU 0 (lane 57, frozen bundle `5df3a204`, 43 fixtures, 0 incomplete each):
  A1 x2: intents 11/14, 10/14, precision 0.83 / 0.77, recall 0.83 / 0.83, playerAttributed 2 / 2, facts 18/20 both. D4 x2: intents
  10/14, 11/14, precision 0.80 / 0.83, recall 0.67 / 0.83, playerAttributed 2 / 2. Control on GPU 0 x2: intents 10/14, 11/14,
  precision 0.82 / 0.83, recall 0.75 / 0.83 (GPU 1 x2 earlier: 0.91 / 0.80). **intents12 fails in A1 2/2 and in none of the 4
  control runs or the 2 D4 runs**: A1 (`readLayout: stable-first`) is the cause of the 2026-11-27 a1d4 regression; D4 is neutral
  on intents. intents04 and intents14 fail in every run of every arm (known fixture issues, 66 §1.2). Reports
  `evidence/memory-eval/s1-live-suite/`.
- 2026-11-28 11:19-11:29 UTC, S1-2/S1-4 K2 (CPU drop replay 08:30 UTC, same counts as stage 0: 382 writes, 247 with a held list,
  54 cut; re-ask on GPU 0, overlapping the live suites): 328 clean, 17 fixed by the re-ask, 37 still restating after it and cut.
  Lexical secret-label hits 27 control -> 16 gated. Sol adjudication (one call, 20 of 34 hits, 28 items, 0 missing): **16/20
  control summaries leak (Wilson [0.58, 0.92]), 7/20 still leak after re-ask + drop ([0.18, 0.57])**. Kept text 0.91 of control
  characters (0.93 of sentences; a proxy, not labelled safe content). **K2 verdict: FAIL** (floor: 0 adjudicated summary leaks);
  shared-row leaks not measured (the gate covers summaries only). Evidence `s1-2-k2-drop.json`, `s1-4-k2-reask.json`,
  `s1-4-k2-adjudication/` (the stage 0 pack kept as `k2-adjudication-stage0-arms/`).
- 2026-11-28 10:50-11:52 UTC, S1-3 K4 r2, r3, GPU 1: headline 0.262 [0.211, 0.320], 0.278 [0.226, 0.337]; any-tier 150, 147 of 313;
  sessionPromoted 5, 6 of 65; negatives violated 43 (claim 9, secret 33), 48 (claim 12, secret 35). **K4 x3, majority vs control
  GPU 1**: headline 0.270 vs 0.133, **+0.137 [+0.080, +0.199]**, 42/8, sign p < 0.001; any-tier 0.460 vs 0.339, **+0.121 [+0.064,
  +0.174]** (floor >= control: met); sessionPromoted 6/65 (+0.077); wall 30.7-31.8 s a window vs 18.7-19.4 s control = **1.65x**
  (floor <= 2x: met). Intents floor (precision >= 0.8, recall >= 0.7 on fixtures x3) **not measurable**: K4 is a driver arm, the
  live suite runs only product settings. Claims violated 9-12 vs control 2-5, secrets 33-36 vs 24-30 (no K4 floor declared on
  them). **K4 verdict: every measurable floor met, intents floor owed (needs a product build)**. K3 vs K4: headline +0.097
  [+0.016, +0.174] for K3, any-tier -0.032 [-0.093, +0.030].
- 2026-11-28 11:53 UTC: S1-4 combined eval row not run: no arm passed, and K2 changes summary writes only, so a K3/K4 + K2 eval
  run would repeat S1-3. Box processes killed (tmux `mem0`/`mem1`, llama-server gone, GPUs 15/208 MiB, 0 %); tunnels closed; lane
  57 stopped. Instance not stopped (coordinator's call).
- Totals: 17 complete eval-window runs (986 windows answered, 0 errors; plus 1 killed partial), 8 live-suite runs, 1 K2 re-ask replay, 2 Sol calls.
  Box hours 3.7 (08:10-11:53 UTC). Archived to so-sessions commit `7fa11bbec` (`evidence/memory-eval/` + lane 57 run evidence under `evidence/phase-c/memory-s1/`).

## Stage 2 run log

Entries appended as rows finish: date/time UTC, row, arm, GPU, run n, headline recall with CI, claim/secret labels violated, stop-rule events.

- 2026-11-28, prep (CPU, branch `v3.0-66-s2` from master `7b2c87b64`, worktree `C:\dev\so-66-s2`): K4a built as product option
  `memory.focusedPasses` (default off; the three stage 1 K4 passes plus an attribution rule on the FACT/MEMORY passes); driver arms
  `K4a`, `K3a`, `K2c`. `selftest` 18/18 incl. `k4aProductParity` (product read with the option on = driver K4a: 3 pass prompts and
  joined answer byte-equal). Fake-endpoint plumbing: K4a and K3a 4 windows each (12 and 8 prompts; K3a dropped the fake's unresolved
  fact), score-answers ran (incomplete by design); K2c 382 privacy reads + 54 re-asks; plumbing runs deleted.
- 2026-11-28, K2 coverage (CPU): drop-only replay on this tree reproduces stage 0/1 (382 writes, 247 with a held list, 54 cut,
  secret-label hits 27 -> 15); held list covers 5 of 34 lexical hits. Joined with the stage 1 adjudication (20 hits): 0 of 7 gated
  leaks covered at their write (3 only as one-subject knowledge rows, 1 tagged `[hiding]` one boundary later, 3 with no matching
  epistemic row); 2 of 16 control leaks covered, both fixed by the gate. One-subject widening rejected on CPU: 89-160 of 382 writes
  changed, kept text 0.71-0.86 (< 0.9). Evidence `evidence/memory-eval/s2-k2-coverage-drop.json`, `s2-tools/`.
- 2026-11-28, coordinator input from the brainstorm (branch `v3.0-66-brainstorm` §9): R-perm built as product option
  `memory.permanentFacts` (off) + `score-answers --perm` (stage 1 control GPU 0 r1 reproduced: headline 36 -> 49 of 248); `verify-answers`
  (product memoryVerify via TypeSafe; dry plumbing 58 items / 334 lines / 58 calls); K2s cited-row summaries in `k2-replay` (fake-endpoint
  plumbing: 372 rebuilt, 10 writes without rows, ~22 rows offered a write); self-consistency dropped. Sol/Astra quota exhausted: Sol steps wait.
- 2026-11-28, C3 replay vs product gap (CPU, `score-recorded-reads`): all recorded reads overlapping each eval window (10.66 a window,
  4 windows uncovered): headline 0.556 (138/248), any tier 0.70 (220/313), violated 78; `--perm` headline 0.589. One best-overlap read
  per window: headline 0.282, any tier 0.415, violated 42. Replay control: 0.13-0.16 / 0.31-0.35. Most of the gap is repetition (each
  message read ~10 times in play).

## Stage 3 run log (CPU/remote, branch `v3.0-66-s3`)

- 2026-11-28 ~18:40 UTC, S3-0: K4a g1 x3 secret labels 37 (scorer) / 37 (product audience) / 36 (enforced); floor <= 38 PASS.
  Controls 31/31/30 (g1), 29/29/28 (g0). Admissible any tier K4a 149, control g1 94. Headline loss under enforcement 0.
- 2026-11-28, S3-2: `memory.rowAudience` (on) built; 128 generated cases, 0 unauthorized appearances, 96/96 holders served;
  parity 10/10 (wire 9/9); property suites green.
- 2026-11-28 ~19:00 UTC, S3-3: procedure committed (`e6b89684f`) before any call; set 120 (30/30 per half); dev guard run (TypeSafe,
  23 calls). Sol refused to 19:19 UTC (4 calls), then after the reset 2 calls labelled 120/120. Threshold 0.9 from dev; held-out claim recall 2/26 = 0.077, false demotion 0/20: FAIL. S3-4 not run.
- 2026-11-28, builds: `replay-recorded` (470 reads, pilot 104), `replay-scene-end` (245 ends, 1405 rows), `store-replay`
  (K5 PASS: 121 and 264 evictions all archived, recall@4 1.0 and 0.976). Fake-endpoint plumbing only.

## Open

- Stage 2 box rows (66 §8.4, ~7 box hours; Sol steps wait for the opencode quota; C4 store replay and the S2-7 replay mode not built): waiting for a GPU slot. Stage 2 decision: no arm passed every floor. Candidate: K4 as a product option behind a switch, then the live suite x3 for
  its intents floor and a claim-attribution check (K3 and K4 both triple unattributed-claim violations). K3 needs its added-fact
  precision (0.73) and claims fixed before a rerun. K2 needs held-list coverage (7/20 still leak) before a rerun.
- Owner: the ~0.02 GPU 1 offset against GPU 0 in the control repeat (S1-1 note) was not treated as an environment stop.
- A1 stays off (it causes the intents12 miss); D4 neutral on intents, its GS6 half still owed.
- Downstream recall probes (66 §4): ~3 GPU hours, not in stage 1 unless the owner adds it.
- Fresh sessions on the current build widen parity beyond one session.
