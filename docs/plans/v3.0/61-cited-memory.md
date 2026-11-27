# v3.0 61 — Cited memory: cited canon, removal evidence, merge citations

Status 2026-11-15: PLANNED, docs only, not scheduled. Source: `56-harvest-2026-11-15.md` §E1-E4. Reports:
`cairn-memory.md` P1, `worldhopper.md` P1, `scene-archivist.md` P1-P2.

## Why

- Canon and consolidated rows are prose with no link back to the rows they came from.
- Rollback therefore recomputes them whole, and the per-member secret filter works on their text, not their sources.
- Removals (a fact no longer true, a mood gone) are accepted on the same evidence as additions. One weak read can erase state.

## What exists

- `memory/canon.ts:23-45`: `CANON_WORD_LIMIT` 450, `buildCanonSummaryPrompt(arcs, facts, checkpoint)`. Output is uncited prose;
  the input hash covers its inputs.
- `memory/derived.ts`: derived artifacts record `inputs`/`range`/`removed`.
- `memory/consolidate.ts`: merges groups ≥ 8.
- Promise quotes resolve to source spans (`memory/audience.ts`). Exact quote matching exists there.

## Rows

### E1 Cited canon (3/M)

- Canon becomes exactly N statements (N authored or default 8). Each statement cites the ids of the arc/fact rows it rests on.
- The parser drops a statement that:
  - cites an id not supplied;
  - cites nothing.
- The per-member view keeps a statement only when every cited row passes that member's resting filter. This is exact, and
  replaces text-level `withoutSecretLines` for canon.
- Rollback drops statements citing removed rows, with no recompute.
- `getCanonProse()` renders the statements.
- Prompt change for the canon model: run the canon fixtures (`canon.test.ts`, recorded goldens) before and after, plus a blind
  read of the player Memory tab.
- Switch `memory.citedCanon` (on once built).

### E2 Removal needs stronger evidence than addition (3/M)

- A read that would remove or flip an established row (fact, mood, relationship step down, quest closed as failed) must carry an
  exact quote that resolves to a span in its window (`audience.ts` resolver).
- Otherwise the removal is held as a conflict for the next read; additions are unchanged.
- Default when unsure: keep.
- Read-contract change (quote field on removal lines): live suite before/after with `--min-tier` floors. The rejected tier must not
  drop.

### E3 Consolidation cites its inputs (3/S)

- Each merged row lists the input row ids it came from. The parser refuses ids outside the supplied group.
- `derived.ts` `inputs` then comes from the model's citations, checked, instead of the whole group.
- So a rollback removing one input re-opens only the merged rows that cite it.

### E4 Quote folding and post-summary checks (2/S)

- Fold curly and straight quotes and apostrophes in our own matchers. `utils/termPresent.ts:6-11` `foldTerm` already does
  (65 S7); left: promise quote resolution (`memory/promises/impl.ts:120-126`) and the witness anchor
  (`memory/witness/contract.ts:68`). `foldTerm` uses NFKC, which can change length, and spans are offsets into the
  original text (`impl.ts:115-118`): match on a folded copy with an offset map (65 A2).
- After compaction or chapter summaries, check that every open promise quote and deadline still appears in the summary input.
  If one does not, re-attach the row.
- Pure; tests with curly/straight pairs.

## Invariants

- Held secrets never reach a kept-out member through canon or merged rows. E1 makes this a citation check; the existing
  `secret*.review.test.ts` must stay green, plus a new row: a canon statement citing a held-secret row is absent from the
  kept-out member's view.
- `rollback ≡ replay` property test covers E1 and E3.

## Gates

- `npm run gates:quick` per row; `npm run gates` to close.
- E1 and E2 touch LLM-consuming paths: real-LLM live suite and a real chat on a lane (no mocks for sign-off).

## Order, size

- E4 (S) → E3 (S) → E1 (M) → E2 (M).
- E1 and E2 need the GPU window or the remote memory model for measurement.

## Unresolved questions

- E1: N fixed per story, or scaled with chapter count?

## Harvest 2026-11-27 input (64)

- D2 into E1: the previous pick is the start, so a corrected fact stays corrected; one thing gets one fact, ending on how it
  stands now; a lasting condition is stated as of the newest row; a lasting relationship change counts, a scene mood does not.
- D3 after E4: a refused summary retries once naming what was dropped (`memory/summaryGuard.ts:68,76` returns the names). The name report is
  deterministic; the retry is a model call with its own floor (65 A3).

## Review 2026-11-27 (65)

- E1: keep text-level `withoutSecretLines` as the backstop; the citation check is an addition (I1).
- E1 + D2: the derived record keeps the previous pick, or rollback ≢ replay (I3).
- E3 describes model-written merged rows. Consolidation today dedups, supersedes and judges pairs, with no merged text
  (`runtime/coordinators/memoryCoordinator.ts:430-449`; `inputs` = confirmed and winning ids). Name the summarizer E3
  means, or drop the row; it is not a step before E1 (A1). If a synthesized merge is ever added, its `inputs` stay
  complete: model citations never replace dependency tracking (I2).
- E4's post-summary check must test the summary's output (or the kept source rows), not its input (A2).
- E1, E2: declare the floors as numbers before the run (G7). E2 extends the built conflict rule (`memory/conflicts.ts`) (O5).

## Decisions 2026-11-27 (decided by Claude for the owner; 65 §3)

- E1: the statement count scales with chapters under a fixed cap: 8 (the plan's default) plus 2 per sealed chapter, at
  most 16. At the 450-word canon limit (`CANON_WORD_LIMIT`) that is about 28 words a statement at the cap.

- E1 (65 B1, Astra 6.2): canon today has three labelled parts, and the player's Memory tab shows only WHAT HAS HAPPENED
  (`memory/canon.ts:17-20`; unlabelled text is shown whole). N flat statements would put current state and facts in front
  of the player. Each statement carries its part (happened, state, fact) and `getCanonProse()` renders the first only.
