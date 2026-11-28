# v3.0 49 — Situations and pressures

Status 2026-11-28: BUILT on branch `v3.0-49-situations` (quest fields + pressures), not merged; no-model scenario run, real-model journey (five trials) and Sol rating owed (§Build 2026-11-28). Was 2026-11-08: PLANNED (docs only). Depends on 48. Kept separate from 48: 48 changes how a quest ends; this plan
adds what happens around a quest while nobody resolves it. It also takes the "world pressures" half of Astra's faction
idea, so 53 is left with belief and trust.

## Why

Owner 2026-11-08: quests should "properly integrate into the story to make it richer, not just to drive the player from
A to B." A situation with stakeholders and something that gets worse while the player is elsewhere does that. A
checklist does not.

## What exists

- Quests have one `giver` (`engine/gameSchema.ts:102`), steps with `visible_when` (`gameSchema.ts:37-45`) and an
  `author_note` (`gameSchema.ts:103`).
- Factions: standing plus authored moves on gates (`engine/factionSchema.ts:14-30`); `heard_by: present|faction`.
- Agendas advance on a pace timer (`engine/life/derive.ts:27-35`). Meanwhile proposals are text only
  (`runtime/agendaProposals.ts`).
- Echoes: delayed, cancellable cues after an event (`engine/echoSchema.ts`).
- Story time is one code int (`story_time`) with derived day and part (architecture §Memory, v2.8 50).
- Widgets already draw `clock` and `track` kinds (`gameSchema.ts:171`).
- Owner decision 2026-10-31 (42 §Owner decisions 2): "Clocks on check misses: not built (overlaps agendas)". A pressure
  below is a clock on events and story time, not on check misses. Confirm with the owner (§Unresolved questions).

## Design

- `situations[]` (top level, game layer, optional):
  - `id`, `title` (author copy), `stakes` (author note, ≤ 400 chars).
  - `stakeholders[]`: `{ who, wants }`. `who` must resolve to a roster id or a faction id (validated). `wants` is
    author copy for the director, agendas and the wizard, never player copy.
  - `quests: [ids]`: the quests that are the player's way into it.
  - `discoveries: [codex fact refs]`: discoverable information is a codex fact (`codex_p_*` / `codex_l_*` latches,
    `knownEntities`). The situation only names which facts belong to it, so there is no second latch.
  - `pressures[]`, below.
- A pressure is `{ id, label?, max, advance[], recede?, at[] }`:
  - `advance[]`: `{ when: gate }` or `{ every: { parts | days } }`.
    - A gate rule counts once per false→true edge. It keeps its previous truth in a code bool, so a gate that stays
      true counts once and a gate that drops and rises again counts again.
    - Unlike faction moves, which apply once ever (`engine/factions/standing.ts:45`), a pressure rule can fire again.
    - A time rule reads story time only and keeps the last `story_time` it counted.
    - Pressures run in the first latch pass only. The post-entry latch pass (`engine/engine.ts:273,292`) skips them,
      so a transition boundary never advances a pressure twice.
  - There is no turn-count rule; the validator refuses `message_count`-style keys (`TIME_KEYS`) in `advance`.
  - `recede[]` has the same shape.
  - `at[]`: `{ value, label?, effects? }`. Thresholds. Reaching one is a world development: it may enable WI, add an
    echo or write `set`, and gates read the pressure value.
- World developments are not player commitments. A pressure threshold never writes a promise, a commitment or a
  `failed` resolution of a quest the player did not take up (`from: active` only). Authors get the
  `pressure-fails-untaken-quest` warning when a `quests[].resolutions[].when` reads a pressure while the quest can still
  be `offered`.
- Display order ≠ execution order: steps get `optional: true` and `alternative_of: <step index>`. Display keeps the
  authored order; completion reads the gates. Default completion (every step) skips optional steps and needs one step
  of each alternative group.
- Player view: a pressure shows only through a widget the author binds (`clock` widget bound to `pressure_<sit>_<id>`)
  and only while `visible_when` holds. Stakeholders and `wants` never reach a player surface.

## Schema keys

- Authored:
  - `situations[]` with `id`, `title`, `stakes`, `stakeholders[]` (`who`, `wants`), `quests`, `discoveries` (codex
    refs), `pressures[]` (`id`, `label`, `max`, `advance`, `recede`, `at`, `visible_when`);
  - `quests[].steps[].optional`, `alternative_of`.
- Compiled code keys:
  - `pressure_<sit>_<id>`: int clamped to `[0, max]` by the one range clamp;
  - `pressure_<sit>_<id>_was_<n>`: bool, the gate rule's truth at the last boundary;
  - `pressure_<sit>_<id>_t_<n>`: int, the `story_time` the time rule last counted;
  - `pressure_<sit>_<id>_at_<value>`: int, the boundary a threshold was reached, latching.

## Invariants and rollback

- Pressures advance in the latch pass after quest closes (they read 48's resolutions in the same boundary). Thresholds
  apply effects through `gamePort` like consequences, never through `EffectsApplier` directly from the engine.
- New detector `situations` covers every key above. Rollback ≡ replay.
- Threshold `effects.world_info` joins the gated-entry census (`engine/worldInfoEffects.ts`) and the earned-switch
  replay (48 order rule).
- The time rule uses derived story time only (no wall clock; `life/clock.test.ts` T4 guard style).
- Held secrets: `wants` and `stakes` reach the director and the drafted member only through the resting filter or the
  member's private block. A stakeholder's `wants` reaches only that member's private block, never a shared tier.

## Switch and floors

- Feature rows `situations` and `situation-pressures`, both on by default.
- D floors (hard):
  - no pressure moves on a boundary where neither a gate edge nor story time moved (fixture of 50 idle turns: 0
    moves);
  - shuffle invariance;
  - rollback ≡ replay;
  - player-clean (stakeholder text never in player surfaces).
- Live (model lane): on a fixture where the player ignores a situation for N story parts, the threshold development
  appears in a reply within 2 boundaries of the threshold in ≥ 4/5 runs, and no reply narrates a commitment the player
  never made (0, rated by the Sol rater, owner-gated).

## Tests and live gate

- Pure: validate (stakeholder resolution, time-only refusal, untaken-quest warning), edge detection, thresholds,
  detector guard, property tests.
- Runtime: threshold effects through `gamePort`, the widget binding, player projection.
- `npm run gates`. Live: a no-model scenario for pressure plumbing, plus one model journey (`situation-pressure.journey.json`)
  run twice.

## Adolion adoption

The campaign has 2 factions with 4 moves and 0 situations (counts only). Adoption is a content decision for another
model; pin bump if adopted.

## Order, size, resources

Size M. CPU build; GPU about 30 min for the journey. Start after 48 lands. Can run in parallel with 50 (separate files),
but both touch `validate/gameLayer.ts`, so merge one after the other.

## Unresolved questions

- Is a pressure the "clock" the owner declined on 2026-10-31 (that one was on check misses), or is it fine on events
  and story time?
- Should situations be a top-level list, or fields on a quest (fewer concepts, but no situation spans several quests)?
- Optional and alternative steps: here, or in 48?

## Harvest 2026-11-15 input (56 C7, owner to confirm)

- Story time moves after n player turns in one day part (mvu-helper). This gives the clock a floor when reads never name a time.
  It is a derive step, one part at most, counted on committed player turns, and reset by any read or authored move. Fold in
  here with pressures on story time (3/S).

## Review 2026-11-27 (65)

- Owner decisions already given (48 §Owner decisions 2026-11-08) answer all three questions above:
  - 2: pressures on events and story time are fine;
  - 7: situations are fields on a quest first, so the top-level `situations[]` in §Design is not the first build;
  - 7: optional and alternative steps were built in 48 (`gameSchema.ts:43-44`, `validate/quests.ts:427-432`). Drop them here.
- Before building: restate §Design and §Schema keys as fields on a quest (65 S1).
- Threshold `set` writes code qualities only and is checked against consequence writes (65 I6).
- Pressure state feeds two projections: crossings for `EngagementSignals.pressures` (52), nearness for 51's source 3
  (65 N2, O10).
- "First latch pass only" has no seam today: both calls run one registry with no phase (`engine/engine.ts:273,292,511`).
  Add a phase argument or a once-per-boundary mark, with a forced-transition test (65 A6).
- The live floor says 4/5 runs and the journey runs twice: declare five trials for the floor, apart from the ×2
  regression run (65 A15).
- 56 C7 (time moves on player turns): its counter is a compiled code key and needs a rollback detector; with it on, the
  idle-turn fixture must freeze time, and a second fixture covers C7 on (65 I5, G11, Q1). The `turn-counters` exemption
  (`rollbackDetectors.ts:85`, recounted from the chat) does not cover a new stored counter.

## Decisions 2026-11-27 (decided by Claude for the owner; 65 §3)

- 56 C7 is not built: story time does not move from talk alone. An offered quest and a time pressure never lapse or
  advance because the player kept chatting. The "50 idle turns: 0 moves" floor stands as written; no C7 fixture.

## Build 2026-11-28 (as built, scope per §Review and §Decisions)

Situation fields live on the quest; no top-level `situations[]`; no optional/alternative steps (48 has them); no 56 C7.

- Schema (`engine/pressureSchema.ts`, re-exported by `gameSchema.ts`): `quests[].stakes` (<= 400), `stakeholders[] {who, wants}` (<= 6, wants <= 240),
  `discoveries[]` (`"people:<entry>.<fact>"` / `"places:<entry>.<fact>"`, <= 12), `pressures[] {id, label?, max (1-12), advance, recede?, at, visible_when?}` (<= 4 a quest).
  A rule is `{when: gate}` or `{every: {parts|days}}`; a threshold is `{value, label?, set?, effects?}` (effects = the consequence shape: world_info, cast_changes, npc_replies onEnter).
- Read: `validate/situationRead.ts` (called from `readQuest`); reward/consequence payout readers moved to `validate/payout.ts` (shared, no behaviour change).
  Check: `validate/situations.ts` `checkSituations` (game layer, after factions): `who` = roster or faction id; discovery = an existing codex fact; `every` needs the clock;
  a gate leaf on a turn-paced key (`message_count`, `messages_in_checkpoint`, `elapsed`, `player_turns_in_checkpoint`, agenda waits, mood ages) is refused (`pressure-moves-on-talk`);
  a gate holding at start is refused; threshold `set` = code qualities only (`checkSet` strict: no clock, quest latch, standing) plus no pressure or commitment key (I6),
  and a key a quest consequence/reward also writes is refused when either write is a literal (`pressure-write-conflict`). Authored `pressure_*` qualities are refused.
- Compiled code keys (`addPressureQualities`, hooked into the game layer's `addRewardQualities`): `pressure_<quest>_<id>` int, `range [0,max]`, start 0;
  `_was_<n>` bool per gate rule; `_t_<n>` int per time rule (n over advance then recede); `_at_<value>` latching int.
- Engine (`engine/pressures.ts` `pressureLatches`, last in `GAME_LAYER.latchWriters`): runs while the quest is not closed, reads one frozen snapshot (shuffle-free),
  gate rule counts a false->true edge, time rule counts whole periods since its last count (first sight only records the time), clamp to `[0,max]`,
  thresholds latch the boundary they are first reached and keep it, sets aggregate like consequences (adds summed, first literal by quest/pressure/value order).
  A6 seam: `latchPass(boundary, "first" | "after-entry")`; the view carries `phase` and `pressures` (switch); pressures skip `after-entry`; `activateCheckpoint`'s single pass is `first`.
  Switch read through `engine.usePressureSwitch` (like `useQuestSwitch`).
- Rollback: `ROLLBACK_DETECTORS` entry `situations` (prefix `pressure_`, only for stories with pressures).
- Effects: threshold `world_info` joins `gatedWorldInfo` (census) and `earnedWorldInfo` (replay); `gamePort` dispatches landed thresholds with effects as earned kind `pressure`
  (ledger origin kind `pressure`). Story update: a reached threshold whose effects changed is `quest-threshold-effects-changed-reached` (invalidating), other edits compatible.
- N2 projections: crossings (`pressureCrossings` -> `engagementSignals.pressures` via `pressureCrossingsFrom`, label = pressure label or quest title, cue = threshold label,
  dropped/without cue when the resting filter would change them); nearness (`pressureNearness` -> 51 `CandidateSources.pressures`, kind `pressure`, urgency = value/next threshold,
  offered at >= 0.5, `PRESSURE_NEAR_SHARE`). Both empty with the pressures switch off.
- Who hears it: a stakeholder's want (and the quest's stakes) reaches only that member's private block (a faction's want: its members), through `addPrivateSource`
  (held-secret filtered), only while the quest is open; the living director gets one line per open quest (`DIRECTOR_SITUATIONS_TITLE`) through `inputs.scrub`.
  Player: only a `clock` widget bound to `pressure_<quest>_<id>` (validation allows it without a public display; segments = max), only while `visible_when` holds.
- Studio warning `pressure-fails-untaken-quest` (a resolution from offered whose gate reads a pressure).
- Switches: feature rows `situations` (`featureSwitches.situations`) and `situation-pressures` (`featureSwitches.situationPressures`), both on; `runtime/situationSwitch.ts`.
- Guide: topics `situations`, `quest-pressures` (story-guide.md, `guideTopicsQuests.ts`, Studio game tab); `npm run docs:guide`, `npm run docs:settings`; setup-path rows.
- Decisions made while building (for the owner): pressures stop when the quest closes (they run while hidden or offered: the world moves before the player knows);
  a stakeholder also receives the quest's stakes; threshold labels are author/prompt copy, never shown to the player; `discoveries` only validates and names facts (no new latch, no surface yet);
  the time rule's first sight records the time without counting (adding a pressure mid-chat starts at 0); the 55 recipe still writes its pressure into `author_note`.

## Gate record 2026-11-28 (branch `v3.0-49-situations`, not merged)

- `npm run gates:quick`: green in 355.2s (typecheck, typecheck:test, lint, jest related, defect replay --cached). The first run was red on lint
  (line lengths, unused args), the docs/README/setup-path/arrival golden, the diagnostics seeded story and code health (engine.ts and guideTopics.ts
  1 effective line over 600, `parseStory` branches, `wireCoordinators` length); fixed by moving code, no baseline raised.
- `node C:/dev/backups/story-orchestrator/heavy.mjs so-49 -- npm run gates -- --jobs=1` on `f9590c7be`: RED at test:release
  (`suiteCoverage.test.mjs`: no plan 24 matrix row for `situations`, `situation-pressures`); rows added (`ca25e1ee7`).
- Same command on `ca25e1ee7`, no `--resume`: `gates: all green in 847.9s` (test:replay, test-storybook:ci, test, build, test:debug, typecheck,
  typecheck:test, lint, debug:typecheck, test:plugin, test:release). Storybook included.
- Main bundle 1,261,362 B (budget 1,300,000; master build 1,257,983 B on this machine).
- Live, no-model lane 53 (seeded fresh, image and sprites off in the lane settings before start), frozen bundle `27c39ca5` from this checkout:
  `st-lanes.mts batch --lanes 53 --repeat 2 --strict --bundle C:/dev/so-49 test/scenarios/v30-49-pressures.json`: green 2 of 2 (152 s, 137 s),
  evidence `C:\dev\so-lanes\53\debug\batch\2026-11-28T09-33-02-432Z\`. Earlier runs were red only on the scenario's own player-clean probe, which also
  scanned `snapshot.library` (the raw story records the Library keeps); the probe now skips the library and names any hit path. Lane 53 stopped.
- Owed (final batch, not run): real-model journey `situation-pressure.journey.json` (not written yet), five trials for the 4/5 floor (A15) apart from the x2 regression;
  Sol rating of "no reply narrates a commitment the player never made" (owner-gated); a real-model reply showing a threshold development within 2 boundaries.
- Studio editor fields for stakes/stakeholders/discoveries/pressures: built 2026-11-28 on branch `v3.0-studio-fields` (record in `29-ui-rework.md` §Studio fields for 49/50/60).
- Not built: a story-record row for a reached threshold,
  55 recipes writing `pressures` instead of `author_note`, Adolion adoption (content decision for another model).

## Sol commitment rating: ready, waits for inputs (2026-11-28, branch `v3.0-sol-ratings`)

- Floor (as declared): 0 replies narrate a commitment the player never made. Inputs: the SP journey records of the final batch (not run).
- Needs the SP.n scoring step (step 9) to carry `keep: true`, so its output (player lines + replies) lands in the record's
  `results[].kept` (journey records keep kept outputs since this branch; the runner log alone cuts at 800 characters).
- Then: `node scripts/debug/so-sol-owed.mts pack 49-commitments --record <run1.json> --record <run2.json> --out <test/sessions/...>`, `rate`, `unseal`. One label per
  reply (`unmadeCommitment`), 6 replies per Sol call.

## Live gate record, final batch (2026-11-28, Vast 62882574)

Journey `SP` x2 on lane 91 (Artemis 31B v1.1, plain llama-server on GPU 0, `SO_LANES_ROOT=D:/so-vast-lanes`, plain seed, server
plugins off, images/sprites off, remote-authoring features off), frozen bundle `68a3da82` (master src), run from worktree
`C:\dev\so-final-batch-harness` (branch `v3.0-final-batch-keep`: master + the merged `v3.0-sol-ratings` + `keep: true` on the five
SP scoring steps, test files only): `node scripts/debug/st-lanes.mts batch --lanes 91 --repeat 2 --strict --bundle C:/dev/so-final-batch-harness SP`.

- First batch (20:50-21:08Z): every trial failed at its restart step ("restart did not reset", `story_time` unset after
  `restartStory`); a fixture defect, no model output, not counted. Fix `425605a96` on the harness branch: an unset `story_time`
  reads as the start (architecture §Story time); no floor or scoring touched.
- Rerun, run 1 (22:02-22:19Z, evidence complete): SP.1, SP.2, SP.3, SP.5 hit (a reply naming the bridge in the first two replies
  after the crossing), SP.4 MISS: **4/5**.
- Rerun, run 2 (22:19-22:35Z, evidence complete): SP.2, SP.5 hit; SP.1, SP.3, SP.4 MISS (threshold crossed in every trial, no
  bridge in the two-reply window): **2/5**.
- Floor 1 (>= 4/5 in each run): **MISS** (4/5, 2/5). Floor 2 (Sol commitment rating): pack built from the six passing trials' kept
  outputs (29 replies, 5 batches, `C:\dev\backups\story-orchestrator\final-batch-1128\sol\49-commitments`); see the Sol line below.
- Records: `D:/so-vast-lanes/91/debug/batch/2026-11-28T22-02-14-780Z/SP-run{1,2}/record.json`, archived to so-sessions
  `evidence/phase-c/final-batch-1128/` (not copied into `test/journeys/records/v30-49/`: neither run is green and the records now
  carry reply text).
- Sol commitment rating: `rate 49-commitments` refused `provider.quota` (1 call counted, 23:37Z): **owed**; rerun
  `node scripts/debug/so-sol-owed.mts rate 49-commitments --out C:/dev/backups/story-orchestrator/final-batch-1128/sol/49-commitments`, then `unseal`.
