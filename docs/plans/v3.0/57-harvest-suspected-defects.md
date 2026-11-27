# v3.0 57 — Harvest 2026-11-15: suspected defects (fixture first)

Status 2026-11-15: PLANNED, docs only, not scheduled. Source: `56-harvest-2026-11-15.md` §B and §H2. CPU only, no model.

## Why

The 11-15 harvest found four suspected SO defects from a code read alone. None is reproduced yet. Rule for this plan: each row
starts with a failing fixture. A row whose fixture passes on master is closed as "not a defect", with the fixture kept.

## Rows

### B1 Swipe-number revision keys (S)

- Suspect: reasoning and polish revisions are keyed `send_date|swipe_id`:
  - `runtime/reasoningRevision.ts:11`
  - `runtime/polish/shadow.ts:47`
  - `runtime/polish/standIn.ts:38`
  - `polish/ledger.ts:59,81,123-124` (a decremented `swipe_id` reads as `write-mismatch`; found in 65 W1)
  - the audience contract's `SourceRevision.swipeId` (`memory/audience.ts:2,46`), minted at `memory/promises/impl.ts:113`,
    `memory/arcThreads.ts:44`, `memory/witness/contract.ts:41`, read by `memory/recall/cacheKey.ts:17` and
    `runtime/talkControl.ts:23` (65 W1). `mayAdd` then reads an open promise's source as changed: fails closed.
- ST decrements `swipe_id` when a lower swipe is deleted (`MESSAGE_SWIPE_DELETED`, ST `script.js:9386-9388`).
- `runtime/fingerprints.ts:6` already avoids `swipe_id` for this reason.
- Effects:
  - The surviving swipe loses its stamp (benign).
  - When two swipes share a `send_date` (a `swipe_info` entry with none), the survivor inherits the deleted swipe's key, and
    `reasoningStale` drops its reasoning.
- Fixture: a message with three swipes; read the reasoning, polish, promise and arc state; delete the middle swipe; read again.
- Fix shape: one shared `revisionOf` = `send_date` + text hash (the `fingerprintOf` reasoning), used by all three call sites.
- The polish ledger keys, and anything persisted under the old key, are recomputed on read (no migration; owner rule).

### B2 A construction-only loop never reaches polish (S)

- `stagecraft/repetition.ts:77` sets `loops: true` from stock `constructions` alone.
- `runtime/delivery/mine.ts:65` `repeatedPhrases` passes only `tics` + `hot` to polish.
- So the author panel says "looping", while polish gets no target (`polish/plan.ts:43-44`: `skip: "no-finding"`).
- Decide in the fixture:
  - (a) feed construction spans as polish findings; or
  - (b) label the panel row "shown only, not polished".
- Default (a), with the construction's matched span as the finding, so the window logic in `polish/windows.ts` applies unchanged.
- Fixture: a reply window whose only repetition is a stock construction; expect a polish target (a) or the panel label (b).
- (a) changes what polish rewrites, so it needs a blind rating before it is on (owner rule, prompt layout and prose are rated).

### B3 Thought leak with empty reasoning is skipped (S, measure first)

- `runtime/thoughtLeak.ts:8` returns null when `reasoning` is empty: exactly the case where ST's parser missed the opener and the
  whole thought sits in `mes`.
- Measure first, offline: count recorded Artemis replies (private `so-sessions` archive, counts only) that have the template's
  closing tag in `mes` and empty `extra.reasoning`.
- Build only if the count is > 0. Fix: when reasoning is empty and the closing tag is present with text after it, move the text
  before the tag into reasoning.
- Guard: never when the text after the tag is empty (`emptyReply.ts` owns that case).
- Test: `thoughtLeak.test.ts` rows for empty reasoning with the tag, without the tag, and with nothing after the tag.

### B4 A flashback can move story time (S-M)

- Open since 11-08.
- `engine/life/clock.ts:90-98` `readStep` advances one part per boundary toward any absolute `life_time_read`. A scene narrated in
  the past ("that night, years ago") can set the read to `night`, and now moves forward.
- Fixture: a clock story; a reply narrating a flashback, with a recorded or mocked read naming an earlier part.
  - Expect `story_time` unchanged.
  - Today it moves one part.
- Mocked reads prove the plumbing only. The live question, whether the read contract emits a time for a flashback, needs one
  real-LLM read on a lane (no GPU required if the extraction profile is remote; otherwise queue it for the GPU window).
- Fix options (decide after the fixture):
  - (a) the read contract gets a `flashback` / "not now" marker that suppresses `life_time_read` for that window. This changes
    the read prompt: measure with the live suite before and after.
  - (b) code-only: treat a read whose forward distance is over half the day cycle as a look back and ignore it. `readStep`
    works on the forward distance (`clock.ts:96`), so the rule also swallows a real jump (morning to night with four
    parts). The fixture needs both rows: flashback ignored, real skip kept (65 G2).
- Default (b): it changes no prompt. (a) stays a candidate (scene-archivist 11-15 P5, explicit flashback anchor).
- Rollback: unchanged; detector `story-time` covers the key.

### H2 Decorative spaces before JSON repair (S)

- `utils/jsonRepair.ts` `repairJsonObject` does not normalise NBSP, thin, ideographic or zero-width spaces outside strings. Some
  models emit them between tokens, and the parse then fails.
- Source: bb-visual-novel-engine P1.
- Fix: replace them with an ASCII space outside string literals only.
- Test: `jsonRepair.test.ts` rows (outside a string: repaired; inside a string: kept byte-exact).
- Scope (65 W2): only the living director calls `repairJsonObject` (`generation/living/parse.ts`). The other JSON replies use
  `normalizeJsonText` (`utils/json.ts`) with no repair. Put the fold in a step both share, or say the row is director-only.

## Gates

- Per row: `npm run gates:quick`.
- Close: `npm run gates` (no `--resume`).
- B1 and B3 touch runtime paths:
  - B1: a no-model lane scenario (three swipes, delete the middle, read the reasoning and polish state).
  - B3: no live gate unless the measurement shows cases.
- B4 live read as above.

## Order, size

- B1, H2, B2 → B3 (measurement) → B4.
- All S except B4 (S-M).
- One branch `v3.0-57-defects`.

## Unresolved questions

- B2: (a) polish targets or (b) "shown only"?
- B4: code-only window (b), or a read-contract flashback marker (a)?

## Harvest 2026-11-27 input (64)

- B4: anchored but absolute time reads, plus the v2.8 50 B2 skip read, as one time line (story-tracker P2).
- B2 shares the construction table with 59 D1 and 64 E1 (65 O2). (a) needs its floor declared before the rating (65 G1).

## Decisions 2026-11-27 (decided by Claude for the owner; 65 §3)

- B2: (a) polish targets only. No "shown only" label.
- B2 (a) ships on by default once built, below its floor too (the owner's standing rule; no off-until-rated exception).
  The blind rating is recorded as owed.
- B4: the fix is chosen after the live read (unchanged).
