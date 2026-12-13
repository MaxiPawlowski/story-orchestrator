# v3.0 93 — Before the owner playtest (2026-12-13)

Owner 2026-12-12: "plan what we have to do before my playtest, include every low-hanging fruit; tomorrow I playtest." This session is
the main one from now on; two other sessions are live on this repo (images: "Model list for SillyTavern/ComfyUI"; older: "Versions 2.7
and 2.8 review and planning", writing plans 89/92).

Goal: one scored owner session tomorrow on a known, frozen build. Not a goal: building plan 88 first. The playtest is its baseline (88's
arms compare against exactly this build), and an overnight 88 build would land untested in the session it is meant to fix.

## State checked 2026-12-12 ~21:00 -03

- Master `509936b1d`. Staged bundle built 22:36Z, after the last `src/` merge (91 batch 2): current.
- ST and the controller are down. 3090 idle (1.5 GB desktop).
- Campaign: owner ST install ledger written 2026-12-05 20:26, after pin `70d7304` (20:20); no campaign commits since. Owner ST matches the pin.
- Built, unmerged: `v3.0-91-3` (gate record written, 8 behind), `v3.0-80-backoff` (80.3, 214 behind), `v3.0-86-g1` (save shrink, 68 behind).
  `v3.0-80-roster` (80.4 cast focus) stays out: off and unmeasured.
- Judge: TypeSafe 402 since 12-08; 86 E1 (merged) treats 402 as final with a cool-down, so play runs on fallbacks without stalls.
- Disk C: 93 GB free.
- Unknown: whether Artemis loads locally since the pagefile change of 11-29 (no local load recorded since).

## Rows

### A. Tonight, CPU, this session
- A1 Commit plans 87, 88, this doc, `docs/onboarding/` (home-server mention removed first), the `.claude/CLAUDE.md` status row.
- A2 Integration branch `v3.0-93-int` from master: merge `v3.0-91-3`, `v3.0-80-backoff`, `v3.0-86-g1`. One `npm run gates -- --full`
  (G1 touches the stored blob: `rollbackReplay.property` must be green). Merge to master, push, `npm run build && npm run stage &&
  npm run plugins:install`. Why: G1 stops ST dropping saves (809 dropped of 93 boundaries at 7 MB); 80.3 cuts stall re-checks.
- A3 Playtest scoreboard (`scripts/debug/so-playtest-score.mts`), reusing `so-journal` export, `so-voicing-score`, the boundary log:
  - deterministic, per session: round time (p50/p90, first reply), transitions with lag in replies, empty/thought-only replies,
    cross-voice trims, flags, judge fallback count, save losses;
  - a labelling pack for another model (Opus via opencode; Sol if not rate-limited) with plan 87's five categories (invented names,
    lore contradictions, out of character, continuity, place/beat mismatch) plus plan 70's (transition right/wrong, guidance ignored,
    acted for me); output to so-sessions, counts only to the owner.
  - Test: `scripts/debug/*.test.mts` on a recorded 11-29 chat export.
- A4 Rename profile "Artemis RunPod RP" to "Artemis Local RP" in the owner's ST (it points at 18888). Owner OK needed (install-wide).

### B. GPU (owner's 3090). Owner 2026-12-12 late: heavy GPU work paused tonight, runs tomorrow before the playtest
- B1 Smoke on a lane (never lane 0): controller start, Artemis load, one real turn. Proves the local load after the pagefile change.
- B2 Round time, 10 turns each on an adolion-fresh lane: defaults vs the lean profile (C2). Feeds C2 with a number, not a guess.

### C. Owner decisions before playing
- C1 Judge: top up TypeSafe, or play on fallbacks. Claude: top up if it is cheap; otherwise fallbacks are fine for this session and the
  scoreboard says so.
- C2 Profile for session 1:
  - (a) defaults minus images (Claude's pick: what 88 builds on is what gets measured; images cost a model swap and +25-35 s a turn and
    the image track is on hold);
  - (b) lean: also off living director, branching, road-ahead, rumors, meanwhile, character life/agendas, polish shadow.
  Thinking and inner voice stay on in both.
- C3 Story: the first hub, new chat, Start pane.

### D. Tomorrow
- D1 Freeze: no `stage`, `plugins:install`, ST restart or GPU use by any session from the owner's start until they say done. Message
  both other sessions (owner OK).
- D2 Owner plays per `docs/onboarding/playtest.html` (30-50 turns, swipe, Flag, session card).
- D3 After: journal export, A3 scoreboard, labels by another model, triage as INVENTORY rows (keep / fix / remove). No new plan docs.

### Low-hanging fruit seen, not for tonight
- Campaign character names sit in tracked files of this public repo (`scripts/debug/saga-review.py` and harness fixtures): move to
  so-sessions or the campaign repo. Own task.
- INVENTORY header recount (stale since 11-28).
- Prune 214 merged branches (owner decision).
- Move home-server notes out of `C:\dev\CLAUDE.md` (65 KB loaded in every session here).
- 84 finding: no chapter seal in 51 turns. Watch for it in the playtest instead of fixing blind.

## Owner decisions 2026-12-12 (~21:30 -03)
- C2: **defaults with images** (not Claude's pick (a)). The images session prepares the image path tonight; the playtest measures it.
- C1: wait for plan 92 (in progress in the older session); the owner prefers the **local** judge option. If no calibrated local judge
  lands tonight, the session runs on fallbacks and the scoreboard says so.
- B: GPU tonight OK (3090). Shared with the images session tonight: coordinate before loading Artemis.
- D1: message both other sessions (done 2026-12-12).
- C1 outcome (plan 92 session, 2026-12-12): no local judge for tomorrow. d1-2B is uncalibrated (every use refused) and moving even 4
  Artemis layers to RAM to make room drops decode 36.5 -> 10.8 tok/s (prefill 1230 -> 718). The playtest runs on judge fallbacks.
- Owner 2026-12-12 (late): "si podés prepará esas cosas para el playtest de mañana" = try the local judge anyway, resident beside
  Artemis with minimal swapping. Delegated to the plan 92 session: L3 measure (q8 KV, MTP drafter off, both: VRAM freed, tok/s),
  0.6B reranker fit, calibration rows for loreSelect (rerank-local) and any d1-2B use that fits; merge `v3.0-92-local` into the
  playtest build only if resident with no worrying slowdown AND rows pass, gated, by 02:00 -03. Otherwise fallbacks. Artemis KV/drafter
  changes are proposed to the owner, not applied (controller regression list).
- L3 results (plan 92 session, 2026-12-12 night): the owner's config already runs q8_0 KV (frees nothing); MTP drafter off costs ~33 %
  decode (30-32 -> 20-22 tok/s): rejected, so d1-2B cannot be resident. 0.6B reranker beside Artemis: loreSelect rerank 587-733 ms but
  VRAM peaks 24.05 of 24.58 GB (into the reserve) and the Artemis speed probe read like a spill: not proven safe. CPU-only reranker
  calibration (preregistered, floors unchanged) failed every row: lore tuning recall 0.40 / precision 0.36 (floors 0.8/0.7),
  held-out recall 0.08, lore-relevance precision@4 0.24 (floor 0.85), AUROC 0.68-0.79; CPU latency 12-27 s p95 per 64-entry request.
  **Decision: no local judge tomorrow, playtest on fallbacks**; `v3.0-92-local` stays unmerged until after the playtest. No morning GPU
  slot for plan 92.
- Images: the plan 89 build is not ready; play on master's image path (Qwen 2.1 int8 / WAI / JANKU, configured checkpoints present).

- Tomorrow's order before play: owner applies the quiet profile, B1 smoke + B2 round time (images on), then plan 92's L3 measure if quick;
  the local judge enters the build only if measured, calibrated and gated before the owner starts.

## GPU quiet profile (owner 2026-12-12)
- `C:\dev\tools\gpu-profile\gpu-profile.ps1` + tray `items\gpu.json`: silencioso = `nvidia-smi -pl 270` + `-lgc 0,1695` (memory clock untouched),
  normal = `-rgc` + `-pl 350`; not persistent. Needs admin (UAC); Claude's shell is not elevated, so the owner applies it before playing.
- Card: Gigabyte RTX 3090 Turbo (blower, 1 fan, VBIOS auto curve, minimum 30 %, no zero-RPM). Under 180-345 W load 2026-12-12: 83-89 %,
  ~4,800 RPM at 68-82 C. Fan curve not changed: GDDR6X junction temperature is not readable on Windows.

## Judge after the playtest (owner 2026-12-13 OK; plan 92 session, branch `v3.0-92-local` 41c491bf6)
- A burst (light sleep frees ~2.8 GiB): background uses only; d1 8-bit or the 0.6B reranker may fit, bf16 does not.
- B Artemis as judge through a controller judge lane (`docs/plans/v3.0/92-judge-lane-spec.md` on that branch); deciding floor >= 95 %
  answered under play load (October: 0/96).
- C LoRA distilled from logged TypeSafe answers: **blocked**, TypeSafe's customer agreement §2.3(b) forbids distillation from Output.
  Alternatives C1 gold labels, C2 distil an Apache-2.0 decision model on a rented box (~1-2 USD).
- Dataset: 33,040 logged play calls (load shape only, no question text), 3,297 re-askable requests (goldens + spike cache).
- Owner decisions owed after the playtest: C drop / C1 / C2; B for background uses only if pre-reply misses 1.5 s; bitsandbytes in the
  judge venv for 8-bit d1; top up TypeSafe or stay on fallbacks.

## Unresolved questions (owner)
- A4 rename OK (not answered; not done).

## Gate record

### 2026-12-12/13 night, Claude (CPU only)
- A1: `69346917e` (onboarding, plans 87/88, plan 93, CLAUDE.md row); AGENTS.md line landed in another session's `7e7135710`.
- A2: worktree `C:\dev\so-93-int`, branch `v3.0-93-int`: merged `v3.0-91-3`, `v3.0-91-6` (guide/codex/INVENTORY/plan 91 conflicts
  with 91-3: union; codex compact topic trimmed under 800 chars and the line budget, `1697bc579`), `v3.0-86-g1`, `v3.0-80-backoff`
  (import + trialsKit export conflicts; architecture budgets pass).
  - `npm run gates -- --full` run 1: red, codex topic too long + S5 line budget (mine, fixed), plus timing (innerCoordinator wait, childTree kill).
  - run 2 (`--full`): red only on timeouts (10 Storybook files at 15 s, loreSelect F21 re-ask) while another session ran a CPU reranker
    calibration; the failing jest files pass in isolation.
  - run 3 (`--resume`): red only at test:debug childTree "wrapper shell is killed" (timing; green in run 2).
  - run 4 (`--full`, PC quiet): all green except `startupWiring.review.test.ts` E5 (3/3 green in isolation, file untouched by the merges).
  - run 5 (`--resume`, affected): **all green** in 892 s.
  - Deviation: no single `--full` run was green end to end; every step was green in a full run, the last red was one timing test.
  - Merged to master `afb355607` (plus plan 92 docs from origin), pushed; `npm run build` (bundle 56bab8f16d5d), `npm run stage`,
    `npm run plugins:install` (all unchanged, no restart). ST is down; it loads the new bundle on start.
- A3: `f7d6301d2` `scripts/debug/so-playtest-score.mts` + `playtestScore.test.mts` (5/5); laneWriters guard green. Baselines (first
  take of a swiped reply): 11-29 chat 149 turns, round p50 306 s / p90 799 s, first reply p50 88 s, wait before each reply p50 16 s;
  11-30 chat 136 turns, round p50 194 s / p90 343 s, first reply p50 81 s, wait p50 11 s. `--label sol` caught both planted findings on a
  synthetic chat; `claude -p` is signed out (OAuth expired), so Claude labels run from this session.
- Images: configured checkpoints (WAI, JANKU) present after the 12-12 model cleanup; Artemis Q4_K_M and its MTP drafter present.
- B: not run (owner paused heavy GPU work for tonight).
- A3 check against the 12-06 private campaign review (Opus, with campaign sources: 29 findings, 7 high; invented 5, lore 9, out of
  character 3, continuity 6, place/beat 6). `so-playtest-score --label sol` on the same chat (66 turns, round p50 153 s, first reply
  p50 73 s): transcript only 35 findings (4 high; lore 1, continuity 19); with `--books auto` (the pinned story's 16 lorebooks, 599
  entries, ~200k chars) 35 findings (6 high; invented 8, lore 1, out of character 2, continuity 14, place/beat 3, guidance 5, voice 2).
  Totals and high-severity counts are close; the category boundary is not (Sol files lore breaks as invented names or continuity).
  Report totals + high per 100 replies, and invented + lore together; tomorrow label with Sol and with Claude (this session).

### 2026-12-13 morning: owner adds 88, campaign D/E, 89 prep, prune + cleanup; TypeSafe topped up (real judge)
- Owner (06:40 -03): plan 88 code, plan 88 campaign authoring (D decisive act, E clue lists, B4 approach lore + arrival quality),
  plan 89 image prep, branch prune + parent CLAUDE.md cleanup all go in today; TypeSafe topped up, so the judge is real again.
- Stopped the second `suite:nomodel` run (it was validating the previous build); rerun after the last stage.
- Merged `v3.0-post-playtest-int` (master + 88 A/B/C0/D/E + 92 local judge code, inert: default provider stays typesafe; full gates
  green without --resume at f5b4de8ba per plan 91) into master `2dc7b3ebc`, clean; build 129b22dd8001, staged, plugins:install (judge
  plugin updated, restart on ST start), pushed. Delta over the gated tree: harness scripts (so-playtest-score, nomodel prepare) + docs.
- Campaign authoring: plan 88 session (campaign content never to the owner), deadline 08:15 -03, then pin bump + owner ST reinstall.
- Plan 89 prep: plan 89 session. The played story has 0 prompted backgrounds and 0 codex facts with images, so it adds a "variants of
  an installed background" path (night first, dusk if time), full gates before merge, GPU after the campaign install, hard stop 09:15.
- Prune: 191 merged local branches deleted with `git branch -d` (0 refused), 63 left (unmerged or held by worktrees); list with SHAs in
  `C:\dev\backups\story-orchestrator\branches-before-prune-2026-12-13.txt`. Worktrees untouched.
- Parent `C:\dev\CLAUDE.md` 64.8 KB -> 1.6 KB: tray section + an index; tenazas notes -> `C:\dev\machine-notes\tenazas.md`
  (49.6 KB), PC/model notes -> `C:\dev\machine-notes\pc-ai.md` (14.8 KB), unchanged text; backup
  `C:\dev\backups\machine-notes\CLAUDE.md.bak-2026-12-13`.
- Timeline: campaign 08:15, image prep until 09:15, then the live smoke (shortened to ~5 real turns with images, real judge) as the live
  gate for 88 + 89, then the owner plays.

## Owner decisions 2026-12-13 (decisions page, `docs/onboarding/decisions.html`)
- Loops install switch: decide after seeing them today (off, or keep "lite" and give other stories `loop: false`).
- Judge: C2 (distil an Apache-2.0 decision model on a rented box); B (Artemis as judge) for every use even if pre-reply misses 1.5 s;
  keep paying TypeSafe while the local judge is built; install bitsandbytes (pinned) in the judge venv. Local judge revisited next week.
- Feature defaults: group into 4 pillars (Truth, Pressure, Agency, Presence) with one switch each; the status page must show per
  feature: on/off, measured or not, data missing.
- Round budget 60 s; review what can be optimized. Next build: speed ("everything is interesting").
- Chrome around the chat: as is. Style E in play: wait for the prep runner. Campaign sprites/poses: reopen through the prep runner.
- 80.4 cast focus: measure, switch on if it passes. Push cost (60 C2): the plan's value. Max-memory controller profile (10): adopt.
- Memory: spike stage 3 approved to run, but memory work pauses until next week (deep review then). 25 Q2: keep the current format.
- Repo/process: remove campaign names from the public repo going forward; cap agent instructions at ~40 KB; freeze and prune the
  harness using usage logs since October (not a 30-day window); keep plans, but merge and close them when more than X are open;
  clean worktrees without changes.
- Vast: the owner destroyed the box; a new one is created for the next long run. Undervolt: after the playtest. Second GPU: not now
  (likely in a few months).
- Open: the 12 in-chat element candidates (plan 44).
- Correction (Claude): the decisions page said 25's candidate A scored 0.65 vs 0.68; wrong. Facts tier was 8/20 = 0.40 on Artemis;
  candidate A reached 18/20 but lost on format (-0.267, blind Sol) and pushed intents precision under its 0.8 floor (0.73/0.77), so it
  was not adopted; the v3 scorer (Q1, owner 2026-10-28) counts facts-type MEMORY rows and the base passes at 14/20 = 0.70.
- Worktrees (owner: clean those without changes): 26 removed (merged or 5+ weeks old, no uncommitted changes; node_modules junction
  unlinked first, main node_modules intact), 20 merged branches deleted. 17 left: 4 in use (89-prep, 91-t4, 92, ppint/pinfix), 2 kept
  for upcoming rows (66-s3, 80-roster), 9 with uncommitted changes listed for the owner (57-58, 57b4-64d, 61-e1, inv-1: 12 files each;
  59-d3: 2; memory-cpu, pt-empty, 79-verify: 1; .claude/worktrees/charming-bell: 5). 44 local branches left. C: 103 GB free.
- Commit headroom (12:40Z): controller commitGuard refused Qwen for the night/dusk prep (commit 27 of 55.3 GB; pagefile 30/38.9 GB
  configured, 23.9 allocated) and Artemis could not reload (~30.5 GB asked). Owner chose D: pagefile fixed at 48 GB (49152/49152, owner sets
  it, admin + reboot) so the limit is ~79 GB with commitGuard kept on; owner also closed programs (B). Prep resumes after the reboot.

