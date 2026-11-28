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
- **Stage 1, measure arms on the real model** (RUNNING from 2026-11-28 on Vast 62882574, 2x3090): rows S1-0..S1-5, plan §6.
- **Stage 2, adopt** (NOT STARTED): the winning arm (if any) as a product default, blind Sol rating, live suite x2, guide update.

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
| Stage 1 rows | running | §Stage 1 run log below |
| Stage 2 | not started | — |

## Timeline

- 2026-10-28: live suite raw answers recorded (5 runs, lane 41, shipped prompt) — the input to the taxonomy.
- 2026-11-27: owner asks for a deep memory review; stage 0 approved. `49740a568` stage 0 (taxonomy, eval tooling, stage 1 plan).
- 2026-11-27: Astra 6.2 review folded (`dfce2134d`). Gates green 921.8 s. Merged `27d66d349`.
- 2026-11-28: replay driver (`c2c8907a4`, branch `v3.0-66-replay`): parity 7/10, not proven. Gates green 1244.6 s. Merged `e74deaade`.
- 2026-11-28: store-clock replay + real arms (`217f45950`, branch `v3.0-66-arms`): parity 10/10 proven; K2 Sol adjudication.
  Gates green 741.4 s. Merged `d7e617fcf`.
- 2026-11-28: owner approves stage 1 spend; Vast 62882574 back up after a queued restart; stage 1 agent started
  (branch `v3.0-66-s1`, worktree `C:\dev\so-66-s1`).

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
- Running: `v3.0-66-s1` (stage 1 record).

## Evidence (private, so-sessions `evidence/memory-eval/`)

- `windows/`, `labels/`, `set`, `sample`, `scores`, `raw-runs/2026-10-28`, `taxonomy-2026-10-28.json` (stage 0).
- `parity.json`, `parity-historical.json`, `parity-all-reads.json` (driver).
- `k2-replay.json`, `k2-adjudication/` (K2).
- `runs/<run>/` (stage 1 replay outputs, per item prompt/response).
- Reviews: `C:\dev\so-lanes\reviews\2026-11-27-memory\` (Astra prompt, raw output).

## Cost

- Stage 0: no GPU. Model calls: Sol 11, Astra 1.
- Stage 1 estimate: ~7.5 box hours (~$3 at $0.405/h).

## Stage 1 run log

Entries appended as rows finish: date/time UTC, row, arm, GPU, run n, headline recall with CI, secret-leak count, stop-rule events.

- 2026-11-28: started. Box bootstrap and parity re-check on master HEAD pending.

## Open

- Stage 2 decision after stage 1 (adopt the winning arm on by default, or none).
- Downstream recall probes (66 §4): ~3 GPU hours, not in stage 1 unless the owner adds it.
- Fresh sessions on the current build widen parity beyond one session.
