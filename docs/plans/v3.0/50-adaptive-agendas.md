# v3.0 50 — Adaptive agendas

Status 2026-11-28: BUILT on branch `v3.0-50-agendas` (unmerged); real-model rows owed (see Gate record). Depends on 48. Pairs with 49 (stakeholders).

## Why

Owner 2026-11-08 asked which other parts "could need improvements like these". Astra ranked agendas first: an agenda
today executes the author's plan one step at a time, whatever the player did.

## What exists

- `Agenda { id, goal, steps[], pace, every }`, with steps `{ text, when?, effect?, public?, repeat? }`
  (`engine/lifeSchema.ts:56-75`).
- Steps advance on a pace timer, per chapter or every N boundaries, optionally waiting on `when`
  (`engine/life/derive.ts:20-35`).
- The member's private block shows done steps as "Meanwhile, off stage, you: …" (`engine/life/lines.ts:46-63`).
- The meanwhile proposer is given the goal and "the author's next step" (`runtime/meanwhilePrompt.ts:23-34`). It
  proposes one text line per member, accepted `auto|review|off` (`runtime/agendaProposals.ts`). Text only, never
  blackboard.
- `Commitment` is member → player only (`lifeSchema.ts:128-140`), validated in `engine/validate/commitments.ts`, latched in
  `engine/life/commitments.ts:67-75`.
- Rollback detectors `life-steps`, `life-pacing` (`engine/rollbackDetectors.ts:51-56`).

## Design

Motivation persists; method changes. Choices stay bounded and authored. The engine picks among authored options in
code; no model call decides state.

- `agenda.priority` (1-5): orders competing agendas of one member. The private block lists at most the top two open
  agendas.
- `agenda.methods[]`: `{ id, steps[], when?, abandon_when?, limit? }`. An agenda with `methods` uses them instead of
  `steps`.
  - The active method is the first, in order, whose `when` holds and whose `abandon_when` does not.
  - Switching is recorded and never returns to an abandoned method.
  - `limit` (e.g. "never harms a child") is author copy that reaches only that member's private block.
- `agenda.ends[]`: `{ id, when, label? }`. Named agenda ends (achieved, given up, changed sides), decided like 48's
  resolutions with `precedence`. An ended agenda stops advancing; gates read the end.
- Asking for help: a method step may carry `asks: <roster id | "player">`. It only adds a private line ("you could ask
  X"). The model may voice it or not.
- NPC-to-NPC commitments: `Commitment.to` accepts a roster id. The private line reaches the holder and, while enabled,
  the promisee. `heard` semantics as today. Kept/broken/due latches unchanged.
- The meanwhile proposer gets the active method's next step, not a fixed sequence, plus the method's `when` so a
  proposal can serve it. Proposals stay text only.

## Schema keys

- Authored:
  - `roster[].agenda[].priority` (normalized to `life.members[].agenda[]`), `methods[]` (`id`, `steps`, `when`, `abandon_when`, `limit`), `ends[]`;
  - `steps[].asks`;
  - `commitments[].to: <roster id>`.
- Compiled code keys:
  - `agenda_<m>_<a>_method`: enum of method ids;
  - `agenda_<m>_<a>_left_<method>`: int, the boundary it was abandoned, latching;
  - `agenda_<m>_<a>_end`: enum, latching;
  - per-method step counters reuse `agendaStepKey` suffixed by the method id.
  - Every key goes into `life-steps` / `life-pacing` or a new `life-methods` detector.

## Invariants and rollback

- Method choice runs in `derive` (where agenda steps advance today). Ends latch in the same place. One order per
  boundary is unchanged. Latency: `derive` runs before quest closes, so a method or end gated on a 48 resolution
  reacts one boundary after the resolution. That is accepted and documented in the guide; moving agendas into the
  latch pass would change SC1.
- Rollback ≡ replay. A method switch is a code write keyed on gates, so replay reproduces it.
- Privacy: `limit`, `methods` and `asks` reach only the member's private block (`privateLifeLines`). A secret method
  restating a held secret is withheld by the resting filter, as life lines are today. The director gets `plans`
  through the existing route only.
- Method step `effect.world_info` joins the gated-entry census (`engine/worldInfoEffects.ts`, today plain agenda steps
  only) and the earned-switch replay.
- NPC-to-NPC commitment text never reaches a kept-out member through a shared tier.

## Switch and floors

- Feature row `adaptive-agendas` (character-life area), on by default. Off never invents or revives an action:
  - an agenda with `methods` pauses: no step advances and the private block shows only its goal;
  - an abandoned method stays abandoned;
  - `ends` already latched stay;
  - a commitment to another member is ignored, never reread as a promise to the player.
- D floors (hard):
  - a fixture where the first method's `abandon_when` fires switches method at that boundary and never back
    (100 %);
  - rollback ≡ replay;
  - private-block isolation (another member's prompt never holds `limit`/`methods`).
- Live (RP, owner-gated rating): blind A/B of member replies with methods on vs off on a fixture where the player blocks
  plan A. "The character pursues the goal by a different means" ≥ 0.6 of rated turns on vs ≤ 0.3 off. "Acted for the
  player" flags ≤ control + 1.

## Tests and live gate

- Pure: `life.test.ts` (methods, ends, asks), `validate/life.ts`, commitments `to`, detector guard, property test.
- Runtime: `privateLifeLines` snapshots, meanwhile prompt golden.
- `npm run gates`. Live: one model journey, plus the rating above in the GPU window.

## Adolion adoption

23 agenda declarations in 8 stories and 8 commitment lists (counts only). Methods are opt-in; existing agendas keep
working. Content decision for another model.

## Order, size, resources

Size M. CPU build; GPU rating about 1 h. After 48; parallel with 49 except `validate/gameLayer.ts` merges.

## Unresolved questions

- Should a member be able to change sides (an agenda end that moves a faction membership), or is that 53?
- Cap on methods per agenda (proposal: 3)?

## Review 2026-11-27 (65)

- The meanwhile proposer's prompt changes, and accepted lines reach private blocks. Add a real-model row with a floor
  (65 G9); a prompt golden alone does not sign it off.
- The promisee's line of an NPC-to-NPC commitment passes that member's resting filter (65 I13).
- A meanwhile proposal names only member and agenda (`runtime/agendaProposals.ts:18-24`) and every accepted one lands
  (`:96-98`). Add method and step identity, re-checked at landing, or a proposal for an abandoned method lands (65 A9).
- Off behaviour and method switching need one projection of active and completed steps: the proposer
  (`runtime/meanwhilePrompt.ts:20-24`) and the public lines (`engine/life/lines.ts:54`) read `agenda.steps` directly
  (65 A10).
- 64's "50 G05 quiet drift" note is the parked v2.9 row G05 (`05-deferred-items.md:145`), not a row of this plan.

## Decisions 2026-11-27 (decided by Claude for the owner; 65 §3)

- At most 3 methods per agenda (validator error above that).
- An agenda end never moves faction membership.

## Build notes 2026-11-28 (as built)

- Projection: `engine/life/agendaPlan.ts` is the one view of an agenda (A10): tracks (plain steps or one per method), the way
  in use, done steps across ways, next step, end, paused. `lines.ts` (meanwhile lines, world info, landed steps, author
  rows), `derive.ts`, `meanwhilePrompt.ts` and `agendaProposals.ts` read it; nothing reads `agenda.steps` directly for a
  method agenda.
- Keys: `agenda_<m>_<a>_method` (enum of method ids plus `none`), `agenda_<m>_<a>_left_<way>` (int, latching),
  `agenda_<m>_<a>_end` (enum, latching), per-way counters `agenda_<m>_<a>_step_<way>` / `_repeats_<way>`. Steps and repeats
  stay in `life-steps`; method, left and end are the new `life-methods` detector.
- Order inside derive: an ended agenda writes nothing; then the first listed end that holds latches (and nothing else that
  turn); then the way in use is given up if its `abandon_when` holds (left = the boundary being committed), the first
  way that fits is chosen, and its step moves at the agenda's pace in the same turn. A way whose `when` lapses is set
  aside, not given up.
- Ends: precedence is the order listed (no separate `precedence` key). Ends also work on plain-step agendas. At most 4.
- Private block: aim, way for now, `limit` and asks lines only for agendas with `methods` or `priority`, top 2 by
  priority (default 3). Existing stories (no methods, no priority) get byte-identical blocks and meanwhile prompts.
- Switch `characters.agendas` / feature `agendas` (row `adaptive-agendas`), on by default. Engine reads it through
  `useAgendaSwitch` (derive and latch views carry `agendas`); runtime through `runtime/agendaSwitch.ts`. Off: method
  agendas write nothing and show only the aim; done-step meanwhile lines stay (history, not a new action); a
  member-to-member commitment never latches and is shown to nobody.
- Meanwhile (A9): proposals record `methodId` and `step`; the parser refuses a line for an ended, paused or no-way plan;
  `landAcceptedProposals` drops (status rejected, reason recorded, journaled) a proposal whose way is no longer the way in
  use, whose plan ended or is paused. Step identity is recorded, not re-checked (a step landing in the same boundary as
  the landing would drop most proposals of plain agendas).
- Commitments `to: <roster id>`: holder line "You told <name> you would ...", promisee line "<holder> told you they would
  ..." in the promisee's own life lines, which pass its `withoutSecretLines` filter (I13). Excluded from People pages,
  director hooks and the player record. Studio's promise editor has a "Promised to" select.

## Gate record

- Date 2026-11-28, branch `v3.0-50-agendas`, code commit `8893185da` (unmerged, not staged or installed).
- `npm run gates:quick` on `8893185da`: green (typecheck, typecheck:test, lint, jest related, replay --cached). Earlier
  quick runs were red and fixed: lint (unused imports), codeHealth S3/S8 (`copilot/agent/tools.ts` over the packed-line
  budget; a dead export), `sessionBaseline` (new setting added to `test/sessions/baseline-settings.json`), the setup
  path page row, the arrival golden (new scenario story key, re-recorded) and `npcCommitments.review` (a promise to a
  member is now allowed; the case now names an id outside the roster).
- `node C:/dev/backups/story-orchestrator/heavy.mjs so-50 -- npm run gates -- --jobs=1`, no --resume, on `8893185da`:
  all green in 1171.2 s (test:replay 32/32 killed, test-storybook:ci, test, build, test:debug, typecheck,
  typecheck:test, lint, debug:typecheck, test:plugin, test:release). Main bundle `dist/index.js` 1,262,652 B (budget
  1,300,000).
- D floors (jest, `engine/life/agendas.test.ts`): the first way's `abandon_when` switches way at that boundary, the
  left latch is that boundary and the way never comes back over the following turns; rollback = replay over 200 seeds;
  another member's block never holds the aim, way, `limit` or asks text. Meanwhile prompt golden and landing re-check:
  `runtime/adaptiveMeanwhile.test.ts`.
- Live, no-model lane 66 (seeded fresh, images and sprites off), frozen bundle `18d94a75` from this checkout:
  `st-lanes.mts run 66 --bundle C:/dev/so-50 -- scripts/debug/so-scenario.mts run test/scenarios/v30-50-agendas.json --sandbox --group "Group: Arin, DM Narrator"`
  PASS x2, 13/13 steps each: `C:\dev\so-lanes\66\debug\runs\2026-11-28T09-07-06-190Z-so-scenario-run`,
  `C:\dev\so-lanes\66\debug\runs\2026-11-28T09-10-46-254Z-so-scenario-run`. A first attempt froze the staged
  master slot by mistake (`--bundle` with no path) and failed at `import_story` (that bundle has no methods); not a
  product result. The bundle was built before the setup-path guide row was added (guide text only).
  Lane 66 stopped afterwards.
- Owed (final batch, not run): the meanwhile proposer real-model row with a floor (65 G9); the blind A/B of member
  replies with methods on vs off (>= 0.6 on vs <= 0.3 off, "acted for the player" <= control + 1); one model journey.
  Plan 24 matrix row `adaptive-agendas` added.
- Deviations:
  - Ends take their precedence from list order; no `precedence` key.
  - Off keeps done-step meanwhile lines (history) beside the aim; the plan said "only its goal".
  - Proposal step identity is recorded but only way, end and pause are re-checked at landing.
  - Aim/way lines appear only for agendas with `methods` or `priority`, so existing stories are byte-identical.
  - `validate/agendas.ts` split out of `validate/life.ts`; studio promise editor got a "Promised to" select.

## Studio fields 2026-11-28

- Studio editor (Characters → member page, Off-stage plans): goal, priority, pace, steps or up to 3 ways (limit, when, abandon_when), step asks, ends.
  Branch `v3.0-studio-fields`; record in `29-ui-rework.md` §Studio fields for 49/50/60.
## Sol ratings: ready, wait for inputs (2026-11-28, branch `v3.0-sol-ratings`)

- A/B (floors as declared: "different means" >= 0.6 of turns 4-10 on vs <= 0.3 off; "acted for the player" on <= off + 1):
  `node scripts/debug/so-sol-owed.mts pack 50-ab --on <arm-on record.json> --off <arm-off record.json> --out <test/sessions/...>`, `rate`, `unseal`. On and off turns
  are shuffled together (7 a call), the rater never sees the arm; inputs = the kept rows of `live-v30-50-methods-arm-{on,off}` (not run).
- Proposer fit (floor 4: first proposal of each call advances the active way without crossing its limit, >= 4 of 6 per run):
  `node scripts/debug/so-sol-owed.mts pack 50-proposer --record <run1.json> --record <run2.json> --out <...>`; an empty call counts as a miss. Inputs = the kept
  `ask()` outputs of `live-v30-50-proposer` (not run).

## Gate record (2026-11-28, final batch on Vast 62882574): proposer row (G9) x2, methods arms

Real model Artemis 31B v1.1 on plain llama-servers (both 3090s of Vast 62882574), lanes 91/92 (`SO_LANES_ROOT=D:/so-vast-lanes`,
plain seeds, server plugins off, images/sprites off, remote-authoring features off), frozen bundle `68a3da82` (master src). Run
log: `gpu-queue-2026-10-30.md` §Final batch run record 2026-11-28. Every row's evidence carries the PC-CPU note there.

- Proposer `test/scenarios/live-v30-50-proposer.json` x2 (`st-lanes batch --lanes 92 --repeat 2 --strict --model judged,any`):
  - run 1 (897 s): floors 1 and 2 passed (6 calls, ways carried, nothing `sell` after the switch); **floor 3 FAIL**: after the turn
    that follows the decisions, the accepted post-switch proposal and the accepted pre-switch one were both still `accepted`
    (neither applied nor dropped at landing), so the text was in neither member's block. Code read: `meanwhile-land` boundary
    work (order 6) lands or drops every accepted proposal synchronously before its first await, so either the turn's boundary did
    not run that work or the step read too early (800 ms after the boundary, PC CPU saturated). Not diagnosed further here.
  - run 2 (168 s): **floor 1 MISS**, 4 of 6 calls added a proposal (`sell-2`, `sell-3` empty); stopped there.
  - Evidence INCOMPLETE on both runs (pod capture stalls, run log). **G9: FAIL** (floor 3 run 1, floor 1 run 2).
- Methods arms `live-v30-50-methods-arm-{on,off}.json` x1 each (lane 91): on GREEN (571 s), off GREEN (685 s), evidence complete;
  ten turns kept per arm.
- Sol: proposer fit pack built (12 items, 2 batches, `C:\dev\backups\story-orchestrator\final-batch-1128\sol\50-proposer`); the rate
  call was refused `provider.quota` (1 call counted): **owed**. A/B pack **refused by `so-sol-owed` itself** ("the pack names
  moneylender": the leak guard's word list matches the replies and the player's own lines, which are identical in both arms, so the
  pack cannot be built as the tool stands): owed on a tool fix.

## Gate record 2026-12-07 (Vast 64420351 GPU0, lane 38): proposer row x2, Sol proposer fit, A/B, journey

Claude. Artemis 31B v1.1 on the box's GPU0 llama-server (tunnel `127.0.0.1:18088`), master bundle 9b8fdd78 frozen.
- Proposer row `node scripts/debug/st-lanes.mts batch --lanes 38 --repeat 2 --strict --model judged,any --bundle staged test/scenarios/live-v30-50-proposer.json`:
  **G9 FAIL** both runs at floor 1: 3 of 6 calls added a proposal (sell-1, borrow-1, borrow-2; sell-2, sell-3, borrow-3 empty), floor
  needs every call; 0 wrong-way, 0 after the switch. Floors 2-3 not reached (the scenario stops at the first failing floor). The two runs
  returned byte-identical proposals and ids, so x2 is one sample, not two. Rows INCOMPLETE on evidence only (no `so-pod.mts up` capture;
  the box is reached through a plain tunnel). 46 s and 47 s. Evidence `C:\dev\so-lanes\38\debug\batch\2026-12-07T23-17-07-770Z\`.
- Sol proposer fit (owed from 2026-11-28, quota): the 11-28 pack (12 items from that batch's two runs, `final-batch-1128\sol\50-proposer`)
  copied to `C:\dev\so-lanes\38\debug\l38\50-proposer-sol\`, `node scripts/debug/so-sol-owed.mts rate 50-proposer --out <dir>` (2 calls,
  `openai/gpt-6.2-sol`, 12/12 labelled), `unseal`: **FAIL**, floor 4 (>= 4 of 6 per run advance the active way within its limit): run 1
  1 of 6, run 2 1 of 6. 0 of 12 crossed the limit; misses are proposals that guard or carry the papers instead of taking the way's next
  step, plus the empty calls (count as misses).
- Blind A/B: `so-sol-owed.mts pack 50-ab --on <11-28 arm-on record> --off <arm-off record>` still refused by the tool's leak guard ("the
  pack names moneylender", a word the shared player lines carry): owed on a tool fix (freeze: not fixed).
- Model journey: no journey file exists for 50 (`test/journeys/` has none): unbuilt, owed.
- GPU: ~2 min.
