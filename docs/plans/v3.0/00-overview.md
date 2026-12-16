# Implementation Overview — Story Orchestrator v3.0

> **2026-11-28:** per-plan status refreshed from evidence (`docs/plans/INVENTORY.md`, git log, gate records): §Plan status 2026-11-28 at the end; plan table rows 30-38 and Status rows 10, 27, 28 updated in place. Older status lines below are history.

> **2026-11-08:** quests and consequences wave planned, 48-55 (§Quests and consequences wave). Docs only, not scheduled.

> **2026-10-21 (owner):** renamed from v2.9 to v3.0; every reference was rewritten. v2.9 is now the 2026-10-21 additions triage (`docs/plans/v2.9/00-overview.md`).

> **2026-10-14 (owner):** 02 and 05.4 moved to v2.8 42 / 43.
>
> **2026-10-07:** 04 option D (agency notes → `auto`) moved to v2.7 33 W2. Decided (recommendations): 01 (SP1 swipe-back cache) and 05.1 (2D rig) dropped.

**Status 2026-10-26: REPLANNED** (§Replan 2026-10-26): tracks A controller/performance, B images, C witness redesign,
D v2.9 follow-ups, E deferred features on their triggers, F test economy. Controller plans 06-09 in build (09 live on the
owner's controller). Feature rows 01-05 still parked on their triggers.

**Was: DEFERRED (created 2026-10-03 at the v2.7 split).** v3.0 = everything the user deferred from the v2.7 plan set
on 2026-10-03, and the deferred remainders of plans that moved to v2.7 or v2.8. **Nothing here is scheduled until v2.8
and v2.9 close.** No plan is approved or built. Old → new numbers: `docs/plans/v2.7/RENUMBER.md`. Review findings applied:
`docs/plans/v2.7/review-2026-10-03.md` (old numbers), per plan in each file's "Review 2026-10-03" section.

## Replan 2026-10-26

Owner: "we would have to replan 3.0 with the new findings and developments." This section supersedes §Order if reopened and
the "nothing is scheduled until v2.8 and v2.9 close" clause of the 2026-10-03 status for the controller and image tracks
(they are in build now); the feature rows keep rule 2 (reopened only on their trigger, re-approved with floors restated).
Older sections stay as history.

### Inputs

- Controller: plans 06-09 (MTP n-max 2 live 2026-10-25; patched b11888 + RAM member cache 4 GiB live 2026-10-26, warm member
  switch 8.55 -> 3.8 s, member turn 14.6 -> 10.5 s, Sol 25 pairs better on every category, thinking floor missed as written
  23/25, owner adopted). In progress on the 09 branch (other agent): chat-first / second-slot bench (floors declared),
  rewound entries + `checkpoint_at`, idle next-speaker prefill (built, aborts on any arrival), async/RAM slot save, story-read
  line reorder, max-memory profile + tray toggle, unlock re-bench, IQ4_XS idea.
- Research: `research/context-chunking-web.md` (ranked shortlist), `research/fable-context-slicing.md` (674 recorded requests:
  side passes 78 %, chat waits 4.8 s p50 behind side passes; top 3 GPU tests ~15 / ~20 / ~10 min), `research/feature-impact-controller.md`
  (10 ranked risks + per-change model-lane regression list), `research/astra-controller-review.md` (bench accounting, RAM
  eviction coordination, partial key isolation).
- Close-out: `docs/plans/v2.9/13-close-out.md` (C1-C11, §Move to v3.0) and `05-deferred-items.md` §From the v2.8/v2.9 close-out.
- Recorded v2.9 misses (each plan's top status line): 06 F4 usefulness +0.0 (floor +0.5); 04 cue effect 0 points (event on
  screen); 02 S6 gain 0 at ceiling on the first set, but 100 points on the harder set (met; repetition score owed); 05 P5
  matcher p95 2.7-8.5 ms (floor 2 ms); C3 promise row = model miss (candidate prompt line in v2.8 47 §C3); J6.8 flaky; sprite
  head-box race fixed on master (`4732bd28`, `0940f561`), GPU verification owed.

### Owner priorities (2026-10-26) as planning rules

1. **Performance first.** Track A and the performance half of B go first.
2. **Blind rating before any output-changing adoption.** A change that can change what the player reads (binary, sampling,
   prompt order, quant, compaction, polish) is adopted only after a predeclared blind rating (Sol, pairs by hash) on real
   prompts; exact changes (token-identical restores, scheduling) need replay equivalence + timings only. Floors predeclared,
   never retuned; a miss is recorded and the owner decides (as with 09 A).
3. **Use VRAM and RAM to the limit**; headroom for other apps is the tray toggle's job (edge case), not the default.
4. **Images are a main feature**: image speed and image quality get their own track (B), not leftovers.
5. **Thinking and inner voice stay on**; any change that would switch them off is raised first.
6. **Private plugin, every built feature on by default**, below its floor too; only the owner switches one off.
7. **The owner's playthrough (v2.9 13 C1) is pending**; it produces flags (slotting below). GPU rule unchanged: no GPU work
   while the owner plays; no controller adoption on the owner's install during the playthrough (it would confound it).

### Tracks

Gate classes as v2.8 rule 7 (D deterministic, CL second-model, RP/LT real Artemis, R replay). GPU estimates are **est.**
(inferred from the named recorded run); "TO ESTIMATE" where nothing comparable was recorded.

**A. Controller and text performance**

- **A0 Prefix-stability gate** (web idea 5). Log the first-divergence token per cache key; payload goldens assert divergence
  at or after the per-turn boundary. Why now: every cache gain in A1 dies silently on one churning macro. Class D (payload
  goldens, no model). Depends: none. GPU 0.
- **A1 Plan 09 remainder** (owned by the 09 branch; not edited here). Order from Fable §10: C2 chat-first / second slot
  (floors declared in 09 §C2; est. ~15 min), rewound entries + `checkpoint_at` (Fable floors: warm p50 <= 3.0 s, state p50
  <= 0.8 GiB, hit rate at 2048 MiB >= 60 %, greedy identity on 4 prompts; est. ~20 min), idle next-speaker prefill (needs a
  send-latency floor from audit risk 4: TO DECIDE in 09), story-read line reorder (output-changing for extraction: gate =
  `so-live-suite` tiers within 0.02 of current goldens + payload golden; est. ~10 min + one live suite), async/RAM slot save.
  Correctness items first, before more speed (Astra, audit risks 5, 6, 8): RAM-mode eviction coordinated with image
  admission (`makeRoom` returns 0 today), native cache occupancy in `/status`, key isolation (unkeyed loads may consume keyed
  entries), erase on aborted requests. Class: exact changes R + timings; the read reorder RP (live suite). Depends: A0.
  GPU: 09 budget <= 90 min (09 §GPU budget) plus the regression list below per adopted change.
- **A2 Max-memory profile + tray headroom toggle** -> `10-max-memory-profile.md` (stub). Why now: owner rule 3; today's Max
  mode leaves reserves sized for other apps and a 4 GiB member cache holds about three ~1.3 GiB states (audit risk 6), so
  groups of 4+ thrash. Depends: A1 eviction coordination (audit risks 3, 5). Class: exact (timings, no-409, no fit spill) +
  image rows. GPU: TO ESTIMATE.
- **A3 Long context** -> `40-long-context-compaction.md` (compaction BUILT 2026-10-30 behind `memory.chapters.compact`, off until rating A3-R): chunked history compaction near 32K (web idea 3 / Fable idea 6, ~26K tokens
  saved per member turn once full, **output-changing: blind rating at compaction points**), then the moved rows R2/R7
  (B1-PFX/HIST), R12 SP6, R3 K5 at 32K. R5 B1-NARR (>= 48K) stays parked unless A2 makes a 48K text profile fit while images
  idle (question 9). Depends: A1. GPU: TO ESTIMATE.
- **A4 IQ4_XS vs Q4_K_M** (Astra rank 5): only if A2 shows VRAM is what blocks image residency. Output-changing: blind rating;
  download needs the owner's OK and the disk check. GPU: TO ESTIMATE.
- **Per-change regression list**: `research/feature-impact-controller.md` §Cross-feature model-lane regression list runs
  before each adoption (base set + the change's rows). Turned into a named batch list in F3.

**B. Images: speed and quality**

- **B1 Image performance after the unlock** -> `11-image-perf-after-unlock.md` (stub): quiet same-commit unlock re-bench
  (06 baseline SDXL median 7.84 s stock; v2.8 79 saw no gain on one unlocked run vs three stock), ComfyUI flags (attention
  backend, `--cache-ram`, fast paths), and the image <-> text thrash (audit risk 2: with MTP every image swaps text out and
  the reclaim can cold-start ComfyUI each cycle). Class: timings + image quality check where output changes. Depends: A1
  member cache state known (reload cost). GPU: TO ESTIMATE (06 image bench: 2 warm-ups + 6 runs per arm).
- **B2 Head-box follow-up**: GPU verification of the `SpriteBuilder` head-box race fix = the p41 image journey x2 owed by
  v2.9 13 (31/32 on 2026-10-26, frames[Cleo] refused 2/2 before the fix). Lands in the v2.9 freeze, listed here so it is not
  lost. Class RP (journey). GPU: est. ~70 min per run (v2.8 79 showcase run 71 min).
- **B3 Image quality misses left by v2.8 80**: R bust eye width (Ash, Bram) and E bright fringe (Ash, Cleo) recorded misses.
  Reopen only from playtest image flags (faces/eyes/edges) or the owner's 1-5 image score. No plan until then.
- **B4 Motion and avatars (feature rows, owner decision)**: 05.7 image-to-video loops: its trigger is met (v2.8 74 step 2
  NO-GO 2026-10-18); 05.5 per-chat avatars: on-demand look sprites now exist, so its trigger looks met (group-save overwrite
  and swipe rebuild still to measure first). 05.1 layered rig stays parked (74 no-go was the Sol review pass rate, not turns
  or parallax). Questions 6-7.

**C. Memory: witness redesign**

- **C1 Witness redesign** -> `12-witness-redesign.md` (stub). v2.8 42 W4 FAIL 2026-10-25: real exact-set 13/147 (0.088,
  floor 0.9), false inclusion 0.72 (floor 0.02); the read answers all-present; presence null control 0.84. The record stays
  unconsumed. Why now: v2.8 43 verbatim recall and any message-level filter depend on it; why maybe not now: no playtest
  flag has shown a character acting on a scene it missed (question 8). Class: offline scorer (D) over recorded sessions
  first, RP only for a design that clears it. GPU: TO ESTIMATE (W4 real run was 74 reads on lane 45).
- **C2 Promise row (C3)**: the candidate prompt line (v2.8 47 §C3: a promise said to "you" right after a cast member spoke
  is for that member) is a read-prompt change: gate = GS6 `--model judged` GS6.8 + `so-live-suite` tiers. Listed under D4.

**D. v2.9 follow-ups on recorded misses** (each: one change, one re-run, floor unchanged; plan 11 stop rules)

- **D1 06 F4 usefulness** (+0.0 vs +0.5): read the rater's pass-B reasons in the archived LT score first (no GPU); if a cause
  is named, one prompt change, then rerun B2 `lt06` (est. ~60 min + Sol rating, v2.9 13 C5). Else record and close.
- **D2 04 cue effect**: a corpus with the event told only through the cue, cue on/off, frozen before inference (est. 80
  replies; TO ESTIMATE in minutes). Class RP + CL.
- **D3 02 harder-set repetition**: compute `repetitionDownPct` offline from the recorded replies (no GPU, rater only).
- **D4 Promise line** (C2 above): est. ~25 min (v2.9 13 C3 budget).
- **D5 J6.8 flake**: classify from the two recorded runs (no GPU); then either `model: judged` with a stop rule or a property
  assertion; J6 x2 on a model lane.
- **D6 05 P5 matcher p95** (2.7-8.5 ms vs 2 ms): pure, no GPU; profile the stress fixture, fix or record. Performance rule.
- **D7 Real-play rows**: 05 P3 and 07's larger count scored over the owner's playtest transcripts (counts only, campaign
  content never shown to the owner; rater = another model). GPU 0 beyond the playtest itself.
- **D8 08 Studio false positive** (`quality-never-in-scope` on observation-only qualities): D, no GPU.

**E. Deferred features and their reopen conditions** (rule 2 unchanged: none is built because its turn came)

- **01 SP1 swipe-back cache**: auto-drop at the v3.0 freeze unless S4 >= 3 natural swipe-backs per 100 player turns over
  >= 300 turns of the owner's play. The playtest journal can count them (question 12).
- **04 D6/T22**: decision only; the playtest's "a character acted or decided for you" flags are the over-steer evidence it waits for.
- **05.2 SP10, 05.3 C4 panel, 05.5 persona-fit judge and same-Jev hosts, 05.6 Critic**: triggers unchanged; none met today
  (05.6: v2.8 09 built but not accepted, and no session yet shows the critic passing a chain another model rejects).
- **v2.9 03 S2 + S3 polish**: S2 at plan size is ready (`test/measurements/v2.9/03-s2/`, Sol rater, self-rating caveat); S3
  stays blocked on the P0 thought-carry design or the owner's approval of the carry reduction (question 10). Output-changing:
  blind rating per rule 2.
- **v2.8 55-59** (NPC commitments, social permissions, rituals, keepsakes, reconciliation) and the **v2.9 V3.0 triage rows**
  (`05-deferred-items.md`): reopen when a playtest flag names the gap, else stay parked (question 11).

**F. Test economy remainder** (v2.9 11)

- **F1 B3 replay backend** (class R): saves GPU on plumbing reruns; recordings come free with every E/M row from now on.
  Build: no GPU. Why now: Tracks A/B add many model-lane regression rows.
- **F2 B6 `suite:mutation` review**: no GPU.
- **F3 Controller regression batch**: the audit's per-change list as a named `st-lanes batch` list with `model: judged | any |
  none` per row, so `any` rows ride F1 replay once it exists. No GPU to build.

### Recommended order

0. **Close v2.9 first** (v2.9 13): playtest C1 (owner's time), `suite:nomodel` second green run, B2 image journey x2, J6 x2,
   freeze. No controller adoption on the owner's install while the playthrough runs.
1. **No-GPU work in parallel with 0**: A0, A1 correctness items, F3, D3, D5 (diagnosis), D6, D8, F2.
2. **A1** benches in Fable's order (C2 slot, rewound + `checkpoint_at`, idle prefill, read reorder), each adoption with the F3 list.
3. **A2** max-memory profile (after A1's eviction coordination).
4. **B1** image performance (needs the controller state from A1/A2 to be stable; can share a GPU window with A2).
5. **Playtest triage** (as soon as the owner hands the flags over; may pre-empt 2-4 for fix-now flags).
6. **D GPU rows** (D1, D2, D4) batched in one window on the adopted controller, so every number is on the final stack.
7. **C1** witness redesign: offline design + scorer first; GPU only for a design that clears the offline score.
8. **A3** long context, **A4** IQ4_XS, **B4** motion/avatars, **E** rows: each only on its trigger or the owner's go.
9. **F1** replay backend whenever GPU windows get scarce; at the latest before the v3.0 final suite.

GPU total for 2-4 + 6, known parts only: 09 <= 90 min, D1 ~60 min + rating, D4 ~25 min, B2 ~140 min (x2); A2, B1, D2 TO ESTIMATE.

### Dropped or parked, and why

- **Dropped**: v2.8 R8 thinking A/B (owner keeps thinking on); 09 B `-ub` 1024/2048 and C n-max 3 / probabilistic drafting
  (floors missed, 09 §Batch 1/2); ExLlamaV3 (07 spike); 06 stable head and depth-0 layout (blind rating + privacy); 08 disk
  member cache (superseded by 09 RAM mode); CUDA 12.4 vs 13.4 and b11889 (parity, 09 §Batch 1).
- **Parked**: 05.1 layered rig (trigger not met), R5 >= 48K (question 9), web shortlist §8 (`--swa-full`, CacheBlend) and
  Fable idea 8 private-suffix layout (same change class that failed rating; owner's call), Fable idea 9 SWA bridge
  (negative here), vLLM host KV offload (Astra: worth a re-read, ranks low).
- **Unchanged parking** (rule 2): 01, 04, 05.2, 05.3, 05.5, 05.6, v2.8 55-59, v2.9 V3.0 rows.

### Playtest flags: how they are slotted

Each flag from the owner's playthrough (Flag button + end notes) gets one verdict, recorded in v2.9 13 C1:

- **fix-now** (before the v2.9 freeze): a secret leak, a character acting for the player, a broken or covering UI, an empty or
  lost reply, anything that blocks play. Same gates as any change.
- **v3.0 track**: slow waits -> A (or B when an image is involved); image look/fit -> B3/B4; forgetting, contradiction,
  "knew what it never heard" -> C1/C2; cues, suggestions, echoes, voice repetition -> D; a missing feature -> the E row whose
  trigger it meets (or a new row with a trigger); a harness or measurement problem -> F.
- **not a defect**: with the reason.
- Flags never retune a floor. An output-changing fix still goes through rule 2's blind rating. Flags are counted against
  E triggers (01 S4 swipe-backs, 04 over-steer, 05.6 critic) and C1's reopen question.
- Reports to the owner name no campaign character, place or plot (counts only); content review goes to another model.

### Status (replan)

| Track | Plans | State 2026-10-26 |
|---|---|---|
| A | 09 (remainder), 10 (stub), A0, A3, A4 | 09 in build on its branch; 10 stub; A0/A3/A4 not started |
| B | 11 (stub), B2 in v2.9 13, B3/B4 | 11 stub; B2 owed by v2.9 freeze; B3/B4 wait for flags / owner |
| C | 12 (stub) | stub; record unconsumed |
| D | rows D1-D8 (homes: v2.9 02/04/05/06/08, v2.8 47, v2.9 11) | not started |
| E | 01, 04, 05.x, v2.9 03 S2/S3, v2.8 55-59, V3.0 rows | parked on triggers |
| F | v2.9 11 B3, B6 review, F3; 15 end batch | built 2026-10-26 on `v3.0-f-test-economy`, no GPU (v2.9 11 §Build record: B3 + B6 review + F3); first record/replay run owed in the end batch (`15-end-test-batch.md`) |

### Owner decisions 2026-10-26 ("as recommended")

1. Order A -> B -> triage -> D -> C, with B1 images in parallel with A1.
2. No controller changes on the owner's install during a play session.
3. Max memory is the default; the tray toggle frees headroom.
4. Output-changing bar: blind Sol rating on >= 25 real prompts, no category below -0.2, flags <= control + 2; thinking closure "no worse than control", declared before the run.
5. Downloads OK if they fit: a ComfyUI attention backend, an IQ4_XS Artemis file. Image-to-video models only with 6.
6. 05.7 image-to-video: one short trial, after B1.
7. 05.5 per-chat avatars: wait for playtest flags.
8. C1 witness redesign: offline design + scoring now, GPU later.
9. R5 48K context: test once A2 max memory works.
10. v2.9 03 S3: polish stays off; drop S3 for now.
11. v2.8 55-59: stay parked until a playtest flag names the gap.
12. SP1: count swipe-backs from the owner's playthrough; that decides S4.
13. D1 06 usefulness: one prompt change and a rerun.
14. llama.cpp patch: keep the fork for now; decide upstreaming after it is proven in play.

### Additions 2026-10-26 (playtest 1)

Plans 13-17 merged to master 2026-10-28 with `v3.0-wave1-integration` (full `npm run gates` green on the merged tree); the
State column below is current, the 2026-10-26 lines are history. 18-21 on master or their branches.

| Plan | Subject | Where | State (13-17: 2026-10-28; 18-21: 2026-10-26) |
|---|---|---|---|
| 13 | Prefix stability gate | master (merged 2026-10-28) | built, merged; first capture x2 done offline (end-batch captures); in-page recorder fires (no-model); real-generation recorder row owed |
| 14 | D follow-ups | master (merged 2026-10-28) | merged; D6 P5 miss recorded; D8 fixed 2026-10-29 (`cb5b036b`); D1 rerun (GPU + rating), J6 x2 (model lane), SP1 count owed |
| 15 | End test batch (GPU, ~6-7 h) | master | run 2026-10-27/28: §v3.0 end batch 2026-10-27; GBNF parity, render-survival now on master, not run |
| 16 | Twine/Twee spike | master (merged 2026-10-28) | spike-later (Astra triage), docs only |
| 17 | Reply polish integration review | master (merged 2026-10-28) | planned; polish stays off |
| 18 | Image e2e review (live, showcase lane) | master (written by the run) | baseline e2e26 NOT GREEN (4 misses, 2 environment); probe running |
| 19 | Talk pacing: one-shot instruction, yield on question, opening hook | master | stages 2 (`43c8121c`) and 3 (`f8b56971`) merged; campaign stage 2 on `v3.0-campaign-talk-s2`, not adopted (2026-10-29) |
| 20 | Visual bridge: identity/place packs, style recipe, resolver, default Qwen recipe, background renders | master | stages 1+2 merged (`3cea7708`); Qwen vs SDXL and background renders wait for the owner (2026-10-29) |
| 21 | Image fixes from playtest 1 | master | done (`2403c70f`, `f96dabda`, `d12deead`) |
| 25 | Read facts tier below floor on Artemis (`25-read-facts-tier.md`) | master | 2026-10-28: cause = the model writes facts as MEMORY lines, never FACT; prompt candidate A not adopted (rating format -0.267, intents precision < 0.8 on live x2); owner Q1+Q3 done (`v3.0-facts-count`): scorer v3 facts tier = product facts tier, offline rescore 8/20 -> 14/20 (floor 0.68 unchanged); parser keeps hybrid FACT lines (stored-output bug fix, rejected 35 -> 36/36); live suite x2 owed after the controller benchmark; Q2 open |
| 30 | Harvest plans index 2026-10-30 (`30-harvest-index.md`, review `30-review-sol.md`) | master | 2026-11-28: index; small harvest 1-3 merged (`90f201ae6`); plans 31-38 below |
| 31 | Outward narration and swipe contrast (`31-outward-narration-and-swipe-contrast.md`) | master | 2026-11-28: BUILT, merged `a955e6e55` |
| 32 | Player-chosen skip ahead (`32-player-skip-ahead.md`) | master | 2026-11-28: BUILT, off (`talk.skipAhead` false; RP rating MISS 2026-10-30), merged `c3b52eb91` |
| 33 | Deferred threads stop being pushed (`33-deferred-threads.md`) | master | 2026-11-28: BUILT, merged `086e98063` |
| 34 | Place and time grounding (`34-place-and-time-grounding.md`) | master | 2026-11-28: BUILT, merged `a955e6e55` |
| 35 | Story-time spans (Here now tab → plan 29) (`35-here-now-and-last-seen.md`) | master | 2026-11-28: PARTIAL: Here now tab built by 29 (`5f1b0b9cb`); story-time spans not built |
| 36 | Read failures per model (secret grid → plan 29) (`36-author-secret-grid-and-read-health.md`) | master | 2026-11-28: PARTIAL: grid + alert built by 29 (`7f9f8b3f6`); read health per model not built |
| 37 | Honest pipeline and feature cost rows (`37-honest-pipeline-and-feature-rows.md`) | master | 2026-11-28: built in 29 (`02cc9dbc5`) except named waits beyond the inner beat |
| 38 | Side-pass hygiene bundle (`38-side-pass-hygiene.md`) | master | 2026-11-28: NOT BUILT (branch `v3.0-38-sidepass` empty); 68 re-points it to a side-pass cost/value audit (owner) |

Research for 18-21: `research/image-audit-2026-10-26.md`, `image-astra-2026-10-26.md`, `image-astra-prep-bridge-2026-10-26.md`,
`talk-pacing-review-2026-10-26.md`, `talk-astra-2026-10-26.md`. Campaign hook placement: private, `adolion-campaign/docs/talk-hooks-plan-2026-10-26.md`.

Plan files from the integration branch (owner 2026-10-26):

- 17 `17-reply-polish-integration-review.md`: reply polish stays OFF; review the integration (thought-carry fix, ratings, route, S3 lane) before it returns (owner).
- 16 `16-twine-twee-spike.md`: Twine / Twee 3 import-export, SPIKE only; triage with Astra before any build (owner).

### Unresolved questions (owner decisions)

1. Track order A -> B -> playtest triage -> D -> C: confirm, or put images (B1) level with A1?
2. During your playthrough: hold every controller adoption on your install until you stop (recommended), or keep adopting between sessions?
3. Max-memory as the **default** mode, with the tray toggle giving headroom only when you use the PC for other things: yes?
4. Blind-rating standard for output-changing changes: reuse 09's floor (every category delta >= -0.2, flags <= control + 2) with
   at least 25 real prompts, and what thinking-closure floor (09 A was adopted at 23/25 vs control 19/25)?
5. Downloads: an attention backend for ComfyUI, an IQ4_XS Artemis file, image-to-video models (05.7): which may I fetch (each with the disk check)?
6. 05.7 image-to-video loops: its trigger is met (v2.8 74 step 2 NO-GO). Spike it (2 characters x 2 poses) or keep parked?
7. 05.5 per-chat avatars: reopen now that on-demand look sprites exist?
8. Witness redesign (C1): spend GPU on it now, or park until a playtest flag shows a character acting on a scene it missed?
9. R5 (>= 48K context): worth testing a 48K text profile under max-memory while images are idle, or drop it?
10. Reply polish: approve the thought-carry reduction for S3, require a preserved-carry design, or drop S3 (S2 then has no consumer)?
11. v2.8 55-59: reopen any before the playtest flags, or only on a flag?
12. SP1 swipe-back cache: count swipe-backs from your playthrough journal as its S4 evidence (needs >= 300 turns), or let it auto-drop at the freeze?
13. 06 F4: one prompt change and a rerun (~60 min + rating), or accept the miss as is?
14. Upstream the llama.cpp patch (`cache_key`, `cache_ckpt_max`, zero-fill) as a public PR from your account, or keep the fork?

## v3.0 end batch 2026-10-27

Run 2026-10-27 20:30Z to 2026-10-28 04:40Z, owner away, with a 1.5 h owner-ordered GPU pause (22:45Z-00:05Z; controller
stopped, the partial suite run discarded). Build: master `d9ff15db` staged in ST's slot (bundle `766f6afc…`, `dirty` = two
untracked files), never restaged; fixtures from master `f4e6fa16` after the pause (test material only). Controller: patched
b11888 + MTP n-max 2 + RAM member cache 4096 MiB, perf mode max, config sha256 `d48e439d…` unchanged before and after;
left running with ComfyUI as found. Lanes: 45 (model, adolion-fresh reseeded at pin `c5723c53`), 33 (images, image lane
only), 30/31/32 (offline no-model). Evidence: `C:\dev\so-lanes\reviews\v30-end-batch-2026-10-27\`, archived to so-sessions
`evidence/phase-c/v30-end-batch/` (4611 files + `extra/`, commit `16cd4408`). Floors unchanged; misses recorded.

Verdict: functional rows green except four reds diagnosed below (none a v3.0 regression in product code); the image
journey's functional steps pass 2/2 (head-box fix verified on the GPU) but both runs miss gpu-idle; timings during the
image window are confounded by a second agent's model lane on the same GPU.

### Controller regression list (feature-impact-controller.md), base set

- 1 GS1 x2 strict: GREEN 2/2, 9/9 each (batch `2026-10-27T21-39-29-460Z`, lane 45).
- 2 J5 (talk director on the critical path): RED in the first run on J5.6 only (the flagged line was the drafted member's own
  carried intent, not another member's: stale check); after the J5.6 fix on master (`739d7f74`) GREEN 7/7
  (batch `2026-10-28T00-34-59-608Z`). Record `test/journeys/records/v3.0-end-batch/2026-10-28T00-40-57-810Z_journey-J5.json`.
- 3 turn types: `live-v4-turn-types-real` GREEN (batch `2026-10-27T21-32-18-819Z`); `so-turn-types-check --skip-image
  --skip-solo` on the toy group ok (a-reply, c-greetings, c-origin, e-*); the solo leg is stale (solo stories were removed,
  `importStory failed in the solo chat` by design). v24-02 set, k8 swipe-append: inside `suite:nomodel` (green).
  J6: see the v2.9 rows below.
- 4 `v29-a02-stopped-reply` x2 GREEN (batch `2026-10-27T21-10-31-704Z`); `v24-01-stopped` green inside `suite:nomodel`.
- 5 `live-v28-24-reply-effort` RED (fixture, see diagnosis 1); `effects-preset` green inside `suite:nomodel`. J13 not run.
- 6 T8 via `so-prompt-batch` (capture lane 45, send to the controller): 4/4, floor 0.9 met (`45/debug/prompt-batch/t8-eb`).
  Item shas moved against the 10-25 capture `t8-I` (prompt changes since); scores unchanged.
- 7 Payload goldens x2 on a suite-prepared offline lane 32: eb-1 = eb-2 identical, and eb-1 = the v2.9 golden r4 (10-22)
  identical over all cases (`32/debug/payload-endbatch/`).
- 8 Full-length output + Sol rating: not run (bench window; nothing new adopted since 09's rating).

MTP / binary rows: `v28-a13-thought-carry` and `v28-40-local-judge-uncalibrated` green inside `suite:nomodel`; GBNF parity
not run (the checker lived on the integration branch; on master since 2026-10-28).
Cache rows: GS6 x1 GREEN 12/12 (batch `2026-10-27T22-18-00-220Z`); `live-rollback-derived` RED (diagnosis 2, not cache);
impersonate round trip on the toy group: member cache planned 3 -> 7, hits 1 -> 3, misses 2 -> 4, restore failures 0
(`diag/impersonate.log`); 4-member thrash not measured separately.
409 / reclaim rows: p41 x2 below; `so-sprite-builder` interleave, `sagaBatchPriority.mjs` (campaign images on hold) and
`retainBatchLi.mjs` (needs its own broker and text port, a bench window) not run; render-survival and comfy-kill checks
live on the integration branch then (on master since 2026-10-28), not run.
Controller samples (`controller/status-samples*.jsonl`, every 15 s):
- Lane 45 window (21:10-22:42Z): 0 new reclaims, no spill, fitCorrection 0, 100 replies with 0 waits on a reload, member
  cache planned 210 -> 253, hits 61 -> 84, restore failures 0, RAM available min 5552 MiB (text only).
- Image window (00:53-04:38Z, p41 x2, with another agent's model lane 36 on the same GPU and the no-model suite during
  run 2): text loads 1 -> 81 (text reloaded between almost every image job: audit risk 2), replies waiting on a reload
  0 -> 25, 1 reclaim, fitCorrection up to 1819 MiB, no spill, `ramShort` set in 118 samples ("workload 10746 + reserve 2048
  MiB" against 12740 available), RAM available min during an image lease 4276 MiB (the audit's 10240 MiB floor: miss,
  confounded), member cache hits 4 -> 11 of planned 10 -> 50, restore failures 0.

### Image journey (p41) x2, lane 33, images on deliberately

- `so-p41-journey run 1|2 --label eb` on the staged build, landmarks 8096 and ComfyUI up, lane headed.
- Run 1 (`33/debug/p41/2026-10-28T00-53-48-899Z-eb-real-run1`) and run 2 (`…2026-10-28T03-00-32-527Z-eb-real-run2`):
  NOT GREEN, each on gpu-idle only (45-71 % and 52-78 % utilisation > 10 %: the other agent's model lane was generating).
  Every other step passes both times, including frames[SO-P41 Cleo] 2/2 (refused 2/2 before `4732bd28`/`0940f561`: the
  head-box race fix is verified on the GPU). 10 turns each, 0 silent, 0 refusals, 0 stale findings; ComfyUI 40 / 40,
  Artemis 80 / 57, Sol 29 / 25 calls; cleanup leaked 0; lane header diff before/after clean (after a reload).
- Timing against the 10-27 post-install run on the same controller code: expressions 320-340 s vs 106-244 s, poses 49 min
  and 20 min vs 8 min. Not a regression claim: the GPU was shared with another lane (see the samples above).
- Harness residue the journey cleanup leaves: the cast's three empty character folders, two group image folders and two
  `plays` rows for deleted chats; moved to `C:\dev\backups\story-orchestrator\endbatch-lane33-residue-20261028\`.

### suite:nomodel (lanes 30, 31, offline)

- Run 1 (fixtures at `d9ff15db`): GREEN 189, RED 3 (`batch-2026-10-27T20-51-40-709Z.json`): J4 (profile picked after
  import), `v30-19s2-profile` (policy gained `leadMaxConsecutive`), `v30-19-opening-hook` (an llm hook cannot fire on a
  no-model lane since stage 3). All three fixed as test material on master (`f4e6fa16`); the opening hook ran on the model
  lane: GREEN.
- Run 2: aborted by the owner's GPU pause (partial, not counted).
- Run 3 (fixtures at `f4e6fa16`): **GREEN 191, RED 0, INCOMPLETE 0, NOT-RUNNABLE 0** (`batch-2026-10-28T03-06-06-757Z.json`).
  One green run on this fixture set; the freeze's "x2 consecutively" needs one more run on the same build.

### Diagnosis of the reds (no product code changed)

1. `live-v28-24-reply-effort` step 8, "off: 3 of 5 reply requests do not carry budget 1": fixture defect, not a regression.
   The captured rows (`diag/reply-effort.log`, `reply-effort-rows.txt`) are streamed replies with `reasoning_budget_tokens`
   1 and inner-beat requests (`stream: false`, `n_predict` 96, the BEAT/TONE prompt from `src/memory/innerBeat.ts:43`) with
   no budget key. The inner beat runs inside ST's generating window because the draft hook awaits it
   (`src/runtime/coordinators/innerCoordinator.ts:132`, request at `:77` via `:139/:156`); the fixture classifies rows by
   `document.body.dataset.generating` and counts the beat as a reply. The budget overlay is correct (loud only, quiet rows
   carry no key). The fixture was written in v2.8 24 and has no recorded green run. Fix: classify by `stream` (or the
   pass), not the generating flag.
2. `live-rollback-derived` step 13, "the edit did not roll the story back": product, from the editReread spike (on by
   default since `047d2335`, 2026-10-07), not v3.0. Trace (`diag/rollback.log`): the edit rolls the engine back (cp2 -> cp1,
   boundary 2 -> 0) and the notice is never visible. `src/runtime/spikes/editReread.ts:239` calls `rollbackFromMessage`,
   which sets `notices.lastRollback` (`src/runtime/rollback.ts:202`), then `:248` recommits the edited message with
   `commitBoundary(messageId)`, whose first act is `this.notices.lastRollback = null` (`src/runtime/runtimeManager.ts:250`).
   The player is never told the story stepped back after editing a consumed reply. Last run of the fixture: 2026-10-03,
   before the spike existed. J6.4 (Play page notice) still passes.
3. J6.11 / J6.12 blocked, "SillyTavern page navigated away during evaluation" at the `extract` right after `send`: harness or
   page-history, not reproduced outside `st-lanes batch --fresh-page`. Under batch it hit J6.11 in both runs of
   `2026-10-27T21-14-27-193Z` and J6.12 in `2026-10-28T00-24-48-647Z` (plus a J6.3 "Message 1 not found" flake there).
   Run directly through `so-journey` the full J6 is GREEN 12/12 (`…00-24-25-872Z_journey-J6.json`) and J6.11 alone passes. A
   second CDP client watching the main frame saw no navigation at the failure. The only in-product history move recorded
   was the workspace closing with `history.go(-depth)` (`src/components/workspace/WorkspaceShell.tsx:77`), which did not
   coincide with the failure. First seen 2026-10-26 run 2 (batch). Cause not pinned.

### Defects and findings

- D-EB1 (product, spike): edit re-read clears the rollback notice it just set (diagnosis 2).
- D-EB2 (fixture): reply-effort counts inner beats as replies (diagnosis 1).
- D-EB3 (harness): J6 under `batch --fresh-page` loses the page mid-evaluate (diagnosis 3).
- ~~D-EB4 (harness): `so-p41-journey cleanup` leaves empty character folders, group image folders and `plays` rows.~~ Fixed
  2026-10-29 (§Gate record: harness EB fixes); live p41 rerun owed.
- ~~J6.7 fixture race (1 of 6 runs, §End batch 2)~~ Fixed 2026-10-29 (§Gate record: harness EB fixes); live J6 x2 owed.
- D-EB5 (harness): `so-turn-types-check` solo leg is stale; `--skip-solo` should be the default.
- D-EB6 (process): `so-run-header diff` captures live from its own environment; run unlaned it read the owner's ST page on
  :8000 (read-only header capture, three times between 22:42Z and 00:51Z) and wrote `so-lanes/0/debug/run-header-diff-end.json`. Always
  run it through `st-lanes run <n> --`.
- Image/text thrash under shared GPU load (samples above): input for track B1 (11) and A2 (10).

### Blocks freezing v3.0

- ~~`suite:nomodel` needs a second consecutive green run on one build.~~ Met 2026-10-28 (§End batch 2).
- ~~J6 is not green x2 under the batch runner (D-EB3)~~ (met 2026-10-28, §End batch 2); D-EB1 fixed (§Gate record: end-batch fixes).
- The image journey misses gpu-idle every run; a clean GPU window (no other model lane) is needed to separate the
  floor from contention and to read the RAM floor.
- Owed elsewhere and still open: the owner playtest (v2.9 13 C1), GBNF parity and render-survival (on master since 2026-10-28),
  J13, the bench rows.

### Gate record: end-batch fixes 2026-10-28 (branch `v3.0-endbatch-fixes`)

- D-EB1 fixed. Cause: the edit re-read cycle rolls back (sets `notices.lastRollback`) then recommits and re-reads through
  `commitBoundary`, whose first line clears the notice. Fix: `CoordinatorDelegates.holdingRollbackNotice(work)` keeps a hold
  count; `commitBoundary` clears the notice only when no hold is open, and clears it on a fired transition (the re-read moved
  the story on again, so "stepped back" would be false). `EditReread.fire` runs each cycle inside the hold. The next turn
  still clears it. Census row `CoordinatorDelegates.holdingRollbackNotice` (local). Manager stays at 700/700.
- Jest: `editReread.review.test.ts` "D-EB1: an edit that steps the story back keeps the rollback notice through its re-read,
  and the next turn clears it" failed before the fix (notice `null`), passes after; "D-EB1: an edit whose re-read moves the
  story on again drops the notice" pins the fired-transition clear.
- D-EB2 fixed (fixture): `live-v28-24-reply-effort` classifies reply requests by `body.stream === true`, and fails any
  streamed request sent outside the generating window; budget assertions unchanged and strict.
- D-EB5 fixed (harness): `so-turn-types-check` solo leg removed (`d-reopen`, `d-swipe`, `--character`, `--skip-solo`);
  group checks only.
- `live-rollback-derived` (fixture): two flakes found on the way, neither product. A chained voice or the cp2 onEnter opener
  can land after the gate message, so editing `engine` (last message) missed the gate (run 2/4 below). The fixture now edits
  the gate message (`checkpointStartedMessageId`) after the turn settles, dates its two passes by it, and pins every other
  read to `SCENE_NONE` so a background read cannot re-propose the delta. Records which path ran (`edit re-read` = D-EB1 path).
- Live, lane 42 (model, `--allow-local`, local controller), candidate bundle `79c2575f52dc` served by a route holder on the
  lane browser (staged master untouched), every script through `st-lanes run 42 --`:
  - `live-rollback-derived`: run 1 green (old fixture, spike path, notice kind `edit`); run 2 red and run 4 red (old
    edit target, see above); runs 5 and 6 green on the final fixture, both on the edit re-read path, notice
    `{checkpointName, kind: "edit"}` present. Logs `C:\dev\so-lanes\42\debug\endfix\rollback-{1..6}.log`.
  - `live-v28-24-reply-effort`: green x2 (`effort-1.log`, `effort-2.log`), all four levels.
  - `so-turn-types-check --group "Group: Arin, DM Narrator" --image synthetic`: ok, 9/9 (setup, b-image, a-reply,
    c-greetings, c-origin, e-*), cleanup clean (`turn-types.log`).
- `npm run gates` (no `--resume`): all green in 411.3 s; jest 10745 passed / 1 skipped, Storybook 1010 passed, build,
  typecheck, typecheck:test, debug:typecheck, lint, test:debug, test:replay, test:plugin, test:release ok.
- `npm run gates:quick`: green (170.4 s) before the live runs.
- After merging master (talk fixes C, `fe50b961`) into the branch: `npm run gates` (no `--resume`) all green in 305.0 s;
  jest 10759 passed / 1 skipped, Storybook 1010 passed. Live rows not rerun on the merged tree (talk fixes touch no file here).

### End batch 2 2026-10-28 (staged `982f945d`, bundle `9aec23d35ee4`, not restaged during the runs)

suite:nomodel (v2.9 13 C8 x2): lanes 30,31 offline, `npm run suite:nomodel` (prepare + `st-lanes batch --strict --model none --fresh-page`):

- Run A 11:38Z: GREEN 189, RED 0, INCOMPLETE 2, NOT-RUNNABLE 0 (`C:\dev\so-lanes\batch-2026-10-28T11-38-06-242Z.json`).
  Both INCOMPLETE rows (`v24-01-transition-note-speaker`, `v27-37-agenda-effect-file`) lost the `--fresh-page` reload
  (`st-session reload`: `page.waitForFunction: Timeout 30000ms`, so the row never started). The J6 diagnosis below was
  writing a 2.5 GB Playwright protocol log on the same machine at the time. Environment, not counted.
- Run B 13:14Z: **GREEN 191, RED 0, INCOMPLETE 0, NOT-RUNNABLE 0** (`batch-2026-10-28T13-14-21-843Z.json`): 181 scenarios
  + 10 journeys (48 none checks).
- Run C: **GREEN 191, RED 0, INCOMPLETE 0, NOT-RUNNABLE 0** (`batch-2026-10-28T14-41-03-123Z.json`), started right after B on the same build. B and C are the two consecutive greens on one build that v2.9 13 C8 asks for.

J6 under `st-lanes batch --lanes 45 --repeat 2 --strict --fresh-page J6` (lane 45 model, `--allow-local`, local controller Artemis):

- D-EB3 cause: not a navigation. The Playwright CDP log (`DEBUG=pw:protocol`, one file per process) shows that the failing
  `Runtime.callFunctionOn` (`awaitPromise`) was answered with `{"code":-32000,"message":"Promise was collected"}`. Playwright
  1.58 `crExecutionContext.rewriteError` turns every non-script protocol error into "Execution context was destroyed, most
  likely because of a navigation". Evidence: a second CDP client saw no `frameNavigated` or `executionContextsCleared`, the
  page's `performance.now()` ran on across the failure, and an in-page probe holding the promises of
  `runExtractionNow` and `eventSource.emit` saw each one settle (slowest 20 s) while the harness still got
  "Promise was collected". Seen on `extract` (J6.11, J6.12) and `delete` (J6.3), each right after a group chat save. The
  first attempt's work had landed, so the S5 retry of J6.3 failed on "Message 1 not found". Not reproduced with plain
  timer/emit/fetch promises under forced GC. The V8-side trigger is not pinned. Excerpt:
  `C:\dev\so-lanes\45\debug\d-eb3-promise-collected.txt`.
- Old harness, 4 batches: `11-38-32-144Z` run 1 GREEN, run 2 BLOCKED J6.11; `12-15-28-304Z` run 1 RED (J6.3 + J6.11),
  run 2 GREEN after a J6.12 S5 retry; `12-41-49-596Z` (probe on) RED x2 (J6.3, J6.11); `12-02-46-719Z` discarded (the
  protocol log overflowed the batch parent's stderr buffer).
- Fix (harness, `scripts/debug/lib/evaluate.mts`): `evaluateInST` runs an async function as a page-side job. One
  synchronous call starts it and holds its promise on the page (`__soEvalJobs`), and synchronous polls every 100 ms read the
  outcome. A script error keeps its message, and a job the page no longer holds (a reload) reads as a navigation.
  Sync functions and fake pages keep the plain `page.evaluate`. Tests: `evaluate.test.mts` (5).
- Fixed harness, 3 batches, 0 navigation or harness errors in 6 runs:
  - `13-11-18-931Z`: run 1 GREEN; run 2 RED on J6.7. A background epistemic pass took the scripted debug response first,
    so the tracked belief was stamped message 12 instead of the scripted window end 11, and the edit at 12 correctly
    dropped it. Fixture race, open.
  - `13-38-44-358Z`: RED x2 on J6.8, caused by a fixture edit that selected the belief by message id. That was wrong: J6.8
    reuses J6.7's chat and the content dedups onto the earlier row. Reverted, not counted.
  - `14-01-33-428Z`: **GREEN x2** (11/11 automated each, 1 human row unscored). Records
    `test/journeys/records/v3.0-end-batch-2/2026-10-28T14-12-15-893Z_journey-J6.json`, `…14-25-21-760Z_journey-J6.json`.
- Open: the "Promise was collected" trigger itself. The J6.7 race is fixed (§Gate record: harness EB fixes).
- Gates (branch `v3.0-eb2-evaljob`, worktree `C:\dev\so-eb2-evaljob`): `npm run gates:quick` green (149.7 s); `npm run gates`
  (no `--resume`) all green in 395.9 s: jest 10799 passed / 1 skipped, test:debug 1640/1640, Storybook 1010 passed, build,
  typecheck, typecheck:test, debug:typecheck, lint, test:replay, test:plugin, test:release ok. Record lines added after the run (docs only).

### Gate record: harness EB fixes 2026-10-29 (branch `v3.0-harness-eb`, CPU only)

- J6.7 race. Cause: J6.7 and J6.8 left background reads on the real model. Any read whose answer names a scene break
  schedules an epistemic/ledger pass (`wiring/scheduler.ts` `scheduleSceneBreak`), and that pass reads the same
  `storyOrchestratorDebugEpistemicResponse` global the check had just scripted, stamping the belief at its own window end
  (12), so the edit at 12 rightly dropped it. Fix (fixture): J6.7's first step and a new first step of J6.8 pin
  `storyOrchestratorDebugExtractionResponse = 'SCENE_NONE'` (the scripted `extract` passes its response directly, so it
  is unaffected), as `live-rollback-derived` does; both wait `schedulerIdle` before the edit; J6.7 now fails early,
  naming the cause, when the tracked belief is not stamped at the scripted window end. Assertions otherwise unchanged.
- Guard: `scriptedPassesUnpinned` (`scripts/debug/lib/scenarioSchema.mts`): a model check (journey check or scenario) that
  scripts an epistemic/ledger response must pin background reads earlier in the same check (a `reload` drops the pin).
  Tests in `scenarioSchema.test.mts`: corpus clean; planted controls; the pre-fix J6 fires on J6.7 steps 5-6, J6.8 steps 4-5.
- D-EB4. Cause: `removeMarkedAssets` deletes cards and groups through ST, which keeps the card's `characters/<name>/`
  folder, the group's `user/images/<groupId>/` (cast and director images) and the plays index rows of the deleted chats.
  Fix (`scripts/debug/lib/p41Residue.mts`, called at the end of p41 cleanup, reported as `cleanup.residue`): owned groups =
  groups this cleanup deleted plus the groups of plays rows for the marker story, minus groups still listed by
  `/api/groups/all` or in the baseline (`protectedGroups`). Plays rows of owned groups are dropped and saved; owned image
  folders are emptied through ST's `/api/images/delete`, then removed; marker-named character folders with no listed
  card and no files are removed. Disk work only on a lane (`SO_LANE` >= 1, `<lane>/data/default-user`); a kept folder or
  refused delete counts as a leak. Tests: `p41Residue.test.mts` (7, fake fs and fake page).
- `npm run gates:quick` green (214.0 s). `npm run gates` (no `--resume`) all green in 869.3 s: jest 10809 passed / 1
  skipped, test:debug 1665/1665, Storybook 1010 passed, build, typecheck, typecheck:test, debug:typecheck, lint,
  test:replay, test:plugin, test:release ok. Record written after the run (docs only).
- Owed (model/GPU, not run today): J6 x2 under `st-lanes batch --repeat 2 --strict --fresh-page J6` on a model lane (J6.7
  cannot run on a no-model lane: it is a model check and the race needs a real background read); `so-p41-journey run` +
  `cleanup` on an image lane to see `cleanup.residue` remove the folders and rows live.
- J6 x2 run 2026-10-30 (GPU queue G1, REG-3; master `1e3a938d` staged, served `dist/index.js` sha256 `7793a8b80ccc`,
  1,232,693 B; lane 45, local controller on the owner config, Artemis 31B v1.1, thinking on): `st-lanes batch --lanes 45
  --repeat 2 --strict --fresh-page J6`. **Not green: 1 of 2.**
  - Run 1 GREEN 11/11 (838 s). Run 2 RED 9/11 (922 s), both fixture races, no product fault found:
  - J6.1: `wait checkpointIn [cp2, cp3, …]` then `expect activeCheckpoint: cp2`; the real model's second send moved the
    story to cp3 (the J6 wait-vs-exact gotcha). Fix (CPU): expect `activeCheckpointIn` or drop cp3+ from the wait.
  - J6.7: the new early check fired: "a background pass took the scripted response first: the belief is stamped message
    7, the scripted window ends at 9". J6.7 continues J6.6's chat; J6.6 sends real turns with unpinned reads, so a
    scene-break epistemic pass from J6.6 (window end 7) can still be queued (or held, which `schedulerIdle` counts as
    idle) when J6.7 scripts the epistemic global. Not verified by trace. Fix candidates (CPU): pin `SCENE_NONE` in
    J6.6 too, or have J6.7 wait for an empty heavy queue (held included) before scripting; extend
    `scriptedPassesUnpinned` to the previous check on the same chat.
  - Evidence: `C:/dev/so-lanes/45/debug/batch/2026-10-30T20-15-42-386Z/J6-run{1,2}/`, batch log
    `C:/dev/so-lanes/45/debug/g1-j6x2-batch.log`, summary `C:/dev/so-lanes/batch-2026-10-30T20-15-42-386Z.json`.
- J6 x2 rerun 2026-10-30 on master `e4c9e9f0` (fixture fixes `v3.0-harness-j6-1031` merged; staged bundle `93465494d1b1`;
  lane 45, same controller and model; peer on lane 41 only): same command. **GREEN 2 of 2**: run 1 11/11 (682 s), run 2
  11/11 (629 s), first try 11 of 11 each. REG-3 closed. Evidence: `C:/dev/so-lanes/45/debug/batch/2026-10-30T21-31-38-066Z/`,
  `C:/dev/so-lanes/45/debug/g3-j6x2-batch.log`, summary `C:/dev/so-lanes/batch-2026-10-30T21-31-38-066Z.json`.

### Gate record: harness J6 fixes 2026-10-31 (branch `v3.0-harness-j6-1031`, CPU only)

- J6.1: goal is "a boundary commits and a gate latches", not "parked at cp2"; expect is now `activeCheckpointIn` (same list as
  the wait) + `approached_board: true`.
- J6.7 (lane 45 run 2): J6.6 ran its sends, the read resumed after its reload and the edit's re-read unpinned, and ended
  without a scheduler-idle wait. Fix (fixture): J6.6 pins `SCENE_NONE` at its start and again after the reload, waits
  `schedulerIdle` before the reload and at its end; J6.7 ends on `schedulerIdle` (J6.8 scripts passes too); J6.7 picks
  its scripted belief by text (`/ferryman/`), not the first Arin belief (a real-model belief could be first); the stamp
  check and its message stay.
- Guard: `scriptedPassesUnpinned` also checks the check before a scripted one: every chat move (send, send_generate,
  edit, delete, swipe, host_delete, cut, reload; a reload drops the pin) pinned, and a `schedulerIdle` wait after the last
  one. Pre-fix J6 fires on J6.6 steps 1/3/6/8, J6.6's end and J6.7's end; corpus clean. Tests in `scenarioSchema.test.mts`.
- `so-ui.mts player-setup-choose` (lane 45 "no pane"): selectors were already current (272ca1bf). Cause: lane 45 holds
  `display.playerSetup: false` (`test/sessions/baseline-settings.json`), so the identity step settles itself and never
  shows. The verb now waits up to 8 s for the lazy step inside `dialog#so-briefing[open]`, scopes its clicks there, and
  names why when absent (`setupPaneMissing`: setting off, no player profile, already settled + choice/lock, dialog
  closed); `current` reads the snapshot. Tests in `briefingHarness.test.mts` (fake page).
- `npm run gates:quick` green (216.2 s). `npm run gates` (no `--resume`, master `a26fe086` merged) all green in 511.0 s:
  jest 11053 passed / 1 skipped, test:debug 1733/1733, Storybook 1134 passed, build, typecheck, typecheck:test,
  debug:typecheck, lint, test:replay, test:plugin, test:release ok. Record written after the run (docs only).
- Owed (model lane): J6 x2, `node scripts/debug/st-lanes.mts batch --lanes <n> --repeat 2 --strict --fresh-page J6` after
  `npm run build && npm run stage`.

## Rules

1. **Inherited.** v2.6, v2.7 (`v2.7/00-overview.md` §Rules) and v2.8 (`v2.8/00-overview.md` §Rules) rules and every
   invariant in `.claude/rules/architecture.md` apply.
2. **A deferred plan is not a backlog item.** Each one names what would reopen it (table below). When v2.8 closes, every
   row is either reopened (its trigger met, re-approved by the user with its floors restated) or dropped. None is built
   because its turn came.
3. **Stories run in group chats only** (v2.7 03). No plan here adds solo support.
4. **Version-qualified references** (review B12): every plan reference names its version ("v2.7 02 C2", "v2.8 21").
5. Gate classes as in v2.8 rule 7 (`v2.8/00-overview.md` §Gate taxonomy, review F15). A reopened plan states its class.

## Deferred items

Reopen state 2026-10-26: §Replan 2026-10-26 tracks E and B4 (05.7's trigger met; 05.5 avatars likely met).

| # | Item | Source (old v2.7 → new home) | Why deferred | What would reopen it | Depends on |
|---|---|---|---|---|---|
| 01 | `01-sp1-swipe-back-cache.md` SP1 swipe-back cache | old 16c (child of the removed 16 index) → v3.0 01 | S4 (≥ 3 natural swipe-backs per 100 player turns) is the deciding bar and only hand play can score it; S3's control made 0 reads; ST cannot swipe a non-last message | S4 ≥ 3 in the user's own play (≥ 300 turns), or a swipe-back left wrong state, or ST allows non-last swipes. **Otherwise auto-drop at the v3.0 freeze** (option (b), no counter; decided by the user 2026-10-03) | v2.8 01 (SP2 option A owns the mutation seam first); user's hand-played sessions |
| 02 | `02-sp9-witness-filter-v2.md` SP9 witness filter v2 (**moved to v2.8 42, owner 2026-10-14**) | old 22 → v3.0 02 (its option A shipped as v2.7 02 C2; K1/K2 fix in v2.7) | no accurate witness source (presence 4/40); host channels (Summarize, Vector Storage) leak regardless; stance change would promise privacy the host does not keep | sessions show characters acting on scenes they missed (not only secrets), and the user makes message-level privacy a goal; then B (extraction witness, offline, W4 ≥ 0.9) before any filter (C) | v2.7 02 C2 + **K1 fixed**; v2.8 21's offline presence-proxy result |
| 03 | `03-new-game-plus.md` New game plus: **moved to v2.8 45 (owner 2026-10-14)** | old 25 → v3.0 03 → v2.8 45 | the epilogue it would consume has never run live (`seal` off, no final chapter reached); nobody asked for it | the Q-M floors pass and `seal` ships (or an author opts in) **and** one live run reaches a `final` chapter; then B (typed outcome carry into a declared sequel) | v2.8 01 Q-M ratings; v2.7 06 plays index; v2.7 06 Continue list (option E) |
| 04 | `04-d6-t22-revisits.md` D6/T22 revisits (decision only) | old 23 → v3.0 04; the over-steer charter card, its completion contract and the sessions → v2.8 01 | D6/T22 defaults were reserved for a player session that has not happened; 1–3 decided (keep), 4 and 6 wait | the v2.8 01 over-steer session(s) (Claude's card + the user's play) hand over their digest; floors already predeclared in the plan | v2.8 01 card + sessions |
| 05.1 | `05-deferred-items.md` layered 2D rig | old 28 option D → v2.7 19 talking-sprites (D → here) | heavy build, auto-rig robustness unknown, Spine licence; user parked it | the v2.7 19 playtest asks for real head motion B + P cannot give | v2.7 18 sprite generation, v2.7 19 |
| 05.2 | SP10 tool-call turns, the rest | old 16d option A → v2.7 15 (B + C there) | nobody plays story chats with CC function calling | CC + tools in story chats, or a session finding on multi-boundary tool turns | v2.7 15 (probe removed; recipe in the v2.5 report) |
| 05.3 | C4 report-only staging panel | old 09 option E → v2.7 11 (close) | no author session asked for it | an author session finds jump staging wrong and painful to fix | v2.7 04 check registry (lands as a finding with an action) |
| 05.4 | Runtime verbatim recall (**moved to v2.8 43, owner 2026-10-14**) | old 29 B/P1/P5 → v2.8 21 (E0 + offline only) | in groups, recall needs a witness filter; unmeasured | E0 picks a winning arm (hit@4 ≥ 0.80), current VR1 and VR2 pass together on a fixture meeting v2.8 21 §6.2's minimums (≥ 20 positives, ≥ 20 nonce exclusions, ≥ 3 members, ≥ 2 secret scenes, ≥ 2 sessions), and a reversible witness record exists (old VR6 retired) | v2.8 21; v3.0 02 option B; v2.8 01 Q-M5 + P3 |
| 05.6 | Optional "Critic" role | v2.7 14 research decision 2 (home decided by the user 2026-10-03) | "after the wizard work" (v2.8 09) | v2.8 09 built, and the critic passes chains a different model rejects | v2.8 09; v2.7 14 role map |
| 05.5 | "Not in v2.7" items inside v2.8 plans (persona-fit judge, per-chat avatars, same-Jev hosts A5) | v2.8 03 / 08 / 14 | written before the split; placed in v3.0 by the user 2026-10-03 | per item, see `05-deferred-items.md` §05.5 | parent v2.8 plan |

## Order if reopened

**Superseded 2026-10-26** by §Replan 2026-10-26 §Recommended order; kept as history.

No build order is set. If several reopen at once, by dependency: 02 B before 05.4; 04 needs only v2.8 01's evidence
(decision, docs or a settings default); 01 and 03 are independent; 05.1 after v2.7 18/19.

## Status

| Plan | State |
|---|---|
| 01, 02, 04 | DEFERRED (user, 2026-10-03); user answers recorded inline; not scheduled before v2.8 closes |
| 03 | moved to v2.8 45 (owner 2026-10-14) |
| 05 | DEFERRED; entries recorded |
| 06 | `06-local-controller-perf.md` local controller performance: MTP n-max 2 ADOPTED 2026-10-25 (decode +35-52 %); depth-0 layout and stable head REJECTED by blind rating + privacy (reverted `cdbfd6a6`); reload timing uses a median |
| 07 | `07-inference-engine-eval.md` engine evaluation (SGLang, vLLM, ExLlamaV3, llama.cpp options): RESEARCH 2026-10-25, SPIKE 2026-10-26: ExLlamaV3 dropped (TTFT, RAM, Sol 3/8); b11888 + gateway member-state cache recommended (warm switch 9-10 s → 4.7-6.0 s) |
| 08 | `08-member-state-cache.md` per-member state cache: disk mode built 2026-10-26 and kept off (disk-bound saves); superseded by 09 RAM mode on the patched server |
| 09 | `09-controller-round-3.md` controller round 3: patched llama.cpp b11888 (`scripts/local/llama-patches/`) + RAM member cache 4 GiB LIVE on the owner controller 2026-10-26 (warm member switch 8.55 → 3.8 s, member turn 14.6 → 10.5 s; Sol 25 pairs better on all categories, thinking floor missed as written 23/25, owner adopted); 409 reserve-refusal fix + ComfyUI reclaim guards; chat-first queue built; max-memory profile, rewound entries + checkpoint_at, read reorder queued. Research: `research/` (web, Fable simulation, feature-impact audit, Astra review) |
| 10 | `10-max-memory-profile.md` max-memory profile + tray headroom toggle: STUB 2026-10-26 (replan track A2); built on branch `v3.0-a2-maxmem`, unmerged, live re-check + J13 owed in the next GPU window (2026-10-29); 2026-11-28: merged 2026-11-02 (`bb5f13b2`), A2-1 pass, J13 green; owner adoption owed. |
| 11 | `11-image-perf-after-unlock.md` image performance after the unlock, ComfyUI flags, image/text thrash: STUB 2026-10-26 (track B1), floors TO DECIDE |
| 15 | `15-end-test-batch.md` end test batch for the current wave (09 r3, A0, D1/D3/D5/D6/D8, C1, B1 prep, v2.9 freeze): DESIGN 2026-10-26, est. ~6 h GPU (up to ~7.2 h with conditionals), no-model and replay lanes in parallel |
| 12 | `12-witness-redesign.md` witness record redesign after v2.8 42 W4 FAIL: STUB 2026-10-26 (track C1); 2026-10-29: best design D2 exact-set 0.660 vs floor 0.9, FAIL; recommended parked until a playtest flag (owner question) |
| 26 | `26-llama-fork-round-4.md` llama.cpp fork round 4 (light sleep, fast load, read preemption, request-local n-gram): STUB 2026-10-28, floors in `research/llama-fork-opportunities.md` (workload measurement, C1-C9, Sol review); carried by 27 and 28 |
| 27 | `27-llama-fork-wrap-up.md` fork wrap-up (guarded light sleep W1, limited read preemption W4, seed rating tool W3): branch `v3.0-27-fork-wrapup`, gates green 2026-10-29, off by default, GPU recipe ~3.5 h owed, unmerged (merge after A2); 2026-11-28: merged `d89f1b82c`, all off. |
| 28 | `28-cache-spill-and-restore.md` member cache spill to disk across images (C5) + C6/C9 timing switches, so6 build: branch `v3.0-28-cache-spill`, gates green 2026-10-29, off by default, GPU recipe ~2 h owed, unmerged; 2026-11-28: merged `80b6d9652` (so6), off. |

## Decisions (user, 2026-10-03: as recommended)

| Question | Decided | Where |
|---|---|---|
| 01 park mechanism: (a) dev counter or (b) auto-drop | (b): no counter; auto-drop at the next freeze via `DROPPED_SPIKES` with a planted-import control, unless S4 data exists | v3.0 01 §Park mechanism |
| 05.5: the three "not in v2.7" items inside v2.8 plans (persona-fit judge, per-chat avatars, same-Jev hosts A5) | v3.0 scope; entries decided; v2.8 03 / 08 / 14 point here | v3.0 05 §05.5 |
| Optional "Critic" role (v2.7 14 decision 2, "after the wizard work") | here, as 05.6 | v3.0 05 §05.6 |

## Review 2026-10-03

Round 3 (Sol): R3-14, R3-15 applied; R3-15's homes decided by the user 2026-10-03.

## Integration record 2026-10-30 (harvest wave)

Branch `v3.0-harvest-wave` (worktree `C:/dev/so-harvest-wave`), cut from `28c1be1d`; master not moved by this branch.

- Merges, in order, each `--no-ff` with `npm run gates:quick` green before the next:
  1. `v3.0-harvest-1030-fixes` @96e74c62 (6 suspected defects, `extension-research-2026-10-30/SUMMARY.md` §Defect check)
  2. master `a7837a2a` (gates ports), then `v3.0-harness-cpu` @69f007c5 (C-H1..H5)
  3. `v3.0-memory-cpu` @e4ac137a (C-A1 readLayout, C-D4 promiseAddressee, C-D2 corpus)
  4. `v3.0-33-threads` @086e9806 (plan 33)
  5. `v3.0-34-grounding` @a955e6e5 (plan 34 + plan 31 arms)
  6. `v3.0-a3-compaction` @6f1d8433 (plan 40)
  7. `v3.0-32-skip` @c3b52eb9 (plan 32), then master `3d8c5280` (TavernOS check)
- Conflicts and resolutions:
  - 33 vs memory-cpu: source files (`memory/contract.ts`, parse files, `chapterKit.ts`) auto-merged; the stable-first read
    (C-A1) dropped 33's `[deferred]` lines because it renders the arc section with no arcs listed. Fixed:
    `renderArcContractSection` takes `deferrable`, stable-first passes `openArcs.length > 0`. `test/goldens/read-prompt/
    classic.json` + `stable-first.json` re-recorded on the merged contract (classic = today's default read incl. 33).
  - 34 and 32 vs 33/31: settings model/types/baseline-settings, `features/registry.ts` lists and `featureControls`
    entries unioned (`deferrals`, `deferredOutOfPrompt`, `historyNotes`, `outwardNarration`, `talk.swipeContrast`,
    `talk.skipAhead`); `gpu-queue-2026-10-30.md` keeps every row of both sides.
  - 40 vs 34 in `runtime/wiring/talk.ts`: both run in the interceptor; order fold -> `chapters.compact` -> history notes
    (notes land on the compacted rows; both off by default).
  - Budgets after merging: `settingsCopy.ts` split (`settingsCopyTools.ts`, S3); skip-ahead feature moved to
    `features/skipFeatures.ts` and `buildCastNames` to `runtime/castNameMap.ts` (S3 on `registry.ts`,
    `snapshotBuilder.ts`); plan 32's HUD-card skip button moved to the kit `Button` (raw-button ratchet, behaviour
    unchanged, id kept). memoryCoordinator stayed within 560.
  - Generated files regenerated, never hand-merged: `pages.generated.ts` + `docs/guide/author/` (`npm run docs:guide`),
    settings reference + README tables (`npm run docs:settings`), `test/goldens/arrival-findings.json`
    (`SO_RECORD_ARRIVAL_GOLDEN=1`).
- Bundle: `dist/index.js` 1,283,619 B (budget 1,300,000, unchanged).
- Full gate, once, no `--resume`, Storybook included: `npm run gates -- --serial` on `bb9bb53a`:
  `gates: all green in 1315.6s` (11 steps; jest 958 suites / 10965 passed, 1 skipped; Storybook 186 suites / 1064).
- Ship off pending ratings (built, default off): `extraction.readLayout`, `extraction.promiseAddressee`,
  `memory.deferredOutOfPrompt`, `memory.historyNotes`, `memory.outwardNarration`, `talk.swipeContrast`,
  `memory.chapters.compact`, `talk.skipAhead`. GPU rows in `gpu-queue-2026-10-30.md`.
- Owner decisions open from the defect check:
  - Regenerate after a trailing system row (group `regenerateGroup()` keeps SO's trailing row; new round lands under it):
    confirmed; the transition note is fixed 2026-10-31 (§Owner answers 2026-10-31); image placement `"message"` still open.
  - Mid-chat-started story (`storyStart` > 0) now folds nothing; owner may want pre-story rows folded too.
- Not run here: no GPU, lanes, staging or model calls; live gates for 31/32/33/34/40 stay owed (queue rows).

## Owner answers 2026-10-31

Branch `v3.0-owner-1031` (owner "as recommended"): HF-REGEN for the `/comment` transition note, player Q1-Q3
(`29-ui-rework.md` §Owner answers 2026-10-31).

- HF-REGEN: the note is never the last chat row. `EffectsApplier.announceText` queues it (chat id, active checkpoint, the
  row it followed) in a `TransitionNoteQueue` (`runtime/transitionNotes.ts`), which posts it on the next `GENERATION_STARTED` of type `normal` (not dry, never swipe,
  continue, regenerate, quiet, impersonate) and before an NPC reply of the entered checkpoint. ST emits that event before
  the player's row and before each group member's reply (`script.js:4299`, user row sent later inside `Generate`), so the
  note lands after the reply that moved the story and before the next row. The reply stays last: swipe arrows stay on it and
  group Regenerate deletes it as usual (`group-chats.js:167-188` stops only at a system row). Dropped with a journal line when
  the row it followed is gone (Regenerate deleted it), the checkpoint moved back, another chat is open, or notes were switched
  off. Wiring: `wiring/generation.ts` onStarted awaits `runtimeManager.postNotes` (in `managerDelegates.ts`, manager budget
  unchanged). Setting copy updated (settings reference regenerated).
- Tests: `effectsApplier.test.ts` "v3.0 HF-REGEN" (queue, type filter, Regenerate drop, rollback/chat/off drops, mid-round
  control) and the L2 J1.7 block; `runtimeManager.test.ts` announcement + C7 order; census row `wiring/generation.ts#onStarted`.
- Not changed here: image placement `"message"` (fixed later the same day, §CPU batch 2026-10-31); `test/scenarios/v30-hf-regen.json`
  stays the host repro (it posts its own `/comment`).
- Live: run 2026-10-31 on master `0f1c2da5` (staged), no-model lane 30, `test/scenarios/v30-hf-regen-lane.json`
  (`--sandbox --group "Group: Arin, DM Narrator"`, SO-UI fixture story), PASS twice in a row:
  - announce switched on through `#so-announce-transitions` (Settings → Display, setting-toggle), restored after;
  - `/cp set road_told true`, then a `/sendas` reply commits the boundary that fires camp → dawn: the note is queued, the reply stays
    the last row, no system row;
  - ST's own `Generate('normal')` (no backend: `online_status` `no_connection`, so it emits `GENERATION_STARTED` and returns; no
    player row, no reply) posts `◈ Dawn` directly under that reply; the member's reply is a `/sendas` stand-in (no model);
  - `/addswipe` on that last reply works (ST refuses it on a system row), swipe arrows show, pointer swipe right to the added swipe
    and back left work; ST hides the arrows at Generate's start and the no-backend return skips the end of round that shows them,
    so the scenario calls ST's `showSwipeButtons` there (recorded `swipesHiddenByNoBackendReturn: true`);
  - ST's Regenerate as a pointer click (`#options_button` → `#option_regenerate`) deletes exactly the last reply and stops at the note;
    the reply the note follows is unchanged.
  - Cleanup: sandbox chat deleted, library 0, mirror books 0, reap prompts 0, residue clean; run-header diff around the batch shows
    only the open chat moving (page on the welcome screen before, on the toy group after); inventories unchanged. Lane stopped.
  - Not covered without a model: the real-reply order (note before the player row, then the member reply) and Regenerate's new
    round; those rest on jest and ST source as before.
- Gates: `npm run gates:quick` green (55.3s). `npm run gates` (no `--resume`, Storybook included): run 1 red (codeHealth S3: `effectsApplier.ts` over the file budget, queue moved to `TransitionNoteQueue`), run 2 all green in 343.9s on `07aa15c08` (jest 11,064 passed / 1 skipped, test:debug 1,733, Storybook 191 suites / 1,133 tests, replay, release, plugin, lint, typechecks, build). Not staged.

## Adolion pin merge 2026-10-31

- Branch `v3.0-adolion-pin-1031` `2aa4a4f3` (pin `e11ceb95`, regenerated charters, cards doc, runs index; no campaign content here), master `1ccb416b` merged.
- `npm run gates:quick` green (125.0s). `npm run gates` (no `--resume`, Storybook included): all green in 410.2s (jest 11,064 passed / 1 skipped, test:debug 1,733, Storybook 191 suites / 1,133 tests, replay, release, plugin, lint, typechecks, build).
- Not staged, not reinstalled into any ST; lanes reseed from the new pin on their next `adolion-fresh.mts seed`.

## CPU batch 2026-10-31 (v3.0-cpu-1031b)

Branch `v3.0-cpu-1031b` (GPU paused: no model lanes, controller, ComfyUI or image jobs; nothing staged into ST).

- HF-REGEN live check: see §Owner answers 2026-10-31, Live (PASS twice on lane 30, scenario `test/scenarios/v30-hf-regen-lane.json`).
- Image rows never the last row: a picture posted as its own chat row (placement `"message"`, or `"inline"` with no reply to attach to,
  also the prepared-cast tool) waits in `ImageRowQueue` (`src/image/imageRows.ts`, host singleton `imageRowsHost.ts` `placeImage`) and
  posts on the next `GENERATION_STARTED` of type `normal` (same `postsBeforeGeneration` rule as the transition note), before the player's
  row, so the reply stays last for swipe and Regenerate. Dropped, with the picture file deleted, when another chat is open, the row it
  followed is gone (Regenerate) or the reply it illustrates changed (swipe, edit); a refused post is logged and keeps the file. Subscribed
  in `image/start.ts`, cleared (files deleted) when images stop. Setting copy for placement updated, settings reference regenerated.
  Tests: `src/image/imageRows.test.ts`. Not live (needs image generation); waiting rows do not survive a reload (file stays orphaned).
- `laneLoadAndStops.test.mts` flake: `revealSettingsControl` (`so-ui.mts`) takes `now`/`sleep`; both poll tests run on a fake clock and
  assert exact read counts (7 reads over 30 ms at 5 ms; mounted on the third read). No wall time left in the test.
- UI defects from the 29 p3 record: see `29-ui-rework.md` §CPU batch 2026-10-31.
- Found while screenshotting, fixed: the lazy-failure icon rule in `styles/status.css` held a raw form feed instead of `\f057` (since
  29 p3 `7f0bf930`). In the Tailwind sheet that is a bad string, so Chrome dropped every rule after it up to the stylesheet's recovery:
  all scoped utilities (`flex-col`, `flex-wrap`, ...). Visible as a collapsed Studio (graph toolbar and checkpoint editor squeezed
  into one-letter columns) on master `0f1c2da5` too (lane 30, staged build). Two tests held raw backspaces where `\b` was meant
  (`settingsReference.test.ts`, `guide.test.ts`), so their regexes never matched; with a real `\b` the guide check passes and the
  settings check's `Settings` prefix contradicted its own next line (rows read "Settings → Features → …"), so it now forbids only the
  removed "Story drawer". Guard `src/runtime/controlChars.guard.test.ts` (no C0 control characters in src text, planted control).
- Sprite copy list (owner): `so-sprite-copy.mts` default dry run, set `so_presentation_v1`, from lanes 42, 35 and 31 (the three holding it):
  109 files each, copy 0, same 109, conflict 0: the owner's install already has every file. Nothing written to the owner install
  (reports in each lane's `debug/sprite-copy/`). List: `C:\dev\so-lanes\sprite-copy-dryrun-1031.txt`.
- Gates: `npm run gates:quick` green per item. `npm run gates` (no `--resume`, Storybook included): run 1 red (test:debug: the worktree's
  copied campaign story index was built at the old pin `c5723c53`, rebuilt with `so-session.mts index` at `e11ceb95`; jest: errorCopy row
  for the image drop log, arrival golden missing the new scenario; Storybook: four image stories failed on `start.ts` importing
  `stHost/events`, the subscription moved into `stHost/imageSurface.ts` `onGenerationStart`, mocked), run 2 all green in 382.5s on
  `2cf25175` (jest 11,076 passed / 1 skipped, test:debug 1,734, Storybook 191 suites / 1,135 tests, replay, release, plugin, lint,
  typechecks, build). Not staged, not installed.

### Image rows across a reload (owner 2026-10-31)

- A queued picture row's file path is kept in the open chat's metadata (`story_orchestrator_image_rows` `{chatId, paths}`, same lifetime as
  the row, beside `story_orchestrator_image`; `stHost/image.ts` `imageRowRecord`/`imageWriteRowRecord`, WriteResult). Queue adds and saves;
  a post drops the path before `imagePlace`, so the posted row and the record land in one chat save; a refused post re-adds it; drops and
  `clear` forget a path once its delete succeeded (a 404 counts as removed).
- `ImageRowQueue.sweep(chatId, owns)` runs at start and whenever the open chat changes (`image/start.ts`, manager subscription,
  `beginRun(manager.getOwnership())` checked with the chat id before each delete and the record write): a recorded path still waiting in
  this page is skipped, one any message shows (`extra.media` url or text) is kept and forgotten, the rest deleted through `imageDelete`;
  a failed delete stays recorded for the next load. Placement copy never mentioned reload, unchanged.
- Tests: `src/image/imageRows.test.ts` (13; reload with a pending path deletes it, a posted path is kept, waiting/other chat/lapsed run
  skipped, failed delete kept). errorCopy row for the discard catch. Not run live (needs image generation).
- Gates: `npm run gates:quick` green. `npm run gates` (no `--resume`, Storybook included): run 1 red (jest: errorCopy row missing), run 2
  all green in 334.0s on `812cb196` (jest 11,081 passed / 1 skipped, test:debug 1,734, Storybook 1,135, replay, release, plugin, lint,
  typechecks, build). Not staged, not installed.

## Quests and consequences wave (plans 48-55, 2026-11-08)

Source: owner conversation with Astra 2026-11-08 ("make better quests that properly integrate into the story ... not
just to drive the player from A to B"). Claims checked against master `1aaa7ca09`: 17 accurate, 5 partly, 0 wrong
(48 §Review). Second opinion: codex `gpt-6.1-sol`, applied (48 §Second opinion). Every feature is its own switch, on
by default. Floors are declared in each plan before any measurement. PLANNED, docs only, not scheduled (2026-11-08; now: §Plan status 2026-11-28).

- 48 `48-quest-resolutions.md`: named resolutions separate from lifecycle, precedence instead of array order,
  conditional consequences in one boundary snapshot, resolution refs in gates/echoes/requires, Studio matrix +
  simulator, wizard recipe, guide. L, CPU + 1 h GPU journey. First.
- 49 `49-situations-and-pressures.md`: stakeholders on cast/factions, codex discoveries, pressures on events and story
  time only, optional/alternative steps. M. After 48.
- 50 `50-adaptive-agendas.md`: priorities, methods with abandon conditions, agenda ends, NPC-to-NPC commitments. M.
  After 48, parallel with 49.
- 51 `51-consequence-aware-director.md`: code-built candidates with recorded causes, seeded selection, frozen choice
  record. M. After 48 + 54.
- 52 `52-pacing-engagement-signals.md`: classify quiet stretches before escalating; escalation only from established
  pressures. M. Parallel with 48.
- 53 `53-belief-trust-world-pressures.md`: research stub (informants, trust, faction objectives). Not scheduled.
- 54 `54-story-record.md`: what happened / why / who knows / what is open, a projection over existing stores. S-M. With
  48.
- 55 `55-situation-recipes.md`: six original recipes as guide + wizard knowledge, plus licence findings (links only,
  nothing bundled). S-M. After 48's schema is fixed.

Recommended order: 48 + 54 → 55 → 49 ∥ 50 → 51; 52 any time; 53 waits for a playtest flag.

## Harvest 2026-11-15 follow-ups (plans 56-63)

- Source: `56-harvest-2026-11-15.md`; A1-A3 built 2026-11-15 (`4a7c36717`).
- The rest is PLANNED, docs only, not scheduled (2026-11-15; now: §Plan status 2026-11-28).
- Every play-prompt change waits for a blind rating.

Plans:

- 57 `57-harvest-suspected-defects.md`: swipe-number revision keys, construction-only loops, empty-reasoning thought leak, flashback
  time, JSON decorative spaces. Fixture first. S, CPU.
- 58 `58-extension-conflict-rows.md`: WorldsApart, Deslopper rewrite mode, Deep Swipe Repair rows; "open in editor" link. S, CPU.
- 59 `59-prose-measures-and-repairs.md`: offline prose-measure scorer beside every rating (first); deterministic repairs, prompt-copy
  cleaning and retold-line cut, each rated before on. S then M.
- 60 `60-checks-and-quest-offers.md`: authored weak cost, push a miss, advantage, quest accept chip, label holds, lore on public state.
  S-M.
- 61 `61-cited-memory.md`: cited canon, removal evidence, merge citations, quote folding. M; real-LLM measurement.
- 62 `62-image-identity-and-scene-audio.md`: tagger, art direction, blink swaps (wait for the image track); scene audio. S-M.
- 63 `63-offstage-messages.md`: phone tab stub; owner question.

Recommended order: 57 ∥ 58 → 59 D1 → 60 → 61; 62 H1 any time; 62 F rows and 63 wait for the owner.

## Harvest 2026-11-27 (plan 64)

- Source: `64-harvest-2026-11-27.md`, `extension-research-2026-11-27/SUMMARY.md`.
- Scope: 9 new and 23 updated repos; chami-scene-plugin excluded (SUSPICIOUS).
- Defects A1-A3 (code path confirmed, fixture first) and B1 (fixture needed).
- Conflict rows G4-G8 go to 58.
- Candidates D-G. PLANNED, docs only (2026-11-27; now: §Plan status 2026-11-28).
- Review of 49-64 and one build order: `65-review-2026-11-27.md`.
- Memory extraction spike, stage 0 (diagnosis, eval set, stage-1 plan): `66-memory-spike.md`.

## Model default 2026-11-27

- 2026-11-27 (owner): default Sol moves to gpt-6.2-sol; ratings before this date used 6.1-sol, so cross-date rating comparisons carry a rater change. Live PONG/authoring proof on 6.2-sol OWED (subscription quota reached 2026-11-27).
- Live proof 2026-11-27 (after quota returned, master 256a9bbee): one `complete` call through the harness plugin's own service (`createHarnessService` + `validateComplete`, role `authoring`, model = `DEFAULT_MODELS.opencode[0]` = `openai/gpt-6.2-sol`, OpenCode service via `@opencode/client`; plugin code = the installed copy, byte-identical to master; no ST server, no lane, no GPU): `ok`, text `PONG`, served model `openai/gpt-6.2-sol`, finish `stop`, 3171 ms, usage 359 in / 6 out. Proof no longer owed.

## Plan status 2026-11-28 (plans 39-69)

From `docs/plans/INVENTORY.md` (built 2026-11-28 on `642edaebb`), rechecked against git log on `8b8309cb8`; "merged" = ancestor of
master. Records = each plan's Gate record unless named. 30-38: plan table above.

- 39 `39-sprite-motion.md`: BUILT, merged `eda792b01` (`sprites.effects`).
- 40 `40-long-context-compaction.md`: BUILT, off (`memory.chapters.compact` until rating A3-R), merged `6f1d8433`.
- 41 `41-memory-wave1.md`: BUILT, merged `4b54f7662` (A), `a0d49e1d3` (B); switches on.
- 42 `42-mechanics-wave.md`: BUILT: 42a F `6d4bde3c0`, G `e2d119e1d`; 42b items built in 43 phase 2.
- 43 `43-research-roadmap.md`: PARTIAL: phases 1-3 built; phase 4 ratings and phase 5 not built; R on unmerged `v3.0-43-r`.
- 44 `44-in-chat-elements.md`: PARTIAL: five elements built (`b57d6c43a`); twelve candidates undecided.
- 45 `45-animated-backdrops.md`: BUILT, last merge `c41bb2877`; `v3.0-45-review` unmerged (merges only).
- 46 `46-guide-site-showcase.md`: BUILT, merged `4939dde66`, `35dd12e3f`, `d28de6172`.
- 47 `47-harvest-2026-11-08.md`: PARTIAL: A1-A6 (`d4d74f7f8`), B1/B3/B4/D1, archctl merged; candidates C-F mostly untouched.
- 48 `48-quest-resolutions.md`: BUILT, merged; journey x2 floors PASS 2026-11-28.
- 49 `49-situations-and-pressures.md`: BUILT, merged `5dab993a7`.
- 50 `50-adaptive-agendas.md`: BUILT, merged `1906f6a8a`.
- 51 `51-consequence-aware-director.md`: BUILT, merged `29b9dfa6c`.
- 52 `52-pacing-engagement-signals.md`: BUILT, merged `daeb521e7`; GPU rows `5d91d2373`.
- 53 `53-belief-trust-world-pressures.md`: parked research stub until a playtest flag (65 §2).
- 54 `54-story-record.md`: BUILT; no-model x2 PASS (gate records 2026-11-08/09).
- 55 `55-situation-recipes.md`: BUILT, merged `95d05083a` (`copilot.situationRecipes` on).
- 56 `56-harvest-2026-11-15.md`: PARTIAL: A1-A3 built (`4a7c36717`); B-H routed to 57-63.
- 57 `57-harvest-suspected-defects.md`: B1, B2 (a), H2 merged; B4 flashback marker merged `642edaebb`, real-model row owed; B3 closed (count 0).
- 58 `58-extension-conflict-rows.md`: BUILT: G1-G8 merged (`1edf73a82`), H3 merged.
- 59 `59-prose-measures-and-repairs.md`: BUILT: D1, D2, D3 (`34e55b0ba`) merged; D2 Sol rating PASS on unmerged `v3.0-sol-ratings`.
- 60 `60-checks-and-quest-offers.md`: BUILT: dice (`cfa1eb704`), C4 (`8c22dfbe4`), C6 (`0e005daaa`); C2 push cost default open (68).
- 61 `61-cited-memory.md`: PARTIAL: E1, E2a (`c6695e0f5`), E4 merged; E2b-E2d, E3 not built; real-model probes + rating owed.
- 62 `62-image-identity-and-scene-audio.md`: held with the image track (owner 2026-10-15/11-08, 65 §2).
- 63 `63-offstage-messages.md`: parked (65 §3, invented-message risk).
- 64 `64-harvest-2026-11-27.md`: PARTIAL: A, D1-D3, D6, E1, F1/F3-F6 merged (`642edaebb`, `c6695e0f5`), D4 arm merged off; B1 fixture on unmerged `v3.0-final-batch`; rest planned.
- 65 `65-review-2026-11-27.md`: review + build order: steps 1-24, 26-27 built; 25 on unmerged `v3.0-final-batch`; 28 ratings owed; 29 owner-gated; 30 held.
- 66 `66-memory-spike.md`, `66-memory-spike-log.md`: stages 0-2 done (`866a809bb`, `d7e617fcf`, `819a89ea0`), no stage-2 arm adopted; instrument audit merged `1c1c397d9` (no verdict flips); stage 3 on unmerged `v3.0-66-s3` (S3-3 claim guard FAIL on held-out).
- 67 `67-decision-models-audit.md`: audit + plan, docs only, merged `15c6bc55f`; no product code.
- 68 `68-decisions-2026-11-28.md`: decisions record; open: 60 C2 push cost default, memory stage 3 spend, owner journal playtest.
- 69: not written yet; named by 68 (memory read-prompt cleanup, for owner review before build).

## Plan added 2026-12-13

- [94 — Model fit and Qwen 4 roleplay](94-model-fit-qwen4.md). Proposed evaluation; Qwen 4 already installed locally. Status in the inventory.
- [95 — Memory review](95-memory-review.md). Codex findings, three defect fixes, needle trace, value test. Status in the inventory.
