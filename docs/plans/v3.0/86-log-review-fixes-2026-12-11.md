# 86. Fixes from the 2026-12-11 log review

Owner 2026-12-11: "Review the logs so far to see if you spot any more issues, include them on another plan and also fix them."
Two read-only reviews (Claude agents, 2026-12-11) over the recorded sessions/playtests and the lane/batch evidence
2026-11-27..12-08. Full write-ups (private, counts only): so-sessions `reviews/log-review-2026-12-11-sessions.md` and
`reviews/log-review-2026-12-11-lanes.md`. Same rules as plan 85: no model runs, verify with tests / no-model lanes /
recorded data, owed GPU rows listed.

## Notice for the owner

- The TypeSafe judge answered 402 Payment Required from 2026-12-08 00:17Z on every lane (about 1,300 calls in a row). The
  owner's TypeSafe balance likely ran out. Until it is topped up every judge use runs on its fallback. Plan 84's corpus
  counts (batch B rows, 2026-12-08) were taken with the judge failing for ~80 % of the run.

## Rows

### E. Judge and read budgets
- E1 judge HTTP status dropped: `judge/gate.ts` maps only 504/409/401/413, `client.ts:127` turns the rest into "error"; the
  plugin logs only retry statuses. Keep the status on the call record, log every non-OK upstream status, treat 402 (and 401)
  as final with a cool-down, add a breaker after N consecutive errors (judge unavailable for a cool-down, one check row).
- E2 reconcile (stall re-check) window grows without limit: always from the checkpoint start every 3 boundaries
  (`extraction/reconcile.ts:77`); one session 44,887 -> 91,475 chars over 15 reads; owner playtest stall judge refused
  too-large 52 times. Cap the window (budget like `extraction/scopeBudget.ts`). The journal says "resolved" while the same
  keys are queued again (`runtime/journal.ts:180`).
- E3 typed judge read has no budget (`runtime/typedRead.ts`, `judge/extraction.ts:122`): 16 refused too-large (37-75k chars).
- E4 a typed read for an empty window is sent and refused (3x at boundary 0): build nothing.

### F. Turn cost and reads
- F1 inner beats start for every drafted member and the talk interceptor waits on them up to 25 s even after speaker direction
  aborted that member (`runtime/wiring/talk.ts:168`, `wiring/generation.ts:148-152`). One session: 168 of 246 beat
  preparations for members who never replied, 27 full waits (~11 min). Do not wait for an aborted member; start the beat only
  for the member about to speak, keeping thinking + inner voice on for speakers.
- F2 one caller-side timeout (director 20 s, inner) trips the memory model's outage and holds every read
  (`runtime/modelCallCore.ts:73-75`, `extraction/failover.ts:24-31`): 18 of 20 outages followed a director timeout. Count only
  failures of the read's own route; a caller deadline is not a server outage.
- F3 two reads ending on the same message both apply in one boundary even when they contradict
  (`engine/applyQueue.ts:28-32, 99-110`); no-op writes journaled as applied (34 of 75).
- F4 agenda wait counters tick every boundary for every agenda in the story (20 of 23 changed keys a turn,
  `engine/life/derive.ts:21-29`): confirm design; if not needed, tick only active agendas.
- F5 the warden judges the story's scripted opening (message 0) and flags it (`stagecraftCoordinator.ts:71-76`).

### G. Saves
- G1 per-chat blob 2-8 MB written whole every save: boundary log stores full before+after (before == previous after, 138/138),
  `extras.living.authored` is a near-copy of `pinnedStory` (1.28 MB), kept extraction audits store full prompts. ST skips
  overlapping saves ("Timeout waiting for chat to save", 809 in 93 boundaries at 7.1 MB). Shrink: delta boundary log,
  reference instead of copy, audits keep a hash + size. Rollback and replay must stay exact (`rollbackReplay.property`).
- G2 a stale CSRF token went unnoticed ~12 h (290 saves answered 403): surface a reload-the-page check row.
- G3 saves ST drops behind a slow save recorded as lost (`stHost/persistence.ts:245`): confirm on the current build first.
- G4 persistence warning prints an empty/null chat id (`persistence.ts:116`).

### H. Living director, backdrop, cast
- H1 living director drafts are checked against the authored story without generated `gen_*` checkpoints: every draft from a
  generated frontier refused "unknown checkpoint" (`generation/living/plan.ts:213`, `livingCoordinator.ts:199/387`); 24 in the
  owner playtest, plus 38 redrafts of one refused gate. Check against the played (folded) graph; stop redrafting a refusal.
- H2 backdrop retries a missing background forever (`backdrop/stage/controller.ts:256`): miss cache like the depth-map one.
- H3 prepared-cast check repeats and re-warns on every stage reload (`castLoad.ts:81`); why the stage loads with sprites off.

### I. Harness
- I1 23 of 37 scenarios that change install-wide settings in eval steps have no `cleanup.steps`; a failed run leaves them set.
  Restore from a captured snapshot in the runner (or require cleanup steps by schema).
- I2 `so-journey` never calls the no-model guard (`scenarioRequires.mts:141`): a no-model journey made 25 remote calls and passed.
- I3 `st-lanes` failure regex misses `11/12 eval FAIL` lines: RED rows report `failures: []`.
- I4 a failed reload before a row is ignored (`st-lanes.mts:560`); record it and mark the row with the real reason.
- I5 journey skip reasons wrong for dependency skips; `--model` subset labelled as `--only` (`so-journey.mts:608, 684`).
- I6 loop guard flags the valid contraction "this'd" (`modelDefects.mts:12`).
- I7 `live-curator-write` needs curator review mode and does not set it: set it (and restore) or declare it in `requires`.
- I8 player-clean check flags the player's own typed words shown in the Journal (`so-ui.mts:954`).

## Process

As plan 85: worktrees `C:\dev\so-86-<group>`, gates:quick per change, one full `npm run gates` per group under
`C:\dev\so-gates.lock`, merge, push, stage, install. Plan 85 group C owns harness rows C1-C6; F2 (outage reaction) belongs
here, plan 85 C6 stays on timeouts and their reporting.

## Gate record

(per group, appended at merge)

### Group F (turn cost and reads), 2026-12-11, Claude

Branch `v3.0-86-f`, worktree `C:\dev\so-86-f`. No model runs; unit tests only.

- F1 root cause: `GROUP_MEMBER_DRAFTED` started `DraftedBeat.drafted(id, prepare)` for every drafted member, before the talk
  interceptor decided who speaks, and the interceptor awaited it even for a member it had stopped. Fix: the draft only applies
  what is ready and remembers the member; `DraftedBeat.decided(speaks)` (called in `wiring/talk.ts` right after
  `talk.intercept`) starts the beat and the wait only for a member let through; a stopped member gets no beat call and no
  wait. Speakers keep their beat (thinking and inner voice unchanged); the boundary prefetch for likely speakers is unchanged.
  Cost: the first speaker's draft-time beat no longer overlaps the speaker decision (seconds; the prefetch usually covers it).
  Tests `runtime/draftedBeat.test.ts`. Census rows: `errorCopy.json` site renamed to `DraftedBeat.decided`; the
  `talk.ts#startTalk>gatedInterceptor` ownership row removed (no write-after-await site left).
- F2 root cause: `noteFailover` (`runtime/modelCallCore.ts`) struck the failover breaker for any timeout of any pass, and a
  timeout trips at once; the director's 20 s deadline (caller abort with a TimeoutError reason) and inner-beat timeouts on a
  busy GPU tripped "memory model not answering (outage)". Fix: a call whose caller signal aborted strikes nothing and is not
  retried on the fallback; a `director` or `inner` timeout strikes nothing; transport failures of any pass and read timeouts
  still strike. Tests `runtime/modelFailover.test.ts` (3 new).
- F3 root cause: `ApplyQueue.drainAtBoundary` dropped an older write only when a newer read covered it or an earlier read
  ended later, so two reads ending on the same message both applied in queue order; one read could carry a key twice; the
  journal printed every applied delta as applied. Fix: among reads ending on one message the wider read wins whichever was
  queued first (equal windows: newer wins, as before); a non-mechanical read's earlier write of a key it writes again is
  discarded; journal boundary rows split `unchanged` (ok, previous == value) and `refused` (outcome not ok) out of `applied`
  (summary and `detail.applied[].unchanged|refused`). Engine semantics of applied writes unchanged (versions still bump on a
  no-op write); boundary order untouched; drain is deterministic (replay test). Tests `engine/engine.test.ts` (4 new),
  `runtime/journalContract.review.test.ts` (1 new); `boundaryOrder`, `rollbackReplay.property` green in the full run.
- F4 decision (Claude, 2026-12-11): the wait counter is by design only as the pace input (`wait >= every`); no in-engine
  reader uses a value above `every`, and no authored gate reads it (checked the campaign stories and test fixtures). Waste
  fixed: the wait counts up to `every` (0 for `per_chapter`) and then stops changing, so a plan waiting on its `when` no
  longer changes state (or forces a rollback-detector hit) every turn. Code-quality description and guide updated. Test
  `engine/life/life.test.ts` (1 new).
- F5 root cause: `readReply` judged any non-user message, so the warden checked the scripted opening (card greetings,
  message 0). Fix: `runtime/scriptedOpening.ts`: a message without `gen_started` before the player's first line is never
  judged (also left out of the ideas scope); a generated reply before any player line still is. Tests
  `wardenFamilies.review.test.ts` (1 new; fixtures that played a model reply at message 0 now carry gen timestamps).
- Docs: story-guide (inner voice, house rules, character life), `settingsCopy` inner-beat cost line; `docs:guide`,
  `docs:settings` regenerated.
- Gates: `npm run gates:quick` green (9,501 passed). Full `npm run gates` run 1 RED on two census guards (fixed above);
  run 2: see below.
- Owed (GPU): one live session to count inner calls per posted reply (expect about one per speaker plus prefetch) and
  outage lines after director timeouts (expect none).

### Integration merge (groups E-I), 2026-12-12, Claude

- Merged with plan 86 E-I and plan 89 on `v3.0-85-86-int`. Integration fixes `ec5c2393f` (budgets met by moving helpers out:
  extractionCoordinator 562->560, memoryCoordinator 564->560 (`memory/hidingTargets.ts` `settledEpistemic`), livingCoordinator
  578->558, checksSetup 601->590 (`checksSession.ts`), sprites/stage 607->599; expansion cast removed; typedResults read row;
  two errorCopy rows; debug typecheck).
- `npm run gates -- --full` (local CPU, Storybook included, no `--resume`): all green in 420.1 s. Earlier runs on the branch red
  only at the storybook port test (fixed `plan 89: storybook port test follows the gate script`) and once at a judge plugin
  test pipe write error (`UNKNOWN: unknown error, write`; 4/4 isolated + `test:plugin` 526/526 green: flake). One
  castSceneHost failure in the first run never reproduced (9 runs).
