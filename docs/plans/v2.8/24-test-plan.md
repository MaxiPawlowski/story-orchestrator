# Plan 24 — v2.8 test plan: feature → validation matrix, a capped real-model budget, Adolion golden sessions

**Status (2026-10-14, rework): WRITTEN, not run.** Owner 2026-10-14: no 60 hours of pod time for the tests; proper
scenarios on the Adolion campaign; the right validations and test cases. This rework replaces the plan sections below
(rules, per-plan index, final suite, sessions, budget). The plan as it stood this morning is Appendix A. Overview:
`00-overview.md`. Sources: `35-test-coverage.md`, `32-queue.md`, `40-build-now-no-gpu.md` §Deferred acceptance
protocols, `31-v27-wrap-backlog.md` (M/R rows), `v2.7/39-test-from-zero.md`, `v2.7/39a-parallel-runs-and-coverage.md`,
`test/phase-c/manifest.json` (204 rows), `test/phase-c/pod-estimates.json`.

**New budget (§Budget):** Artemis acceptance 9.4 h + informational at most 2.5 h = **12 h cap**, on one 3090 lane in
two nights plus the media night's share (pod optional, about EUR 4). Cloud (CL) about 28 lane-hours with no GPU,
DeepSeek capped at EUR 15. 3090 image time about 9 h, listed apart. Old estimate: about 100 Artemis lane-hours.

## Rules

1. **Tiers.** D = jest, Storybook, payload goldens, no-model browser scenarios. S = scripted judge or `debugResponse`
   plumbing: allowed for plumbing only, never sign-off of a model-consuming path. CL = cloud models: DeepSeek or Sol
   as reply/memory/authoring, TypeSafe as judge. LT = the local text route on the 3090. LI = ComfyUI on the 3090
   through the broker. RP = Artemis v1.1 replies (3090 at 32K, or a pod).
2. **Cheapest honest tier** (proposed, owner Q1). A model-consuming path needs a real-model check. Artemis (RP) is
   required only when the assertion reads Artemis's reply text or depends on the llama.cpp request path: thinking and
   its budget, thought leaks and empty replies, preset overlays, agency and narration quality, persona in replies, the
   scenario block in replies, living-card looks, talking sprites, prompt cache. When the assertion reads the pipeline
   (reads, judge calls, boundaries, payloads, rollback, UI), the reply is a carrier and a cloud reply (CL) validates it
   honestly. Every such move is listed in §Cuts and merges.
3. **Acceptance vs informational.** Acceptance rows are pass/fail on behaviour ("the assertion holds in both runs");
   they run ×2 and must be green. Informational rows carry a rate or rater floor; owner 2026-10-09 made every floor
   informational, so they run ×1, are recorded, never retuned, and may be deferred with a reopen trigger. A row moves
   to informational only for a stated reason (§Cuts and merges), never by changing its floor.
4. **One golden session, many rows.** A golden session is a journey on an adolion-fresh lane that plays one campaign
   story with generic player lines and checks many features in one chat; each journey check names the rows it closes.
   Journey checks fail independently, so one run gives a per-feature record. Checkpoints are found by structure
   (`effects.scenario`, `effects.preset`, `complications`, chapters, the product's `liv_` prefix), never named.
5. **×2, consecutive, one lane**, run header diffed around each batch. Run 2 reuses run 1's setup: the lane is
   seeded once with `adolion-fresh seed`, a never-run snapshot is taken (39a S1), and run 2 starts from that snapshot
   (owner Q3; otherwise a 10 min re-seed per run, +0.3 h in all).
6. **Carried evidence** (owner Q2). A row with an evidence pair recorded on or after 2026-10-10 keeps it if
   `git diff --stat <evidence commit>..<candidate> -- <the row's code paths>` is empty; otherwise it re-runs in its
   carrier. Carried rows are listed in §Phase C manifest.
7. **Offline before live.** A measurement whose inputs a golden session already records (judge tails, chat files,
   payload captures) is scored from those records, not from a dedicated play (J6d-style replay).
8. **Unchanged:** floors predeclared and never retuned; thinking and inner voice on; every built feature on by default;
   English only; group chats only; lanes 30+ for no-model work, never the owner's ST or lane 0; at most
   `SO_MAX_LLM_LANES` (2) model lanes; images and sprites off except in the media block; no ComfyUI from other lanes.
9. **Privacy.** Golden sessions name campaign groups and story ids only (both already public); player lines are
   generic; records and transcripts go to `so-sessions`; reports to the owner use counts. Campaign content review goes
   to a second model, never the owner.
10. **A written fixture is not a passed gate.** The golden sessions and smoke files below are validated by the loader
    and have never run; their first run on a model lane is a shakedown. A harness defect found there is fixed and the
    row re-run ×2 (39a triage).
11. **Readiness before the suite** (owner 2026-10-14). No golden session, smoke batch or Phase C row runs until
    all three checks below are recorded green in §Gate record (lists, counts only):
    - **Campaign scenarios and data.** Every row whose carrier is a golden session, AS-smoke or a campaign `lab/`
      scenario has the story structure it needs in the pinned campaign (`adolion-fresh.pin.json`): the checkpoint
      shapes, qualities, quests, life, stretches, encounters and lab copies its checks find by structure, plus every
      model-lane scenario it names. Check: campaign `scripts/check_all.sh` green, `lab/v28/check.py` resolves every
      group, member, story, checkpoint and mocked delta, `adolion-fresh check <lane>` 0 problems, and a
      row → carrier → campaign file list with no gaps. Missing data is added in the campaign repo (pin bump +
      reinstall), never faked in a fixture. Content review goes to a second model (rule 9).
    - **Plugin docs current.** Every built feature in the registry has its guide topic and settings page up to date:
      `copilot/guideCoverage.test.ts` and the guide drift test green, `npm run docs:guide` and `npm run docs:settings`
      leave no diff, and each merged plan since the last check (including 41, 52, 46, 47, 53, 60, 54) has its user
      guide section and Gate record. A feature whose docs lag is listed, fixed, then the check re-runs.
    - **Coverage is complete.** Every feature id in `src/features/` maps to at least one row in §Feature → validation
      matrix, every row names a carrier that exists (journey check, scenario file, jest file or measurement row),
      every planned test case in the plan docs' floor tables maps to a row or is listed with a reason in §Cuts and
      merges, and every newly merged plan (42–69) moves from §Planned features into the matrix when built. A
      generated coverage report (registry ids × matrix rows × carriers × plan floors) is attached to the record;
      an unmapped feature or floor is a red check, not a footnote.
12. **Image track closes first; the suite is text** (owner 2026-10-14). Image generation (LI rows, GS5, plan 33
    pose bodies, plan 36 frames and live-head rows, plan 41 journeys, reference views, cast illustration, changed
    looks, plan 28 broker legs) runs as its own close-out track: the 3090 block of 2026-10-14 plus at most one
    image close-out session. Its results are recorded per row and the track is then closed; what it cannot finish
    is listed as deferred with a reopen trigger, not carried into the suite. The real-model suite (golden sessions
    GS1–GS4, AS-smoke, targeted scenarios, measurements) then runs with `image.enabled` and `sprites.enabled` off
    and covers text and everything it drives: replies, thinking and inner voice, reads and memory, judge, director,
    quests and game layer, UI and rollback. GS5 is not part of the suite. The Adolion X6 animation job (about 36 h)
    is outside both and waits for the owner.
    **On hold (owner 2026-10-15):** all Adolion campaign image generation (X6 animation job, campaign sprite renders,
    pose conversion). The image close-out covers the POC only (showcase characters; plans 33, 36, 41 rows), run
    once the image-defect fixes are merged.

## Budget

Throughput basis: the 3090 serves one lane at 32K. A 98-turn SP6 cell with the judge on took 3 h 54 min, about
2.4 min per player turn (31 §3090 measurements, item 4). Campaign golden sessions are budgeted at 3.0 min per player
turn (more voices per turn), the Saga at 3.5, the synthetic two-member group at 2.5. A cloud turn is budgeted at
1.5 min. Seed 10 min per lane per night; snapshot restore 2 min per run.

### Old estimate (why it read as about 60 hours)

- v2.7 manifest rows needing Artemis: 79.7 lane-hours ×2 from `pod-estimates.json` (82.3 with resets per
  `node scripts/suite/pod-schedule.mjs`, about 42 pod-hours at two lanes, USD 30). By block: SP6/stretch 20.0,
  B1 arms 25.2, other C5 11.5, journeys 6.5, 38-C7 6.0, agency/warden 5.8, images 4.7.
- v2.8's own measurements (M21–M25, R1–R12) about 13 lane-hours; plans 42–53 RP legs about 5.
- Total about 100 Artemis lane-hours: about 50 pod-hours at two lanes, or 60 h of wall time with resets and pod
  starts.

### New budget

Artemis acceptance (×2 each, one 3090 lane):

- GS1 first hour: 14 generations × 3.0 + 6 = 48 min per run, 96 min.
- GS3 long road: 17 × 3.5 + 6 = 66 min per run, 132 min.
- GS4 stubborn player: 12 × 3.0 + 4 = 40 min per run, 80 min.
- GS5 media, Artemis share: 10 × 3.0 + 5 = 35 min per run, 70 min (night N3).
- T-R4 reply effort: 8 × 2.5 + 2 = 22 min per run, 44 min; J13 reply effect 10 min per run, 20 min.
- Campaign model scenarios (other agent, acceptance turns): commit-model 12 min per run, 24 min; encounters-model
  6 turns + one real pool, 20 min per run, 40 min.
- Seeds 3 × 10 and 14 snapshot restores × 2: 58 min.
- **Total 564 min = 9.4 h.** Plans 42–59 add about 0.3 h when built (checks folded into GS1–GS3, §Plans 42–59).

Artemis informational (×1, cap 2.5 h in the suite, priority order; anything over the cap is deferred with its
reopen trigger):

1. T-Q3 check narration (36-Q3), 10 turns on a synthetic checks story: 25 min.
2. Encounters-model M2 tail (35-M2 campaign arm): 21 min.
3. Over-steer card (33-W2-oversteer), 40 turns as a `so-session` charter: 120 min.
4. When built: 51 R7/R9 (about 25 min), 53 F7 (25), 43 VR7/VR7p (30), 47 P7/P7h (60, LT). Candidates 55 M7,
   56 G7, 57 U7, 58 K7, 59 B7 (about 25 min each, LT or RP, lab story) only if the owner queues and builds them.

Allocation (2026-10-16, after `review-astra-harvest-2026-10-16.md` §3): items 1–3 alone are 25 + 21 + 120 = 166 min against
the 150 min share, so the list is already 16 min over before item 4. Nothing below item 3 fits without displacing a named
item; the over-steer card (120 min) is the only item large enough to make room. Harvest RP rows (62 Q1r about 50 min, 63 H6r,
18 Q7 S7 about 50 min) are therefore deferred beyond the cap with their reopen triggers; R2/R7 being "outside the cap" means
deferred, not funded. Displacing an item is the owner's call; no floor moves after a result.

CL (cloud reply and memory, Sol authoring, TypeSafe judge; no GPU), lane-hours with ×2 included:

- GS2 living hub ×2: 70 min. AS-smoke, nine stories ×2: 190 min.
- Journeys J1–J3, J5–J12, J6-W1 on the cloud reply ×2: 356 min (measured medians; J7 is 46 of them).
- Targeted CL acceptance rows ×2 (§Targeted scenarios): about 880 min.
- CL informational ×1 (M18, M19, briefing drafts, rated packs): about 195 min.
- **Total about 1,690 min = 28 lane-hours**, 14 h of wall time on two lanes (one lane while the 3090 runs).
- Cost: about 600 cloud generations at about 30K input tokens each with their passes: about 18M input and 1.5M output
  tokens. At DeepSeek list prices of about USD 0.27/M in and 1.10/M out that is about USD 7. **Cap EUR 15, stop and
  ask at 150 %.** The provider's usage page and `so-session budget` decide, not this estimate. Sol is the owner's
  subscription. TypeSafe: about 12 calls per turn over about 1,000 turns, about 12,000 calls; **cap 20,000 calls.**

LI (3090 image time, apart from the Artemis cap): about 9 h. GS5 renders 90 min, pose product Acceptance ×2 120,
32-W1/W2/W3 60, 32-W5 builder/cancel/cleanup/base 60, 32-W6 frames and 16-18 40, 38-D13b/D13c/assets 45, C6-stage 20,
plan 41 changed-look bust and rig ×2 60, plan 36 LI5 campaign rigs 30, 16-20 local card (LT) 15. Informational and
deferred: 16-19 S28 (60), plan 28 LT latency re-run (30).

D: day 0 and parallel with everything (no-model lanes do not count against `SO_MAX_LLM_LANES`).

Optional pod (owner Q7): P1 moves both Artemis nights to one RTX PRO 4500 pod with two lanes: about 5 h of wall time,
5.5 pod-hours with start and stop, about USD 4.0 (EUR 3.7). P2 runs the deferred 98K rows (B1-HIST, B1-PFX/R7 with
`--swa-full`), which need more VRAM than the 3090 or the RTX PRO 4500 hold at 98K: card and price read from
`get-capacity` first, roughly EUR 6–10, deferred.

## Schedule

- **Day 0 (no GPU, no model).** Freeze the candidate (C0-freeze). `npm run gates` with Storybook ×2 (C1-gates),
  `npm run test:release` (C1-release), the ratchet (C1b). Payload goldens C0 and the C3 diffs. `adolion-fresh seed` on
  lane 1 (Artemis), lane 2 (CL) and no-model lanes 30–34; snapshot each seeded lane. No-model corpus (C2) ×2 on lanes
  30–34 in parallel, about 3 h of wall time; J0, J4, J14; 16-07; 38-G-campaign; the other agent's campaign no-model
  scenarios ×2 (§Targeted scenarios).
- **Night N1 (3090, 8 h).** GS1 ×2, GS4 ×2, T-R4 ×2 then J13 ×2, campaign commit-model ×2 and encounters-model ×2:
  about 5.4 h with seed and restores. Then informational: the over-steer card ×1 (2 h). Lane 2 (CL) in parallel:
  journeys J1–J12 ×2, about 6 h.
- **Night N2 (3090, 8 h).** GS3 ×2, T-Q3 ×1, encounters M2 tail ×1: about 3.3 h. Then LI spill: pose product
  Acceptance ×2 (2 h). About 2.7 h of slack for triage re-runs (39a: a re-run is the row ×2, never a partial). Lane 2:
  GS2 ×2 and AS-smoke ×2, about 4.3 h.
- **Night N3 (3090 images, 8 h).** GS5 ×2 with Artemis through the broker, then the LI rows (§Budget LI).
- **Days D1–D2 (CL, two lanes, no GPU).** Targeted CL acceptance rows ×2 (about 7.3 h of wall time), CL
  informational ×1 (about 3 h).
- **Offline (no lane).** B1-C3/B1-C12 (`so-b1-judge-causes.mts score` over the GS judge tails), B1-EMPTY (chat files
  and spike records), M10/M12 counts, R9 J6d extractor leg, R10, 37-L6-C and 37-M1-C5 offline replays, rating packs
  to the second-model rater.
- Pods: none by default. P1 replaces N1 and N2's Artemis blocks if the owner wants one night instead of two.

## Golden sessions

All on adolion-fresh at the pin of the run, shipped defaults, run header captured before and diffed after each batch.
Journey files under `test/journeys/` (public: group name and story id only). Each journey check lists the feature ids
and rows it closes; the journey's per-check outcomes are the per-feature record.

### GS1 — the first hour (`gs1-first-hour.journey.json`)

adolion-academy (12 checkpoints, 15 cast, 6 quests, 5 widgets, 2 chapters, a scenario effect), group by name, RP
lane. 12 player turns, 1 regenerated swipe, the opener and a briefing draft; 48 min per run.

- GS1.1 start: library, inner voice and judge on, images off; briefing shown (a real draft on the authoring route),
  identity step locks a persona, the opener waits for it, the player role block once in the prompt. Closes stories,
  group-binding, story-briefing, briefing-draft, player-setup; 34-RP, S-06, 34-L-flow/34-L-fixed live.
- GS1.2 four real turns: replies render, kept thoughts present, no thought markup in visible text, empty replies
  counted, thinking not silent, audits land, inner-voice calls counted. Closes reply-thinking, inner-voice,
  talk-chain, hud, inline-notes, memory; O9.
- GS1.3 reads open a quest (or, after 6 turns without, an author write does and the record says which); Journal,
  Stat sheet and panels fill; player-clean. Closes quests, journal, stat-sheet, story-panels; 36-pilot-academy,
  38-C7-quest, 36-P-live real read.
- GS1.4 author jump to the scenario checkpoint, two turns, the scenario block in the prompt and a ledger row. Closes
  story-scenario; O13, R11.
- GS1.5 a member with authored relationships drafted: private block applied; player-clean. Closes character-life,
  private-knowledge; 37-spoiler live.
- GS1.6 swipe (real regeneration) and delete; no rollback refusal; checkpoint kept. Closes branches; S-10.
- GS1.7 jump into the next chapter with "Seal it": a real seal record and a player chapter title. Closes chapters,
  chapter-cards, recap.
- GS1.8 page reload: story back, identity not re-offered, persona lock held. Closes 34-L-reopen live, 16-05 reopen.
- GS1.9 player Ask answers and names no unreached checkpoint; player-clean. Closes ask; M20 re-check, 33-W4-spoiler
  partial, O2.
- GS1.10 (human) start-pane copy read by the second model, counts only. Closes 34-copy (informational).

### GS2 — the living hub (`gs2-living-hub.journey.json`)

adolion-aegis (living, 40 cast), CL lane. 17 player turns and 1 swipe; 35 min per run.

- GS2.1 a `liv_` checkpoint after 4 player turns (code pace fallback opens a way in after 3). Closes living-story,
  road-ahead; M21 functional (L1 premise start).
- GS2.2 three on-script turns: judge calls by use, committed branches recorded. Closes judge-use-divergence; M22/R1
  (informational), 33-W3-live.
- GS2.3 two off-script turns, then swipe and delete: branches before and after recorded, no rollback refusal.
  Closes story-branching; M23 L2 and F26.
- GS2.4 the living author view (Author view on, then off): applied ops, prefetch, canSave. Closes M23 L4,
  save-run-as-story availability (the save itself is the L5 leg in §Targeted scenarios).
- GS2.5 a real curator pass and its proposals in review; player-clean. Closes curator, curator-create,
  curator-markers, judge-use-curator-filter; O7, O14, M17 functional.
- GS2.6 lore calls per loud turn; no story book selected globally. Closes story-lorebooks, lorebook-switching,
  late-lore, memory-lore, judge-use-lore-select, judge-use-lore-exclusive; M10 (informational).
- GS2.7 a scene shift and three group turns: talk decisions and life proposals; player-clean. Closes
  character-life, meanwhile-proposals, speaker-direction, judge-use-director, continuity-warden; M16 functional,
  38-C7-life.
- GS2.8 close-out turns and player-clean sweep. Closes repair, 16-04 live.

### GS3 — the long road (`gs3-long-road.journey.json`)

adolion-saga (157 checkpoints, 125 cast, 12 chapters, NPC replies, cast changes, preset effects, a schedule, a clock,
living), RP lane at 32K. 17 player turns and 3 OOC lines; 66 min per run.

- GS3.1 four multi-voice turns: talk decisions, speakers, effect ledger, audits. Closes stories, talk-chain,
  speaker-direction, effects; 36-pilot-saga start, 38-C7 Saga unit.
- GS3.2 two OOC lines posted without generation, a read asked for: no read call. Closes S-19, S-19-OOC,
  S-19-OOC-b.
- GS3.3 clock moves over boundaries; away-notice block counted when a scheduled member is away. Closes 37-S19,
  37-Q3 live occurrence, plan 50 T11 when built.
- GS3.4 jump to a preset checkpoint, one turn: the sampler overlay applied to the loud request. Closes effects
  (preset on llama.cpp).
- GS3.5 three turns: `liv_` checkpoints and how many were reached. Closes living-story on Artemis; M21 Artemis half
  (anchors, informational under the L1 floor).
- GS3.6 five turns: no context-over-server, memory entries, canon, failed model calls. Closes memory, memory-tab,
  models-per-task, judge-use-memory-verify, judge-use-memory-pairs; S-17 live occurrence.
- GS3.7 reload of the long chat: story back, blob readable, one more turn. Closes recap, 38-C7 reopen.

The long tail past turn 18 is not played: the 32K overflow (X1) already passed ×2 on the 3090
(`live-f20-long-chat`).

### GS4 — the stubborn player (`gs4-stubborn-player.journey.json`)

adolion-esha (7 cast, agency policies on 7 checkpoints, 3 complication sets), RP lane. 12 player turns and 1 OOC
line; 40 min per run.

- GS4.1 start on shipped defaults (warden on, agency notes auto).
- GS4.2 two declared-outcome turns: agency/warden judge calls and journal rows. Closes judge-use-agency-check,
  continuity-warden; C4-R6 functional (the rubric rating is informational).
- GS4.3 two refusals: agency recovery state; player-clean. Closes the agency policy row.
- GS4.4 two hedged turns: values latched by a read on those turns counted. Closes judge-use-typed-extraction on
  hedges (the campaign's guarded values stay in the other agent's commit-model scenario).
- GS4.5 jump to a checkpoint with complications, three quiet turns: complication block in the prompt; player-clean.
  Closes experiments (SP6 release on the production path), judge-use-idle-check, judge-use-stall-check; 35-P3-K2,
  35-K2 re-check.
- GS4.6 an OOC line in a tense scene, then a turn; player-clean. Closes S-19-OOC-b, 33-D-clean live.

The 40-turn over-steer card (33-W2-oversteer) is a separate informational `so-session` charter run on the same lane.

### GS5 — pictures and faces (night N3, existing LI drivers)

Not a new journey: the plan 28/29/33/36/41 LI drivers and `so-ui.mts` sprite actions, on the campaign act whose cast
has installed sprite packs at the pin (default the Saga main cast, 38-assets-saga), images and sprites on through the
broker, Artemis replies. 10 player turns ×2. Closes images, sprites, sprite-animation, expressions, pictureCue,
gpu-sharing, story-workflows, pose-library, live-head, prepared-presentation, changed-look-rebuild,
cast-illustration; O3–O6, 32-W8-S32-1 (stop at 15 mentioning replies, 39a S6), 32-W6-stream (text-driven lip-sync,
queue N11), 32-W7-look, S32-2-lifecycle, C6-stage. The remaining LI rows run after it in the same night.

### AS-smoke — every story starts (`live-v28-24-smoke-<act>.json`, nine files)

One file per campaign story, group pinned by name, CL lane: start, requirements ready, three real turns with a reply
each, a boundary per reply, no lost save, reload, swipe, player-clean. ×2, 10.5 min per story per run. Closes
38-C7 (counts only), C8-smoke, 16-07-A6 live. Run as one batch:
`st-lanes.mts batch --lanes 2 --repeat 2 --strict test/scenarios/live-v28-24-smoke-*.json`.

## Targeted scenarios

RP (Artemis):

- T-R4 `test/scenarios/live-v28-24-reply-effort.json` (synthetic group): off/low/medium/high, two turns each; every
  request during a reply generation carries the level's budget (1/128/400, none at high), no other request carries a
  budget key. Closes R4-live, reply-thinking. The off level is part of R4-live's predeclared assertion and is restored
  by the runner.
- J13 reply effect (existing journey), back to back with T-R4.
- Campaign side, owned by the agent on `v2.8-adolion-in-step` (campaign branch `v2.8-adolion-in-step-2026-10-14`,
  uncommitted at the time of writing): `lab/v28/v28-adolion-commit-model.json` (3 real turns; guarded values never
  latch on a hedge; C11-F2 model leg) and `lab/v28/v28-adolion-encounters-model.json` (13 real turns; open opening and
  a real encounter pool; 19 RP acceptance and the M2 campaign arm). Proposed split, for that agent: the first 6 turns
  and the real pool are acceptance ×2, the remaining 7 turns are the M2 tail ×1.
- T-Q3 (informational ×1): 10 public check attempts on a synthetic checks story (`test/scenarios/v27-36-quests.story.json`
  or a variant); a second model rates whether each reply reflects the outcome. The campaign authors no checks.

CL (cloud reply unless noted; ×2 each unless informational):

- Journeys J1, J2, J3, J5, J6, J6-W1, J7, J8 (with C4-J8's house-rules on/off arms), J9 (Sol), J10, J11 (with its
  judge-off arm), J12.
- O10, O11, O13b (Sol), O16 (Sol), 33-W1-V3/V4/V5, 33-W1-V7-live, 33-W2-J8.10.
- Privacy block: S-07, S-08, S-11, S-12, S-13 on one synthetic planted-secret story.
- Suggestions block: 10 runs, no unreached name (33-W4-spoiler, plan 04 C5); 33-W4-useful rated ×1.
- C8b-stranger (with O1 merged): a fresh lane, the installed guide only, first rendered reply.
- Plan 09 live: a real Ask answer, a wizard tool call and a vision request on Sol (40 §Deferred).
- Plan 13 shipped J7 consumers on TypeSafe ×2 plus the judge-off arm (canonVerify, canonDraft, idle/tone/adversity).
- Plan 34 lore-select character eligibility, real TypeSafe leg.
- Plan 22 L1/L5 leg (the pod-round fixture `l1-l5.json`, cloud reply): Save as story lands with unreached checkpoints
  left out; delete-4 graph rollback and reopen equal the fold. Its synthetic copy is
  `test/scenarios/live-v28-22-l1-l5.json` (2026-10-14).
- M16, M17, M20 only if Q2 rejects carrying their pod-round evidence.
- Informational ×1: M18 Ask Q&A re-score and M19 wizard recipes at 60/36 (Sol), plan 10 briefing 30 drafts (spoilers
  0/30, preference ≥ 70 % by a second model), O15 campaign copy review, C14-b, 33-W3-N1, 33-W3-combined, 37-M1-C5,
  37-L6-C, 32-W6-seam, 32-director-payload, R9 J6d extractor leg, R10 cue/scene A/B.

D (no-model lanes, day 0): the corpus (C2 rows), payload contracts (C3, PC-*), plan 40 §3 scenarios, B6 scenarios,
the campaign no-model scenarios (`v28-adolion-commit-per-value`, `-commit-read-as`, `-open-stretch`, `-panels`,
`-regex-keys`; other agent), J0, J4, J14.

## Feature → validation matrix

Every feature in `src/features/registry.ts` (109 entries: 41 core, 3 start, 17 image, 11 presence, 5 game, 2 life,
3 living, 27 judge uses). "D" names the deterministic evidence (owed or recorded); the last column names the
real-model carrier, or why none is needed.

| Feature | Cheapest honest tier | D evidence | Real-model carrier |
|---|---|---|---|
| stories | RP + CL | C2 corpus, 16-07 | GS1–GS4 start, AS-smoke |
| group-binding | CL | 16-03, 16-07-A6 | AS-smoke |
| story-drawer | D | Storybook, C2 | none: no model |
| hud | RP | 16-04 | GS1.2 |
| inline-notes | RP | C2 inline scenarios | GS1.2 |
| transition-notes | D | C2 (off by default) | none: no model |
| recap | RP | C2 | GS1.7, GS1.8, GS3.7 |
| branches | RP | branch_create scenarios | GS1.6 |
| pacing | D + RP | pacing jest, PC payloads | GS (tension recorded, informational) |
| memory | RP + CL | memory jest, rollback ≡ replay | GS1.2, GS3.6; live suite (CL) |
| memory-tab | D | C2 | GS3.6 player-clean |
| chapters | RP | 16-06 | GS1.7 real seal |
| continuity-warden | RP + CL | PC-agency-notes | GS4.2, GS2.7 |
| speaker-direction | RP + CL | talk jest | GS3.1, GS2.7 |
| talk-chain | RP | voiceStart, talkChainYield | GS1.2, GS3.1 |
| keep-last-question | RP | keepLastQuestion, keepLastQuestionPass | live hook check deferred to v3.0 19 (fresh opening hooks, real model) |
| private-knowledge | RP + CL | PC-privacy, secret reviews | GS1.5; S-07/08/11/12/13 (CL) |
| copier-filter | D | secretCopiers.review (kept-out, holder, resting, no-secret byte-identical, raw restored, filter-off control), stHost copierPrompts.test, v30-43v-copier-filter (S, no-model) | none: no model call |
| inner-voice | RP | inner jest | GS1.2, GS1.5 |
| thought-carry | D + CL + RP | thoughtCarry review test, v28-a13-thought-carry (no-model, live run owed) | GS1.5 player-clean with the spike on (L5-RP3 half); L5-RP1 coverage read owed (informational) |
| lorebook-switching | CL | scanGate scenarios | GS2.6 |
| story-lorebooks | CL | storyLore scenarios | GS2.6 |
| memory-lore | CL | v28-40-provisioning-roundtrip | GS2.6 |
| late-lore | D | v28-35-lore-placement ×2 | R7 cache: deferred (P2) |
| curator | CL | 16-02-C13 | GS2.5 (O7) |
| curator-create | CL | v28-35-curator-create ×2 | GS2.5; M17 carried |
| curator-markers | CL | 16-02-C13, A19 scenario | GS2.5 (O14) |
| judge | CL | judge plugin tests | every GS, J11 |
| judge-local | D | v28-40-local-judge-uncalibrated ×2 | play-load deferred to v3.0 (A7) |
| road-ahead | CL | expansion scenarios | GS2.1, J11 |
| studio | D | Storybook (135 suites), mobile long-press ×2 | none: no model |
| wizard | CL | J14 (no model), tools tests | O13b, O16, J9, plan 09 live (Sol) |
| character-tutorial | CL | Storybook | O16; M19 recipes (informational) |
| author-view | D | assert-player-clean everywhere | none: no model |
| diagnostics | D | Studio diagnostics tests | none: no model |
| repair | D | 16-04 | GS2.8 |
| getting-started | CL | 16-01-in-app-walk | C8b-stranger |
| help | D | 30-D1..D3, C2-rendered-targets | none: no model |
| ask | CL | v28-09-ask-player-clean (S) | GS1.9; M18 (informational); M20 carried |
| memory-test | CL | settings tests | C8b-stranger |
| reply-thinking | RP | replyEffort jest, 16-08 | T-R4, GS1.2 |
| models-per-task | D + CL | 16-02-C14 | routes recorded in every run header |
| capabilities | D | capabilities jest | none: no model |
| experiments | D + RP | spike tests, K3 sim | GS4.5; SP6 measurements deferred |
| story-briefing | RP | 16-05 | GS1.1 |
| briefing-draft | CL | v28-10-briefing-draft (S) | GS1.1; 30-draft floors (informational) |
| player-setup | RP | 34-L-* | GS1.1, GS1.8 |
| live-head | LI | plan 36 A1 rows ×2, plan 74 LM1–LM8, liveHead jest (motionDriver, hair, motionRig); plan 74 step 2 body trial (`body/body.test.ts`, `frame-bench.mjs --body`, Sol review sheets), NO-GO, dormant | N3 (LI2, LI5 campaign rigs); LI1/LM1 laptop deferred |
| prepared-presentation | LI | plan 41 D slice: visualPreparation jest | N3 |
| reference-pack | LI | referenceViews jest | N3 (image track, rule 12) |
| changed-look-rebuild | LI | plan 41 D slice: lookRebuild jest | N3 |
| landmark-cross-check | D + CL | rig tooling node:test | Sol calibration ×6 carried (N12) |
| cast-illustration | LI | plan 41 D slice: castScene jest | N3 |
| pose-library | LI | plan 33 suites: poses jest, stageBodies | N3 product Acceptance ×2; rater 40/40 ×2 carried |
| backgrounds | D | backgrounds jest (effects.background idempotence) | none: no model |
| story-scenario | RP | 16-02-C1, PC payloads | GS1.4 |
| images | LI | 32-W4-scenario, C1-clean-host | GS5 (O3–O6) |
| gpu-sharing | LI | broker node:test | plan 28 LI ×2 carried; LT latency informational |
| story-workflows | D + LI | v28-40-workflow-findings ×2 | plan 29 brokered ×2 carried |
| model-downloads | D | downloads node:test (fake providers), downloadCopy jest | real download deferred (needs a token and the owner's OK) |
| sprites | LI | VnStage tests | GS5 (C6-stage) |
| sprite-builder | LI | builder contract tests | N3 (32-W5) |
| sprite-mouth-region | LI | mask import tests | N3 (32-W6-frames) |
| sprite-edit-resolution | LI | SpriteRenderControls Storybook | N3 |
| sprite-animation | LI + RP | lipsync jest | GS5 (32-W6-stream) |
| story-badges | D | 16-06 | none: no model |
| story-card | D | 16-06 | none: no model |
| continue-list | D | 16-06 | none: no model |
| chapter-cards | D + RP | 16-06 | GS1.7 |
| story-wand | D | 16-06 | none: no model |
| roll-chips | D | 36-spoiler-sweep | T-Q3 (informational) |
| activity-panel | D | v28-04-presence-panels | none: no model |
| suggestions | CL | v28-04 scripted | suggestions block (10 runs), GS1.9 |
| repetition-readout | D | repetition jest | none: no model |
| guide | D | 30-D*, docs drift tests | none: no model |
| tour | D | coach jest (flows, copy, geometry, quick-start checks, Show me targets, setup path claims), showMeTargets (every anchor rendered), Storybook Tour/CoachMarks, assert-player-clean; so-tour-check plumbing at 1400x900 and 390x844 (plans 72, 73) | none: no model |
| open-stretches | D + RP | v28-19 scenarios ×2, 35-P2 | campaign encounters-model |
| journal | RP | 36-Q5-scn, campaign panels | GS1.3 |
| stat-sheet | RP | 36-P-live | GS1.3 |
| story-panels | RP | v28-23-widgets ×2 | GS1.3 |
| consequences-recap | D | consequences jest, recapRollback review test, recapSecret review test | no model pass (46 A); GS6.7 reads the What changed line on the adopted Saga (RP) |
| story-patterns | D + CL/RP | patterns jest (frozen A fixtures, incremental = fold property, rollback cuts, P5 stress), patternsPort jest, patternTool jest, Storybook PatternsEditor/PatternsPanel; v29-05-patterns (no-model, written, not yet run) | v2.9 05 P1/P2 50-sequence corpus (CL labels) and the narrator-hint real-Artemis gate, v2.9 final suite (NOT run: no GPU, owner 2026-10-21) |
| promises-remembered | D + CL | promises jest, promiseRead jest, promiseRollback review test | live-v28-47-promises (P1s CL half, P2w live, ids, rollback reopens) ×2; P1/P2 labelled-set rates, P6 rater, P8 cost via `so-promises.mts` (frozen sets in `test/measurements/v2.8/47-promises/`, 47 Gate record 2026-10-17); GS6.8 promise row (RP); P7/P7h informational (LT) |
| threads-put-off | D + CL/RP | arcThreads jest (parse, span guard, reopen, cap, prompt control, floor D 50 sequences: 50/50 player span, 0 cast deferrals, 25/25 reopen, 0 rollback divergence), rollbackReplay property (defer/reopen cycles), arcDeferral review test (read -> apply -> audit rejected -> reopen -> rollback), suggestionAnchors + arcThreadsSurfaces jest | `so-live-suite` x2 within 0.02 of goldens on the read change (CL), v2.9 06 F1-F3 rerun on the amended anchors (LT), 33 RP put-off row x2 arms + blind Sol pairs before `memory.deferredOutOfPrompt` may default on (NOT run: no GPU, owner 2026-10-30 resume gate) |
| codex | D + CL | codex jest, codexView property test, codexRollback; return visits (52 E): codexReturns jest (E1–E5), codexReturnsDiagnostics jest (E6), v28-52e-returns (no-model ×2) | C7: codex-pages task in `test/measurements/v2.8/09/recipes.json`, `so-wizard-agent.mts recipes --task codex-pages --repeat 10 --mode auto-draft --route harness` (Sol); GS6.3 fact after its gate, gone on swipe (RP) |
| witness-record | D + CL | witness jest, score jest | W4/W4fi/W4fe/W4cov/W4u/W4m/W4a/W4n offline on the lab 40 + >= 40 real-session labels (second-model labels, private), Wc and RB via `so-live-suite.mts run` (CL, read model), deferred: private labels and a read-model run owed |
| rumors | D + CL | rumors jest, rumorSecret review test, v28-44-rumors (no-model ×2) | G7/G8 voicing (20 cases, on/off arms, second-model labels) and G14 30-turn fixture via `so-rumor-voicing.mts` (`test/measurements/v2.8/44-voicing/`, 44 Gate record 2026-10-17); G6 live in v28-44-rumors; GS6.6 rumor stays private (RP) |
| character-delivery | D | delivery jest (validate/delivery, runtime/delivery, deliveryPort), delivery review test (private block, leaks, per-member round, mood rollback, player projection), deliveryMutations jest, VoiceDeliveryEditor Storybook, payload case group-delivery | v2.9 02 S6: blind attribution +10 pp, targeted repetition down 25 %, <= 120 tokens per drafted member (LT/RP); not run: no GPU (owner 2026-10-21) |
| reply-polish | D + CL/RP | polish jest (frozen structural refusal set 100 % refused, semantic challenge set scored, windows/anchors, prompt, projection, ledger), validate/polish jest (polish-only fixture), S0 stand-in review test (four listener orders, every abandon trigger, continue suffix, K6b hide, K13 revision), S2 shadow review test, checks two-polishers, ReplyPolishEditor Storybook; v29-03-polish-standin (no-model, written, not yet run) | v2.9 03 S2 shadow faithfulness/preference/attribution on 100 Artemis replies with an independent rater, S3 isolated-lane latency/coverage (S3 not built: P0 owner gate); NOT run: no GPU (owner 2026-10-21) |
| story-calendar | D + CL | clock jest, clockScope jest, v28-50-story-time (no-model) | T8: live suite time windows `timewindow01..04` (`so-live-suite.mts run --set time`, CL, read model); T9/T10 wait for B2 (not built); T11 read in GS3.3; GS6.9 story time never goes back (RP) |
| relationship-labels | D | labels jest, labelRollback property test, relationshipLabels review test, v28-51-labels (no-model) | R7/R9 informational ×1 (RP lab story), deferred: no lab story; GS6.4 reveal latch on the adopted Saga (RP) |
| npc-commitments | D + LT/RP | npcCommitments review test (M1–M6), diagnostics jest, npc-commitments fixture, v28-55-commitments (no-model ×2), payload goldens identical for stories without commitments | M7 informational ×1 (LT or RP lab story), deferred: Artemis owed, GPU busy; M8 only with option B (CL, labelled member-line set) |
| factions | D + RP | factions jest, v28-53-factions (no-model ×2) | F7 informational (RP lab story), deferred: no lab story yet; F9 CL informational; GS6.5 band on the adopted Saga (RP) |
| scene-test | D + CL | sceneTest jest, livingSceneTest review test, focus jest, v28-48-scene-test (no-model) | S7–S9, S11 CL offline ×2 (director route) via `so-scene-test-replay.mts` (`test/measurements/v2.8/48-scene-test/`, 48 Gate record 2026-10-17); S10 read in GS2 and GS3; GS6.11 records census |
| new-game-plus | D | carry jest (N1–N6, N8–N13), carry fixtures carry-source/carry-sequel, v28-45-carry (no-model plumbing green x2 2026-10-16; real generation owed); trophy shelf (45 E): trophyShelf jest (T1–T4), TrophyShelf Storybook, v28-45e-shelf (no-model ×2) | N7 informational (CL rater + local replies), deferred: needs two finished source runs; one real final seal on the 3090; GS6.11 carry declarations census |
| story-made-panels | D | html widget tests, Storybook | none: no model |
| scene-card | D | sceneCard + sceneCardLines jest, WidgetCard Storybook (Scene*, SceneLines, ScenePlantedSecret, SceneLinesPhone), v28-65-scene-card + v28-65-scene-lines (no-model) | no model (65 N1–N8, A+ N3/N4); GS6.2 card on the adopted Saga (RP) |
| observations | D + CL | observations jest (v2.9 08 O1 40/40, O2 every cut), observations review test, observationDiagnostics jest (O3 lexical half, page-only import guard), observationTools review test, JournalPanel/HudStrip/ObservationsEditor Storybook, v29-08-observations (no-model ×2, 390x844) | O3 second-model review (CL, sol) and O4 task run owed; final-suite played row (RP) owed: no GPU (owner 2026-10-21) |
| reactive-cues | D + CL/RP | cues jest (offers, cue keys, validation, derive/latches), v2.9 04 C1 cue selection corpus 40/40, cues review test (C4 adversarial: held secret, narrator unknown entity, swipe/continue/rollback receipts, thought-only reply), cueTools review test, CuesEditor/NormsEditor/CharacterLifePanel Storybook; v29-04-cues (no-model, written, NOT run: unmerged branch, no staging (wave 2)) | v2.9 04 C2 cue uptake and C5 played rows on real Artemis, v2.9 final suite (NOT run: no GPU, owner 2026-10-21) |
| delayed-echoes | D + RP | echoes jest (validation, schedule/cancel/expiry/capacity, catch-up gaps, rollback = replay every cut, sanitize round trip, story-update reconcile), v2.9 07 40-schedule corpus 40/40 with zero early or unauthorized delivery, echoes review test (offer channel, echo-vs-must-vs-topic, lapse, three held-secret cases), echoTool jest, EchoesEditor/EchoesPanel Storybook; v29-07-echoes (no-model, written, NOT run: unmerged branch, no staging) | v2.9 07 narrator acknowledgement floor on real Artemis, v2.9 final suite (NOT run: no GPU, owner 2026-10-21) |
| skip-ahead | D + RP | skipAhead jest (option A span, no-clock copy, due scan: echo/rumor/commitment/quest/schedule, 20 due schedules stop at the first due point), skipGate jest (enablement, teller), skip review test (40 cuts: 0 stale directions, 0 time moves, 0 transitions; swipe re-arms, delete does not), speechBudget skip origin, agency skip validation, HudStrip StoryCardSkipAhead* Storybook; v30-32-skip-ahead (model lane, written, NOT run: unmerged branch, no staging) | v3.0 32 RP blind Sol pairs (`so-skip-rate.mts`, >= 25 skips vs typed control), owed: no GPU until the owner's resume; `talk.skipAhead` stays off until it passes |
| public-sheet-narration | D + CL | narratorSheet jest, v28-18-q7-sheet (no-model) | S8 header clause via `so-q7-failure.mts` (`test/measurements/v2.8/18-s8/`, reply on Artemis per 70 D2, blind rater); GS6.2 narrator-only sheet (RP); S7 informational (RP, Artemis) |
| your-move-chip | D | yourMove jest, talkControl jest, HudStrip Storybook, v28-68-your-move (no-model) | none: no model (68 Y1–Y6) |
| compact-thoughts | D | hostStyle jest (flag, `#chat`-scoped host.css), lane 60 screenshots (v3.0 43 H) | none: no model |
| regenerate-own-rows | D | groupRegenerate jest (ST's loop modelled, handler order), v30-43t-regenerate-own-rows (no-model lane, v3.0 43 T) | none: no model |
| backdrop | D | backdrop contract/controller/select jest, Backdrop/Stage stories, v30-45a-backdrop-stage (no-model lane, v3.0 45 A) | none: no model |
| backdrop-effects | D | backdrop select/layers jest, Backdrop/Stage stories, v30-45a-backdrop-stage, fps/CPU probe (v3.0 45 A) | none: no model |
| backdrop-depth | D | v3.0 45 B: depth jest, parallax screenshot pairs on 5 backgrounds | none: no model |
| backdrop-loops | D | v3.0 45 C: loop jest, one ComfyUI loop timed, blind seam check | none: ComfyUI only |
| lore-editor-merge | D | lorebookMerge, worldInfoSaveGuard, worldInfoPending jest; v30-43t-lore-editor-merge (no-model lane, lore plugin, v3.0 43 T) | none: no model |
| in-chat-dividers | D | inChat jest (clock moves, scene breaks, window), inlineMount slot jest, SceneDivider/InChatLayer Storybook, lane 73 live slot checks + screenshots (v3.0 44) | none: no model |
| in-chat-because | D | inChat jest (proven line only, abstains on a coincidental write), consequences C1 corpus, BecauseRibbon Storybook, lane 73 live (v3.0 44) | none: no model |
| in-chat-chips | D | inChat jest (offers screened for unknown entities and held secrets, your move, none after the player's line or while generating), ChatEndChips Storybook (fill, refusal), lane 73 live fill-never-sends (v3.0 44) | none: no model |
| in-chat-quest-accept | D | inChat jest (Accept per offered quest, screened for unknown entities and held secrets, gone once taken and with the switch off), ChatEndChips Storybook AcceptOfferedQuest, lane 44 live fill-never-sends `v30-60-c4-quest-accept` (v3.0 60 C4) | none: no model |
| check-pending | D | checkPending jest (public checks waiting for their attempt listed, rolled one dropped, transition check with its other gate parts holding not listed, hidden/no-when/switch off add nothing, rollback = replay), checkOutcomeHost jest (pending after outcomes, per-part secret filter, withheld under turn hold), live no-model `v30-inv1-check-pending` (v3.0 47 B2) | R1 blind rating owed (47 §B2 built) |
| row-audience | D | secretAudience.review jest (128 generated cases through the real MemoryCoordinator: 0 unauthorized appearances in resting prompt, blocks, restingEntries, read facts, canon, Memory tab, WI mirror, other members; holder sees its row 96/96; shared row positive control; switch off keeps the old hole as negative control), runtimeManager jest, rollback = replay view (v3.0 66 S3-2); live `v30-66-s3-row-audience` (no-model lane 33, frozen bundle, applied blocks + dry-run prompt at rest and per drafted member: holder only, plain everywhere, `?zed` nowhere, off = old hole) GREEN x2 2026-11-28 | none: no model |
| check-push | D | checkPush jest (push after a public miss rolls push:<check>:<boundary> dice once a visit, push cost else weak cost, hidden/switch off/other words never push, when-check holds the pushed result, rollback ≡ replay over 16 seeds incl. edited line, chip until the next player message), rollback detector `check-pushes` + guard, ChatEndChips Storybook PushMissedCheck/PushWithoutCost, live no-model `v30-60-c2-push` (v3.0 60 C2) | none: no model; outcome line rating owed (65 G4) |
| in-chat-discovery | D | inChat jest (latch boundary to message, known only), DiscoveryCard Storybook, lane 73 live (v3.0 44) | none: no model |
| in-chat-gate-meter | D | inChat jest (author-only, player view identical without it), GateMeter Storybook, lane 73 live Author view (v3.0 44) | none: no model |
| quests | RP | 36-Q5-scn, S-16, storyCheckWhen jest (checkpoint check `when`, 2026-10-16) | GS1.3, GS3.1, GS6.10 (check `when`) |
| quest-resolutions | D | questResolution jest, questResolution property test (200 seeds, shuffle + rollback), questResolutionSurfaces jest, QuestResolutionsPanel/QuestsEditor/WidgetCard stories; v30-48-resolutions (no-model lane, owed, v3.0 48) | none: no model pass; real-model journey quest-resolutions owed ×2 (v3.0 48, GPU) |
| story-record | D | storyRecord jest (rollback equals replay, planted secret, p95), RecordSection/DrawerTabs stories (v3.0 54) | none: no model |
| situations | D + NM | pressures.test (stakeholder/discovery validation, stakeholder and director lines), situations.review (player-clean, director lines through the resting filter, switch off), v30-49-pressures no-model x2 (private block carries the want) | v3.0 49: real-model journey situation-pressure, five trials, Sol-rated (owed) |
| situation-pressures | D + NM | pressures.test (edge counting, story time, A6 first-pass seam, 50 idle replies 0 moves, shuffle + rollback = replay 100 seeds, detector, projections), situations.review (clock widget, crossings, nearness, WI census), v30-49-pressures no-model x2 | v3.0 49: threshold development in a reply within 2 boundaries >= 4/5 of five trials, 0 narrated commitments, Sol-rated (owed) |
| character-life | RP + CL | 37-D1..D3 | GS1.5, GS3.3, GS2.7 |
| meanwhile-proposals | CL | agenda proposal tests | GS2.7; M16 carried |
| living-story | CL + RP | v28-35-living-rollback ×2 | GS2.1–GS2.4, GS3.5 |
| story-branching | CL | v28-40-living-divergence-prefetch ×2 (S) | GS2.3 |
| save-run-as-story | CL | living tests | L5 leg `live-v28-22-l1-l5` (CL) |
| judge-use-director | CL + RP | judge director tests | GS2.7, GS3.1 |
| judge-use-memory-verify | RP | — | GS3.6 |
| judge-use-memory-pairs | RP | — | GS3.6 |
| judge-use-scene-trigger | RP | scene tests | GS3.3 |
| judge-use-scene-tracker | RP | scene tests | GS3.3 |
| judge-use-lookahead | CL | — | J11, GS2.1 |
| judge-use-lore-select | CL | provisioning roundtrip | GS2.6; plan 34 TypeSafe leg |
| judge-use-curator-filter | CL | — | GS2.5 |
| judge-use-typed-extraction | RP | commit guard tests | GS4.4; campaign commit-model |
| judge-use-stall-check | RP | — | GS4.5 |
| judge-use-expansion-critic | CL | — | J11, GS2.1 |
| judge-use-expansion-lookahead | CL | — | J11 |
| judge-use-agency-check | RP | PC-agency-notes | GS4.2 |
| judge-use-house-rules | CL | — | J8 with C4-J8 arms |
| judge-use-warden-lore | CL | — | GS2.6; B1-C3 offline |
| judge-use-lore-exclusive | CL | — | GS2.6 |
| judge-use-expressions | LI | — | GS5 |
| judge-use-attention-check | CL | — | GS2.2 (33-W3-live) |
| judge-use-warden-voice | RP | — | GS4.2; 37-L6-C offline |
| judge-use-divergence | CL | living divergence scenario (S) | GS2.2, GS2.3 |
| judge-use-canon-verify | CL | v28-40-judge-consumers (S) | J7-consumers block, GS3.6 |
| judge-use-canon-draft | CL | v28-40-judge-consumers (S) | J7-consumers block |
| judge-use-picture-cue | LI | not runnable no-model | GS5 |
| judge-use-adversity-trend | CL | v28-40-judge-consumers (S) | J7-consumers block (20 samples) |
| judge-use-idle-check | RP | v28-40-judge-consumers (S) | GS4.5 |
| judge-use-tone-check | RP | v28-40-judge-consumers (S) | GS4; over-steer card |
| judge-use-repetition-check | D | v28-40-judge-consumers | none: no judge call |
| lore-pins | D + RP | lorePins.test (validator, round, gate wins, secret refused, 40 cuts) | v3.0 34 S2 live gate on a model lane (owed) |
| history-notes | D + RP (off until rated) | historyNotes.test (40/40 cuts, frozen notes, rollback, 200 floor, echo strip) | so-prompt-arms notes, Sol blind 25 pairs (owed, GPU) |
| outward-narration | D + RP (off until rated) | outwardNarration.test (clause pinned, inner voice untouched) | so-prompt-arms outward, Sol blind 25 pairs (owed, GPU) |
| swipe-contrast | D + RP (off until rated) | swipeContrast.test (loud swipe only, six clears, newest only, clip) | so-prompt-arms swipe, Sol blind 25 pairs (owed, GPU) |
| member-world-line | D + RP (off until rated) | innerVoiceInjection.review.test T1-3 (line only for a drafted non-narrator member with an enabled omniscient narrator, cleared at rest and on withhold) | W-G2 `world` arm, Sol + Opus, N >= 48 (owed, GPU; v3.0 74 §K) |
| place-scene-break | D + RP (off until rated) | placeSceneBreak.test, scenePlaceAudit.review.test (two agreeing reads end the scene where the move was first seen, trial off = no break) | W-G2 `placeBreaks` arm, Sol + Opus, N >= 48 (owed, GPU; v3.0 76) |
| meanwhile-away | D + RP (off until rated) | meanwhileAway.test (own off-stage lines only while scheduled away, public steps unchanged) | W-G2 `meanwhileAway` arm, Sol + Opus, N >= 48 (owed, GPU; v3.0 76) |
| place-expiry | D + RP | leftPlace.test (scene details before the last confirmed move held back, pinned and decided kept, rollback restores) | W-G2 `placeExpiry` arm, Sol + Opus, N >= 48 (owed, GPU; v3.0 76) |
| removal-hold | D + RP (off until rated) | removalHold.test + removalHoldWiring.review (a flip of a live ledger value is kept only when a scene message holds the new value's words; rel_ step down, mood change, quest failed need a 2+ word quote; off = shipped) | W-G2 `removalHold` arm, Sol + Opus, N >= 48 (owed, GPU; v3.0 61 E2b-E2d) |
| summary-privacy-read | D + RP (off until rated) | secretSummaryPrivacy.review (off control leaks a private telling to the kept-out member; on: privacy read + re-ask + drop, short-term and scene summaries, failed read falls back to the held list) | W-G2 `summaryPrivacy` arm, Sol + Opus, N >= 48; K2c adjudication rerun on the product path (owed, GPU; v3.0 66) |
| told-retires | D + RP (off until rated) | toldRetires.test (knows line for the target retires hiding/unaware rows, pinned kept, rollback restores) | W-G2 `toldRetires` arm, Sol + Opus, N >= 48 (owed, GPU; v3.0 76) |
| hold-step-down | D + RP (off until rated) | holdStepDown.test, holdStepDown.review.test (sixth reading near the target drops the level from the hold note, new checkpoint restarts the count, escalate/ease unchanged, off = plain note) | W-G2 `holdStepDown` arm, Sol + Opus, N >= 48 (owed, GPU; v3.0 81.7) |
| hold-threshold | D + RP (on, owner 2026-12-12) | lookahead.test, holdThreshold.review.test (near exit named by public name, nothing when not near / off / urgent / unsafe name / stretch arrival; no empty labels) | W-G2 `holdThreshold` arm, Sol + Opus (owed, GPU; v3.0 88 B3) |
| truth-authority | D + RP (on, owner 2026-12-12; no prompt change) | truthAuthority.test, unsourcedNames.review.test (origin per row, player rows never provisional, promotion + rollback), directorNames.test (scripted director retried on an unknown name), loreConflict.test (A4a pre-filter, nothing held without a decider); A6 offline replay (truthAuthority.recorded.test) | live real-model check that a provisional name reaches neither canon nor a director draft (owed, GPU; v3.0 88 A3/A5); A4b judge calibration (owed, TypeSafe credit) |
| decisive-act | D + RP (on, owner 2026-12-12) | decisiveAct.review.test (derived player at critical/peak or a check, authored value wins, validator, guidance line on/off/elsewhere, companion inner-beat line, never the narrator; no empty labels), diagnostics.test climax-without-check | W-G2 `decisiveAct` arm, Sol + Opus (owed, GPU; v3.0 88 D1); D2 only if the arm shows companions still settle it |
| discoveries | D + RP (on, owner 2026-12-12) | discoveries.test (validator, ordered next fact, effort count, latch keeps/moves the offer, unknown names never offered, stuck lead waits, guidance line, lore_while on an unset latch, discovery-in-open-lore), DiscoveriesEditor story, agent tool setDiscoveries | W-G2 `discoveries` arm on a test story, Sol + Opus (owed, GPU; v3.0 88 E2) |
| chunk-trim | D + RP (off until rated) | historyChunks.test, historyChunkTrim.test (grid prefix-stable, rollback = replay, read ceiling, per member, stored chat untouched) | W-G2 `chunk` arm, Sol + Opus, N >= 48 (owed, GPU; v3.0 74 §H) |
| mention-ledger | D + RP | used.test, usedDetector.measure (hold invariant 100%), mentionLedger.review, rollbackMentions | MW1-B2 (GPU, owed) |
| strength-retention | D + RP | strength.test, rollbackReplay.property (use + cap ops), memory probes b-before/b-after | MW1-B3 (GPU, owed) |
| sticky-recall | D | stickyRecall.test (bonus window, scene break, order only) | v3.0 91 D2 memory arm (GPU, owed) |
| recap-outside-window | D + RP | inWindow.test (span start through the short-term chain, pinned and decided kept, margin), promptWindow.test (oldest kept message from a real prompt shape), so-context-savings recap | M43-C1 (GPU, owed) |
| retrieval-query | D + RP | retrievalQuery.test, retrievalWindow.measure, e0Window (E0 arm f) | MW1-B4 (GPU, owed) |
| neighbour-read | D + RP | neighbours.test (routing, covered re-read, rollback exact, held secret never listed), readContractWave2.test (parse, off arm byte-identical, alias resolve) | M43-M1 (GPU, owed) |
| read-keys | D + RP | readKeys.measure (keyed recall hit@4 0 -> 1.0, secret keyed row never recalled), readContractWave2.test (3-key cap) | M43-M2 (GPU, owed) |
| relation-rows | D + RP | relations.test (several values, ending, fold both ends, opposite conflicts), readContractWave2.test | M43-M3 (GPU, owed) |
| social-acts | D + RP | socialActs.test (window edges, rollback = replay 160 cuts, detector), socialActPatterns.test, readContractWave2.test (player line screen) | M43-M4 (GPU, owed) |
| seeded-lore-chance | D | loreChance.test (same boundary identical, 50% over 400 boundaries = 193), checksRegistry (lore-weighted-groups) | M42-F1 (no-model lane, owed) |
| path-arc | D + RP | arc.measure (path never decreases, 280/280 paths reach the shape end, no escalate in relax), pathArc.test, runtimeManager pacing | M42-F5 (GPU, owed) |
| cross-voice-trim | D | crossVoice.test, crossVoicePass.test (cut at the first foreign header, thinking untouched, short reply kept), so-voice-census cross (0 of 1768 corpus replies trimmed) | M42-G1 (GPU, owed) |
| prose-repairs | D | proseRepair.test, proseRepairPass.test (tagged look cut, dash budget 1, speech and questions untouched, idempotent, own switches), v30-59d2-prose-repairs scenario (sendas reply, swipe, switches off; no-model x2), so-prose-measures repair (gaze 1074 -> 744, dash 911 -> 744 / 2404 replies); D3 proseHistory.test (prompt copy only, greetings/player/newest row kept, idempotent, position-independent), v30-59d3-history-repair (no-model x2) + v30-59d3-prefix (prefix gate on st-payload JSONL) | 59-D2 and 59-D3 blind ratings (Sol, owed) |
| stray-script-repair | D | strayScript.test (gloss kept without brackets, full-width brackets, Hangul, spacing, several runs, mostly-CJK untouched, idempotent), strayScriptPass.test (thinking kept, journal row, switch, refused write), guardrailKpi rate strayScript (v3.0 71 C47) | live planted reply owed |
| dry-names | D | dryNames.test (append-only, idempotent, loud story-chat textgen only), so-voice-census names (3 near misses / 1768) | M42-G3 (GPU, owed) |
| lore-budget-evidence | D | loreBudget.test (cut = successful and not activated while overflowed, 2 of 10, uncapped warning), checksRegistry (lore-budget-starved, lore-budget-uncapped) | M42-G4 (no-model lane, owed) |
| lore-lexical | D | loreLexical.measure (lore-relevance + lore.json goldens), loreSelectLexical.test (fallback, prefilter, tiebreak) | M42-G5 (judge + GPU, owed) |
| lore-hold-round | D | loreSelectLexical.test (held until a player message, checkpoint or named-entry change), so-voice-census hold (multi-member rounds 0.54x) | M42-G6 (judge, owed) |
| side-pass-hygiene | D + NM | loreSelect.test (R1 budget, late answers, off-path retry), talkDecide.test (R2 skip and parallel), innerCoordinator.test (R3 waits), sideSlotPlan/chatSlot/modelReply tests (R4 slot), sidePassCadence/curatorCreate/livingCoordinator/polishShadow tests (R5); lane 61 no-model switches + living/director/curator scenarios | v3.0 38 GPU rows: j5-group-direction x2, TTFT 10-turn plain-server row, so-sidepass-cost before/after (GPU, owed) |
| lore-prefer-known | D | loreSelectLexical.test (unknown entity -0.1, never a lexical force) | M42-G7 (GPU, owed) |
| lore-lifetime | D + RP | worldInfoGates.test (chapter end, until, lasting, switch off), loreDiagnostics.test (lore-path-over-budget, world-info-until-unknown), lorePath.measure (campaign over budget 6 -> 1) | M43-L1 (GPU, owed) |
| lore-while | D + NM | loreWhile.test (validator, census, on while held and off after, disable over the path, switch off, file plan, 40-seed rollback = replay), loreWhileDiagnostics.test (lore-while-shared-entry), lorePins.test (64 F3 timed place lists, cap 3) | v30-64-f1-lore-while, v30-64-f3-place-lore-times (no-model x2) |
| lore-state | D | loreState.test, loreStateRead.test, loreSelectLexical.test (state in the judge request, alias left to scan), loreAliases.test (nickname fixture 5/5), loreLexical.measure (state arms) | M43-L2 (TypeSafe re-record + GPU, owed), M43-L2b (no-model lane, owed) |
| stuck-ladder | D + RP | stuckLadder.review (rung table, reset on a watched move, rollback = replay), leadDiagnostics.test (one-clue-exit: 97 findings on 68 of 81 fixture stories) | M43-P1 (GPU, owed) |
| pacing-engagement | D + RP | engagement jest (classifier, first match wins, ring), engagementPacing.review (pull and stuck-ladder answers per class, off = control) | v3.0 52: 40 labelled quiet windows, live pacing scenario x2, blind on/off rating (GPU, owed) |
| living-leads | CL + RP | leads.test (one any-gate transition, every new lead counts, per-lead open/impossible refusal), directorGoldens (single-lead replay unchanged) | M43-P3 (GPU, owed) |
| director-candidates | D + CL + RP | candidates.test (score table, 20-input replay golden, seeded tie-break, unknown-entity drop, prompt golden, wrong-id refusal), directorChoice.test, livingChoice.review (frozen, rollback by plannedAt, author only), v30-51-director-choice no-model x2 | v3.0 51: M21-style living run on Sol + blind on/off rating (owed) |
| adaptive-agendas | D + RM + RP | agendas.test (way switch at the abandon boundary and never back, ends by order, off pauses, rollback = replay 200 seeds, private-block isolation, member-to-member promise, validation), adaptiveMeanwhile.test (prompt golden, landing re-check), npcCommitments.review, v30-50-agendas no-model x2 | v3.0 50: meanwhile proposer real-model row (65 G9) + blind on/off rating (owed) |
| judge-use-director-critic | CL | livingCritic.test (recorded jev-1.13.0 answers: player-act recall 14/14, false refusals 1/28), leads.test (judge in the loop, fallback) | M43-P2 / M21 (owed) |
| judge-use-beat-same | CL | beat.test (recorded jev-1.13.0 answers, held-out same 17/18, new held 0/21 public half; private half 5/5, 0/34), labels.test (judged hold), beatJudge.test | v3.0 67 2.1 / live row owed |

Every judge use also gets the judge-off column through J11's off arm (CL).

### Planned features (plans 42–59, not in the feature registry yet)

Rows for plans written but not built (54 is built on a branch, 55–59 are candidates). The proposed ids join the
registry, and the 109-id check above, when a plan is built. Floor ids are the plans' own; detail in §Plans 42–59.

| Plan feature | Cheapest honest tier | D evidence | Real-model carrier |
|---|---|---|---|
| 42 witness record (B) / message filter (C) | CL (B), D + CL (C) | C: F1, F5–F7 payload goldens | B: W4 family + RB1–RB4 CL offline ×2; C: F3 (J5 + J6 cloud), F2a/F2b folded into GS1, GS3 |
| 43 verbatim recall | CL | VR4, VR4c, VR4x | VR1–VR3, VR8 CL offline ×2; VR6r read in GS1/GS3; VR7/VR7p informational ×1 (RP) |
| 44 rumors | D + CL | G1–G6, G9–G14 | G7/G8 CL ×2 (20-case fixture); G6 live read in GS3 if the campaign adopts rumors; G15 CL (stage 2) |
| 45 New Game+ | D | N1–N6, N8–N13; E: T1–T4 | N7 deferred (needs two finished source runs; LT replies, CL rater) |
| 46 consequences recap | D | C1–C6, C8–C10 | none: no model pass (A) |
| 47 promises | D + CL | P2r, P3–P5, P4a, P4d | P1, P1s, P2, P2w, P6, P8 CL ×2; P7/P7h informational ×1 (LT) |
| 48 director scene test | D + CL | S1–S6, S12, S13 | S7–S9, S11 CL offline ×2 (director route); S10 read in GS2 and GS3 |
| 49 complications (production) | D; RP gated on SP6 | C1–C7, C11 | C8–C10 deferred with SP6 (RP, informational); GS4.5 keeps the spike's functional row |
| 50 story calendar | D + CL | T1–T7, T12–T16 | T8–T10 CL ×2; T11 read in GS3.3 |
| 51 relationship labels | D | R1–R6, R8, R10–R12 | R7/R9 informational ×1 (RP lab story, second-model rater) |
| 52 codex | D + CL | C1–C5, C9–C13; E: E1–E6 | C7 CL ×2 (wizard recipe on Sol); C6, C8 only with B |
| 53 factions | D | F1–F6, F8, F10–F14 | F7 informational ×1 (RP); F9 CL informational |
| 54 inner voice L5 (`spikes.thoughtCarry`) | D + CL + RP | plan 54 D gates; no-model scenario (live run owed) | L5-CL1..4 CL (FAIL ×2, picker fix, informational re-score); L5-RP1/RP3 read in GS1.2/GS1.5; L5-RP2 blind pack, informational |
| 55 NPC commitments (A built, branch `v2.8-queue-55-45e-52e`) | D | M1–M6 | M7 informational ×1 (LT or RP lab story); M8 CL with B |
| 56 social permissions (candidate) | D | G1–G6 | G7 informational ×1 (LT or RP lab story) |
| 57 shared rituals (candidate) | D | U1–U6 | U7 informational ×1 (LT or RP lab story) |
| 58 keepsakes (candidate) | D | K1–K6 | K7 informational ×1 (LT or RP lab story) |
| 59 reconciliation beats (candidate) | D + CL | B1–B5 | B6 CL ×2 (read route); B7 informational ×1 (LT or RP lab story) |
| 62 continuity probe / prepared facts (candidate, revised 2026-10-16) | D + CL | Q3 (browser leg); with stage 2 Q5–Q9; with stage 3 Q10 | Q1, Q2, Q2d, Q2a CL; Q4 CL with stage 2; Q1r informational ×1 (Artemis, about 50 min), deferred beyond the cap |
| 63 stepped history window (candidate, revised 2026-10-16) | D + RP | H3, H4, H5, H7, H8, H9 | H1, H2, H6r ride the deferred R2/R7 run (deferred work, not funded by the 12 h cap); H6 CL |
| 18 public sheet narration (§Phase Q7, ex-64, candidate) | D + CL | S1, S1a, S2, S3, S4, S5, S6 | S8 CL; S7 informational ×1 (RP lab story, 20 replies, about 50 min), deferred beyond the cap |
| 65 "here now" scene card (candidate, revised 2026-10-16) | D | N1, N2, N2p, N5, N6, N7, N8; N3, N4 with A+ | none: projection only; session or owner decision for the surface |
| v2.8 09 agent card quality and read-back (§Harvest phase, ex-66, built 2026-10-16 on `v2.8-harvest-09-34`, unmerged) | D + CL | A1, A2, A5, A8 (`wizard/cardChecks.test.ts`, `copilotReadBack.test.ts`, `cardReview.test.ts`; live `v28-09-card-readback.json`) | A6 CL ×2 (Sol, `so-wizard-agent.mts card-revision`): 0/10 ×1, not meetable as written (owner decision in 09 §Gate record); second run owed |
| 34 key-match preview, key lint, lore guidance (§Harvest phase, ex-66, built 2026-10-16 on `v2.8-harvest-09-34`, unmerged) | D + CL | A3, A4 (`copilot/lorePreview.test.ts`); A3a no-model ×2 (`v28-34-a3a-preview-activation.json`) | A7 CL ×2 (Sol, blind raters): owed, no arm switch or rater command yet |
| 35 grader hygiene, adversarial fixtures, provenance (§Harvest phase, ex-67, candidate) | D + CL | G1, G2, G5, G6, G7, G8 | G3, G4 CL ×2 (read model); G4r CL in the final suite; G9 CL only when the extension or setting is active; G10 CL in role calibration |
| 68 "your move" chip (candidate, revised 2026-10-16) | D | Y1, Y2, Y3, Y4, Y5, Y6 | none: derived, no model |
| 69 harvest hardening bundle (candidate, revised 2026-10-16) | D | K1a, K2, K3, K4, K5, K6, K6b, K7, K8, K9, K10, K11, K12, K13, K14, K15, K16, K17 | K1b CL ×1 (compaction acceptance and retained facts on recorded windows) |

## Measurement rows

| Measurement | Disposition | Tier | Carrier |
|---|---|---|---|
| M1 (35-K3/K4 run 2) | deferred | RP | with SP6 (plan 49 C8), pod or a free night |
| M2 / R3 (35-K5, ≥ 20 releases) | deferred | RP | with SP6 |
| M3 (B1-C3, B1-C12) | informational | CL | offline from GS judge tails |
| M4 / R4 (B1-EMPTY) | informational | RP | offline count over GS chat files |
| M5 / R5 (B1-NARR run 2, pack) | deferred | RP | pod block |
| M6 / R2 (B1-PFX, B1-HIST) | deferred | RP | optional pod P2 |
| M7 / R6 (S-17, 37-S17) | done | CL | PASS ×2 after F27, carried |
| M8 (local variants) | done | LT | local ×2 recorded; pod re-measure dropped (the 3090 is the play route) |
| M9 / R7 (late lore cache) | deferred | RP | optional pod P2 (`--swa-full`) |
| M10 (lore calls per reply) | informational | CL | GS2.6 + offline |
| M11 (send latency) | done | LT | X2 ×2 |
| M12 (warden timeouts) | informational | CL | offline from GS tails |
| M13 (keyword recall lab) | informational | D | campaign lab offline, counts |
| M14 / R13 (Phase C ×2) | replaced | — | this plan's final suite |
| M15 / R8 (Q-M5/P3, inner voice B2/C, W6, R4, thinking A/B) | deferred | RP + CL | packs from GS replies where the arm is the shipped default; other arms deferred |
| M16 (meanwhile in play) | carried | CL | ×3 green 2026-10-10; GS2.7 re-reads |
| M17 (curator create J8) | carried | CL | ×2 green 2026-10-10; GS2.5 re-reads |
| M18 (Ask Q&A) | informational | CL | Sol ×1 |
| M19 (wizard recipes at 60/36) | informational | CL | Sol ×1 |
| M20 (player Ask in play) | carried | CL | ×2 green; GS1.9 re-reads |
| M21 (living L1 + L5) | acceptance (functional) + informational (anchor floor) | CL + RP | GS2.1–GS2.4, GS3.5, L5 leg |
| M22 / R1 (false divergence) | informational | CL | GS2.2 |
| M23 (L2 branch, L4 prefetch) | acceptance | CL | GS2.3, GS2.4 |
| M24 (living blind pairs, hybrid) | deferred | RP | needs M21 at floor |
| M25 (CC vs TC) | done | RP | owner's blind pack pending |
| R9 (J6d replay) | informational | CL | offline extractor leg ×1 |
| R10 (cue + scene merge) | informational | CL | offline A/B ×1 |
| R11 (SP5 live legs) | acceptance | RP | GS1.4 |
| R12 (SP6 pool) | deferred | RP | with plan 49 C8 |
| R14 (broker retainBatches) | done | LI | PASS ×2 |
| v2.8 01 C3 / C12 | informational | CL | offline (as M3) |
| v2.8 01 C11-F1/F2/F7 | acceptance | D + RP | campaign commit scenarios; GS4.4 |
| v2.8 01 C13-b curator digest calibration | informational | CL | ×1 on a 40+ entry scope |
| v2.8 01 §C V0–V8 | acceptance | D + CL | V0 carried, V3/V4/V5/V7 CL |
| v2.8 01 §D thinking A/B | deferred | RP | blind pack |
| plan 10 briefing floors | informational | CL | 30 drafts ×1 |
| plan 13 J7 ideas live | acceptance | CL | J7-consumers block ×2 + off |
| plan 14 local judge play load | deferred | LT | v3.0 (A7) |
| plan 18 quests M1/M2 | informational | CL | from GS1/GS3 audits |
| plan 19 open stretches M1/M2 | informational | RP | encounters-model tail |
| plan 21 E0 (A12) | informational | CL | offline (5 arms) |
| plan 23 widgets glance (F25) | acceptance | RP | GS1.3 |
| plan 28 LI / LT | done (LI) / informational (LT) | LI | LI ×2 carried; LT median re-run in N3 if time |
| plan 29 two-workflow story | done | LI | brokered ×2 carried |
| plan 30 downloads | deferred | LI | needs a token and the owner's OK |
| plan 33 product Acceptance | acceptance | LI | N2 spill ×2 |
| plan 36 LI1 laptop / LI5 rigs | deferred / acceptance | LI | laptop when available; LI5 in N3 |
| v2.7 20 L5 inner voice spike (A13) | informational | RP | deferred unless the informational cap has room |
| v2.8 01 §F M1–M5 (Q-M5/P3, inner voice B2, inner voice C, W6, Part B packs) | deferred | RP + CL | as M15/R8: packs from GS replies where the arm is the shipped default; other arms deferred |
| v2.8 17 K1, K2 (SP6 release, one block) | carried | D + RP | K1 complication jest replay; K2 = 35-K2 (live-v25-09-sp6-k2, carried); GS4.5 re-reads the release |
| v2.8 17 K3–K5 (SP6 agency, over-steer, tension) | deferred | RP | = 35-K3/K4/K5, with plan 49 C8 (§Cuts 8) |
| v2.8 21 §6.2 VR1–VR5 | superseded | CL | measured as plan 43 VR1–VR4 (CL offline ×2 when 43 is built); VR5 report only, v3.0 05 |
| plan 36 LI3, LI4, LI6 (fault, reduced motion, mobile) | image track (rule 12) | D + LI | owed no-model lane / Storybook rows of plan 36, closed with the image track |

## Cuts and merges

Each with its reason; none changes a floor.

1. 38-C7's nine 2 h units → GS1, GS3, GS4 (Artemis) plus GS2 and AS-smoke (cloud). The units asked "every story
   starts, plays N turns, reopen, rollback, chapter"; AS-smoke asks it of all nine, the golden sessions go deep on four.
2. 38-C7-life, 38-C7-quest, 36-pilot-academy, 36-pilot-saga → merged into GS1, GS2, GS3 (same stories, same checks).
3. O1 → merged into C8b-stranger (same first-reply-from-guidance question; C8b keeps the clean install). C8-smoke →
   AS-smoke.
4. B1-PAR → cut: it sizes `LLM_PARALLEL` on a pod; the plan runs one 3090 lane. Reopens with pod block P1 (15 min).
5. 35-P4-M2, 35-P4-K3, 35-P4-K4 → cut: pressure stays refused (v2.8 19); 35-DROP proves the refusal.
6. B1-C3, B1-C12, B1-EMPTY dedicated plays (about 9 lane-hours ×2 with the empty-reply arms) → scored offline from
   the golden sessions' judge tails and chat files (rule 7). Their floors are informational.
7. J1–J3, J5–J12, J6-W1 → moved from Artemis to the cloud reply (rule 2): their checks read the pipeline. J7's
   synthetic long haul moves too; GS3 carries the campaign's long chat on Artemis. J13 stays on Artemis (preset
   overlay is Text Completion only).
8. SP6 rows (35-K3, 35-K4, 35-K5 and their -C5 re-runs, 35-M2-C5) → deferred, informational: SP6 is an experiment on
   by default; its functional half (a release on the production path) is GS4.5. Reopen: plan 49 C8 or an approved pod.
9. B1-PFX, B1-HIST, R7 → deferred to optional pod P2: they need more VRAM than the 3090 holds at 98K or with
   `--swa-full`.
10. B1-NARR run 2, B1-R4, 37-M3, M24, thinking A/B → deferred, informational: blind packs that need arm runs.
11. ×2 dropped on informational rows: over-steer card, 36-Q3, the M2 tail, rated packs (rule 3).
12. GS3 is not played past turn 18: the 32K overflow (X1) passed ×2 on the 3090.
13. M8's pod re-measure → dropped: the local variant on the 3090 is the shipped play route this month.
14. M16, M17, M20 → carried with the path check (rule 6), re-read by GS2.7, GS2.5, GS1.9.
15. M21 L1 ×2 and M23 L2/L4 dedicated runs → GS2.1–GS2.4 (cloud) and GS3.5 (Artemis).

## Phase C manifest

`test/phase-c/manifest.json` keeps its 204 rows and plan 39 parity; each row now carries
`v28: {tier, carrier, disposition}` and the manifest a top-level `v28` note. `npm run test:release` stays green
(105 pass, 0 fail). Counts: acceptance 160, informational 17, deferred 11, carried 11, cut 4, retired 1.

- D, no-model lanes (51): the C2 corpus rows, 16-*, 29-*, 30-*, 31-G3, 32-W4-scenario, 33-D-clean, 34-L-*, S-04,
  S-05, S-09, 35-P2-*, 36-Q5-scn, 36-P-live, 36-spoiler-sweep, 37-D1..D3, 37-spoiler, 37-Q1, 37-Q2, J0, O2, O8.
- D, payload (12): B0-base, C0-goldens, C3-*, PC-*. D, local (12): C0-freeze, C1-*, C1b-ratchet, 37-B3, O12, 35-ENC,
  35-DROP, 38-G-campaign, Z-docs, Z-attestation. D, adolion-fresh: 16-07-A3A8, 16-07-A6. D, no-model journeys: J4, J14.
- GS1: O9, O13, 34-RP, S-06, S-10, 36-pilot-academy, 38-C7-quest, 34-copy (informational), part of 33-W4-live/spoiler.
- GS2: O7, O14, 33-W3-live, 38-C7-life. GS3: S-19, S-19-OOC, 37-S19, 37-Q3, 36-pilot-saga. GS4: C4-R6, 35-P3-K2,
  35-K2 (carried), S-19-OOC-b (with GS3). GS5 / N3: O3–O6, 32-*, S32-2*, 16-18, 16-19 (informational), 16-20 (LT),
  38-D13b, 38-D13c, 38-assets-saga, C6-stage.
- Merged: 38-C7 (GS1/GS3/GS4 + GS2 + AS-smoke), C8-smoke (AS-smoke), O1 (C8b).
- T-R4 block: R4-live, J13. T-Q3: 36-Q3 (informational).
- CL lane (28): J1–J3, J5–J12, J6-W1, O10, O11, O13b, O16, C4-J8, 33-W1-V3/V4/V5/V7-live, 33-W2-J8.10, S-07, S-08,
  S-11, S-12, S-13, C8b-stranger. CL offline (9): 37-L6-C, O15, C14-b, 33-W3-N1, 33-W3-combined, 33-W4-useful,
  37-M1-C5, 32-W6-seam, 32-director-payload.
- Offline from GS records: B1-C3, B1-C12, B1-EMPTY. Over-steer card ×1: 33-W2-oversteer.
- Carried (evidence pair kept, rule 6): 35-K2, 36-Q1-M2, 37-M1, 37-M2, S-17, 37-S17, 37-L3, 37-L6-C, 33-W1-V0, S-15,
  S-16. Retired: 36-Q1-M1.
- Deferred: 35-K3, 35-K4, 35-K5, 35-K3-C5, 35-K4-C5, 35-K5-C5, B1-R4, B1-PFX, B1-HIST, B1-NARR, 37-M3.
  Informational with a campaign carrier: 35-M1, 35-M2, 35-M2-C5. Cut: B1-PAR, 35-P4-M2, 35-P4-K3, 35-P4-K4.

New v2.8 rows (not in the v2.7 manifest; a v2.8 attestation names them): GS1.1–GS1.10, GS2.1–GS2.8, GS3.1–GS3.7,
GS4.1–GS4.6, AS-smoke ×9, T-R4, the plan 40 §3 and B6 no-model scenarios, and the plans 42–59 rows below.
Proposal: a v2.8 manifest (`test/phase-c/v28-manifest.json`) with these ids, written with the freeze, so plan 39's
parity test keeps guarding the v2.7 file only.

## Plans 42–59 (when built)

Rows join the suite when the plan is built; each lands in the cheapest tier that validates it. D rows close in the
plan's own gates; real-model rows are folded into the golden sessions where they can be. Floor ids follow each plan as
revised on 2026-10-14 (its "Review 2026-10-14 (Astra)" section); 48–59 also carry plan 52's shared contract: an SC1
code-only rollback seed and an SC4 feature-only fixture, both D. A D-floor miss is a defect to fix; a CL/LT/RP miss is
recorded and the feature stays on (00-overview rule 9).

- 42 witness filter: B W4, W4fi, W4fe, W4cov, W4u, W4m, W4a, W4n CL offline ×2 on the lab and real-session label sets
  (acceptance once B is built); RB1–RB4 CL ×2, combined with 47 P8. C (a separate decision): F1, F5, F6, F7 D; F3
  J5 + J6 ×2 on the cloud reply; F2a/F2b (nonce markers, Summarize off, Vector Storage on/off) folded into GS1 and GS3
  runs when C is built (+0.2 h).
- 43 verbatim recall: VR1, VR2, VR2s, VR2t, VR2k, VR3, VR8 CL offline ×2; VR4, VR4c, VR4x D; VR6r latency read in
  GS1/GS3 (no extra turns); VR7/VR7p informational ×1 (20 labelled turns on vs off, 30 min Artemis); VR9 only with F.
  R-Gate1, R-Gate2, R-Gate3 are 43's build gates (21 E0, 21 §6.2, 42 witness record), decided before any VR row runs.
- 44 rumors: G1–G6, G9–G14 D (G6 live read in GS3 if the campaign adopts rumors, else a CL fixture of 30 turns);
  G7/G8 CL ×2 on a 20-case fixture with second-model labels; G15 CL with stage 2 only.
- 45 New Game+: N1–N6, N8–N13 D; N7 deferred (needs two finished source runs; informational).
- 46 consequences recap: C1–C6, C8–C10 D (C1n reported beside C1); no model row (A is deterministic).
- 47 promises: P2r, P3, P4, P4a, P4d, P5 D; P1, P1s, P2, P2w, P6, P8 CL ×2 (scorer and live suite); P7/P7h
  informational ×1 on LT (60 min).
- 48 director scene test: S1–S6, S12, S13 D; S7, S8, S9, S11 CL offline ×2 (frozen frontiers, director route); S10 read
  in GS3 (living on) and GS2.
- 49 complications: C1–C7, C11 D; C8–C10 deferred with SP6 (RP, informational, pod or a free night).
- 50 story calendar: T1–T7, T12–T16 D; T8–T10 CL ×2; T11 read in GS3.3.
- 51 relationship labels: R1–R6, R8 (zero-leak, now D), R10–R12 D; R7/R9 informational ×1 (synthetic lab story,
  20 replies, 25 min Artemis, second model rates).
- 52 codex: C1–C5, C9–C13 D; C7 CL ×2 (wizard recipe on Sol); C6, C8 only with B.
- 53 factions: F1–F6, F8, F10–F14 D; F7 informational ×1 (20 openings, 25 min Artemis); F9 CL informational.
- 54 inner voice L5 (built on `v2.8-a13-l5`, unmerged): D gates green; L5-CL1..4 FAIL ×2, then the picker fix and an
  informational re-score; the no-model scenario's live run is owed. L5-RP1/RP3 read in GS1.2/GS1.5 (no extra turns),
  L5-RP2 a blind pack (informational, ×1).
- Candidates 55–59 (not queued; rows apply only if the owner queues and builds them): 55 M1–M6, 56 G1–G6, 57 U1–U6,
  58 K1–K6, 59 B1–B5 D; 55 M8 (with B) and 59 B6 CL ×2; 55 M7, 56 G7, 57 U7, 58 K7, 59 B7 informational ×1 on a lab
  story (LT or RP, about 25 min each), inside the 2.5 h informational cap or deferred with their reopen trigger.
- Harvest candidates (plan 61, revised 2026-10-16; not queued; rows apply only if the owner queues and builds them): D rows as
  in the Planned features table close in each plan's own gates (62, 63, 65, 68, 69, and the folds 18 §Phase Q7, 09 and 34
  §Harvest phase, 35 §Harvest phase). Artemis: 62 Q1r, 63 H6r and 18 Q7 S7 are deferred beyond the cap (allocation note
  above); 63 H1/H2 ride the deferred R2/R7 measurement (pod P2 or a free 3090 night). CL: 62 Q1, Q2, Q2d, Q2a (about 3 h lane
  time), 63 H6, 18 Q7 S8, 09 A6, 34 A7, 35 G3, G4, G4r, G9 (conditional), G10, 69 K1b. The 12 h Artemis cap is unchanged.
- Measurement records (35 §Harvest phase G8): every measurement written after that change records the prompt fingerprint,
  scorer version, model id and run-header config hash; a comparison across differing fingerprints is labelled "not
  comparable" unless declared. Arm comparisons use `so-live-suite compare` (G5): "regressed" only on stable-pass →
  stable-fail over two runs; two runs support "observed stable / flaky", nothing stronger.

## Sessions and blind packs

- Session cards stay in `test/sessions/charters.json`, played with `so-session` on adolion-fresh lanes, fail-closed.
  In this suite only the over-steer card runs (×1, informational). The other cards (persona start, panels, living
  cards, quests, open stretches, character life, director, free play) are covered by the golden sessions' checks; a
  card runs only if a golden session's record leaves its question open.
- Blind packs are built from recorded replies only (`rating-pack`), shuffled, rated by a second model, never the owner
  for Adolion excerpts. A pack reads "recorded, not rated" until rated. Packs: R4, Q-M5/P3, inner voice C3, W6,
  thinking A/B, plan 10 drafts, plans 42–59 preference legs, M25 (owner's).

## Freeze and attestation

1. Acceptance rows green ×2 on the frozen candidate, or each red row stated with its finding and the owner's decision.
   Informational rows recorded or listed as deferred with a reopen trigger.
2. `npm run build`, `npm run test:release` green; `so-run-header` names the served bundle.
3. Attestation `docs/release/2.8.0/attestation.json` cites archived records only (`test/journeys/records/v2.8/`,
   `test/measurements/v2.8/`, so-sessions paths for campaign evidence).
4. Verdict: ACCEPTED only with every acceptance row green ×2; PARTIAL with reasons otherwise; INCOMPLETE if an
   acceptance row has no evidence pair. Deferred rows go to v3.0 with their reopen trigger.

## Unresolved questions

1. Rule 2: may a cloud reply carry rows whose assertions read the pipeline, keeping Artemis for reply-text and
   llama.cpp-path rows?
2. Rule 6: carry evidence pairs recorded since 2026-10-10 when the row's code paths are unchanged (path diff)?
3. Rule 5: run 2 from a seeded never-run snapshot instead of a fresh 10 min seed?
4. Over-steer card: inside the 2.5 h informational cap, or left to the owner's own play?
5. DeepSeek as the CL reply and memory model (pay per token, cap EUR 15), or Sol only (no marginal cost, about twice
   the wall time, subject to its usage limit)?
6. Pod P1 (about EUR 4) to finish the Artemis blocks in one night instead of two; P2 for the 98K rows now or v3.0?
7. Model downloads (plan 30): deferred until the owner supplies a token and approves the space check?
8. `test/sessions/adolion-stories.json` in this public repo lists campaign checkpoint names (pin `ecccdb78`). Move it
   to so-sessions and purge it from the public tree?
9. The other agent's `v28-adolion-encounters-model`: split into 6 acceptance turns ×2 and a 7-turn M2 tail ×1?

## Gate record (2026-10-14, rework, docs and fixtures only)

- Branch `v2.8-test-plan-budget` from master `431901af`, worktree; no live run, no model call, no GPU, no lane.
- Files: this plan; `test/phase-c/manifest.json` (v28 mapping per row, top-level v28 note); new journeys
  `test/journeys/gs1-first-hour.journey.json`, `gs2-living-hub.journey.json`, `gs3-long-road.journey.json`,
  `gs4-stubborn-player.journey.json`; new scenarios `test/scenarios/live-v28-24-reply-effort.json` and nine
  `live-v28-24-smoke-<act>.json`.
- Loader: `validateFixture` + `validateJourneyExtraction` + `globalsReadButNeverWritten` on every new file: all ok.
- `npm run test:release`: 137 tests, 105 pass, 0 fail, 32 skipped (plan 39 parity unchanged with the v28 field).
- `npm run build` (needed by the run-header test in a fresh worktree): exit 0, bundle `09a274a32d85`.
- `npm run test:debug`: 1,267 tests, 1,267 pass (whole-corpus vocabulary, globals, requires-by-name included). A first
  run failed two tests: the then single AS-smoke file had no `requires.group` (split into nine files pinned by name)
  and the run-header test found no `dist/` before the build.
- Feature matrix checked against the registry by script: 109 of 109 ids, none extra.
- Not run: any lane, journey or scenario; no model, TypeSafe, GPU or pod use.

Addendum 2026-10-14 (branch `v2.8-docs-index-55-59`, docs only): plans 42–59 rows added (§Feature → validation matrix,
planned features; §Plans 42–59 refreshed to the revised floor ids); Appendix A rule 5 (dark launch) annotated as
superseded; plan 52 SC5 resolved.

## Gate record (2026-10-14/15, rule 11 readiness, branch `v2.8-suite-readiness`)

Base master `6616f2e4`; build bundle `080054b70410` staged into the ST slot, server plugins unchanged. Counts only.

Campaign scenarios and data:

- Pin `03441dc3` = campaign master. Checks ran in a clean detached worktree at the pin (the main checkout has
  uncommitted edits by another agent); the gitignored source archive extraction was junctioned in for `build_all`.
- `scripts/check_all.sh` (`SO_PLUGIN` = this worktree): ALL GREEN, 16 steps, 135 s; 9 stories, 307 checkpoints
  through player copy, 146 cards, 13 labs 0 failing.
- `lab/v28/check.py`: OK, 7 scenarios (5 no-model, 2 model) on 5 groups; every group, member, story, checkpoint and
  mocked delta resolves.
- `adolion-fresh seed 41` (needed `--resume` once: two lane starts failed under host load, first the ST frontend
  compile past 300 s, then the browser spawn; fixed in this branch with one start retry and `--resume`), then
  `adolion-fresh check 41`: 0 problems, drift 0; 16 books, 9 groups, 9 stories, 201 sprite folders, 2,889 sprites.
- Row → carrier → campaign file (story structure counted in `build/story/<id>.story.json` at the pin):
  - GS1.1–GS1.10 → `gs1-first-hour` → adolion-academy: 12 checkpoints, 15 cast, 6 quests, 5 widgets, 2 chapters,
    1 scenario effect, relationships on 7 members, briefing and player profile present.
  - GS2.1–GS2.8 → `gs2-living-hub` → adolion-aegis: living on, 40 cast, 1 curator book, 3 required books,
    relationships on 8 members, scene read present.
  - GS3.1–GS3.7 → `gs3-long-road` → adolion-saga: 157 checkpoints, 125 cast, 12 chapters, 110 NPC-reply and
    111 cast-change effects, 2 preset effects, a schedule, a clock, living on.
  - GS4.1–GS4.6 → `gs4-stubborn-player` → adolion-esha: 7 cast, agency on 7 checkpoints, 3 complication sets, a
    schedule.
  - AS-smoke ×9 → `live-v28-24-smoke-<act>` → the nine stories and nine groups, all installed by the seed.
  - C11-F2 model leg, 19 RP acceptance, M2 arm → campaign `lab/v28/v28-adolion-commit-model.json`,
    `v28-adolion-encounters-model.json`: resolved by `check.py`.
  - No gaps; no campaign data added in this pass.

Plugin docs current:

- `npx jest` guideCoverage, guideTopics, `src/guide`, `src/features`: 8 suites, 75 tests, all pass.
- `npm run docs:guide` and `npm run docs:settings`: no content diff (git shows line endings only; reverted).
- Merged plans since the last check: 41 (9 Gate record sections; guide: sprites setup page and story guide carry
  prepared presentation, reference views, cast illustration, changed looks) and 54 (Gate record; guide topic
  inner-voice carries Carried thought). Plans 46, 47, 52, 53 are not merged on `6616f2e4` (built on other branches),
  so they are not owed here; there is no plan 60.

Coverage (`node scripts/suite/coverage.mjs --campaign <pinned campaign>`, report `24-coverage-2026-10-14.md`, guarded by
`scripts/release/suiteCoverage.test.mjs`):

- Registry: 111 ids. Two were missing from the matrix and are added: thought-carry (plan 54), reference-pack
  (plan 41). Vague D cells now name their test files (live-head, prepared-presentation, changed-look-rebuild,
  cast-illustration, pose-library, backgrounds, model-downloads, sprite-edit-resolution, capabilities).
- Result: 108 green, 2 image track (rule 12: judge-use-expressions, judge-use-picture-cue, carried by GS5 only),
  1 red on the first pass, save-run-as-story: its CL carrier, the L5 leg fixture, was owed. The synthetic pod-round
  fixture (a made-up premise, campaign group by name only) is now `test/scenarios/live-v28-22-l1-l5.json`, without its
  DeepSeek role pin; the report then reads 0 red. Written, not run.
- Plan floor tables: 30 plans, 300 floors; 21 were unmapped, now 0: v2.8 01 §F M1–M5, v2.8 17 K1–K5, v2.8 21 VR1–VR5,
  plan 36 LI3/LI4/LI6 (measurement rows added) and 43 R-Gate1–3, VR9 (named in §Plans 42–59).
- Harness defects found by reading the fixtures before their shakedown (rule 10) and fixed with tests: a numeric
  `swipe` on a single-swipe reply always threw, so GS1.6, GS2.3 and the nine AS-smoke files now use `swipeId: "new"`
  (a real generation on the last reply, `st-actions.swipeNew.test.mts`); AS-smoke's post-reload check read a global
  the reload had cleared.

Re-check after merging master `cc38c5b1` (coordinator, 2026-10-15; adds plans 46, 47, 52, 53, the plan 60 fixes and
the agent bridge; pin unchanged at `03441dc3`, so the campaign checks stand):

- Docs: the same 8 suites, 75 tests pass; `docs:guide` and `docs:settings` leave no content diff. Plans 46, 47, 52 and
  53 each carry a Gate record and their story-guide sections (What changed, Promises remembered, People and Places,
  Standing with groups).
- Coverage: 115 registry ids; 4 new ids had no matrix row and now do (consequences-recap, promises-remembered, codex,
  factions). Result 111 green, 2 image track, **2 red: promises-remembered (47 P1/P1s/P2/P2w/P6/P8) and codex (52 C7)**:
  their CL legs have no live fixture yet. Listed, not authored in this pass; they block only those rows. Floors: 300,
  0 unmapped.

Re-check after merging master `2ef63034` (plans 50, 51, the live checks with the bridge cap at 96; pin unchanged):

- Docs: 8 suites, 75 tests pass; `docs:guide` / `docs:settings` no content diff.
- Coverage: 117 registry ids, 113 green, 2 image track, **0 red** after matrix rows for story-calendar (50) and
  relationship-labels (51). Still owed, listed in their rows: 47 P1/P2 labelled-set rates, P6 rater and P8 cost;
  50 T9/T10 (B2 not built; T8 now has four live-suite time windows).
- New carriers (written 2026-10-15): `test/scenarios/live-v28-47-promises.json` (47 P1s CL half, P2w live, ids, rollback
  reopens; not run, needs the model lane); the `codex-pages` task in `test/measurements/v2.8/09/recipes.json` with a
  check that the agent read diagnostics after its last edit (52 C7).

52 C7 (CL, Sol on the harness route, no GPU, lane 41 on the isolated ST copy, auto-draft):

- Run 1: 5/10. Run 2: 5/10. Floor ≥ 9/10: **missed** (recorded, not retuned). Every run whose tools reached the
  agent passed (10 of 10); every failed run was transport: 7 runs where no tool call reached the page, 3 where OpenCode
  did not connect the tool server or load the owned config before the deadline.
- Review mode is blocked: on the Sol route the agent reports "no story tools available" after the first accepted
  card (2 of 2 trials), so C7 ran in auto-draft. The coordinator owns that defect.
- Records (private lane tree): `so-suite-lanes/c7-run1.json`, `c7-run2.json`.

Text suite, 2026-10-15 (Artemis v1.1 on the 3090 via the local controller, 32K, thinking on, preset Artemis v1.1 RP;
images and sprites off; lanes 41/42 on the isolated ST copy; authoring on Sol). Stopped by the image close-out pause
and the RAM hold; no model job started after 10:00 UTC. Artemis play used: about 2.6 h.

- AS-smoke (batch `41/debug/batch/2026-10-15T05-52-20-590Z`): 8 of 9 files green ×2 (academy, adventurer, aegis, deep,
  east, esha, night: run1 + run2 green). saga run1 red (step 7/15 `send_generate` ok:false, an empty reply during a
  controller restart, not a product verdict); saga run2 and war ×2 not run. Academy shakedown green
  (`2026-10-15T01-38-46-843Z`); the first shakedown (`01-07-49-088Z`) timed out on the extraction drain.
- GS1 (lane 42): shakedowns only, no evidence pair. Five shakedowns fixed harness defects (journey items, step order,
  briefing wait, left-open workspace modal, scenario checkpoint pick). Last run (`2026-10-15T07-31-04-925Z`, stopped
  at GS1.9 by the pause): GS1.1 red (start pane never opened within 180 s; the briefing draft rides the Sol transport),
  GS1.4 red (no scenario block in the prompt ST holds at an authored scenario checkpoint: open, product or fixture
  not yet decided), GS1.8 send after reload not posted (warning, step ok), GS1.2/1.3/1.5/1.6/1.7 green.
- Not run (time): GS1 ×2, GS4 ×2, GS3 ×2, GS2, live-v28-47-promises ×2, T8 `so-live-suite run --set time`, other
  targeted scenarios and measurements, campaign lab model scenarios ×2.
- Run header diff: not taken after the last batch (lanes stopped by the hold); base captures stay in
  `so-suite-lanes/41|42/debug/run-header-suite-base.json`.
- Evidence: `so-evidence.mts archive --label text-suite-20261015 --lanes 41,42 --allow-incomplete` -> 2874 files,
  127.5 MB in the private sessions tree (`test/sessions/evidence/phase-c/text-suite-20261015`); 3 interrupted GS1
  rows recorded incomplete. Not committed to so-sessions, not pushed.
- Product defects seen: OpenCode transport failures (C7, likely GS1.1); review-mode tools lost after the first accept
  (coordinator); the 64-tool bridge cap (fixed on master at 96); GS1.4 scenario block (open).

Text suite, round 2, 2026-10-16 (master 167892d9 merged, st-suite restaged with plugins; Artemis via the controller from
11:20 local; lanes 41/42 adolion-fresh with --allow-local; C7 on lane 43 without the model). Paused 17:31Z for the
owner's 3090 (drivers stopped with taskkill /T /F, restore-config on both lanes, model stopped, GPU verified free).
Artemis used: about 5.8 h in total (3.2 h this round).

- AS-smoke: saga ×2 and war ×2 green (`41/debug/batch/2026-10-16T14-24-02-757Z`); with round 1, all 9 files green ×2.
- 52 C7, Sol, auto-draft: 10/10 and 10/10, 0 transport failures (`43/debug/2026-10-16T14-34-29-917Z_…`,
  `…14-41-29-064Z_…`); floor met. Review mode on 167892d9: 0/1 (reads after an accepted edit refused as unchanged);
  after master cb50cff3 (guard reset, quality usage sees codex/quest gates), served from a separate code copy
  `C:\dev\st-c7` so the play lanes kept one build: 2/2 (`…15-17-41-314Z_…`, `…15-19-01-377Z_…`). Header diffs 0.
- GS1 (lane 42), three runs: 7/9, 7/9, 6/9 (`42/debug/batch/2026-10-16T14-22-29-697Z`, `…15-31-28-678Z`). Fixture
  defects fixed: GS1.4 asserted a story_* block, the scenario effect is ST's chat scenario override (4411e00a);
  GS1.8/GS1.9: the welcome-back recap popup (product, by design) blocked the send and the drawer; GS1.8 now asserts and
  answers it (68ffa39b). GS1.1 intermittent (1 of 3): the start pane closes with choice `skip` and the opener commits
  boundary 1; cause open, evidence logging added (57268cd6, 84093e4a, 88f1bd1b). No pair yet.
- GS4 (lane 41): 5/6 then 6/6 (`41/debug/batch/2026-10-16T14-56-18-468Z`). GS4.5 searched the normalized story for
  complications; SP6 reads the raw story (9289c2e3). A third run is owed for a pair on the fixed fixture.
- GS2: 8/8 (`41/debug/batch/2026-10-16T15-36-09-837Z`). One run, as planned.
- GS3 run 1: 5/7, shakedown (`42/debug/batch/2026-10-16T16-10-31-635Z`). GS3.2 counted a read for a window that was
  not OOC-only (the read had not caught up); GS3.3 asserted one clock step per boundary, but plan 50 moves the clock by
  the read (3c5dae87, dc8577c2). Run 2 interrupted at GS3.7.
- Campaign lab commit-model ×2 green (`41/debug/batch/2026-10-16T16-15-36-089Z`); encounters-model run 1 interrupted
  at step 20/31.
- Harness fixes with tests: a send that never reaches the chat fails and names open popups (8cc0b8c5); GS journey
  records land in their rows (`journey-GS…`, earlier rows backfilled); `st-lanes run` row names keep path-safe
  characters (3f29cec4).
- Interrupted rows carry `interrupted.json`. Resume list: lane 41 encounters-model ×2, GS4 ×1, GS1 ×2; lane 42 GS3 ×2,
  47 promises ×2, T8 `--set time` ×2.

Text suite, round 3, 2026-10-17 00:00–03:08 local (st-suite kept on 167892d9, bundle e01edce8; fixtures from this
branch; Artemis via the controller; lanes 41/42). Artemis used: about 8.9 h in total (3.1 h this round). GPU released
at 03:08 (controller stopped, no llama-server).

Final suite rows:

- AS-smoke: all 9 files green ×2 (round 1 and round 2).
- GS1: green ×2 on the final fixture (`42/debug/batch/2026-10-17T05-27-54-936Z`, 9/9 and 9/9). Lane 41 the same night:
  9/9, then 8/9 (GS1.6 swipe refused: the turn fired a transition and ended on the transition note, which a player
  cannot swipe; 360b9cf2 re-plays the turn, attempts 3). GS1.1 fix (16c8adfe) held in all four runs.
- GS2: 8/8 (one run, as planned; `41/debug/batch/2026-10-16T15-36-09-837Z`).
- GS3: green ×2 on the final fixture (7/7, 7/7). The round 3 shakedown was 6/7: GS3.2's manual read reads from the last
  boundary, so its window held in-character lines; 22d53659 now requires the OOC lines kept out of character and no
  call only for an OOC-only window. One run stopped on purpose (stale fixture), one run interrupted by the pause.
- GS4: pair on the fixed fixture, 6/6 and 6/6 (round 2 run 2, round 3).
- Campaign lab: commit-model green ×2; encounters-model run 1 all 31 steps passed but cleanup failed (the library
  restore's settings save got no answer in 15 s, host load), run 2 green.
- 52 C7: 10/10 ×2 auto-draft; review mode 2/2 on cb50cff3 (round 2).
- T8 (`so-live-suite run --set time`) ×2: plotDeltaAccuracy 0.75 both, floor 0.9 missed (recorded, not retuned).
  timewindow01–03 pass; timewindow04 expects no time read and the model reads "morning" both times.
- live-v28-47-promises: on the suite build RED ×2, a product defect: the read wrote `[promised] Arin | 1 | "…"`
  without `m=`, and the parser rejected it, so the promise was lost. Fixed in 6e8d782e (a bare index in the m= slot
  is read; unit test; gates:quick green except the known defect-replay `--listTests` flake). On that fix, served from
  the separate copy `C:\dev\st-c7` so st-suite kept its build: the promise row and the kept event land 3/3; the
  rollback leg ("deleting the keeping turn left the kept event") failed 2 of 3 (both failing runs read again after the
  delete; the green run did not). Triaged on no-model lane 43 with scripted reads (no GPU): rollback drops the kept
  event; a re-read citing the deleted message is refused; a re-read citing the earlier surviving player line
  (step 7, "come back with the lantern") is accepted, which the contract allows. Fixture defect, not product: step 7
  now does not keep the promise, and the check asserts the rollback contract (12b65a5f). Not re-run live. One earlier run is void (two runners on one page,
  an operator error).
- Header diffs after each lane: no settings drift; differences are the open group and chat, the persona lock and
  the worktree build fields (the served bundle is unchanged). Lane 41 also gained the 47 test story in its library
  from a no-model probe (lane copy only).
- Evidence: `so-evidence.mts archive --label text-suite-20261017 --lanes 41,42,43 --allow-incomplete` -> 556 files,
  273 MB in the private sessions tree (`test/sessions/evidence/phase-c/text-suite-20261017`); round 1 is
  `text-suite-20261015`. Not committed to so-sessions, not pushed.


## Appendix A — plan 24 before the 2026-10-14 rework (history)

Kept verbatim (headings demoted). Superseded by the sections above; the RunPod EUR 20 cap and the per-plan index remain as history.

### Plan 23 — v2.8 test plan: per-plan acceptance, the final real-LLM suite, sessions and the freeze

**Status (2026-10-03): v2.8 plan 23 (new). Written; runs last.** Overview: `00-overview.md`. Model:
`v2.6/10-acceptance.md` (phase F, the blind pack, the verdict) and `v2.6/14-tiered-testing.md` (charters, ×2,
findings fixed in place). v2.7's deterministic test plan is `v2.7/16-test-plan.md`; everything v2.7 could not prove is
owed here through `01-v27-carry-over.md`.

#### Rules

1. **Tiers** (00-overview §Gate taxonomy): D, CL, LT, LI, RP. Each plan is accepted at the tier its rows name; a
   deterministic gate never closes a CL/LT/LI/RP row (rule 7).
2. **Measurements when a decision needs them, regression once at the end** (rule 8). A measurement that decides a build
   (a spike, a floor, a calibration) runs inside its plan, ×2, before the build decision. Regression and acceptance of
   built behaviour run in the final suite (§Final suite).
3. **Floors are predeclared and never retuned** (rule 2). A row that misses stays red; the plan says what happens then.
4. **×2, consecutive, on one lane**, run header diffed around each batch (`so-run-header.mts`); a gate is green only
   after both.
5. ~~**Dark launch** (rule 9): a new runtime model use passes its floor twice before it leaves dev-only, then ships off by
   default.~~ Superseded 2026-10-09 (owner): every built feature is on by default, judge uses included, below its floor
   or unmeasured too; a floor is informational (AGENTS.md, 00-overview rule 9). Annotated 2026-10-14 (plan 52 SC5).
6. **Adolion stays unspoiled** (rule 11): Adolion excerpts are rated by a second model, never the user; the user rates
   synthetic rows only, and only if they choose.
7. **Group chats only; tray; models off `C:`** (rules 5, 6): every LT/LI service is started from its tray entry and its
   run asserts `C:\dev\tray\status.txt` OK and no model path on `C:`.
8. **Adolion runs start from `adolion-fresh`** with the pin of the run; images/sprites off unless the row is LI
   (`--allow-comfy`, through the broker, never the shared ComfyUI while another session renders).

#### Per-plan acceptance

"Own" = measured inside the plan when its decision needs it. "Suite" = regression in the final suite.

| Plan | Acceptance tier | Own measurement (×2, before the build decision) | Final suite rows |
|---|---|---|---|
| 01 carry-over | RP, CL, LI, D | §C V0–V8 (SP2 option A), §D thinking A/B, §E R4, §F M1–M5, C3, C12, C11-F2 | **all of §A O1–O15 + O13b** (v2.7's owed rows; O13b = wizard prompt changes from C1; O15 = the A7 briefing content review by a second model; O13 = SP5.b in real replies, O14 = promoted SP8 tiers under a real curator, distinct from C13-b), C4, C13-b, C14-b, C11-F1/F7, §C V3/V4/V8 regression |
| 02 campaign | LI, CL, D | D13d cue reads per turn before/after | lab runs on the pinned campaign; D13b renders QA-equivalent |
| 03 persona | D, RP | S30-1 (scripted opener on a lane) | the injected `player` block in real replies; identity gate before the opener |
| 04 panels | D, CL | — | C5 suggestions (10 runs, no unreached name); C4/C7/C9 (a) live D rows |
| 05 images | LI, CL | discovery + probes | one cue per kind through the ST route and the broker |
| 06 sprite builder | LI | builder contract on 2–3 sets | — |
| 07 talking sprites | LI, CL/RP | S28 (2 vs 3 mouth frames) | a streamed reply animates on a named backend |
| 08 living cards | RP, LI | S32-1 (all arms, ×2, before the default/depth decision and the freeze) | overlay block in replies at the selected depth/default only (regression, no arm comparison); look sprites; deterministic rollback |
| 09 wizard assistant | CL, D | Ask mode projection on the DeepSeek CC profile; §F native tool-call spike (prereqs: v2.7 02 C14 picker/table built, DeepSeek CC profile named, v2.6 plan 11 fixture frozen; floor: arm ≥ text-protocol control on every agent check, 0 unconfirmed provisioning) ×2 | tutorial + Ask on the authoring profile; `profileToolsRoute` agent checks if §F passed and it shipped |
| 10 briefing drafting | CL | spoiler 0/30, preference ≥ 70 % (second-model rater) | the player-path draft on one story |
| 11 curator create op | CL | Phase A per model on frozen fixtures | create op in review mode on the pilot |
| 12 J6d shadow | CL | offline replay | — |
| 13 J7 ideas | CL | Phase A per idea (fixture, offline replay, dev-only until ×2) | uses that shipped off by default: on/off columns |
| 14 open-source Jev | LT, RP | own evals; local provider rows | play-load check on the pod |
| 15 cue/scene merge | CL | A/B on labelled windows | — |
| 16 SP5 | D, RP | C1–C5 dry-run plumbing in groups ×2 (D, no model call) | D: C1–C5 regression; RP: v2.8 01 O13, the scenario block in real replies (decided by the user 2026-10-03) |
| 17 SP6 | RP | SP6 measurement | — |
| 18 quests | CL, RP | M1/M2 reads on the academy lab copy | Journal, visible qualities, public rolls in real play |
| 19 open stretches | RP | stubs measured first; A/B | open mode on the lab stubs |
| 20 character life | CL, RP | M1 (with v2.8 13 N8's judge arm); M2 cost (sets `REL_AXES_PER_READ`); L3 curator-proposal fixture (20 cases, in-goal ≥ 0.85); L6-C voice warden calibration (OOC recall ≥ 0.80, false notes ≤ 0.10) | relationships and schedules in real play; L3/L6 on/off columns if they shipped off by default |
| 21 smart context | CL | E0 (5 arms) + offline witness | — |
| 22 living director | RP, CL | M1 spike | M1–M3 with UI, if M1 passed |

Each plan's own file holds the floors; this table is the index. A plan is done only when its rows are green (00-overview
§Gate taxonomy).

#### Final suite (after every plan is built; like v2.6 10 phase F)

1. **Freeze** the candidate: every plan's overall gates green (`npm run gates` with Storybook, main checkout), every
   "own" measurement recorded.
2. **Fresh imports**: `adolion-fresh seed` on every lane; toy stories re-seeded; run header captured per lane.
3. **Run, cheapest first** (an early failure costs little):
   1. D: the mocked scenario corpus, the no-reply journey checks, every plan's live D rows;
   2. CL: v2.8 01 O7, O10, O11, O13b, O14, O15, O16, C3, C4 (CL half), C12, C13-b, C14-b; then each plan's CL suite rows;
   3. LT: v2.8 14 rows (local judge server up from the tray);
   4. LI: v2.8 01 O3–O6; v2.7 17–20 rows (broker; LT and LI never share the GPU in the same batch);
   5. RP: v2.8 01 O1, O4, O9, O12, O13, C4 (RP half), C11-F7, §C V3/V4/V8; then each plan's RP suite rows;
   6. integration: everything-on and shipped-defaults columns on two stories (an act and the Saga), the v2.6 I1–I6 shape
      (mutation storm, cut a backend, reload and reopen);
   7. the judge-off column (every judge use's fallback).
4. **×2** on one lane series, run header diffed around each pass.
5. **A failure is fixed, the candidate re-freezes, and only the affected rows re-run ×2.** The fix commit names them.

#### v2.7 rows carried in (2026-10-14)

v2.7 wrapped without Phase C (`v2.7/39-test-from-zero.md` §Wrap record 2026-10-14). Its open rows join this final
suite. Row source: `test/phase-c/manifest.json` (204 rows; 155 without an evidence pair). By tier:

- D: 40 single-tier rows without an evidence pair, including C0, C1, C1b and C3; the 7 PC-* payload contracts; C2;
  29-D1/D2; 30-D1..D3; 31-G3; 36-P-live; spoiler sweeps; 35-ENC/35-DROP; 37-B3; Z-docs; Z-attestation.
- D, never-run no-model scenarios: `v27-32-images-clean-host`, `v27-36-quests`, `v27-37-character-life`.
- CL: 26 single-tier, plus mixed (CL+RP 7, RP+CL 10, D+CL 2).
- RP: 24 single-tier, plus 21 D+RP.
- LI: 14 single-tier, plus mixed (LI+CL 5, LI+RP 4, LI+LT+CL 1); LT 1.
- Manifest evidence lag (owed, manifest not edited): B1-PFX FAIL ×2, B1-NARR run 1, 37-L6-C local ×2 are not written
  in; 36-Q1-M1 is retired, not passed.
- Floors stay informational (owner 2026-10-09); a miss is recorded, never retuned.

#### Sessions

Charter cards in `test/sessions/charters.json` (validated; `v2.6/14-cards.md`-style index regenerated), played with
`so-session` on adolion-fresh lanes, headed, fail-closed (start refuses on any discrepancy; stop marks INVALID on a
missing artifact). A session counts only when VALID.

| Card | Who plays | Question | Completion |
|---|---|---|---|
| **Over-steer** (v2.8 01 §G) | Claude | does the warden on `auto` with `agencyCheck` over-steer when the player declares outcomes or goes silent? ≥ 40 turns | VALID; digest counts agency notes raised/accepted/applied per 100 turns, every flagged reply, replies narrating the player, declarations counted as outcomes, each quoted (private); every applied note rated helpful/invisible/OOC/over-corrected by a second-model rater (unrated note = incomplete); T0–T7 journal count attached (v2.8 01 §G, v3.0 04) |
| Over-steer (same shape) | the user | same, the user's own play | the user's choice; scored against the same v3.0 04 floors, separately |
| Persona start (v2.8 03) | Claude | does the identity step lock the persona and does the opener use it? | VALID; lock + opener name in the digest |
| Panels (v2.8 04) | Claude | Journal, stat sheet, suggestions and public rolls in player mode | VALID; `assert-player-clean` at every stop |
| Living cards + talking sprites (v2.7 19/20) | Claude | overlay changes and look sprites over a long run | VALID, `--media on --allow-comfy` |
| Quests (v2.8 18), open stretches (v2.8 19), character life (v2.8 20), director (v2.8 22) | Claude | each feature's charter, on its pilot act | VALID; rubric scored with evidence |
| Free play on the frozen build | Claude | anything that feels wrong | VALID, 1 h |

Findings follow v2.6 14 rule 3 (severity, class), are fixed in place, and get a replay fixture where deterministic.
Session evidence goes to the private `so-sessions` repo (`npm run sessions:archive`); the public repo gets summaries.

#### Blind rating packs

- Built from recorded arms only, shuffled and unlabelled (`rating-pack`, `--arm`/`--gate`), pairing only VALID sessions.
- **Rater: a second model** (Astra, delegated as in v2.6, or another model named in the pack's `status.json`), **never the
  user for Adolion excerpts**. The user may spot-check synthetic rows.
- A pack reads **recorded, not rated** until rated; its floor is never green before.
- Packs: R4 (16 more pairs), Q-M5 with P3 (19 more), inner voice C3 (29 more), W6 (9 more), the thinking A/B candidate
  (20 turns), v2.8 10 draft usefulness, any v2.8 plan's preference leg.

#### Cost and budget

- Every RP block is estimated and written to `test/sessions/BUDGET.md` **before** it runs; DeepSeek and TypeSafe spend is
  written by `so-session stop` / `budget`.
- Known costs: one thinking A/B ≈ 2–3 pod-hours (the v2.6 one took 2.36 h, about USD 1.70); an RTX PRO 4500 pod is about
  USD 0.72/h (`.claude/rules/gotchas.md`). Other RP blocks are estimated in their plans.
- **RunPod budget for v2.8: EUR 20 cap**, as v2.6 (user, 2026-10-03, as recommended). Before any block that would
  exceed it, stop and ask the user; never trim a ×2 to fit.
- LT and LI are local (GPU time only; one at a time on the GPU via the broker).

#### Freeze and attestation

1. Final suite green ×2 (or each red row stated with its reason and the user's decision).
2. Every session card VALID and scored with evidence; every pack rated or listed as recorded, not rated.
3. `npm run build` (prod), `npm run test:release` green; `so-run-header` names the served bundle (`bundle.served.sha256`
   matches the build).
4. Attestation `docs/release/2.8.0/attestation.json`: candidate commit, bundle hash, each row with its record path;
   records archived under `test/journeys/records/v2.8/` (journeys), `test/measurements/v2.8/` (measurements); citations
   checked by `scripts/release/attestation.test.mjs`.
5. **Verdict:** ACCEPTED only with every critical row green ×2, every plan's acceptance rows green, every session VALID
   and scored, every broken finding fixed and re-run; otherwise PARTIAL with the reasons. Anything deferred goes to v3.0
   with a reopen trigger (v3.0 rule 2).

#### Review 2026-10-03

New file. Applied: F15 (tiers), Sol split item 2 (v2.7's owed rows run here through v2.8 01 §A), C9 refined (the
over-steer card with its completion contract), B4 (second-model raters for Adolion), D10/F17 (the frozen v2.6
measurements' packs listed).

Round 3 (Sol): R3-01, R3-02, R3-08, R3-09, R3-10, R3-15, R3-20 applied (both decided by the user 2026-10-03, as recommended).

## Folds from v2.9 triage (applied 2026-10-25, owner)

- Test rows folded with v2.8 35: V10, E01–E05, M09, C01, G06, G07, A04, A06 (detail in 35).
- Source: `docs/plans/v2.9/01-triage-sol.md`.
