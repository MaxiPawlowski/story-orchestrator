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
