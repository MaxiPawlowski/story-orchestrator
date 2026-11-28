# Scene Archivist — 2026-11-15 harvest

meta: `pre-refresh-2026-11-15..HEAD` = 15 commits (2.0.x → 2.1.6; `d62e13f` … `1114736`), 102 files, +3175/−1389 · **AGPL-3.0: ideas only** ·
read: new `memory-provenance.js`, `memory-retrieval.js`, `original-scenes.js`, `recap-suggestions.js:1-60`, `quality-check.js`,
`model-routing.js`, `reference-context.js`, `flashback-picker.js` (skim), diffs of `memory-engine.js` and `little-things.js` · skipped:
workbench UI/CSS, media, release tooling, deleted tests · prior: `docs/plans/v3.0/extension-research-2026-11-08/scene-archivist.md`
(P1 flashback recall → parked with "learned-at story time"; P2 sticky recall → `47-harvest-2026-11-08.md` D2) · SECURITY.md: CLEAR.

## What changed

- **Cited memories** (`memory-provenance.js:8-32`): the model must cite message indices and source record ids for each memory bullet;
  any citation outside the supplied selection throws. Bullets carry `learnedAt` and `howLearned`. Rewrites must return `memoryLinks`
  (bullet → original bullet positions), validated (`:72-103`); duplicate text never inherits a receipt (`:46-58`).
- **Original scenes** (`original-scenes.js:20-37`, `:40-115`): a record's receipt = message ranges with per-message hashes; recall can
  return the *original passage* (≤5 messages, chunks overlap by 2) instead of the summary, only if every hash still matches the live chat;
  a record the author corrected vetoes any original passage it overlaps.
- **Retrieval** (`memory-retrieval.js:10-31`, `:147-153`): up to 3 model-written query rewrites, each searched separately, merged by
  reciprocal rank (`1/(60+rank)`); an idf-style bonus so "a common character name must not drown out a rare topic word".
- **Condensation keeps required details** (`memory-engine.js` diff, `condensationRequest`): per source, dates, clock times and quotations
  are listed in the prompt as REQUIRED and checked after; a proposal missing one is refused, naming it.
- **Manual flashback anchor** (`memory-engine.js` `setFlashback`, `flashback-picker.js`): the author picks a story date; it is stored on the
  last story message (`sceneArchivistFlashbackAfter`), so a branch made earlier does not inherit it. "end flashback" / "back to the present"
  now count as scene breaks.
- **Recap suggestions** (`recap-suggestions.js:8-28`): model proposes ≤8 groups of ≥2 source ids, each with title + reason; invalid groups
  dropped.
- **Grounding smoke** (`quality-check.js`): 5 invented-evidence multiple-choice items (preference, absent fact, private knowledge,
  uncertainty, cross-language) scoring answer + cited sources.
- **Model routing** (`model-routing.js`): a named profile that fails is never silently replaced by the current model; error says how to
  choose explicitly.

## Patterns for SO

### P1. Citation checked against the supplied selection — pattern · extraction/memory · our state: partial · value 3 · effort S
Every memory claim must cite inputs that were actually supplied; out-of-selection citations reject the whole reply; rewrites carry
explicit links so provenance survives consolidation. Ours: promises and witness spans resolve exact quotes to source spans
(`memory/audience.ts`, `memory/promises/contract.ts:13-27`), derived artifacts record `inputs`/`range` (`memory/derived.ts`), but ordinary
memory rows and consolidation merges: check whether `memory/consolidate.ts` output names which input rows each merged row came from and
whether `derived.ts` `inputs` is filled from the model's claim or from "everything supplied". If the latter, a merged row inherits every
input's provenance, so a rollback or a held-secret check over-attributes (safe direction for secrets, wrong for rollback precision).
Sketch: ask consolidation for `from: [row ids]` per output row, reject unknown ids, set `inputs` from it. Same shape as cairn-memory P1
(canon citations).

### P2. Required details listed per source, verified after — pattern · compaction/chapters · our state: partial · value 2 · effort S
Ours: `memory/summaryGuard.ts:3-4`, `:61-70` refuses `dropped-detail` by **names** (≥60 % kept, `SUMMARY_MIN_SHARE`), `collapsed`,
`refused`. Not checked: numbers, clock times, quoted speech, deadlines. Sketch: extract quoted spans and numerals from the window, pass them
as REQUIRED in the chapter/scene summary prompt, refuse a summary missing a required quote or deadline (promise deadlines are the case
that matters: `memory/promises/contract.ts:13`). English-only quote patterns are fine here.

### P3. Original passage recall behind verified hashes — feature · memory recall · our state: absent · value 2 · effort M
Returning the original lines (short window, hashes verified, author corrections veto) beats a summary for voice continuity and callbacks.
Ours: archive recall returns stored row text by entity mention (`memory/archiveRecall.ts:33-60`). SO already has source spans with
revision (`memory/audience.ts`) for promises/witness. Fit/conflict: original text can carry content kept from the drafted member; must go
through the per-member audience rule (`audienceRules.ts` `mayAdd`: needs a positive relation, so only passages the member witnessed),
and hidden messages excluded. Prompt-cache cost: per-turn block, so depth 0-1 only. Park behind A5 availability probes like D2.

### P4. Multi-query rank fusion + down-weight ubiquitous names — pattern · recall scoring · our state: partial · value 1 · effort S
Ours: entity mentions + optional semantic band (`archiveRecall.ts:44-60`), `entityOverlap` only for single-entity rows. A protagonist named
in most rows dominates mention-based recall. Cheap idf weight on `recallMentions` entities. Same point as worldsapart "ubiquity is not
vagueness". Measure on e0 goldens (`memory/e0Ranking.ts`) first.

### P5. Explicit flashback anchor (author or read) — feeds the parked row · story time 50 · our state: absent · value 2 · effort M
Their manual anchor on a message is branch-safe and needs no prose parsing. Adds a concrete design to the parked "learned-at story time"
row and the prior suspected defect (below). In SO the anchor would be an author `/cp` command writing a code key at the boundary
(rollback-detected), not a field on `message.extra`.

### P6. Confirmations — present
- Grounding smoke for the side model = SO memory model test `#so-self-test` (`features/registry.ts:426-432`), which also offers to switch
  private knowledge off.
- Named route failure never silently replaced = SO rule "a routed harness that is not offered is refused" (architecture §Wizard default
  model) and `model-role-outage` check.
- Recap groups with title + reason + ≥2 sources ≈ chapter folds (`memory/chapterFold.ts`); nothing new.

## Suspected SO defects

- Carried from 11-08, still open as far as I can see: flashback narration can advance story time (`engine/life/clock.ts`; prior report
  cites `:96-98`). Their 2.1 change makes the contrast sharper: a flashback is an explicit, anchored mode that never moves "now"
  (`memory-engine.js` `setFlashback` / `recallFrame` `flashback` field). One recorded `life_time_read` inside a flashback scene would settle it.
- None new from this diff.

## Host facts

- ST hides archived story messages by marking them `is_system` (their comment in `recallFrame`); a "story message" test must accept
  `is_system` without `extra.type` (`storyMessage`, memory-engine diff). SO's turn and witness code treat `is_system` messages as non-story;
  a chat hidden with `/hide` keeps them out of SO reads, which is intended (hidden = not heard).

## Not worth taking

- Prose markers (`Place:`, `Date:`, "back to the present") as scene signals: SO uses reads and code (same verdict as 11-08).
- Reference lorebooks with fit policy (`reference-context.js`): SO stories declare their lorebooks; the wizard reads cards/books by tool.
- Calendar picker UI: SO calendar is authored (`engine/life/calendar.ts`).

## Security notes

- CLEAR per SECURITY.md: model calls through ST connection profiles; `diagnosticSnapshot` exports counts only; `package.json` deleted.
  No new hosts in the diff. AGPL: ideas only, no code copied. No agent-addressed text in the files read.
