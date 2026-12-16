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

## Status check 2026-12-13, 14:48 -03

- Codex checked the main onboarding session and both coordinating Claude Code sessions at the owner's request.
- Main session's last handoff at 13:31 reported Artemis loaded, loops set to Lite, and the CPU-only suite started. TypeSafe was topped up per the morning record. Final permission to begin playing was still pending.
- Images session reported 134 finished variants, 90 approved edits, 44 color grades, 14 additional skips and zero failures. One location passed all three loop variants. The new handoff was to disable loops at the other 23 checkpoints before play.
- The campaign session had confirmed the earlier three-location install at extension pin commit `c9e8dff66`. No later pin or verified install for the one-location handoff was found.
- Local process inspection showed the CPU-only suite and a smoke scenario. No completion record for the suite or the five-turn real-model smoke with images and judge was found. Keep the final go-ahead pending until the campaign install and checks are confirmed.

## Remaining sequence, Codex proposal 2026-12-13

1. **Campaign session.** Confirm the final one-location loop allowlist and that the other 23 checkpoints cannot start a render. If the earlier three-location install is still current, finish the outstanding campaign edit, validate the built story with a cold cache, update the extension pin, back up and reinstall. Report only revisions, counts and install verification to the main session. The images session supplies the approved assets and its final allowlist.
2. **Main session.** Recover the result and target revision of the existing CPU suite before deciding on a rerun. Check whether each running scenario is the planned final smoke or an earlier scenario. Reuse an existing result when the staged build, campaign pin, image settings, model and judge route match. If a change affects those results, rerun the affected check once current work has finished.
3. **Main session.** Confirm about five real turns in the isolated lane with current campaign, Artemis thinking and inner voice, images and TypeSafe. Check that the real judge answers, saves persist, the UI and round timing are usable, and unapproved loops stay off. Record the observed judge route and any failure. A stalled suite or a failed smoke needs a diagnosis and a status update before assigning a new start time.
4. **Owner playtest.** Main session gives one explicit handoff with the verified build and pin and flags any unresolved limitation. Before playing, check the quiet GPU preset after the reboot. Freeze staging, restarts and GPU experiments. Record 30–50 turns, a swipe, flags and the session card following [the playtest guide](../../onboarding/playtest.html).
5. **After the owner finishes.** Export the journal to private evidence, run the scoreboard, label issues under the spoiler policy and triage them. Record the snapshot and round timings as the Artemis comparison. Check the owner-selected Lite setting disposition before the next experiment. [Plan 94](94-model-fit-qwen4.md) tracks the Qwen trial.

### Preparation record, 2026-12-13, Codex

- Owner narrowed this task to playtest preparation. Used the final Plan 89 private approve/drop records to reduce the campaign's
  prepared loop allowlist to one checkpoint. A fresh `python scripts/build_all.py` exited 0. Built campaign inspection found
  24 targeted checkpoints, one prepared loop, zero other enabled loop modes, and the default off. Built-story
  `validate-stories.mjs` and `check-scope.mjs` each exited 0 across nine stories. Campaign pin and installation still pending.
- Prepared a private five-generation scenario based on the existing campaign smoke, including its reload and swipe checks.
  Verified that it has five `send_generate` steps and no planted model response. Run against the final campaign on a model
  lane and verify real image and judge activity from evidence.
- The running “smoke” process was a fixture inside `suite:nomodel`. At 15:09 the suite's raw scenario artifacts contained
  176 passing and 42 non-passing records out of 220 selected scenarios and journeys. The aggregate verdict was pending.
  Do not call the suite green from these interim counts.
- Final `batch.json` records on lanes 30 and 31 total 184 GREEN, 34 RED and 2 NOT-RUNNABLE. After that suite exited,
  the private campaign's `scripts/check_all.sh --no-cache --serial` exited 0. Committed the loop-only change locally
  at private revision `a7b4afa` and started a lane 95 seed against that exact revision. The owner install still awaits verification.
- Advanced the four pin references using the same scope as `c9e8dff66`. `npm run gates:quick` exited 0 with 74 Jest suites
  and 968 tests passing, one suite and three tests skipped, and all 32 defect replay rows caught.
- Lane 95 finished importing the exact current campaign revision with a trusted baseline. Its seed exited 1 solely because
  the run started before the pin was updated. The page seed reported zero problems. Compared the installed revision in the
  inventory to the current pin and found them equal.
- Automatic approval review rejected the real smoke invocation because it would use the GPU and send private campaign
  context through TypeSafe under a preparation-only request. The command did not run. The prepared lane remains isolated.

### No-model failures and smoke follow-up, 2026-12-13

- Owner authorized the real smoke on lane 95 with images and TypeSafe, and requested triage of the 34 red rows.
- The first smoke stopped before turn one when the memory-profile probe failed. Controller status showed manual hold
  with no text model resident. Codex restored automatic operation after checking that no image lease or text work
  was active. A probe made during the resulting model load hit its 60-second timeout. Retried with text resident.
- Suite evidence is the final `batch.json` for lanes 30 and 31, batch `2026-12-13T16-35-03-291Z`. The table groups
  recorded symptoms. It does not assert that every red row represents a distinct product bug.

| Rows | Recorded symptom | Follow-up |
|---:|---|---|
| 3 | Witness and promises explicitly rejected install defaults of off. The briefing fixture failed to land its stubbed draft with drafting disabled by the no-model lane. | The three fixtures now enable their own feature during setup. Briefing installs its stub first. The sandbox restores settings. Rerun with defaults off. |
| 3 | Judge idle probe absent, context warning absent, media-service warning absent. | Reproduce with explicit fixture setup and backend assumptions. The no-model lane intentionally disables remote authoring work. |
| 8 | Fixed-name opener, persona switch and unlock, make-group and Play page entry, wand navigation, thinking warning and mobile longpress. | Check setup and selectors on a clean lane. A restart of lane 30 independently refused due to a residual persona. Keep that evidence; use a clean lane for retries. |
| 2 | Summarize and Vector Storage diagnostics missing. | Pin the host extensions and assert that the scenario actually seeded each copier. Confirm privacy behavior before changing thresholds. |
| 5 | Three curator boundary writes, a lore-entry write and a stale-save negative control. | Check acceptance, queue and save traces. The stale-save control itself failed to reproduce the hazard. |
| 6 | Epistemic belief retirement, fact injection, two quest rewards and two empty scene projections. | Rerun individually. Compare extracted state, boundary snapshot and UI before blaming assertion drift. |
| 7 | Two journeys, transition note, director prefetch, scene test, flashback read coverage and backdrop layers. | Replay the smallest failing assertion on an isolated lane. Prioritize a current playtest path with a reproducible failure. |

Red rows by group, fixture basenames and journey IDs:

- Fixed setup. `v28-42-witness`, `v28-47-promises`, `v28-10-briefing-draft`.
- Backend expectations. `v28-40-judge-consumers`, `v28-40-context-over-server`, `v28-40-workflow-findings`.
- Setup and UI. `v27-34-fixed-name`, `v27-34-persona-switch`, `v27-34-lock-refused`, `v27-03-no-group-solo-blob`,
  `v27-d-02-c11-f1a`, `v27-d-06-presence`, `v28-40-mobile-touch-longpress`, `v27-d-08-thinking-warning`.
- Copier diagnostics. `v27-d-02-c2-k1`, `v27-d-04-health-center`.
- Curator, lore and saves. `v27-d-02-c13-curator-tiers`, `v30-43k-curator-auto-all`, `v28-25-curator-constant-review`,
  `live-v10b-uid-revert`, `v28-69-k12-stale-book`.
- Memory, quests and scene state. `plan10-epistemic-ledger`, `plan07-memory`, `v27-36-quest-rewards`,
  `v27-36-quest-lifecycle`, `v28-65-scene-card`, `v28-65-scene-lines`.
- Remaining integrations. `J2`, `J11`, `effects-slash-quoting`, `v28-40-living-divergence-prefetch`,
  `v28-48-scene-test`, `v30-57-b4-flashback`, `v30-45a-backdrop-stage`.

- Keep the original suite result. Report reruns separately. Do not remove coverage, relax assertions or change production
  defaults to make the suite green. The live smoke and the campaign install are separately tracked.
- With Artemis resident, the lane 95 scenario exited 0 with all 17 steps passing. It generated five real turns in
  61, 143, 57, 75 and 69 seconds, then passed its reload and swipe checks. The exported journal recorded 113 TypeSafe
  events and zero fallbacks. Median wall time for the five generation steps was 69 seconds against the owner's 60-second
  objective. The read-only media probe reported images disabled in the lane, loops set to Lite, and HTTP 400 because
  ComfyUI was unreachable. The text, persistence and judge checks passed. Media and the owner install remain open.
- Reset only the disposable lane 30 persona fields using the lane safety guard and verified the offline configuration.
  Then ran the three corrected scenarios individually with `st-lanes.mts run 30 --evidence` and `so-scenario.mts run
  <fixture> --sandbox --model none`. Witness exited 0 (13/13), promises exited 0 (23/23), and briefing draft exited 0
  (8/8). The other 31 red rows and two not-runnable rows still need investigation. The original suite remains red.
- `npm run gates:quick` after the fixture fixes exited 0 with 74 suites and 968 tests passing, one suite and three tests
  skipped, and all 32 defect replay rows caught. Checked the list above against both final batch reports and found all
  34 red rows represented.

## 2026-12-16 (Claude): codex session folded in
- The owner's codex session (2026-12-13 10:29-18:48Z) wrote plan 94 (memory review, Artemis vs a balanced model, Qwen 4 + LoRA
  trial), review records 66-memory-review and 12-model-fit-review, the lane 95 smoke (17/17, round median 69 s, images not
  validated) and the 34-red triage above; committed here with its three fixture fixes.
- Campaign a7b4afa trimmed the loops in source but did not commit the rebuilt saga (HEAD build still had loop pre on 11
  checkpoints). Rebuilt with `check_all --no-cache` (green) and committed as campaign 6ed325e (loop pre on 1 checkpoint); pin and
  its follow-ups (charters, cards, runs.json commit field; route blobs unchanged) moved to 6ed325e.
- Owner ST library still held the saga with loop pre on 11 checkpoints (10 checkpoints differ from the build); reinstall owed.

## 2026-12-16 (Claude): disk cleanup (owner approved)
- Owner: the campaign repo is enough as a backup of authored content; old backups and stale copies go; test sessions are kept but light.
- Kept first in private so-sessions (commit 4170a4fce, pushed): records-only evidence of lanes 33, 35-38, 64-66, 77, 78, 85
  (`so-evidence archive --label cleanup-2026-12-16 --records-only`) and 22 `.tar.gz` packs of every chat (`*.jsonl`) and debug
  record of the lanes and old lane roots / ST copies removed (about 760 MB raw, 125 MB packed), under
  `evidence/phase-c/cleanup-2026-12-16/packed/`.
- Removed: 177 leftover worktree folders (only a node_modules junction; junction unlinked, target untouched), 12 lanes
  (33, 35-38, 64-66, 77, 78, 85, b0-live-local), 10 old lane roots, 30 ST copies `st-live*`/`st-*` of October, everything
  under `C:\dev\backups` except `machine-notes`, the owner install backup `adolion-install-20261213-1007` and the branch list
  (incl. the 10-10 ST copy, the October evidence, the quarantined extension, a WAMP/MySQL data backup and a SiYuan zip, owner
  OK). C: free 48.0 -> 99.9 GB. Kept: ST's own chat backups, lanes 0/30/31/95/reviews, so-sessions, st-image-director,
  st-extensions-research, ST-Copilot, so-poc-showcase.
- `test/sessions` made a sparse checkout of so-sessions (root files + `reviews/`): 31 GB on disk -> the 6.8 GB pack only; restore a
  dir with `git --git-dir=C:/dev/so-sessions.git --work-tree=test/sessions sparse-checkout add <dir>`. `sessions:archive` now adds
  with `--sparse` (test: a new session outside the cone is archived, hidden old sessions are not deleted). C: free 99.9 -> 131 GB.
  gates: all green (affected) 283.9s.

