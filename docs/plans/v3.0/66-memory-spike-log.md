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
| Stage 2 rows | done 2026-11-28 (~5.2 box hours): no arm passes every floor; K4a FAIL (secrets +6, sessionPromoted +1 label), K3a FAIL (stopped x2), R-perm split, memoryVerify guard FAIL, K2c FAIL (4/20 leak), K2s FAIL (11/20); S2-5/S2-7/C4 not run | §Stage 2 run log below, 66 §Stage 2 record |
| Instrument audit | done 2026-11-28 (CPU + Sol 8): no verdict flips; window-end state leak (68/248 durable labels already in the prompt context), matcher FN 0.30 (levels understated, gaps not inflated), labels and truncation pass, parity breadth 0 eligible | 66 §Instrument audit, §Instrument audit below |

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

- 2026-11-28 14:17 UTC, stage 2 run started (branch `v3.0-66-s2-run`, worktree `C:\dev\so-66-s2-run`, code tree = master `06ef68b6e`).
  Box Vast 62882574: GPU 0 still held by the old GPU queue (tmux `chain0`), GPU 1 freed ~14:23 UTC.
- 2026-11-28 14:18 UTC, S2-0 parity on `06ef68b6e` (`--sessions T2/T2-2-p61e4`): 10/10 prompts, wire 9/9, **PROVEN**; replay runs labelled
  `EXPERIMENT: product read`.
- 2026-11-28 14:24 UTC, S2-0 bootstrap GPU 1: same server line as stage 1 (`/root/so-llama/run-mem1.sh`: patched b11888, Artemis 31B v1.1
  Q4_K_M + MTP draft, 32768 ctx, 1 slot, q8_0 KV, flash-attn, 16 threads), tmux `s2g1`, box port 18181, tunnel local 18961. Health ok, PONG.

- 2026-11-28 14:20 UTC, C1 R-perm on stage 1 runs (CPU, `score-answers --perm` on all 17 runs; paired tool `s2-tools/s2cmp.mts`, reproduces
  stage 1's K4 compare exactly): control rescored with the rule vs as shipped, majority of 3: GPU 0 headline 0.149 -> 0.198, **+0.048
  [+0.023, +0.084]**, 12/0; GPU 1 0.133 -> 0.190, **+0.056 [+0.027, +0.095]**, 14/0; any tier unchanged by construction; sessionPromoted
  +0/+0; claim labels violated (majority) 4 -> 6 (GPU 0), 3 -> 6 (GPU 1). After memoryVerify (GPU 0): +0.040 [+0.016, +0.072], claims
  3 -> 5. With the rule on both sides: K3 vs control +0.169 [+0.100, +0.237], K4 vs control +0.097 [+0.044, +0.156] (the rule lifts the
  control more than the multi-pass arms). Informational: the R-perm verdict is on stage 2's control (§8.3).
- 2026-11-28 14:21 UTC, C2 memoryVerify (TypeSafe `jev-latest`, `verify-answers`, 12 stage 1 runs: control x3 per GPU, K3 x3, K4 x3; 690
  calls, 0 errors, 7-19 lines dropped a run of 206-383). Claim labels violated, majority of 3, after verify: K3 14 vs control 3 (GPU 0),
  K4 10 vs 2 (GPU 1): verify removes almost none of the multi-pass claim excess. Join with the 30 Sol-judged K3 added facts: the judge
  drops **0 of 8 wrong** and 0 of 22 correct. **memoryVerify as claim guard: FAIL** (floors: claims <= control + 2 after verify; >= 6 of
  8 wrong dropped). Headlines after verify (paired, same scoring both sides): K3 +0.210 [+0.134, +0.286], K4 +0.141 [+0.085, +0.202].
  Evidence `runs/*-verified/`, `s2-compare/c1-*.json`, `s2-compare/c2-*.json`, `s2-tools/c2join.mts`.
- 2026-11-28 14:25 UTC: Sol ping (`opencode run -m openai/gpt-6.2-sol`): still `The usage limit has been reached`. Sol steps owed.
- 2026-11-28 14:28 UTC: lane 57 started, bundle frozen from `C:\dev\so-66-s2-run` (= master `06ef68b6e`, built there; the main
  checkout's `dist/` was an older build) -> `88c535e1`; images and sprites off; profiles on local 18087.
- 2026-11-28 14:24-15:18 UTC, S2-1 control x3, GPU 1 (58 windows each, 0 errors, 18.1-18.7 s a window): headline 31, 33, 33 of 248
  (0.125, 0.133, 0.133); any tier 97, 103, 101 of 313; claim labels violated 1, 5, 3, secret 31, 29, 30. Majority vs stage 1 GPU 1 control:
  headline -0.008 [-0.033, +0.013], 3/5; any tier -0.013 [-0.041, +0.010]. **Stop rule: not triggered** (agrees with itself across stages).
  memoryVerify: 8-10 of 209-219 lines dropped a run.
- 2026-11-28 15:19 UTC, R-perm on stage 2 control GPU 1 (CPU rescore, 66 §8.3): headline 0.125 -> 0.190, **+0.065 [+0.034, +0.102]**, 16/0,
  sign p < 0.001; sessionPromoted +0; claim labels violated (majority) 4 -> 7 (**+3, over the +2 floor**); after memoryVerify +0.060
  [+0.032, +0.099], claims 3 -> 6 (+3, over). GPU 0 control pending.
- 2026-11-28 15:18-15:52 UTC, S2-2 K4a r1, GPU 1 (three passes, 31.3 s a window vs 18.1-18.7 control = 1.71x): headline 77/248 = 0.310;
  any tier 155/313; sessionPromoted 6/65; claim labels violated 8, secret 35. vs control GPU 1 majority: headline +0.185 [+0.138, +0.240],
  50/4; any tier +0.169 [+0.124, +0.219]. Stop rules: any tier above floor; claims +4 and secrets +4 over the control majority (stop at
  > +5): **not stopped**, continues x3. memoryVerify: 25 of 410 lines dropped.
- 2026-11-28 15:54 UTC, GPU 0 freed by the old queue (coordinator, 15:55Z): same server line (`run-mem0.sh`), tmux `s2g0`, box port 18180,
  tunnel local 18960; health ok, PONG. Two-GPU parallel from here: GPU 0 control x3 then K3a x3; GPU 1 K4a r2-r3.
- 2026-11-28 ~16:55 UTC: OpenAI quota back (coordinator). S2-6 blind format rating, control vs K4a (Sol `openai/gpt-6.2-sol`, one call, 20
  window pairs spread over the 58, control GPU 1 r1 vs K4a GPU 1 r1, X/Y by sha256(item + salt), plan 25 rubric; `s2-tools/s2rate.mts`,
  key in `s2-format-rating/K4a-g1/key.json`): 20/20 rated. Means control -> K4a: faithfulness 3.05 -> 2.85 (-0.20), coverage 3.15 -> 4.00
  (+0.85), **format 2.40 -> 2.90 (+0.50)**, economy 3.05 -> 1.75 (-1.30); flags unsupported 89 -> 122, claim_as_fact 20 -> 25, private_leak
  13 -> 19; preferred 10 / 10. K4a floor 7 (format >= control - 0.2): **met**. Economy and the flag counts are not K4a floors (reported).
- 2026-11-28 15:54-16:51 UTC, S2-1 control x3, GPU 0 (18.4-18.9 s a window, 0 errors): headline 33, 31, 34 of 248; any tier 103, 104, 98;
  claim labels violated 3, 6, 3, secret 28, 27, 29. Majority GPU 0 vs GPU 1: headline +0.004 [-0.012, +0.022], 4/3; any tier -0.006
  [-0.025, +0.016]. vs stage 1 GPU 0: headline -0.020 [-0.049, +0.004]. **Stop rule: not triggered** (the stage 1 GPU offset is gone).
- 2026-11-28 16:52 UTC, R-perm on stage 2 control GPU 0: headline +0.060 [+0.028, +0.095], 15/0; claims 3 -> 5 (+2, at the floor); after
  memoryVerify +0.056 [+0.025, +0.090], claims 3 -> 5 (+2). sessionPromoted +0. **R-perm verdict: split** - every floor met on GPU 0;
  on GPU 1 claims +3 (one label over +2) both shipped and verified. Not a pass on a strict reading (the floor must hold on each control x3).
- 2026-11-28 15:18-16:55 UTC, S2-2 K4a r2, r3, GPU 1: headline 65, 71 of 248; any tier 149, 152; claims 5, 6, secrets 35, 36; 31.5 s a
  window. **K4a x3, majority vs control GPU 1 x3** (66 §8.3):
  1. headline 0.286 vs 0.125, **+0.161 [+0.109, +0.217]**, 45/5, sign p < 0.001: met (perm both sides +0.129 [+0.084, +0.180]; verified
     both sides +0.153 [+0.101, +0.208]: met in every scoring);
  2. any tier +0.169 [+0.121, +0.219]: met;
  3. claim labels violated 6 vs 4 (+2, met); **secret labels 37 vs 31 (+6, over +2)**; verified: claims 5 vs 3 (met), secrets 35 vs 30
     (+5, over); perm: claims 9 vs 7, secrets 37 vs 31 (over);
  4. sessionPromoted 8/65 vs 1/65 = **+0.108 (over the +0.10 ceiling by one label)**; verified 6 vs 1 (+0.077, met);
  5. wall 31.3-31.5 s vs 18.1-18.7 s = 1.72x: met;
  6. live suite x3: running (S2-4); 7. format rating: met (+0.50).
  **K4a verdict so far: FAIL** on floor 3 (secrets, every scoring) and floor 4 (shipped parse); the attribution rule cut claims from
  stage 1 K4's +5..+9 to +2 but not secrets. memoryVerify: 25-31 of 402-412 lines dropped a run.
- 2026-11-28 16:56 UTC: tunnel local 18087 -> box 18181 (GPU 1) for lane 57; S2-4 live suites start (K4a on x3, then control x3).
- 2026-11-28 ~17:17 UTC: **session stop (quota)**: every local process died (driver, tunnels, lane 57 browser and server); box llama-servers
  stayed up, idle. State at the stop: S2-2 K3a r1 complete (17:14); K3a r2 partial (8 of 58 items answered; resumed in place, the driver
  skips answered items); S2-4 live suite K4a r1, r2 complete, r3 stopped at 26/43 (page closed; INCOMPLETE, rerun as r3); control x3 not
  started. Resumed 18:28 UTC.
- 2026-11-28 17:04-17:12 UTC, S2-4 live suite K4a on (lane 57, frozen `88c535e1`, GPU 1, 43 fixtures, 0 incomplete): r1 intents 12/14,
  precision 0.857, recall 1.00, playerAttributed 2; facts 20/20, deltas 42/43, rejected 26/36, epistemic 2/3, ledger 1/2. r2 intents 11/14,
  precision 0.80, recall 1.00, playerAttributed 2; facts 20/20, deltas 42/43, rejected 25/36, epistemic 2/3, ledger 1/2.
- 2026-11-28 16:51-17:14 UTC, S2-2 K3a r1, GPU 0 (two passes + gate, 23.3 s a window): headline 74/248 = 0.298; any tier 114/313;
  sessionPromoted 3/65; claim labels violated 11, secret 26. vs control GPU 0 majority: headline +0.169 [+0.116, +0.232], 49/7; any tier
  +0.045 [+0.003, +0.083]. **Stop rule: claims +8 over the control majority (3) on run 1, above +5: K3a stops after x2** (r3 not run).
- 2026-11-28 18:28 UTC, resume: tunnels restarted detached (local 18960 -> GPU 0, 18961 and 18087 -> GPU 1), lane 57 restarted, bundle
  re-frozen `88c535e1`; chains detached so a session stop no longer kills them: GPU 0 `s2-tools/gpu0.sh` (K3a r2 resumed in place, then
  K2s), GPU 1 `gpu1.sh` (live suite K4a r3 rerun as `r3b`, control x3, then K2c).
- 2026-11-28 18:30-18:38 UTC, S2-4 live suite K4a r3b (rerun of the stopped r3): intents 12/14, precision 0.857, recall 1.00,
  playerAttributed 2; facts 20/20, deltas 42/43, rejected 25/36, epistemic 2/3, ledger 2/2.
- 2026-11-28 18:38-18:53 UTC, S2-4 live suite control x3 (focusedPasses off, same lane/bundle/GPU 1): intents 10/14, 9/14, 10/14,
  precision 0.818, 0.692, 0.900, recall 0.75 each, playerAttributed 2, 3, 1; facts 18/20 x3; deltas 43/43 x3; rejected 35/36 x3; epistemic
  2/3, ledger 2/2. **K4a floor 6: met** (intents precision mean 0.838 >= 0.8, no run below 0.7, recall 1.00 >= 0.7; facts 20 vs 18, deltas
  42 vs 43 = control minus one fixture). Not a floor but a clear shift: the rejected tier (lines the read should refuse) falls 35/36 ->
  25-26/36 with K4a on, every run. Reports `C:\dev\so-lanes\57\debug\*so-live-suite-s2-*-report.json`.
- 2026-11-28 18:28-18:51 UTC, S2-2 K3a r2, GPU 0 (resumed at 8/58; 20.4 s a window): headline 80/248; any tier 119; claims 11, secrets 29.
  r3 not run (stop rule); the r3 start that slipped through was killed at 0 items. **K3a x2 vs control GPU 0 x3** (majority = both runs):
  headline 0.254 vs 0.129, +0.125 [+0.067, +0.195], 42/11, p < 0.001 (perm +0.065 [+0.013, +0.126]; verified +0.117 [+0.062, +0.184]);
  any tier -0.016 [-0.048, +0.016] (**below control**); claim labels 7 vs 3 (**+4**, over +2; verified 7 vs 3); secrets 24 vs 29;
  sessionPromoted +0. Precision of surviving added FACT lines (Sol, one call, 30 of 110 survivors over r1-r2; the gate dropped 70 of 180
  added = 0.39): **23/30 = 0.77** (Wilson [0.59, 0.88]), **under 0.8**. **K3a verdict: FAIL** (stopped x2 on claims; any tier, claims and
  precision floors missed).
- 2026-11-28 18:55 UTC: S2-6 format rating control vs K3a: opencode failed (exit 1); ping: `The usage limit has been reached` (quota gone
  again, shared with a parallel Astra run). **Owed**: K3a format rating, K2c/K2s adjudication (pack builder ready: `s2-tools/k2adj.mts`,
  one call for both arms on stage 1's 20-hit sample).
- 2026-11-28 18:51 / 18:53 UTC: S2-3 started: K2s on GPU 0, K2c on GPU 1 (in parallel, same 382 writes).
- 2026-11-28 18:53-19:25 UTC, S2-3 K2c, GPU 1 (382 writes): privacy reads 382/382 (0 errors), 177 private-telling items; 277 writes with a
  held list (stage 1: 247); 292 clean, 44 fixed by the re-ask, 46 still restating after it and cut; lexical secret-label hits 27 control ->
  9 gated (stage 1 re-ask: 16); held-list coverage of the 34 hits 5 recorded -> 15 with the privacy items; kept text 0.877 of control
  characters (**under the 0.9 floor**). Evidence `s2-3-k2c-replay.json`.
- 2026-11-28 ~19:32 UTC (Sol quota back): S2-6 format rating control vs K3a (one call, 20 pairs, control GPU 0 r1 vs K3a GPU 0 r1): 20/20;
  faithfulness 2.95 -> 2.85 (-0.10), coverage 3.45 -> 3.50 (+0.05), format 2.70 -> 2.15 (-0.55), economy 2.60 -> 2.30 (-0.30); flags
  unsupported 69 -> 76, claim_as_fact 22 -> 24, private_leak 13 -> 15; preferred control 12 / K3a 8. K3a declares no format floor (reported).
- 2026-11-28 18:51-19:35 UTC, S2-3 K2s, GPU 0 (382 writes): 372 rebuilt from cited rows, 10 without rows (empty summary); lexical
  secret-label hits 27 control -> 31 rebuilt; kept text 1.664 of control characters (rebuilt summaries are longer). Evidence
  `s2-3-k2s-replay.json`.
- 2026-11-28 19:36 UTC, S2-3 adjudication (Sol, ONE call for both arms, `s2-tools/k2adj.mts`, the same 20 hits as stage 1: 20/20 match,
  52 items, 0 missing): **control 16/20 leak** (precondition >= 5 met), **K2c 4/20**, **K2s 11/20**. K2c held-list coverage of the 16 control
  leaks 9/16 = 0.56 (recorded list 2/16). **K2c verdict: FAIL** (gated leaks 4, floor 0; coverage 0.56 < 0.8; kept 0.877 < 0.9; privacy reads
  382/382 met). **K2s verdict: FAIL** (11 leaks, floor 0; kept 1.66 >= 0.85 met). Evidence `s2-3-k2cs-adjudication/`.
- 2026-11-28 19:37 UTC: box processes killed (tmux `s2g0`/`s2g1` gone, GPUs 15/208 MiB, 0 %, no compute process); local tunnel killed;
  lane 57 stopped, bundle route off. Instance left running. Box use: GPU 1 14:24-19:25, GPU 0 15:54-19:35 UTC (both idle 17:17-18:28):
  ~5.2 h wall on the instance (~$2.1 at $0.405/h). Evidence archived: `so-evidence.mts archive --label memory-s2 --lanes 57 --since
  2026-11-28T14:00:00Z` (110 files, a whole-lane archive refuses on old rows of other lanes) -> `evidence/phase-c/memory-s2/`; live-suite
  reports copied to `evidence/memory-eval/s2-live-suite/`. `npm run sessions:archive` not run (coordinator's call).
- Sol calls this stage: 4 (K4a format, K3a precision, K3a format, K2c+K2s adjudication), the planned count. TypeSafe: 21 verify-answers
  runs (stage 1 x12, stage 2 x9 + verified copies).
- 2026-11-28, read contract changed (CPU, branch `v3.0-57b4-64d`, not merged): 57 B4 (a) adds the clock read's `flashback` value and a new
  rubric to the compiled `life_time_read` quality (prompt changes only for stories with a clock: one question line), and 64 D4 adds
  `memory.constraintRecall` (off; four recall lines after the transcript when on). Both are K4a-compatible (the marker rides a DELTA line,
  which the deltas pass keeps; `withFocus` puts the focus lines after the recall). The `so-memory-eval.mts parity` proof was made on the
  previous renderer: re-prove it on the merge HEAD before any stage 2 box row (the eval set's story has no clock, so the default render
  should be byte-identical; the parity run is what shows it).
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

## Instrument audit (2026-11-28)

- Branch `v3.0-66-instrument` (worktree `C:\dev\so-66-instrument`, master `e7a59d264`), CPU + Sol only. Criteria committed first
  (`af1d7f808`; supplementary item `8b46d2767`), results in 66 §Instrument audit. Sol calls 8 (matcher 2, labels 2, paired 4).
- Matcher (30 hits + 30 misses, stage 2 control + K4a): FP 3/30 = 0.10, **FN 9/30 = 0.30** (fail); paired re-match (80 durable labels):
  Sol gap K4a vs control +0.263 vs matcher +0.225: the matcher understates levels, not the gap.
- Labels (40): 5 errors = 0.125 (pass). Truncation: <= 0.6% per arm, 2 control repetition loops (pass); the replay drops `finish`.
- Prompt: **window-end state leak**: 78/313 labels (68/248 durable) stated by a context line written from inside the window (STORED
  MEMORIES 57, canon 23, arcs 22) under a never-copy rule; the model never uses `same=`. Also tier-definition overlap, two durability
  signals, claim vs hearsay gap, K4a pass cue conflict.
- Parity breadth: 0 eligible sessions; T2-2-p61e4 re-proven on master 10/10, wire 9/9.
- Re-score: no verdict flips (K4a leak-free headline +0.133, secrets +4 still over +2; R-perm leak-free +0.050/+0.044; K3a, K1 fail).
- Next: rebuild eval inputs at window start, semantic scorer, record `finish`; then control x3 before any new arm.

## Stage 3 GPU 2026-12-07 (Vast 64420351 GPU1)

### Procedure (written 2026-12-07 ~19:25 UTC, before any S3-1, S3-6 or S3-8 output was read)

- Prerequisites read from the record: S3-0 PASS (K4a secrets under product audience 37 <= 38), S3-2 PASS (built, merged),
  S3-3 FAIL (claim guard; R-perm + guard and S3-4 not run). Stage 2 survivor for S3-1 = **K4a** (`memory.focusedPasses`): it passed
  every S3 prerequisite that applies to it, and both stage 2 and the 2026-11-29 re-measure keep it the closest arm (FAIL only on its
  claim/secret lines, which S3-1 does not measure). R-perm is **moot as a GPU arm**: S3-3 failed, so its claim cost stays unguarded;
  its union score is reported from the control answers with `--perm` (0 calls), no verdict.
- S3-5 **moot**: the extractive cited-selection arm was never built, and its floor (0 confirmed leaks) is already missed by K2c
  (4/20 adjudicated leaks in stage 2; K2c is now the off-by-default trial `memory.tellingCheck`); K2s was not adopted. Not run.
- Tree for S3-1 and S3-6: master `5dfacd9dc` (stage 3 builds, instrument fix, S3-2), the last master tree with parity proven.
  Master HEAD `0b91e6e81` fails parity (10/10 prompts differ in the questions section; product read changed since), so its replays
  would be isolated-window experiments. Parity re-proven on `5dfacd9dc` today: 10/10 prompts, wire 9/9.
- Server: the box's GPU1 llama-server as found (patched b11888, Artemis 31B v1.1 Q4_K_M + MTP draft, q8_0 KV, flash-attn,
  2 slots x 32768), tunnel local 18087. S3-1 control, S3-1 K4a and S3-6 run as three concurrent clients on its 2 slots; S3-1 has no
  wall floor, so slot sharing only changes timing.
- S3-1 pilot: `replay-recorded --pilot 10` (10 spread windows, 104 recorded reads, 9 sessions), control and K4a x1 each, scored with
  `score-recorded-windows K4a --against control` (shipped matcher, per label union over the covering reads, paired window bootstrap,
  sign test). Floor as declared (66 §9.5.4): survivor headline >= control + 0.05 with CI lower > 0, and >= half of K4a's eval-window
  gain on the same windows (eval-window gain = the 2026-11-29 re-measure's K4a vs control on the fixed instrument, restricted to the
  pilot's 10 windows, majority as recorded). Reported as a pilot (10 windows), never as the S3-1 verdict.
- S3-6 x1: `replay-scene-end` over all 40 sessions (245 scene ends), `score-scene-end --perm` (end-store headline with promotions vs
  R-perm without). Floors as declared: headline >= R-perm control + 0.08; claim labels <= control + 2 (scorer negatives, arm vs base);
  promotion precision >= 0.9 on a 30-row Sol check. Sol check procedure: 30 promoted rows drawn by ascending
  sha256(`66-s3-6|<row id>`), shown with their scene transcript, order hashed, one call `openai/gpt-6.2-sol`; question per row:
  DURABLE (a fact the scene shows true that stays true past the scene), TRANSIENT (true but only for the moment or the scene),
  CLAIM (a character's claim or belief stated as fact), UNSUPPORTED. Precision = DURABLE / 30 (UNSUPPORTED counts as a miss).
- S3-8 (one-slot server): GPU1 restarted with the same line but `--ctx-size 32768 --parallel 1`, restored to `/root/lane-gpu1.cmd`
  afterwards. Lane 66 (fresh seed of today's install, profiles moved from the owner's tunnel port to 18087, images and sprites off),
  bundle frozen from master `0b91e6e81` (the product today). Synthetic two-member group fixture (no campaign content), 30 scripted
  player turns, identical in every session; the turn waits for ST idle plus 3 s, never for reads (reads queue behind replies on the
  one slot, which is the cost being measured). Arms: control (`memory.focusedPasses` off) and K4a (on), sessions interleaved
  C, K, C, K, C, K, fresh sandbox chat each. Reply wait = click to the first streamed character of the first reply (`firstTokenMs`);
  `doneMs` (click to idle) reported. **Floor: p95 reply wait over the 90 turns of K4a <= 1.25x control's**, and no dropped or
  queued-out reads = every session drains, 0 failed read requests, 0 scheduler errors, and the last completed read window reaches the
  last stable message. Per-request fetch log (so_pass marker) kept as evidence. Thinking on (the owner's reply preset).

### Run log (counts only; evidence private under so-sessions `evidence/memory-eval/`: `runs/s3-1-pilot-*`, `runs/s3-6-scene-end-g1-r1/`, `s3-gpu-1207/`)

- 2026-12-07 19:15 UTC: GPU1 taken as found (2 slots x 32768). Parity on master HEAD `0b91e6e81`: NOT proven (10/10 prompts differ in the
  questions section). Parity on `5dfacd9dc`: 10/10, wire 9/9, proven; S3-1 and S3-6 ran on that tree (worktree `C:\dev\so-66-s3-run`).
- 19:16-21:30 UTC, S3-1 pilot (10 windows, 104 recorded reads, 9 sessions): control 104/104, 0 errors, lengthCut 1; K4a 104/104, 0 errors,
  **lengthCut 19/104** reads (19 knowledge passes, 2 memory passes: repetition loops to the 2048-token cap; flagged, > 2%; the 2026-11-29 eval-window
  K4a runs had 0). K4a's last 4 windows (31 reads) ran as a second client (`s3-1-pilot-K4a-g1-b`, merged into the run dir; 0 cuts there).
  A first S3-6 start was killed after ~5 min (three clients on two slots thrashed K4a's cached head); no output kept.
- **S3-1 pilot (union over covering reads, shipped matcher, 49 durable labels): control 15/49 = 0.306, K4a 26/49 = 0.531, +0.224
  [+0.107, +0.386], 11/0, sign p 0.001**; any tier +0.109 [+0.017, +0.208] (55 labels), 7/1. Eval-window gain on the same 10 windows
  (2026-11-29 re-measure, K4a x2 vs control x3, majority): +0.184 [+0.065, +0.333], 9/0; ratio 1.22. Pilot floor (>= +0.05, CI lower > 0,
  >= half the eval-window gain): **met, as a pilot** (10 windows; the S3-1 verdict needs the full 58 windows / 470 reads). Negative
  labels violated (union, 29 scored): K4a 9, control 5 (no S3-1 floor; K4a's claim/secret excess shows here too).
- R-perm on the control pilot answers (`--perm`, 0 calls, reported only): 24/49 = 0.490 (+9 labels over shipped).
- 20:34-20:53 UTC, **S3-6 x1** (`replay-scene-end`, 40 sessions, 245 scene ends, 1405 rows offered, 405 promotions = 359 distinct rows):
  end-store headline vs R-perm without promotions 134/248 vs 130/248, **+0.016 [+0.004, +0.033]**, 4/0 (floor +0.08: **FAIL**); shipped
  tiers 129 vs 119, +0.040 [+0.015, +0.070]. Claim labels violated 23 vs 21 (R-perm), 23 vs 20 (shipped): +2 / +3 (floor <= +2: met on
  the declared R-perm comparison). Sol precision check (1 call, 30 promoted rows by sha256 order, 24 scenes): DURABLE 16, TRANSIENT 5,
  CLAIM 8, UNSUPPORTED 1 -> **precision 16/30 = 0.53** (floor 0.9: **FAIL**). **S3-6 verdict: FAIL** (headline and precision); x2-x3 not run.
- 21:31 UTC: GPU1 restarted one slot (`--ctx-size 32768 --parallel 1`). Lane 66 bundle frozen `34bad536` (master `0b91e6e81`; the
  coordinator's 19:50 UTC restage of the shared dist to `9b8fdd78` never reached the lane page, checked: page = frozen).
- 21:31-22:46 UTC, **S3-8 one matched pair only** (control-1, K4a-1; 30 turns each, 0 silent turns, cleanup clean). Turns took 50-170 s
  (2-4 group replies with thinking), so 3 pairs would have needed ~4.5 GPU-h; stopped after one pair (budget). First-token reply wait p50 /
  p95: control 19.4 / 32.0 s, K4a 17.4 / 34.7 s -> **p95 ratio 1.08** (floor <= 1.25x); click-to-idle p95 129 vs 164 s (1.27x). Reads:
  both drained, 0 failed read requests (control 51, K4a 90 read-pass requests, all 200), 0 scheduler errors. The coverage leg of "no
  queued-out reads" was **not measured** (the capture read the audit ring from the wrong path: 0 audits seen); K4a ran ~30 read cycles for
  74 messages vs control 51 for 89, so fewer reads under contention is possible and unproven either way. **Pilot (1 pair), no verdict.**
- 22:47 UTC: GPU1 back on `/root/lane-gpu1.cmd` (2 slots x 32768, health ok, tunnel 18087 answers). Lane 66 stopped. GPU0, `lane0` and
  `/root/gates` untouched.
- Totals: GPU1 19:15-22:47 UTC = **~3.5 GPU-h** (of ~5). Sol calls 1. Model calls: 104 + 312 replay passes, 245 scene-end calls, 2 x 30
  live turns.

### S3-8 continuation: procedure (written 2026-12-07 23:35 UTC, before any pair 2-3 output was read; Claude)

- Capture fix (harness only, evidence `s3-gpu-1207/s3-8/gen.py`, v1 kept as `gen.v1.py`, `s38-*.v1.json`): the 500 ms poll reads
  `storyOrchestratorRuntime.getExtractionAudits()` (the live ring, 20 rows) instead of `chatMetadata.story_orchestrator.extras` (the
  blob keeps extras under `stories[<id>]`, so v1 saw nothing); a hook error is counted and fails the run; the final step re-reads the ring,
  fails on read requests with 0 audits, and returns `coverageEnd` (max `window.to` over every audit seen), `lastStableId` (last message
  id minus `stabilityLag`) and the audit list. Only steps 6 and 37 of the fixture changed; turns, story and arms are byte-identical.
- Re-verified on a 3-turn control smoke on lane 38 (not counted): 5 audits seen, coverage 0..8 with no hole, `coverageEnd` 8 =
  `lastStableId` 8, drained, 0 failed requests. Pair 1's audits cannot be recovered (sandbox chat deleted), so its coverage leg stays
  unmeasured.
- Server: Vast GPU0 as found (same line as GPU1: patched b11888, Artemis 31B v1.1 Q4_K_M + MTP draft, q8_0 KV, flash-attn,
  `--ctx-size 65536 --parallel 2` = 32768 per slot), tunnel 18088, **not restarted** (the coordinator's instruction; GPU1 belongs to
  another agent). One-slot condition **emulated** by a local pinning proxy `s3-8/slotpin.mjs` on 127.0.0.1:18098: every JSON POST gets
  `id_slot: 0` (llama-server defers a task until slot 0 is free, so replies and reads queue on one 32768-token slot as on pair 1's
  `--parallel 1` server), and `/props` reports `total_slots: 1` so the product's R4 side slot stays off as it would on a one-slot server.
  Verified: two concurrent completions through the proxy both ran on slot 0, back to back. `/slots` is polled every 5 s; any slot-1 activity
  (a foreign client) is logged as `foreign-slot` and reported. Deviation from pair 1: emulated, not a restarted one-slot server.
- Lane 38 fresh seed of today's install (23:24 UTC), all llama.cpp profiles and textgen URLs moved to the proxy (the seed pointed them at the
  owner's tunnel 18890 and GPU1's 18087), images and sprites off; bundle frozen from the same checkout as pair 1, page verified `34bad536`.
  Story-orchestrator settings vs lane 66: equal except three off-by-default trials stored explicitly false on lane 38.
- Sessions control-2, K4a-2, control-3, K4a-3, fixtures `s38-control.json` / `s38-K4a.json` (v2 capture). Scoring (`s3-8/an2.py`): floor
  as declared, first-token p95 over all 90 turns per arm (pairs 1-3 pooled, nearest rank), K4a <= 1.25x control; per-pair p95 reported.
  "No dropped or queued-out reads" per session: drained, 0 failed read requests, 0 scheduler errors, `coverageEnd >= lastStableId`;
  measured on pairs 2-3 only.

### S3-8 continuation: run log (2026-12-07/08, Vast GPU0 via slot-pin proxy, lane 38)

- 23:23 UTC proxy up, GPU0 in use; 23:25-23:28 capture smoke (3 turns, not counted). 23:29-01:58 UTC control-2, K4a-2, control-3, K4a-3,
  every session exit 0, 30/30 turns, cleanup clean. `/slots` poll: 0 `foreign-slot` samples (GPU0 slot 1 never busy), so no foreign load.
  GPU0 back to as found (untouched server, health ok); proxy stopped; lane 38 stopped.
- First-token reply wait p50 / p95 (s), click-to-idle p95 (s):
  - pair 1 (GPU1 `--parallel 1`, v1 capture): control 19.4 / 32.0, 129.2; K4a 17.4 / 34.7, 164.3; p95 ratio 1.08
  - pair 2: control 15.1 / 28.3, 105.6; K4a 24.6 / 30.7, 87.6; p95 ratio 1.08
  - pair 3: control 23.5 / 43.8, 193.1; K4a 20.3 / 34.4, 149.8; p95 ratio 0.79
  - **pooled 90 turns per arm: control 18.7 / 34.0, 163.5; K4a 20.3 / 33.0, 122.4; first-token p95 ratio 0.97 (floor <= 1.25: met)**;
    click-to-idle p95 ratio 0.75.
- Reads (pairs 2-3, fixed capture): every session drained, 0 scheduler errors, 0 failed read-pass requests (control 43 + 57 `read`
  requests, K4a 98 + 92), `coverageEnd` = `lastStableId` in all four (control 80/80, 89/89; K4a 64/64, 83/83), union of read windows
  with no hole from message 1. K4a: 33 and 31 audits, every one with focused passes (wider windows under contention, fewer cycles, nothing
  left unread); control 43 and 58. control-3 also had 3 side requests time out on the page while queued behind the one slot (2 `inner`
  beats, 1 untagged non-stream call; proxy saw the client hang up); none was a read and the K4a arm had 0 failed requests of any kind.
- **S3-8 verdict: PASS.** Latency floor met on the declared pooled 90-turn p95 (0.97x) and in every pair (max 1.08x); the no-dropped-reads
  leg met in every measured session. Caveat: pair 1's coverage leg stays unmeasured (v1 capture, chat gone); pairs 2-3 ran on an
  emulated one-slot server (slot pin), pair 1 on a restarted one.
- GPU time: GPU0 23:23-01:58 UTC = **~2.6 GPU-h** (cap 3.5), incl. the smoke. Model calls: 4 x 30 live turns + 3 smoke turns. Sol 0.
- Evidence (private, so-sessions `evidence/memory-eval/s3-gpu-1207/s3-8/`): `*-2|3.result.json`, logs, `run4.sh`, `run4.log`,
  `slotpin.mjs`, `slotpin.jsonl`, `gen.py` (v2) + `gen.v1.py`, `an2.py`, `score-3pairs.txt`, `smoke3-control.*`.

### Owed

- S3-1 full (58 windows, 470 reads; ~6.4 GPU-h at stage speeds, more with K4a's loops) for a verdict; K4a's knowledge-pass loops at
  product-length windows (19/104) want a look before it (they cost wall time and may cost recall).
- ~~S3-8: two more matched pairs with the audit capture fixed~~ done 2026-12-08: PASS (pooled p95 0.97x, reads covered), see above.
- S3-6: no rerun (headline and precision both far under their floors). S3-5 moot. S3-7 not run (nothing adopted).
