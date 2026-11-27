# Scene Archivist — 2026-11-27 harvest

meta: `pre-refresh-2026-11-27..HEAD` = 6 commits (2.1.7 → 2.1.11, `eeec72e` … `af90a56`), 16 files, +562/−104 · **AGPL-3.0: ideas only** ·
read: diffs of `flow.js`, `memory-engine.js`, `model-routing.js`, `core.js`, `index.js`, `bulk-jobs.js`, `workbench-review.js`, additions in
`workbench.js`, CHANGELOG · skipped: help/view text, media · prior: `docs/plans/v3.0/extension-research-2026-11-15/scene-archivist.md` (P1 →
61 E3, P2 → 61 E4) · SECURITY: CLEAR.

## What changed

- **Finish reason captured** (`model-routing.js` `completionReply`, `outputLimitReached`): reads `finish_reason`/`stop_reason`/`stop_type`/
  Gemini `finishReason`; `length|max_tokens|max_output_tokens|max_length` = cut.
- **Cut archive reply → ask shorter, same connection, once** (`workbench.js` `requestArchive`, `flow.js` `archiveRetry`): target =
  0.65 × tokens of the cut reply, clamped 160-3200; the retry prompt says "the previous reply was incomplete, aim for about N tokens, cover the
  range's ending, leave room to close the JSON". A second cut offers **Split this stage** (smaller ranges). A missing end marker or an empty
  `archive` field also counts as cut.
- **Validation feedback on the retry** (`workbench.js` `condensationRetryRequest`): a refused condensation (missing required date, time or
  quote, now all listed in one error, `memory-engine.js` `CondensationDetailsError`) is retried once with `PREVIOUS PROPOSAL CHECK` + the
  findings appended, only if the bigger prompt still fits the input budget; otherwise plain retry.
- **Tolerant recap JSON** (`memory-engine.js` `parseRecapJSON`): strips leading think blocks and fences, escapes literal newlines/tabs inside
  quoted strings, scans for exactly one complete object with `content`; two candidates = refuse. A failed parse keeps the raw reply for
  **Recover recap JSON** (paste/edit, then re-validate against the queued sources).
- Recap gets its own writing prompt, a title, citation cleanup, and a fixed slot after the log's opening/legend (`core.js` `placeRecap`).

## Patterns for SO

### P1. A cut reply is re-asked shorter, not only larger — pattern · synthesis passes · our state: partial · value 3 · effort S
What: after `finish=length`, retry with an explicit smaller target derived from the cut draft (they: 0.65 × its tokens), then give up or
split. Summaryception independently does the same (sentence cap minus attempt index). Ours: `refuseIncomplete` everywhere
(`extraction/modelRoute.ts:92-96`); canon and chapter seal retry once at the **larger** cap (`runtime/canonSynthesis.ts:18-28`,
`runtime/chapterSeal.ts:176-193`); short-term compaction and scene summary refuse and wait for the next window
(`runtime/coordinators/extractionCoordinator.ts:449-455`, `:405`). When the first call already ran at the cap (`maxTokensForInput` equals
`maxTokensCap` for a big input), the larger retry is skipped and the pass is lost. Sketch: in those three `ask` helpers, when no larger
budget is left, retry once with a "aim for N words" line (N from the cut text) under the same cap; journal it. Thinking stays on: the cut
is often reasoning, so the target must count visible text only; flag to owner if a fix would lower the thinking budget instead.

### P2. Validator findings fed back into the one retry — pattern · summaries · our state: absent · value 2 · effort S
What: when our own check refuses a summary, the single retry quotes what the check found ("dropped: X, Y") instead of a blind re-ask, and
only if the prompt still fits. Ours: short-term refusal is journaled and the old entry kept (`extractionCoordinator.ts:452-455`); the verdict
carries only a reason and a count (`memory/summaryGuard.ts:68`, `:70`), not the dropped names, and nothing re-asks. Sketch: return the dropped
names from `guardSummary`, retry once with them listed, re-judge. Prompt change on an LLM path: live suite before/after. Fits 61 E4 (post-
summary checks) as a follow-on.

### P3. Tolerant JSON for side passes — confirmation · our state: present
Their extra case, a literal newline or tab inside a quoted string, is already escaped by SO's repair (`utils/jsonRepair.ts:8-10`, `:25`);
57/H2 adds decorative Unicode spaces. Nothing to take.

## Host facts

- Where the finish reason lives per backend: `choices[0].finish_reason`, `stop_reason`, `stop_type` (KoboldCpp), Gemini
  `candidates[0].finishReason`. SO reads the same set (`services/stHost/modelReply.ts:105`). Confirmation.
- `ConnectionManagerRequestService.sendRequest(..., { extractData: false })` returns the raw body, so the finish reason survives; with
  `extractData: true` it is lost. Matches SO's reply path (finish is carried in `ExtractionReply`).

## Not worth taking

- Recap placement after opening/legend: their lorebook layout, not ours.
- Recover-JSON paste box: SO side passes are automatic; an author paste path is not worth the UI.
- Separate recap writing prompt: SO chapter seal has its own prompt already.

## Suspected SO defects

None from this diff. Carried from 11-08/11-15 and still open: flashback narration may advance story time (`engine/life/clock.ts`).

## Security notes

- CLEAR per SECURITY.md; no new hosts, model calls through ST connection profiles or `generateRaw`. AGPL: ideas only, no code copied.
  No agent-addressed text in the diff.
