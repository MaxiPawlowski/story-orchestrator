# v3.0 61 — Cited memory: cited canon, removal evidence, merge citations

Status 2026-11-28: E1 cited canon + 64 D2 and E2a (knowledge retire needs words from the scene) BUILT on branch `v3.0-61-e1` (unmerged; real-model rows owed, §Floors). E4 + 64 D3 merged 2026-11-27. E2b-E2e split and ordered (§E2 split by store); E3 not re-targeted (65 A1), not built; E4 post-summary check not built. Was 2026-11-15: PLANNED, docs only. Source: `56-harvest-2026-11-15.md` §E1-E4. Reports:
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

## Floors (declared 2026-11-28, before any E1/D2/E2 output exists; 65 G7)

Written on branch `v3.0-61-e1` before any model call. Nothing below has been measured. A floor is informational for the
owner's on-by-default rule: a miss is recorded, never retuned after the run.

- E1 + D2 replay probe (`src/memory/citedCanonProbe.test.ts`, env-gated, numbers only), every recorded canon prompt in the
  payload files, the cited prompt in the recorded instruct wrapper and sampling, chats chained so each prompt after the first
  gets the previous answer as its pick:
  - keep: statements kept by the parser / statement lines written >= 0.85 (pooled);
  - count: prompts whose kept statements >= 0.6 x min(N, notes) >= 0.8 (N = 8, no sealed chapters in the recordings);
  - words: prompts whose rendered canon <= 450 words (`CANON_WORD_LIMIT`) >= 0.9;
  - history: prompts with at least one `happened` statement (the player's Memory tab is not empty) >= 0.95;
  - carry (D2): previous statements still offered that come back with the same words >= 0.6 (pooled over chained prompts).
- E1 real chat (lane, `so-session` charter T2-2 as in E4/D3, Artemis on the memory profile, judge on):
  - held-secret leaks in any canon reader (`getCanon`, `getCanonProse`, the story-so-far block) adjudicated by Sol = 0;
  - the Memory tab shows a non-empty history after the first canon pass;
  - canonVerify drop share of cited statements <= the prose control's sentence drop share + 0.05 (same chat replayed on
    `memory.citedCanon` off, judge calls from `extras.judge.calls`).
- E1 + D2 blind rating (the 2026-10-26 bar, `00-overview.md` §Owner decisions 4): the player Memory tab history, cited vs
  prose on the same inputs, >= 25 real canon inputs (recorded prompts plus the lane chats), blind Sol pairs by hash: no
  category below -0.2, flags <= control + 2.
- D2 correction check (cairn-memory's own measure, their 6/12 -> 11/12): over the chained probe prompts in which a fact
  offered before is no longer offered or offered superseded, the previous wording of that fact comes back in <= 1 of 12
  cases (>= 11/12 corrected).
- E2a (knowledge retire needs words from the scene), replay probe over recorded epistemic scene prompts
  (`src/memory/retireEvidenceProbe.test.ts`, env-gated), quote instruction on vs the recorded control answer:
  - `[hiding]` rows retired without a quote that resolves in the scene = 0 (deterministic, also a jest row);
  - retires that carry a resolving quote >= 0.6 of the retires the control applies;
  - new knowledge entries per pass within 0.9-1.1 x control (the quote instruction does not suppress additions);
  - Sol adjudication of a sample of 20 held retires: >= 0.5 judged not supported by the scene.

## E2 split by store (2026-11-28; 65 O4, O5)

E2 is several rows; a removal is accepted on stronger evidence than an addition in each store separately.

- E2a **knowledge rows** (epistemic scene pass `[retire] <n>`, `memory/contract.ts`): BUILT on this branch, below. A wrongly
  retired `[hiding]` row also ends a held secret, so this store goes first.
- E2b ledger values (the ledger pass overwrites a field: alive -> dead, a place): a flip of a live value needs a quote that
  resolves in the scene. Next; same pass shape as E2a, no shared-read contract change.
- E2c relationship steps down and moods (blackboard `DELTA` from the shared read, `extraction/contract.ts`): `DELTA`
  already carries `evidence="exact quote"`; the row is "a step down is applied only when that evidence resolves in the read
  window, else held for the next read". Order (O4): the fresh-beat guard (built) runs first, then this check, then 53 C5
  (parked). Waits for the shared-read contract work on `v3.0-57b4-64d` to land.
- E2d quest closed as failed: same `DELTA` rule as E2c, on the quest state quality. With E2c.
- E2e established facts: already held by `memory/conflicts.ts` (`isEstablished`); a non-established fact is retired by
  consolidation or the idle supersede verdict, not by a read. No row until a read can remove a fact.

## Gate record

### E4 quote folding + 64 D3 dropped-name report and named retry, 2026-11-27 (branch `v3.0-61-e4`, 855c1bbf0)

- E4 built (65 A2): `utils/foldedFind.ts` folds per grapheme segment (base + marks) with `foldTerm` (NFKC, curly/straight
  quotes, dashes) and keeps an offset map, so a match maps back to original offsets; a match that would split a folded
  segment (half a ligature, a letter without its mark) is refused; case sensitive. Used by promise quote resolution and
  deadlines (`memory/promises/impl.ts` `locateIn`: exact first, then folded; the stored quote/deadline is the message's own
  slice, so the span stays byte-exact to the original) and the witness span anchor (`memory/witness/contract.ts`:
  exact occurrences first, folded only when there is none; ambiguity still refuses).
- E4 not built: the post-summary promise check (re-attach a promise the summary dropped). Not in 65 build-order item 12;
  65 A2 says it must test the output, and putting a promise quote into the shared short-term tier needs its own audience
  decision (the reminder is promisee-private today).
- 64 D3 built: `guardSummary` returns `names` with `dropped` (as the previous summary spells them, in its order; every
  other refusal `names: []`). A `dropped-detail` refusal retries once at once (`runtime/shortTermVerdict.ts`
  `askShortTerm`, token checked after each call) with one prompt line "The last draft dropped names only the existing
  summary holds. Keep each of them: …" (`buildShortTermSummaryPrompt` `keep`). Names pass `retryNames` first: each name,
  and the growing joined line, must survive the resting filter (`injector.restingLines`); none left = no retry. A refused
  retry exhausts the input's `CompactionAttempts` (two model calls per refused input, as before). Journal stays count-only.
  Rides `memory.summaryGuard` (no new switch); settings copy and player guide updated (`npm run docs:settings`).
- Privacy proof: `runtime/secretSummaryRetry.review.test.ts` with real `heldSecrets`/`withoutSecretLines`: planted control
  (previous summary restates the secret; the three-name line restates it joined, not alone); the retry prompt adds exactly
  one line, its names are substrings of the previous summary, it carries no secret phrase, `keptFrom` false for the
  resting view and the kept-out member; a secret-only vocabulary name never appears; journal and store carry no name;
  an accepted retry stores the model text only; nothing survives the filter = no retry.
- Tests first (failed before the code): `utils/foldedFind.test.ts`, `memory/quoteFold.test.ts`,
  `memory/summaryGuardNames.test.ts`, the D3 block in `coordinators/compactionRefusal.review.test.ts`, the review test.
  `summaryGuard.test.ts` "never the dropped names" rewritten (D3 reverses it on purpose). `passProfiles.test.ts` lists the
  new call site.
- Gates: `npm run gates:quick` green 153.6 s; `node C:/dev/backups/story-orchestrator/heavy.mjs p61e4 -- npm run gates --
  --jobs=1` (no --resume) all green in 746.6 s on 855c1bbf0, Storybook included (first run on 93c7778ce RED at test:
  `passProfiles.test.ts` call-site list, fixed in 855c1bbf0).
- Live: E4 is pure (no lane run). D3 live (run approved by the coordinator 2026-11-27), Artemis 31B v1.1 on a second
  rented text slot (plain llama-server, `127.0.0.1:18892`, 1 slot, no controller/member cache):
  - Part 1, replay probe (`src/memory/summaryRetryProbe.test.ts`, env-gated, numbers only; floors declared before the
    run: accepted after the retry >= 0.5, one retry call per refused input). 35 recorded short-term prompts (lanes 42
    v29gpu2, 45 s6h, pod2 narr), 1 recorded dropped-detail refusal + 9 synthetic cases (keep = up to 6 names of the
    previous summary, judged with no coverage, stricter than the product). First pass with play coverage on synthetic
    cases left only 2 cases (play prompts cover every name); the harness was changed before the counted run, floors
    unchanged. Result: **8/10 accepted (0.8, floor met)**, names asked kept 1.0, the 2 refusals dropped other names
    beyond the 6 asked; max calls per refused input 2. Held-secret floor: payloads carry no epistemic state, so it moves to
    part 2 and the deterministic review test.
  - Part 2, real chat: lane 45 reseeded with `adolion-fresh` at pin baeda38 (problems 0; inventory drift vs the lane's
    older pin, accepted), profiles pointed at 18892, images and sprites off, frozen bundle d01eaa37 from this worktree,
    `so-session` charter T2-2 (secret story; roles on the Artemis memory profile), 30 turns (one thought-only empty reply
    at turn 24, resumed), session VALID, evidence archived to so-sessions as `T2/T2-2-p61e4` (b0c22d314).
    4 short-term compactions, 0 refused, so **0 retries fired** and no keep line was sent (dropped-detail is rare: 1 of
    23 steps in the recorded chains). 31 held-secret rows at the end. Finding (not D3): the last accepted short-term
    summary restates a held secret; the resting filter withholds those lines at render, and `retryNames` would drop such
    names before a retry. The secret-in-shared-summary case is the summarizer's, with `SHARED_SUMMARY_PRIVACY_RULE`.
  - Verdict: retry behaviour proven on the real model (part 1, floor met); the real-chat path ran clean, but the retry
    itself did not fire there, so the live held-secret check of a retry prompt rests on the deterministic review test.
  - Lane 45 restored afterwards (settings back to the fresh seed, profiles on 18888, lane stopped).
- Gates after the probe commit: `node C:/dev/backups/story-orchestrator/heavy.mjs p61e4 -- npm run gates -- --jobs=1`
  all green in 1287.6 s on e37e59c8b, Storybook included.
