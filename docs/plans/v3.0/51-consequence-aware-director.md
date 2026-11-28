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
