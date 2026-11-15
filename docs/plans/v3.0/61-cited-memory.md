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

- Fold curly and straight quotes and apostrophes in our own matchers (`utils/termPresent.ts`, promise quote resolution, needle
  matching).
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
