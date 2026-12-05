# 75 B. Story graph and pacing (Claude 2026-12-05, offline, counts only)

Sources (read only): owner chats `2026-11-29@00h56m28s133ms` (long, #0-#493) and `2026-11-30@20h02m55s311ms` (fresh, #0-#465):
`chat_metadata.story_orchestrator` (engine state, last 200 boundary logs, living ops/proposals, expansion entries, place track) and the
journal tail `owner-playtest-2026-11-29/journal.jsonl` (transition, transition-audit, delta, extraction, living rows). Message ids are
chat indexes. Private quotes: `test/sessions/evidence/playtest-review-2026-12-05/B/quotes.md` (gitignored). Known items from plans
71-74 (C-entry cases 1-3 and D2, C-living, C-scene, F, I) are referenced, not re-reported. No ST, lane, GPU or model was used.

## Transitions (16 across both chats)

- Long, 7: #10, #62, #75, #86, #469 matched the scene (#86 is a roll-set breach that the note announces; by design). #475 and #489 did not (B1, B5).
- Fresh, 9: #24, #40, #83 matched. #14, #17, #63, #114 are known (C-entry case 1 / D2, case 2, F + campaign audit I). #434 and #441 did not (B2, B1).
- New mismatches: 4 (long 2, fresh 2). All 4 are on living branch stubs or their bridges.
- Dwell (boundaries / messages): the anchor before the climax held 268 b / 383 msgs (long, known C-living) and 226 b / 320 msgs (fresh,
  after C-living and C-scene were installed). Every other checkpoint held 1-33 boundaries. Living bridge beats held 1-4 boundaries.
- Stall re-checks queued: long 118, fresh 89, nearly all at the long anchor (its authored exit was never read true because play left
  for another place; only living branches got the story out).

## Findings

- B1 pace hand-over fires the anchor while the party is elsewhere. Count 2 (long #475 -> note #476; fresh #441 -> note #442), plus the
  same mechanism matched once (fresh #24). Root cause: `mergeExpansions` gives every beat of a bridge toward a `liv_` stub a lowest
  priority exit to the anchor at `player_turns_in_checkpoint >= 2` (`LIVING_BEAT_TURNS`, plan v2.8 22 L1, meant for premise-only living
  stories). For a branch (play already off the written route) it moves the graph to the anchor regardless of the scene: fresh skipped the
  bridge's second beat and entered the anchor while the party was still in a shaft (confirmed place unlisted "shaft", blackboard place
  a mine, anchor snapshot the village); the anchor's note, its afterSpeak line (#445) and its `effects.time` (night -> dawn) then
  contradicted the scene. In long the place matched but the situation did not (besieged house, note says the fog has pulled back; the
  clock jumped night -> dawn while the player had just said they wait for first light, #481). Severity high (owner-visible, both chats).
  Fix status: partial, branch `v3.0-75b-pace` 11c6f2136. A branch bridge whose target anchor's `state_snapshot.location` is a listed
  `location` value hands over at 2 turns only while `location` equals it, else at 6 turns (`LIVING_BRANCH_LATE_TURNS`, placeholder);
  director way stubs and anchors with no listed place keep the 2-turn hand-over. Covers the fresh case (would have held until the
  party surfaced or turn 6), not the long one (same place). Not a word heuristic: structured fields only, so C-entry D1 stands.
  Tests: `src/generation/branchHandOver.test.ts` (planted: 2 of 2 fail without the change); `--findRelatedTests merge.ts` 635/635.
- B2 supersession bridge read fired a branch early. Count 1 transition (fresh #434), plus 2 bridge place writes for old messages
  (long #317, fresh #152) of 12 bridge reads in total. Root cause: `runSupersessionBridge` reads gate keys from a memory row's text dated
  at its own message (#424); its `true` arrived after a newer transcript read's `false` (#432) and, the key being latching, `holdsAgainst`
  kept `true` in the same drain. The bridge also bypasses the steady-place rule (C-scene "not covered"). Severity high (wrong checkpoint
  entered; starts the B1 chain in fresh). Fix status: built, branch `v3.0-75b-bridge` 36d6e023c. `extraction/bridgeScope.ts` drops the
  active checkpoint's exit gate keys, its generated beats' gate keys and `location` from the bridge's scope; relationship, card and
  other non-exit keys still flow. Coordinator line count unchanged (one import and one line replaced). Tests: `bridgeScope.test.ts`,
  new case in `memoryOwnership.review.test.ts` (planted: fails without the change); old control re-pointed at a non-exit key.
- B3 duplicate narrator post (a scripted line right after its own member's reply). Count 3: fresh #67/#68 (held opener released after
  the narrator had already played the scene's opening beat), fresh #444/#445 and long #482/#483 (afterSpeak scripted narrator line
  right after a narrator reply). Root cause: `afterSpeak` admits a line whatever the last speaker; `releaseOpener` fires a held opener
  even when its member already spoke in the scene. Severity medium. Fix status: built, branch `v3.0-75b-npcdup` 7bb2934f4: afterSpeak
  skips a line whose member spoke last (unless `after_member` names it), the key stays unfired for a later reply; a released opener is
  dropped with a journal line when its member spoke after the hold point. Tests: `src/runtime/npcOwnReply.test.ts` (planted: 2 of 4
  fail without the change); 28 related suites 413/413.
- B4 living branch passes refused every time. Count 70 refused passes of 80 (long 7 of 10, fresh 63 of 70), each a wasted authoring
  call (and a retry). (a) 32 (long 7, fresh 25): prefetch or divergence drafted while play stood on a generated beat (`gen_*`); the
  check folds ops over the authored story, which has no generated ids ("unknown checkpoint"). (b) 38 in a row (fresh #63-#113): load adds
  the dwell leaf `player_turns_in_checkpoint >= n` (`min_turns`) to every exit, the branch way-in included, and `gateImpossible` called
  that code key "can never open"; branching was locked out for 2 checkpoints. Severity medium (cost, and no branch where play diverged).
  Fix status: built. (a) branch `v3.0-75b-branchsrc` 8d1250272: `branchTarget` answers null for generated ids, so no draft and no
  divergence judge call there (`branchSource.test.ts`). (b) branch `v3.0-75b-dwell` b075a1566: a `>=`/`>` leaf on the code turn counter
  is reachable (`dwellBranch.test.ts`, planted: 2 of 3 fail without it). `src/generation/living` + living coordinator 165/165.
- B5 way-in already true in the scene when written. Count 1 (long: branch written at #475 while the party was already in the place its
  rubric names since #467; fired at #489 on an unrelated line). Root cause: "already open on arrival" checks only blackboard values, and
  a new key is unset. Severity low-medium. Not fixed (needs a judged read of the new rubric at apply; C-living critic `stale` is the
  nearest hook). Owed: own row.
- B6 living director summary. Long: 10 passes, 3 branches applied, 2 fired (#469, #489), 1 retired. Fresh: 70 passes, 7 branches
  applied, 2 fired (#14 known, #434), 3 retired (expiry/outrun, #187, #303, #404: worked as C-living designed), 1 live at stop. Speech-act
  rubrics: 0 (C-living refinement held). Refusals: B4.
- B7 time of day vs narration. Count 2 new entry clock jumps (long #476, fresh #442: anchor `effects.time` to dawn applied at a
  premature entry, B1); clock otherwise steady: long held `night` for 187 of the last 200 boundaries (one long night, consistent with the
  narration); fresh `life_time_read` stayed a stale `day` for 184 boundaries while the clock said night (read value older than
  `life_time_moved_at`, ignored by design; author views showing the raw read would mislead). Campaign class (time effect assumes an
  on-time entry): count 2, campaign side, not edited. Fixed indirectly where B1 holds the entry.
- B8 place tracking. Fresh confirmed place track: 9 rows, 1 unlisted place, 1 pending at stop; no flapping after C-scene (long, before
  C-scene: flapping, known). The anchor-place mismatch at #442 was visible in code (confirmed place vs anchor snapshot), which B1 uses.
- B9 agency. Climax resolved by a non-combat approach in fresh (#421-#424, #455-#463): honored by narration and graph (no exit required
  combat). Graph pre-empted a stated player choice: count 1 new (long #476 vs the player's wait for first light at #481, B1) plus the
  known C-entry case 2 (fresh #63). 
- B10 tension / HUD. Long: `tension_current` 0.75 (smoothed asymptote) in 122 of the last 200 boundaries, across fights and calm
  sheltering, so the HUD showed one level for ~100 messages. Fresh: 39 distinct values, followed the scene. Severity low; not fixed
  (no evidence it persists after the read changes in 74; re-check in the next playtest).
- B11 journal duplicates. Transition rows appear twice in the journal tail (long 4 pairs; fresh 5 extra rows whose from/to name an
  authored checkpoint instead of the generated one, same timestamps). Observability only; cause not investigated.

## Branches (all from master dd1e83c36, unmerged, gates owed)

- `v3.0-75b-branchsrc` 8d1250272 (B4a), `v3.0-75b-dwell` b075a1566 (B4b), `v3.0-75b-npcdup` 7bb2934f4 (B3), `v3.0-75b-bridge`
  36d6e023c (B2), `v3.0-75b-pace` 11c6f2136 (B1). Worktrees `C:\dev\so-75b-<name>`.
- Local checks only: `npx jest <files>` as listed above and `npm run typecheck` (green on each branch). Full `npm run gates` owed on
  Vast before any merge (owner rule: no gates on the PC). No prompt changed, so no W-G2 arm; B1 and B3 change what the player sees and
  owe a live check on the next playtest (a branch bridge waits for its place; no back-to-back narrator post at an entry).
- Guide sentences owed with the merge: branching topic (no branch from a generated beat; the 6-turn hand-over on branch bridges).

## Unresolved questions

- `LIVING_BRANCH_LATE_TURNS` 6 is a placeholder; owner or W-G2 to tune.
- Should a pace hand-over also hold while the anchor's `effects.time` would contradict the last time read (long #476)? Not built.
- B5 needs a judged "already true in the scene" read at apply; worth a row?
