# v3.0 74 — Feature quality: refine inner, living, scene; evaluate for quality

Opened 2026-11-30 by the owner: "a mi me preocupa la calidad ... Solo me interesa lo que suma calidad, no tener features
porque si, pero tampoco descartarlas tan rapido. Podemos refinarlas un poco? Quizas incluso reevaluar como estamos haciendo
las evaluaciones. Y cuando pidas a sol que evalue, tambien es valido que otra instancia de opus haga la evaluacion en paralelo."

## Decisions
- D1 (owner 2026-11-30): quality is the criterion, not time. A feature stays only if it adds quality; none is dropped on one weak
  measurement. Refine first, then measure with an evaluation that can see the feature's promise.
- D2 (owner 2026-11-30): a second blind rater, a Claude Opus instance, rates in parallel with Sol; agreement is reported.
- D3 (Claude 2026-11-30): plan 70 D2 feature freeze does not block this: it is triage of the owner playtest's findings.

## Why the W-G verdict (plan 73) is not enough
- One reply at lead 0, rated on one overall score: scene and living pay off over several turns (continuity after a location
  change, a road that answers the player's divergence); inner pays off in character coherence and initiative, not in one line.
- 20 pairs: every split was within chance (sign test p 0.5-0.8).
- One rater (Sol), no agreement measure, no "no difference" calibration.
- The owner playtest shows failures in exactly these areas (counts only, details in the private evidence): stale location in
  2 replies, a used device offered again (1), a direction contradicting an earlier line (1), the narrator writing the player's
  action (1), a CJK token (1, fixed by C47).

## Work
- A. Audit (per feature, from the owner playtest evidence `test/sessions/evidence/owner-playtest-2026-11-29`, private):
  what the feature produced, sampled with the reply it fed; failure modes with counts; concrete refinements. Inner, scene,
  living each audited separately. Reports carry counts and patterns, never campaign text, in this public repo.
- B. Evaluation v2 (W-G2): per-feature rubric (inner: in-character intent, initiative, consistency with what the member knows;
  scene: location/fact continuity across the change, no repeats; living: the road answers the player's choices, no dead ends),
  multi-turn windows (`--lead` k turns), predeclared floors and N from a power estimate, position-randomized pairs with a
  "same" option and planted identical controls, two raters (Sol via opencode, Opus via the claude harness) in parallel,
  agreement (Cohen's kappa) reported; a split verdict is "unclear", not a loss.
- C. Refine per audit (one branch per feature, gates on Vast), then W-G2 on the refined builds against the current master.
- The owner decides any default change from W-G2 results.

## Status
- 2026-11-30: opened; A (3 audits) and B (method + Opus rater path) started by Claude with Opus agents.

## C-scene (Claude 2026-11-30, branch `v3.0-74-scene`)

Audit counts (owner playtest, 451 messages; counts only): location changed 61 times for about 17 real moves, about 70% flapping
between near-synonym enum values (80 values, none fitting several places); 65 confirmed breaks, 44 from stall re-check reads
(`reconcile:<checkpoint>` windows up to 120+ messages) reporting stale positions; tracker 343 judge calls, 132 questions and
~24k characters a request against a 2.5 s budget, ~60% timed out, tracker block in 51 of 623 reply prompts; summaries rarely
reached a reply; the active checkpoint's direction stayed "now" for ~200 messages while the party was elsewhere.

Refinements (decided by Claude from the audit, 2026-11-30; quality refinement, nothing switched off):
1. Current-place line: `runtime/scenePlace.ts` `scenePlaceLine` derives "Where the scene is now: X; the party has just left Y."
   in code from the confirmed place track (`extras.extraction.places`) and the blackboard; it rides the existing scene block
   (`INJECTION_REGISTRY.sceneTracker`, depth 1, per-turn and late, so the prefix stays cacheable) and is injected with every judge
   use off. When the line names the place the judged tracker drops its own location. Tracker made cheaper: location options only
   places near the active checkpoint (`nearPlaces`: its `state_snapshot.location`, `location` values in the gates leaving it and
   the reachable checkpoints, current and previous place), presence only for members enabled in the group, transcript cut to the
   newest 4000 characters (`SCENE_WINDOW_CHARS`).
2. Stale breaks: `sceneBreakRefusal` keeps a read's break only when `at` is after the last summary end and within the newest 6
   messages (`SCENE_BREAK_RECENT`); refused breaks are dropped from the audit and logged as rejected lines. Memorize backlog reads
   walk history and keep only the summary-order rule. The summary range ends at `at - 1` (`summaryRange`); `closeSceneAt` passes
   `to + 1`.
3. Steady location: `steadyPlace` applies a `location` change only on two agreeing reads (LLM, typed or stall) or a confirmed
   break in the same read; a single read is held (`PLACE_HELD`) as pending. The read may write `other: <short name>` when no enum
   value fits (`UNLISTED_PLACE_RULE`, `parse.ts` `unlistedPlace`): it names the place in the line and track, never writes the
   blackboard, so no gate fires on it. No schema change, no migration. Rollback drops rows and pending at or after the message
   (`rollbackPlaces` in `rollback.ts` quarantine); no compiled code key, so no rollback detector.
4. Away from the checkpoint's place: `checkpointAwayLine` adds a background line under the guidance preamble when the confirmed
   place differs from the active checkpoint's `state_snapshot.location`.
5. Time notes: `historyNotes` omits the place while the confirmed place at that message is unlisted (`unlistedAt`); with steady
   location the blackboard place in a note is the confirmed one.

Tests: `runtime/scenePlace.test.ts`, `runtime/coordinators/scenePlaceAudit.review.test.ts`, `extraction/unlistedPlace.test.ts`,
new cases in `runtime/sceneCoordinator.test.ts`; fixtures updated where they relied on breaks without `at` or a summary through
the break message. Guide: `scene-read` topic.

Not covered: the supersession bridge read (`memoryCoordinator` `supersede:bridge`, deltas only) still enqueues a location without
the steady rule (memory coordinator at its 560-line budget). Owed: W-G2 scene rubric (continuity across a location change) on this
branch against master.

### C-scene gate record (2026-11-30)
- Remote run `20261130T190438-4ml1sf` on ac3fbae22: `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-74-scene --remote-only -- --skip=test:debug,test:plugin`
  -> `gates: all green in 411.6s` (jest 12722 passed / 30 skipped; Storybook 1220 passed). test:debug and test:plugin skipped (owner rule: no gates on the PC).
- First run `20261130T185225-locqj2` (c90f7b669) red: extraction coordinator 1 line over its 560 budget, two fixtures with malformed deltas;
  one Storybook play (`StudioModal` GuideOpensAboveTheStudioFromEveryTab) timed out and passed on the rerun without a change to it.
- Not run: live real-LLM gate (no lane or GPU use in this task); W-G2 scene rating owed.
