# v3.0 61 — Cited memory: cited canon, removal evidence, merge citations

Status 2026-12-05: E2b-E2d BUILT on `v3.0-x-removal` as trial `memory.removalHold` (off; unmerged, 132 B over the main bundle budget; §E2b-E2d removal evidence).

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

### E1 cited canon + 64 D2, E2a knowledge retire, 2026-11-28 (branch `v3.0-61-e1`, 977df0f78, 82c7ad344)

- E1 built (`memory.citedCanon`, on): `memory/citedCanon.ts` (types, count 8 + 2 per sealed chapter, at most 16, render by
  part, `visibleStatements`, `liveRowCheck`, `pruneCanon`, `reverseCitedCanon`), `memory/citedCanonPrompt.ts` (lazy, only
  `canonSynthesis` imports it: numbered notes `[rN]`, oldest first, one `part | sentence [r1, r3]` line per statement; the
  parser drops a line citing nothing or any number not listed, unlabelled cited lines, repeats, and lines past N). Each
  statement carries its part (65 B1); `getCanonProse`/`getCanonAt` render `happened` only. Citations parse through
  `memory/citations.ts`, which 66 K2s `citedSummary` (`scripts/debug/lib/memoryReplay.mts`) now uses too (one parser).
- Readers (`getCanon`, `getCanonAt`, `getCanonProse`, the story-so-far block through `canonText`) keep a statement only when
  every cited row is live (not superseded, conflicted or quarantined), present, and its text as the resting view shows it now
  hashes to the hash stored at synthesis; then `restingLines` runs over the rendered text as before (65 I1 backstop). A
  folded or evicted fact still counts (true history). Strict on purpose: a member who holds the secret sees an arc whose text
  differs from the resting text, so the statement is hidden for that member too; a lifted secret hides statements citing
  the changed arc until the next pass (the input hash changed, so it rebuilds).
- D2: the prompt carries the previous statements still offered (every cited row supplied now, unchanged, and the text
  passing the resting filter), renumbered, with the four content rules. The pick hash (`canonPickHash` of the stored
  statements) joins the input hash as `basis`; the skip check uses the stored canon's own basis, so an unchanged input does
  not rebuild (65 I3). The canon derived record keeps the replaced canon (`previousCanon`, without `sources`) and lists the
  cited row ids as `inputs`.
- Rollback (`memory/reverse.ts`): a cited canon whose record was built at or after the point goes back to the oldest such
  record's `previousCanon`; then statements citing a row this rollback removed (entries, summary outputs, arcs) are dropped,
  no model call. A prose canon keeps the old rule (stale = null).
- Judge: `canonVerify`/`canonDraft` ask one question per statement (`verifyCanonStatements`, same request shape).
- E2a built (`memory.removalEvidence`, on): the knowledge scene pass asks for `[retire] <n> | "words copied from the
  scene"`; `memory/removalEvidence.ts` `readKnowledgeAnswer` retires only rows whose quote (2+ words, 8+ chars) is in a
  message of the window, exactly or folded (`foldedFind`); others are held = kept, journalled count-only ("knowledge retire
  held"). Deviation: "held as a conflict for the next read" is "kept; the next pass may retire it again with the scene's
  words" (no ConflictPair: the knowledge store has no conflict queue). Off = the old bare `[retire] <n>` line.
- Tests: `memory/citedCanon.test.ts` (12), `memory/removalEvidence.test.ts`, `runtime/secretCitedCanon.review.test.ts` (19:
  a statement whose own words restate nothing but cite a withheld row is absent from all four readers and the story-so-far
  block, negative control without the resting view; I1: a statement citing allowed rows that restates the secret is
  removed by the text backstop only, shown with a control; per-member view: kept-out member loses it, the knower keeps it;
  the previous pick in the prompt is the resting view, negative control), rollback ≡ replay property extended with cited
  canon passes building on the previous pick (`rollbackReplay.property.test.ts`, random cuts and middle deletes, 4 seeds,
  control that picks carry forward and a rollback restores one; removing the `previousCanon` restore fails 8 of them),
  `runtimeManager.test.ts` E2a row (bare and invented retire held, scene quote retires; the P2 test pins the switch off as
  control). Existing canon tests moved to cited replies or pinned to prose where they test the prose path.
- Docs: player guide (memory upkeep switches), story guide canon paragraph, settings copy and feature rows,
  `npm run docs:guide`, `npm run docs:settings`; `test/sessions/baseline-settings.json` names both switches.
- Size: `runtime/types.ts` 588 -> 587 lines; `memoryCoordinator.ts` stays at 560 effective (one getter in, `enabled` folded
  to one line); `extractionCoordinator.ts` shrank (knowledge parse moved to `readKnowledgeAnswer`). No baseline raised.
- Gates: `npm run gates:quick` green 336.7 s. Full: not finished: paused by the coordinator (owner quota) after test:replay ok 201.6 s and test-storybook:ci ok 439.6 s, killed in `test`; no full run yet.
- Live, no-model lane 76, frozen bundle e5258cda from this worktree (page reloaded), images/judge off, sprites off by default:
  - `plan09-arcs.json`, `v28-40-judge-consumers.json` (cited mocks; canonVerify drops the low statement, draft accept): pass
    x2 (`<so-lanes>/76/debug/runs/2026-11-28T16-38-40-498Z`, `...T16-42-18-425Z`; `...T16-39-43-328Z`, `...T16-43-03-198Z`),
    cleanup leaked none.
  - `v27-s11d-held-secret-canon.json` (cited mock with a statement restating the secret while citing an allowed row: every
    reader, the macro resting and with the kept-out member drafted, narrative, `/story recap` drop it; negative control
    after the secret is retired restates it): runs 1-4 FAIL at step 17 only, a stale UI check (the 29 rework moved the canon
    prose off `#so-player-overview`, and the launcher reopened another workspace page); the step now opens Play itself and
    checks the overview for secrecy only (82c7ad344); then pass x2 (`...T16-47-30-515Z`, `...T16-48-45-995Z`), leaked none.
  - Lane 76 bundle off and stopped afterwards.
- Not run (owed, final batch; floors in §Floors):
  - E1/D2 probe: `SO_CANON_PROBE_PAYLOADS=<so-lanes>/42/debug/v29gpu2/payloads.jsonl,<so-lanes>/pod2/narr/run1-control/payloads.jsonl,<so-lanes>/pod2/narr/run2-control/payloads.jsonl SO_CANON_PROBE_SERVER=http://127.0.0.1:<artemis port> npx jest src/memory/citedCanonProbe.test.ts`
    (9 recorded canon prompts there; add lane chats for more).
  - E2a probe: `SO_RETIRE_PROBE_PAYLOADS=<so-lanes>/pod2/narr/run1-control/payloads.jsonl,<so-lanes>/pod2/narr/run2-control/payloads.jsonl,<so-lanes>/pod2/narr/run1-p3/payloads.jsonl SO_RETIRE_PROBE_SERVER=http://127.0.0.1:<port> SO_RETIRE_PROBE_HELD_OUT=<dir>/held.json npx jest src/memory/retireEvidenceProbe.test.ts`
    (17 recorded knowledge prompts with existing rows), then Sol adjudication of `held.json`.
  - Real chat: `node scripts/debug/so-session.mts start T2-2 --lane <n>` on an `adolion-fresh` lane, Artemis memory profile,
    judge on, 30 turns, then adjudicate canon readers; the same chat with `memory.citedCanon` off for the canonVerify control.
  - Blind Sol rating of the Memory tab history, cited vs prose, >= 25 inputs.
- Merge note: 64 D1 (on `v3.0-57b4-64d`) touches `canonSynthesis.ts` `ask`; this branch rewrote the rest of that file.

## Resume point (2026-11-28, paused for owner quota)

- Done: E1 + 64 D2 and E2a built and committed on `v3.0-61-e1`; gates:quick green; no-model lane rows x2 green (lane 76 stopped).
- Next: `node C:/dev/backups/story-orchestrator/heavy.mjs so-61-e1 -- npm run gates -- --jobs=1` (no --resume), write its line
  into the record above; then the owed real-model rows in this record; E2b (ledger flips) after that.

### Final batch probes, 2026-11-28 (Vast 62882574, GPU 1 plain llama-server, master src)

- E1 + D2 replay probe (`SO_CANON_PROBE_PAYLOADS=<so-lanes>/42/debug/v29gpu2/payloads.jsonl,<so-lanes>/pod2/narr/run1-control/payloads.jsonl,<so-lanes>/pod2/narr/run2-control/payloads.jsonl SO_CANON_PROBE_SERVER=http://127.0.0.1:18088 npx jest src/memory/citedCanonProbe.test.ts`,
  `<so-lanes>` = `C:\dev\so-lanes`): 7 canon prompts parsed (this record counted 9), 44 statement lines, 44 kept: keep 1.00 (floor
  0.85), count 1.00 (0.8), words 1.00 (0.9), history 1.00 (0.95), carry 1.00 over 24 offered (0.6). **All probe floors met.** The D2
  correction check (<= 1 of 12) is not computed by the probe: owed (scorer not built).
- E2a replay probe (same server, the three knowledge payload files named above, held-out file
  `C:\dev\backups\story-orchestrator\final-batch-1128\e2a\held.json`): 11 prompts; control retires 66, quoted retires that resolve in
  the scene 0: **share 0.00 vs floor 0.6, MISS**; `[hiding]` retired without a resolving quote 0 (met); additions 188 vs 188 = 1.00
  (met); 35 held. Spot check (counts only): the held quotes copy the knowledge entry's own words, not the scene's, so the guard holds
  them as designed; the model does not follow the instruction. Switch stays on (owner rule), row reopens. Sol adjudication of the 20
  held items: owed (no pack tool; OpenAI quota refused at 21:43Z).
- E1 real chat (`so-session` T2-2, judge on) and the cited-vs-prose blind rating: not run (box lanes run without server plugins, so
  no judge; Sol quota). Owed.

## E2b-E2d removal evidence, built 2026-12-05 (branch `v3.0-x-removal`, Claude)

Owner 2026-12-05: continue with GPU-free rows. One trial switch `memory.removalHold` (Settings → Authoring → Prompt trials
`#so-authoring-removal-hold`), **default off** (decision Claude 2026-12-05: holding a removal changes what reaches the prompt and is not
a privacy-only guard, so the off-until-rated rule applies; one switch for the three stores to keep the main bundle small).
Logic in `memory/removalHold.ts`, reached through the trials kit (lazy chunk).

- E2b ledger flips: a new value for a live ledger key with a different value is kept only when one message of the scene window holds
  every content word of the new value (relation ends: the relation and the other party); otherwise the stored value stays and the
  journal says "N ledger change(s) held". First values and repeats are never held. Both ledger writers (shared read, ledger pass)
  pass their window. Deviation from the plan: no quote field. Decision Claude 2026-12-05: the E2a probe showed the model copies the
  stored row's words instead of the scene's (0 of 66 resolved), so E2b grounds the new value in the scene itself, no prompt change.
- E2c/E2d: found already true that every DELTA's evidence must resolve in the read window (`screenDeltas`, "evidence not in window"),
  for additions too. The row therefore adds the stronger bar: a relationship step down (`rel_*` with a step rule, lower value), a
  mood change from a set mood, or a value that would close an open quest as `failed` needs a quote of at least 2 words / 8 characters
  (E2a's bar); otherwise held at the extractor intake and journalled ("removal reading(s) held"). Raises are unchanged.
- Tests: `memory/removalHold.test.ts` (flips held/kept, relation ends, removals classified, one-word quote held),
  `runtime/removalHoldWiring.review.test.ts` (intake and coordinator with the switch on, off and absent).
- W-G2 arm `removalHold` prepared (`scripts/debug/lib/ablation.mts`, rubric in `ablationV2.mts`); plan 24 matrix row `removal-hold`.
- Floors (declared 2026-12-05, before any model output): W-G2 arm, Sol + Opus blind pairs N >= 48, no rubric item below -0.2; on a
  replay of recorded ledger passes (CPU, owed): held flips that Sol judges supported by the scene <= 0.2 of held flips.
- Main bundle: the two hooks and the setting cost ~360 B; with master d52438731 (1,299,771 B) the branch builds to 1,300,132 B,
  **132 B over budget**. Not merged; needs main-bundle room (owner/coordinator call) before a full gates run can be green.
- Gate record 2026-12-05: `npm run gates:quick` on 9c1b4d384: typecheck, lint, jest related, defect replay green; typecheck:test red (a nullable result in the new test), fixed in e92ed4f6f. Full `npm run gates` held until master carries the bundle trim (coordinator 2026-12-05). No ST, page or GPU.
- Full gates 2026-12-05 (Claude): `npm run gates` (no --resume) all green in 550.5 s on the merged branch. Merged to master as a97adc59a.

### E2a Sol adjudication, 2026-12-07 (Vast 64420351 GPU0, lane 38; no GPU used)

Claude. Input: the 20 held retires from the 2026-11-28 E2a probe (`C:\dev\backups\story-orchestrator\final-batch-1128\e2a\held.json`:
entry, the model's quote, the scene). No pack tool existed; a one-off script (not committed) asked `openai/gpt-6.2-sol` through opencode
(`askSol`, `scripts/debug/lib/e0LabelRun.mts`), 4 items a call, 5 calls, per item: does the scene itself show the entry no longer holds,
and is the quote in the scene. Answers in `C:\dev\so-lanes\38\debug\l38\61-e2a-sol\` (chat text, lane only).
- Floor (declared 2026-11-28): >= 0.5 of the 20 held retires judged not supported by the scene.
- Result: 18 of 20 not supported (0.90); quote found in the scene 0 of 20 (agrees with the probe's 0 resolving quotes).
- **PASS**: holding these retires was right in 18 of 20. The E2a share floor (quoted retires >= 0.6 of control) stays a MISS from
  2026-11-28; this row only says the held ones were mostly unsupported.
- Still owed in 61: D2 correction check (scorer not built), E1 real chat (T2-2, 30 turns, judge on) with Sol leak adjudication and the
  canonVerify control, the cited-vs-prose Memory tab blind rating (no pack tool). Not run here: about 2 h GPU plus tooling, outside this window.

### E1 real chat, 2026-12-07 (Vast 64420351 GPU0, lane 38)

Claude, coordinator's follow-up. Artemis 31B v1.1 (box GPU0 via 127.0.0.1:18088) for replies and every orchestrator role (memory
profile, inner on the other Artemis profile, both at 18088), judge on (TypeSafe through the lane's judge plugin, 480/min), thinking on,
staged master bundle 9b8fdd78 frozen for the session, images and sprites off.
- `node scripts/debug/so-session.mts start T2-2 --lane 38 --no-seed --orchestrator "Story Orchestrator (Memory RunPod|Inner GPU1)" --bundle staged`
  (session `test/sessions/T2/T2-2-3`, valid; `--no-seed` because the seed would put the lane's model URLs back off 18088), then
  `so-session.mts turns ... --max-turns n` over a lane-only line file (charter drive lines plus neutral lines): **30 real turns, 39
  boundaries**, one more turn failed on an empty reply (the first line file held a provocation note verbatim; rewritten and resumed).
  `so-session.mts stop`: exit 0, no problems, rubric rows left open (no human scoring).
- `memory.citedCanon`, `memory.removalEvidence`, `judge.uses.canonVerify` and `canonDraft` read back on. A page-side fetch log of
  `canonVerify`/`canonDraft` judge requests was installed after turn 1.
- **No canon pass ran in 30 turns**: 4 arcs, 0 resolved; the canon pass needs at least one resolved arc with a summary, so
  `memory.canon` stayed null, no `canonVerify`/`canonDraft` call was made (0 in `extras.judge.calls`, 0 in the fetch log), and
  `regenerateCanon(true)` returns false at that guard. The E1 floors that read a cited canon cannot be measured on this chat:
  - held-secret leaks in canon readers: measured on what the readers show without a canon. 36 held secrets; `getCanon` (fallback, 323
    chars), `getCanonProse` (1,406 chars), the story-so-far block resting and with each of 15 members drafted (157 chars each). Sol
    (`openai/gpt-6.2-sol`, one-off script, 6 calls) found **0 leaks in 18 texts**. Informational: no cited statement was among them.
  - Memory tab history after the first canon pass: no canon pass happened; the tab's prose source is non-empty (1,406 chars) from
    other memory, not from a canon. Not measured.
  - canonVerify drop share vs the prose control: **not measurable** (no canon pass in either arm; the control was not run).
- Still owed: a real chat long enough to resolve arcs (or a story that resolves one early), then the cited pass, the leak check on cited
  statements, the prose control (`memory.citedCanon` off, `regenerateCanon(true)` on the same state) and the drop shares from the
  judge answers. Not built: the D2 correction scorer and the Memory tab blind pack (skipped per the coordinator).
- Evidence: session `test/sessions/T2/T2-2-3` (private, for `sessions:archive`), lane `C:\dev\so-lanes\38\debug\l38\61e1\`.

### E1 cited canon on a resolved storyline, 2026-12-07 (Vast 64420351 GPU0, lane 38)

Claude. Same conditions as the E1 row above (Artemis 31B v1.1 at 18088 for replies and every orchestrator role, judge on, thinking on,
frozen bundle 9b8fdd78, images and sprites off). The T2-2-3 chat was continued, not replayed:
- `so-session.mts start T2-2 --lane 38 --no-seed --orchestrator "Story Orchestrator (Memory RunPod|Inner GPU1)" --bundle staged`
  (session `test/sessions/T2/T2-2-4`, valid), the T2-2-3 chat opened (`st-navigation open-group` + `open-chat`) and taken with
  `so-session.mts adopt`, then `so-session.mts turn ... --chat <T2-2-3 chat>` over a lane-only line file aimed at closing one open
  thread (preparing for and asking about the duel). **6 real turns** (boundary 39 -> 45); after turn 5 the read marked 1 of 4 open
  arcs `[resolved]` with a summary, and the **first canon pass fired at boundary 44** (cited, 4 statements: 1 happened, 2 fact,
  1 state; 52 words; no parser drops journaled; count cap 8). The line file was cut after turn 6; `so-session.mts stop` exit 0,
  no problems.
- Floors (declared 2026-11-28):
  - held-secret leaks in canon readers, Sol = 0: **PASS**. 59 held secrets (26 distinct by text and knowers) with their row text and
    knowers; 22 texts: `getCanon` (315 chars), `getCanonProse` (95), the story-so-far block resting and with each of 15 members
    drafted (389 each), and each of the 4 cited statements alone. `openai/gpt-6.2-sol` through opencode (`askSol`, one-off script,
    not committed, 4 items a call, 6 calls): **0 leaks in 22**, 0 unanswered.
  - Memory tab history non-empty after the first canon pass: **PASS** (`getCanonProse` 95 chars, the `happened` statement).
  - canonVerify drop share, cited <= prose control + 0.05: **PASS, thin** (n = 4 vs 5). Cited pass: canonVerify asked 4 statements,
    kept 4 (0.00 dropped; `extras.judge.calls` questionCount 4). Prose control: `so-session.mts setting ... memory.citedCanon false`,
    `regenerateCanon(true)` on the same state: 101 words, canonVerify 5 sentences, p 0.83-0.97, 0 below 0.5 (0.00 dropped). A
    second cited pass after setting it back on (`regenerateCanon(true)`): 4 statements, p 0.83-0.96, 0 dropped. Both arms drop
    nothing on this chat, so the floor says only that citing did not add drops.
- Correction to the E1 row above: its Sol leak check sent each held secret's phrasings as `[object Object]` (Sol's own answers say
  the secret definitions were unreadable), so its "0 leaks in 18" checked nothing. This row sends the secret text.
- Still owed in 61: the D2 correction scorer (not built) and the cited-vs-prose Memory tab blind rating (no pack tool; >= 25 canon
  inputs needed, this chat adds 1).
- Evidence: session `test/sessions/T2/T2-2-4` (private, for `sessions:archive`); lane `C:\dev\so-lanes\38\debug\l38\61e1b\`
  (`canon-cited.json`, `canon-prose.json`, `canon-cited2.json`, `collected.json`, `leak-sol/`, `loop.log`).
