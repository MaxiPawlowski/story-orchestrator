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
