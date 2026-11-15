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
- Pure `resolveRoll` change.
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
