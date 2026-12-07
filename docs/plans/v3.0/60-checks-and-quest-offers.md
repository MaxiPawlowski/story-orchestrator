# v3.0 60 — Checks, quest offers, relationship holds, public-state lore

Status 2026-11-15: PLANNED, docs only, not scheduled. Source: `56-harvest-2026-11-15.md` §C1-C4, C6, C8. Reports:

- `st-gamemaster.md` P1-P3, P5 (AGPL: ideas only);
- `bb-enhance-gen.md` P1;
- `js-slash-runner.md` (C8 host fact).

C5 goes to 53 and C7 to 49 (notes appended there; owner to confirm).

## Why

- 56 A1 removed the false cost promise from weak successes. The authored cost it should name still does not exist.
- A missed check is final, and players ask to try harder.
- An offered quest needs the player to type acceptance.

Each row is small and deterministic, with no model call.

## Rows

### C1 Authored weak-success cost and twist effect (4/S)

- Schema: `check.outcome.costs?: string[]` (one picked by the seeded draw) and `check.outcome.twist?: string` (narration cue).
  - 65 I10: `check.twist` already exists as `{quality}` (`engine/gameSchema.ts:157`); name the cue `twist_cue`.
  - 65 I9: the pick must be replay-stable: draw it from the occurrence's seed like `checkUnits`
    (`runtime/storyCheckDraws.ts:34-35`) or record it on the ring row, with a replay test.
- `runtime/storyCheckDraws.ts` names the cost in the weak line: "only just succeeds; cost: <cost>". With no authored cost, the
  56 A1 line stays.
- Validate:
  - no empty cost;
  - a cost naming an unknown entity warns (`disclosure-names-unknown-entity` rule).
- The outcome header's "do not add costs the list does not name" now has a list.
- Play-prompt change: blind rating with the next batch.
- Guide topic, twin, wizard knowledge and Studio field on the check editor.

### C2 Push a missed public check once (3/M)

- After a public miss, a chat-end chip `[data-so=chat-end-chips]` "Push it (costs …)" fills the input with a fixed line. It never
  sends.
- If the player sends it within the next turn, one more seeded draw runs, keyed `push:<check>:<boundary>`. The check result is
  replaced only at the next boundary.
- On a push miss: the authored `push_cost` (or the weak cost) applies.
- Once per check occurrence. Never for secret checks.
- No model call; nothing blocks the reply.
- Rollback ≡ replay: the push is a recorded event on the check's ring with a `ROLLBACK_DETECTORS` entry for any code key it writes.
- Switch `checks.push` (on).

### C3 Advantage: keep the highest die (2/S)

- `check.advantage?: number` extra dice, keep highest; disadvantage is a negative value.
- Pure `resolveRoll` change. Passive observation rolls call it too (`engine/observations.ts:29`): keep them as they are
  unless their schema is extended (65 W3).
- Define before building (65 A8): dice are summed today (`engine/storyChecks.ts:43-44`), so say whether advantage keeps one
  die or the original count, what a negative value does, the bound with `CHECK_DICE_MAX`, and the seeded keys of the extra
  dice (`checkUnits` draws only `checkDice(check)`).
- Twist rule stays "all dice equal" over the kept dice only.
- Tests in `storyChecks.test.ts`.

### C4 Accept chip for an offered quest (2/S)

- When a quest is `offered`, the chat-end chips add "Accept: <quest title>". It fills the input from a fixed template
  ("I'll take it: …") and never sends.
- Acceptance is still read from the reply as today; the chip only saves typing.
- Player-visible quests only.

### C6 Separate up and down hold for relationship labels (2/S)

- `labels.ts` `hold` becomes `{up?, down?}` (a number keeps meaning both).
- A label can be reached quickly and lost slowly, or the reverse.
- Pure; the `relationship-labels` detector unchanged.

### C8 Lore keyed on public story state (3/S)

- ST scan-only extension prompts (position NONE with `scan: true`, ST `world-info.js:4718-4726`, `script.js:485`) let WI keys
  match text that is never sent.
- Per generation, write one scan-only prompt listing public state words: checkpoint name, scene location, time of day, visible
  quest names.
- Authored entries can then key on "@night" or a quest name.
- Never hidden values, unknown codex entries or held secrets. Built from `playerProjection.ts` only.
- Key `story_scan_state` in `INJECTION_REGISTRY`.
- Switch `worldInfo.publicStateScan` (on).
- Verify in ST source before building (host fact recorded in the v2 overview table).

## Tests and live gate

- Unit tests for each row.
- C2 and C4: Storybook stories for the chips.
- C2: rollback property row.
- C8: payload golden (the scan-only prompt never appears in the sent prompt).
- Live: one no-model scenario per chip row (chip fills, never sends).
- C1: a real-LLM check turn, plus the blind rating (GPU window).

## Order, size

- C1 → C3 → C6 → C4 → C8 → C2.
- All S except C2 (M).

## Adolion adoption

- Decide per row after build (C1 costs and C4 chips fit the campaign's checks and quests).
- Changes go to the campaign repo, never here.

## Unresolved questions

- C2: should a push miss cost more than the weak cost by default, or only what the author writes?

## Review 2026-11-27 (65)

- C4 rides the built offer chips (`runtime/inChat.ts:126`) as one more source (O9).
- C2 must say how a push is recognised without a model read: which occurrence, edits, expiry, a second send (G5); and
  whether its outcome line is rated (G4).
- C2: the first result's writes land before quest closes and transition selection (`engine/engine.ts:272-277`,
  `engine/storyChecks.ts:54-57`). Say when a push is still allowed, and whether it is a new attempt or undoes what the
  miss already caused (A7).
- C8, 64 F1 and 64 F3 are three contracts: keyword activation (C8), eligibility (`runtime/scanGatePlan.ts`), forced
  inclusion (`runtime/lorePins.ts:70`). They share gate evaluation, not code (O1). For C8: `setStoryExtensionPrompt` writes
  position IN_CHAT only (`stHost/extensionPrompts.ts:26,51`), so it needs a position NONE path (S12), and a
  prefix-stability row (G6).
- C6 delays the shown label only (`engine/life/labels.ts:77-90`); it does not gate the relationship value (O4).

## Decisions 2026-11-27 (decided by Claude for the owner; 65 §3)

- C8 is not built: no third lore mechanism. 64 F1 (eligibility) and F3 (pins) cover it.
- C2: the default push cost is one authored consequence. A push never costs a stat by default.

## Gate record

### C6, 2026-11-27 (branch `v3.0-60c6-64f`, code commit 15ba69422, gates on 0bd7f4745)

- `PublicLabel.hold` is `n | {up?, down?}`: `up` counts when the shown row moves to a later row, `down` back to an earlier one; the entered
  row decides, then the left row, default 1; a number means both. Delays the shown label only, the feeling moves at once (65 O4).
  `validate/labelHold.ts` (out of `validate/life.ts`, file budget): 1-5 per direction, unknown key refused, empty object refused.
  Author rows render it as text (`holdText`). Agent tool schema, compact guide and story guide updated.
- Jest `labels.test.ts`: two new rows (reach fast / lose slow and the reverse; `{down}` only; number equals `{up,down}`; malformed holds), red
  before the change. The `relationship-labels` detector is unchanged.
- No live gate: pure engine row.
- `node C:/dev/backups/story-orchestrator/heavy.mjs p60c6 -- npm run gates -- --jobs=1` on `0bd7f4745` (no `--resume`, Storybook included): all green in 757.4 s.
  test 11887 passed (3 skipped); test-storybook:ci 1194 passed; test:debug, test:replay, build, typecheck, typecheck:test, lint, debug:typecheck,
  test:plugin, test:release ok.
- Earlier full runs on this branch were red and fixed, not resumed: storybook timeouts under machine load (different stories each run), the
  TryLinePanel story line (fixed in e3b22ca80), `errorCopy.guard` on the hold copy (eb49de4d8), a 208-char story line (0bd7f4745).
- `npm run gates:quick`: green in 380.1 s on the first commit's tree (an earlier run caught the session baseline, show-me and code-health rows).

### C4, 2026-11-28 (branch `v3.0-60c4-latch`, code 432d536dc, gates on 0ea527cef)

- Chat-end chips add "Accept: <title>" per quest whose status is `offered` (`runtime/inChat.ts` `questAccepts`, at most 2), screened like the
  offers (resting filter, unknown entities, unseen names minus the titles the Journal already shows); fills "I'll take it: <title>." and never
  sends; acceptance is still read from the reply. Rides the built offer chips (65 O9). Switch `display.inChat.questAccept` (on), feature
  `in-chat-quest-accept`, settings copy/index, Display row `#so-in-chat-quest-accept`, player guide, `docs:settings`, plan 24 matrix row.
- Jest `inChat.test.ts` C4 row (offered only; not hidden, taken, unknown-naming, resting-filtered or switched off), red first. Storybook
  `Inline/InChat/ChatEndChips` `AcceptOfferedQuest` (fill called with the template, ok outcome).
- `node C:/dev/backups/story-orchestrator/heavy.mjs p60c4 -- npm run gates -- --jobs=1` on `0ea527cef` (no `--resume`, Storybook included):
  all green in 786.4 s. test 12015 passed (3 skipped); test-storybook:ci 1195 passed; test:replay, build, test:debug, typecheck,
  typecheck:test, lint, debug:typecheck, test:plugin, test:release ok. Earlier full runs on this branch were red and fixed, not resumed: the
  arrival findings golden lacked the new scenario story (fff55f44c), the plan 24 matrix lacked the feature row (0ea527cef).
- `npm run gates:quick` green in 164.3 s on 432d536dc (an earlier run caught show-me, the seeded diagnostics story and the pinned build row).
- Live, no-model lane 44 (re-run `no-model 44` first: remote authoring was still on; images off; frozen bundle eff55450 from this branch,
  page reloaded with the cache off): `st-lanes.mts run 44 --bundle C:/dev/so-60c4-latch -- scripts/debug/so-scenario.mts run
  test/scenarios/v30-60-c4-quest-accept.json --sandbox --group 'Group: Arin, DM Narrator'` x2: 20/20 both, cleanup leaked none
  (`<so-lanes>/44/debug/runs/2026-11-28T00-47-03-455Z-so-scenario-run`, `...T00-48-39-559Z-so-scenario-run`). No chip before the offer;
  chip "Accept: Find the lost key" filled the template, chat rows unchanged; switch off hides it, on brings it back; gone once taken.
  Red control on the staged master bundle 5b6f8cc0 (frozen, cache-off reload): step 11 FAIL, chips row without an Accept chip
  (`...T00-52-40-072Z-so-scenario-run`). A first control attempt without the cache-off reload ran this branch's lazy chunks from the browser
  cache and passed; discarded. Refused GPU broker `lease` 409s appear in the page log on every run (no model, no GPU work).
  Lane 44 left stopped, bundle route off, still no-model.
- Adolion: not adopted here; the chip needs no story change (any offered quest gets it).

### C1, C3, C2, 2026-11-28 (branch `v3.0-60-dice`, code 898b2de27 + scenario 9fdce65c7, gates on 9fdce65c7)

Built in one code commit (the three rows share `storyCheckDraws.ts`, the schema and the guide section).

- C1: `check.outcome.costs` (1-4 lines, 120 chars; empty, blank, overlong or too many refused) and `outcome.twist_cue` (needs 2+ dice).
  A weak success's cost is `pickCost` over a seeded draw keyed chat, story, visit, `cost:<id>` (65 I9), stored on the ring row
  (`CheckRecord.cost`) and named in the block: "only just succeeds; cost: <cost>"; a twist with a cue: ", with a twist: <cue>". No costs: the 56
  A1 line stays. Studio warning `check-cost-names-unknown` (cost or cue naming a beat, quest or codex name the player may not have met;
  warning only). The cue is `twist_cue` (65 I10).
- C3 semantics (65 A8): `check.advantage` is a whole number -4..4, not 0. The check rolls `dice + |advantage|` dice and keeps the `dice`
  highest (negative: lowest), so the original count is kept and the total is the kept dice plus modifiers. Extra dice draw after the check's
  own (`check:<id>:<dice>` onward), so adding advantage keeps the dice the check had. Twist = all kept dice equal. `resolveRoll` takes
  `advantage = 0`; observations call it unchanged (65 W3). The record lists dropped faces (`dropped`), shown in the author roll detail.
- C2 design (65 G5, A7):
  - recognised in code, no model read: a player line in the window between the previous boundary and this one (`DerivedQualityView.windowFrom`,
    new) that starts with the chip's line "I push my luck: one more try (<label>)." (case, spaces and a trailing stop folded; more words may
    follow);
  - only while the check stands missed in the same visit (public, its quality false after at least one boundary of the visit, attempted;
    a `when` check rolled this visit) and not pushed this visit; a second line, a hidden check, other words or the switch off never push;
  - the push is derived at the boundary that line's reply commits: `check_<id>_pushed` = that boundary (compiled int code key per public
    check, read-only for `when`/`hint_when`/offer `needs`), new dice `push:<id>:<die>` keyed by that boundary, the same count with advantage,
    modifiers that hold then; the result replaces the miss for the rest of the visit (a `when` check holds it);
  - a new attempt, not an undo: whatever the miss already caused (quest closes, latches, a route) stays; once the visit ends nothing can be pushed;
  - edits: a swipe/edit of the push reply rolls back (detector `check-pushes`) and the replay pushes the same dice; an edited player line that
    no longer starts with the push line does not push;
  - expiry: the chip shows until the player's next message (`pushChips`, chips row); typing the line later in the same visit still pushes once;
  - push miss cost: `check.push_cost` (public only, 120) else the weak-success cost pick; neither = no cost (65 §3 decision: never a stat);
  - outcome lines "pushes and succeeds / only just succeeds / succeeds cleanly / still fails" — rating owed (65 G4).
  - switch `featureSwitches.checkPush` (feature `check-push`, on, story/chat scope; plan named it `checks.push`, built as a feature switch like
    `storyRecord`). The chip is `[data-so=chat-end-push]` in the chat-end chips.
- Docs: guide topic `check-dice` (new section, compact twin `guideTopicsChecks.ts`, Studio game tab), tool doc, ChecksEditor hint, player
  guide (Push chips), setup path level 5 row, `docs:guide`, `docs:settings`, plan 24 row `check-push`.
- Declared golden changes: `storyCheckWhen` golden story hash is now checked without the new reserved key `check_climb_pushed` (same hash as
  before otherwise; the run hash is unchanged); `arrival-findings.json` lists the new scenario story.
- Jest: `checkCosts.test.ts` (5), `checkPush.test.ts` (9, incl. the rollback ≡ replay row over 16 seeds and the chip row), 3 C3 rows in
  `storyChecks.test.ts`, rollback guard (`check_ford_pushed` compiled and covered), diagnostics every-code fixture. Storybook
  `Inline/InChat/ChatEndChips` `PushMissedCheck`, `PushWithoutCost`.
- `npm run gates:quick`: green in 246.0 s (two earlier runs red and fixed: max-len, code-health file budgets, compact topic over 800 chars,
  setup-path level 5 row, storyCheckWhen golden).
- `node C:/dev/backups/story-orchestrator/heavy.mjs so-60-dice -- npm run gates -- --jobs=1` on 9fdce65c7: RED only at test-storybook:ci after
  789.3 s, 3 failed of 1190: 15 s timeouts in `HelpPanel` AskPhone, `NextTurnPanel` ChatCompletionBuckets, `HtmlWidgetFrame`, plus a 30 s
  `page.goto` timeout loading `CharacterLifePanel` (machine load; heavy lock shared with so-49 and master-50). Then `--resume` (Storybook flakes
  only): all green in 568.0 s, test-storybook:ci 1198 passed, test 12216 passed (4 skipped), build, test:debug, typecheck, typecheck:test, lint,
  debug:typecheck, test:plugin, test:release ok; test:replay reused from the first run (32/32 killed). Main bundle 1,263,013 B.
- Live, no-model lane 76 (seeded fresh, `no-model 76`, image and sprites switched off in the lane copy before start, frozen bundle a672b744 from
  this branch, page reloaded cache-off): `st-lanes.mts run 76 --bundle C:/dev/so-60-dice -- scripts/debug/so-scenario.mts run
  test/scenarios/v30-60-c2-push.json --sandbox --group 'Group: Arin, DM Narrator'` x2: 17/17 both, cleanup leaked none
  (`<so-lanes>/76/debug/runs/2026-11-28T09-26-31-522Z-so-scenario-run`, `...T09-28-21-070Z-so-scenario-run`). No chip before a miss; after the
  miss "Push: Climb (costs the guards hear you)" filled the line, chat rows unchanged; switch off hides it, on brings it back; sending the line
  set `check_climb_pushed` = that boundary, the block named "pushes and still fails; cost: the guards hear you.", chip gone; a second line
  changed nothing. Red control on the staged master bundle 26be9943: import refused (`push_cost` unknown key)
  (`...T09-30-41-520Z-so-scenario-run`). An earlier scenario draft failed because `/cp set` rolls at its own boundary (fixed in 9fdce65c7).
  Lane 76 left stopped, still no-model.
- Owed: C1 real-LLM check turn + blind rating of the cost/twist lines (GPU window); C2 outcome-line rating (65 G4); no live row for C1/C3 (no UI
  beyond the block/roll detail, covered in jest).
- Adolion: not adopted here (campaign repo; costs and push costs need authored lines).

### Studio fields 2026-11-28

- Studio check editor fields (advantage, cost lines, twist cue, push cost) under each check on Game → Checks; Go to for `check-cost-names-unknown`.
  Branch `v3.0-studio-fields`; record in `29-ui-rework.md` §Studio fields for 49/50/60.
### C1/C2 Sol rating: ready, waits for inputs (2026-11-28, branch `v3.0-sol-ratings`)

- No floor is declared (65 G4), so the result will be informational until one is. Labels per turn: outcome shown, cost shown,
  contradicts the engine note. `node scripts/debug/so-sol-owed.mts pack 60-c1 --record <run1.json> --record <run2.json> --out <test/sessions/...>`, `rate`, `unseal`;
  inputs = the kept `turns` of `live-v30-60-c1-check-turn` (not run).

### C1/C2 real-model check turn x2, 2026-11-28 (final batch on Vast 62882574)

- `test/scenarios/live-v30-60-c1-check-turn.json` x2 on lane 92 (Artemis 31B v1.1, plain llama-server on GPU 1, frozen bundle
  `68a3da82` = master src, `st-lanes batch --repeat 2 --strict --model judged,any`; setup in `gpu-queue-2026-10-30.md` §Final
  batch run record 2026-11-28): run 1 GREEN (541 s, evidence complete); run 2 FAIL at step 23 "outcome block" (`pushed` 8,
  `open` false, block empty) after a `POST /api/chats/group/save` 500 earlier in the run (PC CPU saturated by another build at the
  time; evidence INCOMPLETE on pod sampling). Not diagnosed further: a product miss and an environment fault are not separable from
  this record.
- Sol rating (informational, no floor): pack built (4 turns, 1 batch,
  `C:\dev\backups\story-orchestrator\final-batch-1128\sol\60-c1`); rate refused `provider.quota` twice (2 calls counted): owed.

### C1/C2 real-model check turn + Sol rating, 2026-12-07 (Vast 64420351 GPU0, lane 38)

Claude. Artemis 31B v1.1 on the box's GPU0 llama-server through the PC tunnel 127.0.0.1:18088 (2 slots x 32768), lane 38 seeded from
`adolion-fresh` today, staged master bundle b58a922e (not rebuilt), images and sprites off, no ComfyUI, PONG through `Artemis RunPod RP` 2.1 s.
The tunnel supervisor and pod capture (`so-pod.mts up`) were not run (box and tunnel are another agent's), so every row is INCOMPLETE on
pod evidence only; the verdicts below are the scenario's own exit codes.
- Batch 1: `node scripts/debug/st-lanes.mts batch --lanes 38 --repeat 2 --strict --group "Group: Arin, DM Narrator" test/scenarios/live-v30-60-c1-check-turn.json`
  (`C:\dev\so-lanes\batch-2026-12-07T18-54-18-627Z.json`): run 1 scenario PASS (209 s, 26/26); run 2 FAIL at step 23 "outcome block"
  (`pushed` 8, block empty), the same step as the 2026-11-28 run 2. Cause seen in the kept turns: on this lane the group holds 4 members
  (2 more than the scenario's `requires.members`, which only enables), so talk control drafted 2-3 members per player line; the push
  line's second reply committed the next boundary and the push outcome block had already lapsed when the step read it. Scenario
  fragility (group composition not pinned), not a product defect: the push itself landed (`check_gate_pushed` set).
- The two extra members disabled in the lane's group (restored at the end), batch 2 same command
  (`C:\dev\so-lanes\batch-2026-12-07T19-02-49-254Z.json`): run 1 FAIL at step 24 (push-outcome turn): the DM Narrator reply was a thought
  only twice (5,941 / 5,651 reasoning chars), the empty-reply repair swiped once and left it empty, as designed; run 2 PASS (214 s, 26/26).
  Model behaviour, not product.
- Live gate: NOT green (2 of 4 runs pass, no consecutive pair). The C1 cost and C2 push lines reached the blocks in every run that got
  there (asserted steps 17/20/23).
- Sol rating (informational, no floor, 65 G4): `node scripts/debug/so-sol-owed.mts pack 60-c1 --record <batch 1 run 1 record.json>
  --record <batch 2 run 2 record.json> --out C:/dev/so-lanes/38/debug/l38/60-c1-sol`, then `rate`, `unseal` (`openai/gpt-6.2-sol`, 2 calls,
  8 items, 0 missing):
  - climb (weak success with cost): outcome shown 1/2, cost shown 2/2, contradicts 0/2;
  - gate-miss (miss): outcome 2/2, cost 2/2, contradicts 0/2;
  - push-line: outcome 0/2, cost 2/2, contradicts 2/2;
  - push-outcome: outcome 1/2, cost 1/2, contradicts 0/2.
  - Note on push-line: the pack pairs that reply with the block read after it (the push is derived at the boundary its own reply commits,
    so that reply was written before the push outcome existed); "contradicts" there is a pack artifact, not a reply fault. A rated push-line
    row needs the block of the prompt the reply saw.
- Verdict: informational only. Still owed: a consecutive x2 green on a lane whose test group holds only the scenario's members, and a
  floor for C2 if the owner wants one.

### C1/C2 consecutive pair, 2026-12-07 later (Vast 64420351 GPU0, lane 38)

Claude, coordinator's follow-up. Group pinned to the scenario's members: the 2 extra members of "Group: Arin, DM Narrator" disabled in the
lane before the batch (`disabled_members`, read back from `/api/groups/all`) and re-enabled after. Staged master bundle frozen for the batch.
- `node scripts/debug/st-lanes.mts batch --lanes 38 --repeat 2 --strict --bundle C:/dev/story-orchestrator --group "Group: Arin, DM Narrator"
  test/scenarios/live-v30-60-c1-check-turn.json` (bundle 9b8fdd78, `C:\dev\so-lanes\batch-2026-12-07T20-28-33-345Z.json`): run 1 PASS
  (214 s, 26/26), run 2 PASS (189 s, 26/26). Rows INCOMPLETE only on pod capture (`so-pod.mts up` not run: the tunnel is not ours).
- **Live gate: GREEN x2 consecutive** on the scenario's own members (pod evidence gap declared). The earlier failures were the group
  composition and one thought-only reply, as recorded above.
- C2 floor: none declared (65 G4); the Sol rating stays informational.
