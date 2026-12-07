# v3.0 51 — Consequence-aware director

Status 2026-11-28: BUILT on branch `v3.0-51-director` (sources 1, 4, 5), not merged; real-model row and blind rating owed (§Build 2026-11-28). Was 2026-11-08: PLANNED. Depends on 48 (resolutions), 54 (the cause record); uses 49/50 when present.

## Why

Owner 2026-11-08: quests that integrate into the story "not just to drive the player from A to B". The living
director decides what comes next. Today it writes the next turning point and every lead heads there.

## What exists

- The director drafts one next turning point (`generation/living/prompt.ts:74`). It gets open threads, the cast's
  private plans, standing, the last refusal and agency (`prompt.ts:81-95`).
- Its draft carries `builds_on` and a one-sentence `reason` (`prompt.ts:112`, `living/types.ts:74`).
- Leads: 2-3 `opens_when` into one anchor (43 P3, `stagecraft.livingLeads`). Branches return to the turning point
  (`prompt.ts:166`).
- Scene test: a frozen `{chaos, p, drawn, focus, expected}` per frontier (`living/sceneTest.ts`). Focus = `pacing/focus.ts`
  over resting-filtered open arcs.
- Critic: judge director critic (43 P2) with LLM fallback. Guard `checkDirectorOps`. Railroad readout author-only
  (42 F).
- Ops land only at boundary work `living-apply`. Rollback drops later ops.

## Design

Candidates first, then a recorded choice. Code builds the candidate list; the model writes the turning point for the
chosen one.

- `generation/living/candidates.ts` (pure, lazy). It builds at most 6 candidates per frontier from five sources:
  1. a consequence of a player act: a 48 resolution or consequence applied since the last frontier, read from 54's
     record;
  2. an NPC acting on a changed goal: a 50 method switch or agenda end;
  3. an unresolved pressure: a 49 pressure near a threshold;
  4. a relationship opening: a relationship axis that moved ≥ 2 steps since the frontier;
  5. room to explore or recover: always present after a peak (reuses the relax window from 42 F).
- Each candidate: `{ id, kind, cause: CauseRef[], urgency, repeats }`.
  - `cause` refs point at 54 record rows: boundary, resolution or consequence id, `playerSpan` when one exists.
  - `repeats` counts the same kind among the last 3 chosen.
- Selection in code: a score over causal relevance (has a player cause), urgency (pressure distance), repetition
  (penalty), knowledge (a candidate naming an entity unknown per `knownEntities` is dropped), and the scene test's
  frozen focus.
  - Seeded tie-break (hash of chat, story, frontier), never `Math.random`.
- The prompt receives only the chosen candidate as "what the world answers now", with its cause in author words,
  resting-filtered. The draft must name the candidate id; `checkDirectorOps` refuses a draft for another candidate.
- Record: `extras.living.choices` keyed by frontier + `plannedAt`: candidates, scores, the chosen id, reasons.
  - Frozen like scene tests, so a regenerate reads it.
  - Rolled back by `plannedAt` with the ops (`LivingPort.movedAfter`).
  - Author-only (living panel, inline level 3). No player surface.

## Schema keys

None authored. No compiled code key: the choice is a director signal in `extras.living`, not a quality. It is
listed with the scene test as rollback by `plannedAt`.

## Invariants

- The director still writes only the future, at a boundary. Candidates never write the blackboard or memory (the
  stagecraft/living isolation guard in `architecture.test.ts` covers the new module).
- Held secrets: candidate causes are built from the resting view. A resolution whose label restates a held secret
  enters as "a quest ended" without the label.
- Disclosure ≠ knowledge: `knownEntities` filters candidate names.

## Switch and floors

- Feature row `director-candidates` (`stagecraft.livingCandidates`), on by default. Off: today's prompt.
- D floors (hard):
  - the same frontier, values and seed give the same choice (replay of 20 recorded director inputs, 100 %);
  - a candidate with a player cause outranks a pure-pace one on the fixture table;
  - unknown-entity candidates dropped (0 leaks);
  - recorded single-lead goldens still pass the guard.
- Live (CL + RP): on played living sessions, the share of new turning points whose author-rated cause is a player act
  ≥ 0.5, vs the baseline measured first on the same inputs. Same-kind repeats in 3 consecutive frontiers ≤ 1 per
  session. Rater: Sol, owner-gated.

## Tests and live gate

- Pure: `candidates.test.ts`, score table, seeded tie-break, prompt golden, guard refusal of a wrong candidate id.
- Runtime: `livingCoordinator.review` with the choice record, rollback by `plannedAt`.
- `npm run gates`. Live: M21-style living run on a model lane, the director on the authoring role (opencode Sol). The
  real-LLM gate is mandatory.

## Adolion adoption

1 story uses `living` (count only). On by default when built. No content change needed.

## Order, size, resources

Size M. CPU build; GPU + authoring model for the live rows (about 1.5 h). After 48 and 54; better after 49/50 (more
candidate sources), but it works with sources 1, 4 and 5 alone.

## Unresolved questions

- Should the player-facing Ask ever see "why this happened" (a cause line), or stay author-only?
- Score weights are code constants; make them a story option, or keep them fixed?

## Review 2026-11-27 (65)

- `buildStoryRecord` is called only from the Author console (`runtime/authorConsole.ts:73-74`). This plan calls it and
  `restingRecord` (`runtime/storyRecord.ts:120,144`) outside Author view; it does not build a second record. Switch off:
  sources 4 and 5 only (54 §Switch and floors) (65 I8).
- Source 3 reads nearness to a threshold; 52 reads a crossing. One pressure state, two projections (65 O10).
- Rating: blind Sol pairs by hash (00-overview §Owner decisions 4); the director also runs on Sol, so the record says so
  (65 G10).
- No candidate (an opening, a quiet scene, all filtered): define the neutral fallback, and how the chosen candidate sits
  with the frozen scene-test line (`generation/living/sceneTest.ts`) (65 A11).
- 49 and 50 are optional sources; this plan can start with sources 1, 4 and 5.

## Decisions 2026-11-27 (decided by Claude for the owner; 65 §3)

- Score weights are fixed code constants, not a story option.
- No cause line in player Ask. Choices and causes stay in Author view only.

## Build 2026-11-28 (sources 1, 4, 5)

- `generation/living/candidates.ts` (pure): sources 1 consequence (54 record rows `resolution`/`consequence` since the last
  other frontier's plan), 4 relationship (axis moved >= 2 steps since then, `RELATIONSHIP_MIN_STEPS`), 5 recover (relax window
  after a peak, `pacing/arc.ts` `relaxActive`). Kinds `npc-goal` and `pressure` are reserved for 50 and 49.
- Weights (fixed, `CANDIDATE_WEIGHTS`): player cause +3; urgency x1 (consequence 0.7, relationship 0.25 a step up to 1,
  recover 0.2); -1.5 per same kind among the last 3 chosen; +0.5 when touching the scene test's frozen focus. Cap 6. Ties:
  `unitDraw(chat, story, frontier, plannedAt, "director-choice")`.
- `runtime/directorChoice.ts` calls `buildStoryRecord` + `recordLabel` itself (65 I8); record switch off = sources 4 and 5.
  Text goes through the resting filter: a label that restates a held secret enters as "a quest ended"; a candidate naming a
  `knownEntities`-unknown name is dropped; a frozen candidate that turned unsafe is withheld (journal line).
- Zero candidates (65 A11): `chosen: null`, reason recorded, prompt byte-identical to the switch off.
- Scene test (65 A11): the candidate line comes first, the scene signal after it, plus one line: the signal changes how the
  answer arrives, never which candidate it answers. Focus feeds the score only.
- Prompt: "What the world answers now (candidate wN): ..."; the draft must carry `"candidate"`. `checkDirectorOps` refuses
  a missing or other id (retry once, then refused); `applyAccepted` re-checks a named id against the record.
- Record `extras.living.choices` keyed frontier + `plannedAt`, frozen (regenerate reuses it), dropped by `plannedAt` on
  rollback, `LivingPort.movedAfter` counts it, compaction keeps the last 3 (repeat window), sanitized on load.
- Author only: living card line `[data-so=living-choice]`, inline level 3 "Director answers: <kind>". No player surface,
  no Ask cause line (Decision 2026-11-27).
- Switch `stagecraft.livingCandidates` (`#so-authoring-living-candidates`, Authoring › Prompt trials), feature row
  `director-candidates`, guide topic `director-candidates`. Code in the lazy living chunks (coordinator, unit).

## Blind rating floor (predeclared 2026-11-28, before any run)

- Output-changing: director drafts on vs off (switch) on the same recorded director inputs, >= 25 frontiers from played
  living sessions, blind Sol pairs by hash (00-overview §Owner decisions 4).
- Floor: every rating category delta >= -0.2, flags <= control + 2, thinking closure no worse than control.
- Plan floors kept: share of new turning points whose rated cause is a player act >= 0.5 and above the off baseline on
  the same inputs; same-kind repeats in 3 consecutive frontiers <= 1 per session.
- The director also runs on Sol (authoring role): the record must say the rater and the writer are the same model family
  (65 G10). A miss is recorded, never retuned; the feature stays on (owner rule: on by default below its floor).

## Gate record 2026-11-28 (branch `v3.0-51-director`, not merged)

- Code commit `7a7fa35ad`, matrix row `7617a4ed5` (plan 24 `director-candidates`).
- `npm run gates:quick`: green (typecheck, typecheck:test, lint, jest related 3166/3166, replay --cached 32/32 killed).
- `node C:/dev/backups/story-orchestrator/heavy.mjs p51 -- npm run gates -- --jobs=1`, no --resume, on `7617a4ed5`:
  all green in 647.1 s (test:replay, test-storybook:ci, test, build, test:debug, typecheck, typecheck:test, lint,
  debug:typecheck, test:plugin, test:release). Main bundle 1,256,534 B (budget 1,300,000); candidates and the choice glue
  ride the lazy living chunks.
- Earlier full runs, recorded: run 1 red at `test` (arrival golden lacked the new scenario story; re-recorded, one added
  key); runs 2-3 red at `test-storybook:ci` on 15 s timeouts in unrelated stories (different set each run; storybook
  alone 1196/1196 green in 229 s; box under load); run 4 red at `test:release` (`suiteCoverage`: no plan 24 matrix row;
  row added in `7617a4ed5`).
- Live, no-model lane 43, frozen bundle `5aa8c98f` from this checkout:
  `st-lanes.mts batch --lanes 43 --repeat 2 --strict --bundle C:/dev/so-51-director test/scenarios/v30-51-director-choice.json`
  GREEN x2 (130 s, 187 s), summary `C:\dev\so-lanes\batch-2026-11-28T05-34-46-166Z.json`. Only failed requests: the
  no-model lane's `text-completions/props` 500.
  - The first two batches were red and found two defects. (1) The no-model lane switches the living director off, so
    accepted proposals were withdrawn at apply: the scenario now switches it on for the planted answer and restores it.
    (2) A draft naming a candidate when none was offered passed at draft time but was refused at apply. Fixed: the apply
    check now runs only when a candidate was offered (review test added).
  - Lane 43 was re-run through `st-lanes.mts no-model 43` after the failed run left the living switch on, then stopped.
- Owed:
  - The real-model row: an M21-style living run with the director on Sol, batched into the final suite. The remote
    box is stopped.
  - The blind on/off rating against the floor predeclared above.
  - Sources 2 (50) and 3 (49) when those plans land.
- Deviations:
  - 65 I8's "outside Author view": the record is built per director pass through `buildStoryRecord`, never stored or
    shown.
  - The repeat window keeps the last 3 choices through compaction.
  - `livingProposals.ts` was split out of the coordinator to stay within the 560-line coordinator budget.

### Triage 2026-12-07 (Vast 64420351 GPU0, lane 38): not run

Claude. Still owed, not run in this window. The floor needs >= 25 frontiers from played living sessions replayed on and off on the
same recorded director inputs; no session on hand records director inputs (the long 2026-11-30 playtest chat holds 71 living passes but
no `living.choices` and no director prompts), and no replay tool exists for director drafts (each frontier = 2 Sol calls as the writer
plus the rater). Estimate: a living campaign run of several hours on the GPU plus ~50 Sol writer calls and the pack, i.e. a dedicated
window with Sol quota. The M21-style living run on Sol stays owed with it.
