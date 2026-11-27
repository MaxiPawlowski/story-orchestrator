# v3.0 59 — Prose measures, deterministic repairs and retold player lines

Status 2026-11-15: PLANNED, docs only, not scheduled. Source: `56-harvest-2026-11-15.md` §D1-D4. Main source:
`extension-research-2026-11-15/st-deslopper.md` P1-P4, P6 (AGPL: ideas only, never code).

## Why

Every blind rating so far says "better" or "worse" without saying which prose habit moved. A fixed, offline count of the habits
players complain about would make each rating readable. It would also show whether a change only traded one tic for another.
Repairs come after the counts, and each repair is blind-rated before it is switched on.

## What exists

- `stagecraft/repetition.ts` (hot phrases, stock constructions), member `polish.tics`, and polish (`src/polish/`).
- `replyRepairs` registry (`runtime/replyRepairsLive.ts`): passes `cross-voice`, `history-note`, `keep-last`
  (`runtime/keepLastQuestionLive.ts:7`) and `thought-leak` (`runtime/replyEffortLive.ts:27`).
- Blind rating tooling: `scripts/debug/lib/blindRater.mts`, `modelBlindPack.mts`, `so-session rating-pack`.
- The player's own line is protected by cross-voice (speaker attribution only), not by a retell check.

## Rows

### D1 Offline prose-measure scorer (4/S) — first

- Pure module `src/polish/measures.ts`, no model and no prompt change. It counts per reply and per 1,000 words:
  - "not X but Y" contrast frames;
  - "instead of" actions;
  - em/en dashes;
  - staged questions and "What do you do?"-type endings;
  - echoes of the player's last line (n-gram overlap);
  - stares/gazes from a fixed gesture list;
  - opener variety across the window.
- CLI `scripts/debug/so-prose-measures.mts score <payloads.jsonl|session dir> [--arm a|b]` writes counts and an arm diff.
- Every blind-rating pack writes the measures beside the verdict (`blindRater.mts` hook). Rating records cite both.
- Each measure gets an authored word list in the module, tested on fixture sentences (hit, near miss, quoted dialogue excluded).
- No floor: informational. A rating record without measures is incomplete from then on.
- Runs on archived sessions offline (counts only in this repo; text stays in `so-sessions`).

### D2 Deterministic repairs as `replyRepairs` passes (3/M)

- Candidates, ranked by misfire risk (lowest first):
  1. the trailing "What do you do?" ending;
  2. a dash budget per reply;
  3. a contrast frame rewritten to its positive half.
- Each is a `replyRepairs.add(id, pass)`. It touches the saved reply, and never quoted speech or the player's text.
- Each is its own switch, built OFF, and switched on only after a blind rating on/off passes (owner rule: prose is rated).
- D1 counts are the before/after measure.
- Rollback: repairs run before the boundary reads the reply, as cross-voice does today (`crossVoiceLive.ts`). A swipe gets the
  pass again.

### D3 Clean only the prompt copy of past replies (2/M)

- Apply the D2 repairs to the history ST sends (at the generate interceptor, per request), never to saved text. Old habits then
  stop teaching the model.
- Prompt layout is quality-rated: blind rating first, and it must pass the prefix-stability gate (`so-payload-golden.mts prefix`),
  because rewriting history changes the cached prefix.
- Only replies older than the per-turn boundary.

### D4 Retold player line ("you ask …") (2/S)

- Detect a reply that narrates the player's own last line back in third or second person: a quote or close paraphrase of the
  player text attributed to "you".
- Measured first by D1's echo count.
- If it is frequent, a `replyRepairs` pass that cuts the retold sentence only. Off until rated, like D2.

## Tests and gates

- D1: unit fixtures per measure; `test:debug` for the CLI.
- D2-D4: unit fixtures; a no-model scenario showing the pass runs once per reply and once per swipe. Live: the blind rating (GPU
  window, owner-gated).
- `npm run gates:quick` per row, `npm run gates` to close.

## Order, size

- D1 (S) now.
- D4 measurement with D1.
- D2 (M) after D1 has a week of measures.
- D3 (M) last.
- D2-D4 need the GPU window for ratings.

## Unresolved questions

- D2: which repairs to build first, given the D1 counts?

## Harvest 2026-11-27 input (64)

- E1 into D1: more construction families (tricolons, heartbeat/breath tallies, apophasis, litotes, anaphora runs, melodrama
  formulas); run D1 over SO's own summaries (scene, chapter, canon) as well as replies.
- E3: one automatic-regenerate budget per round, with a stop epoch, once a second automatic regenerate exists next to
  `emptyReply`. D2 as written edits saved text and regenerates nothing (the registry is synchronous,
  `runtime/replyRepairs.ts:7,16-22`), so E3 does not depend on D2 (65 A5).

## Review 2026-11-27 (65)

- D1 shares pattern definitions with `stagecraft/repetition.ts:26-31` `STOCK_CONSTRUCTIONS` where the meaning matches. D1
  excludes quoted dialogue and the runtime detector does not, so the offline measure and the detector stay two changes (O2).
- D2 rule 1 runs after `keep-last` (`REPLY_REPAIR_ORDER`, `runtime/replyRepairs.ts:5`) and must not cut the one question
  that pass kept or left alone when a member is asking the player (O3).
- D2-D4 name no floor. Bind each to 00-overview §Owner decisions 4 (≥ 25 real prompts, no category below -0.2, flags ≤
  control + 2) before its rating (G3). D3 states its order with plan 40 compaction and the
  copier filter at the interceptor (O6).

## Decisions 2026-11-27 (decided by Claude for the owner; 65 §3)

- D2, D3, D4 ship on by default once built, each behind its own switch, below its floor too (the owner's standing rule;
  no off-until-rated exception). This replaces "built OFF" in the rows above. Each blind rating is recorded as owed.
- D2 builds first the repairs for the two construction families with the highest counts in D1's offline run.
