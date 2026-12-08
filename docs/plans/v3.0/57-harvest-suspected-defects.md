# v3.0 57 — Harvest 2026-11-15: suspected defects (fixture first)

Status 2026-11-15: PLANNED, docs only, not scheduled. Source: `56-harvest-2026-11-15.md` §B and §H2. CPU only, no model.
Status 2026-11-27 (65 build order items 3, 4): B1 BUILT on `v3.0-57-n1` (reasoning + polish sites; audience `SourceRevision`
left open, below); B3 measured, count 0, closed with nothing built. B2, B4, H2 not started. Gate record at the end.
Status 2026-11-28: B2 (a) BUILT (on by default, rating owed), B4 fixture BUILT (both rows; fix waits for the live read), H2 BUILT
(after the census, shared step) on `v3.0-57-58-rest`, unmerged. Gate record 2026-11-28 at the end.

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
- As built 2026-11-27 (one key per site, not one shared `revisionOf`: `send_date` + text hash would end the reasoning
  staleness check and break the continue prefix, whose text grows):
  - reasoning: `send_date` + hash of the reasoning text (`runtime/reasoningRevision.ts`). A rewrite of `mes` keeps the key, so
    it still reads stale; a lower swipe's delete no longer moves the key.
  - polish continue prefix (shadow, stand-in): `ContinuedPrefixes` in `polish/ledger.ts`, the texts seen per `send_date`, longest
    one the continued text starts with.
  - polish ledger: a candidate is chat + id + `send_date` + start hash; `swipeId` is gone from `CandidateKey` and
    `writeMismatch` (`polishReplyText` writes the current `swipe_id` at write time). `PolishRecord.swipeId` in the ring stays
    as a record of what ran, never a key.
- Open (decide separately, 65 W1): the audience contract's `SourceRevision.swipeId` is unchanged. Sites: `memory/audience.ts:45-46`,
  minted at `memory/promises/impl.ts:113`, `memory/arcThreads.ts:44`, `memory/witness/contract.ts:41`,
  `runtime/yourMove.ts:16` `messageRevision`; read at `memory/recall/cacheKey.ts:17`, `runtime/talkControl.ts:23`,
  `memory/audienceRules.ts:57` (`mayAdd`). Also on the swipe number, same class: `extraction/chatRows.ts:7` (the read window's
  `swipeId`, which feeds witness spans) and `runtime/emptyReply.ts:104` (the one-retry guard; a decrement there can at most
  allow or skip one retry). After a lower swipe's delete an open promise's source reads changed and `mayAdd` fails closed
  (safe, loses the reminder). Choice for the owner: keep fail-closed, or key audience identity on `send_date` + hash and
  accept that an edit and a swipe-delete look alike.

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
- Measured 2026-11-27: **count 0, closed, nothing built.** Scan of the private `so-sessions` archive at its HEAD (`f8da13898`),
  every `.json`/`.jsonl` blob (113,147): 1,341 unique assistant chat rows (`send_date` + `mes`; 762 with reasoning, 579
  without). Rows with the template's closing tag `<channel|>` in `mes`: 0; with it and empty `extra.reasoning`: 0; with the
  opener in `mes`: 0. The tag does occur in the archive, only in raw backend records (controller `replies.jsonl`, bench
  `rows.jsonl`, blind packs) and in settings/payload dumps, never in a parsed ST row. Counts only; script kept outside the repo.
  Reopen if a live session shows it.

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
- Audience `SourceRevision.swipeId` (open item from the B1 build): keep it as is. It fails closed (an open promise loses
  its reminder after a lower swipe is deleted), which is the privacy-safe side; no change.

## Decision 2026-11-28 (delegated by the owner to the coordinator)

- B4: option (a), a `flashback` marker in the read contract, before the live read. A flashback leaves story time unchanged; a real skip
  still steps. Option (b) is dropped (65 G2: an absolute part cannot separate the two).

## B4 (a) declared floors (2026-11-28, before any measurement; G8)

- Deterministic (jest): the `57 B4` rows (flashback marker leaves time; real skip steps and arrives; the marker cannot be authored or
  named as a time); the marker survives the K4a deltas pass and the parse; a story without a clock renders the read prompt unchanged
  (the change is inside the compiled clock quality only).
- RM, live suite `--set time` x2 (same lane, read profile and frozen bundle): `--expect-count 5`, all five fixtures pass in both runs.
  `timewindow05` (pure flashback, no present cue) passes only on `life_time_read = "flashback"`; any clock time there is the B4 defect.
  `timewindow04` (flashback with a present cue) stays `morning`. timewindow01-03 unchanged. Below floor: recorded, never retuned; the
  marker stays (owner rule) and the row reopens with the failing reads.
- The extractor and memwave sets are not rerun for B4: their stories have no clock, so their prompts are byte-identical.

## Gate record (2026-11-27): B1 built, B3 measured

Branch `v3.0-57-n1` (worktree `C:/dev/so-57-n1`, from master `4474e70b9`), with 65 N1 (record in 52). Not merged.

- B1, tests first, each failing on master before the fix:
  - `runtime/reasoningRevision.test.ts` (2): shared `send_date`, survivor keeps its reasoning (master: stale); own
    `send_date`, a rewrite after the delete still reads stale (master: missed).
  - `polish/ledger.test.ts` (4): a candidate opened before a lower swipe's delete still writes and dedups (master:
    `write-mismatch`); `ContinuedPrefixes` finds the continued text after the delete, never a text it does not continue,
    longest wins. The old assertion that a bare `swipe_id` change is a mismatch was the defect; it now changes the text too.
  - `runtime/polishShadow.review.test.ts` (1): a continue after the delete records the suffix window (master: no record).
  - `runtime/polishStandIn.review.test.ts` (1): a continue after the delete polishes the suffix (master: skipped).
- B1 live, no-model lane 44, frozen bundle `45c6ea15` (this branch), `test/scenarios/v30-57-b1-swipe-delete.json` (a narrator
  reply, two swipes arriving as ST emits them, shared `send_date`, real `/delswipe 2`, then a continue):
  - run 1 PASS, run 2 PASS (`The clerk leans on the counter. *She grins again.*`, skipped 0, written +1).
  - Control on the staged pre-fix bundle `60660cf4`: FAIL (`skipped: 1`, suffix not polished), as expected.
  - Reasoning has no page handle without a model call (its readers are the inner beat and the memory read); it is proven in
    jest only. Deviation recorded.
  - Lane prep and restore as in 52's N1 record (no-model re-applied, `settings.json` restored byte-identical, lane stopped).
- B3: count 0 (above), nothing built, no live gate (plan rule).
- Gates: `npm run gates:quick` green 288.9s. Full: `node C:/dev/backups/story-orchestrator/heavy.mjs p57n1 -- npm run gates -- --jobs=2` (no `--resume`, Storybook included) on `4dfeb1ad1`: **all green in 744.5s**, 11 steps (test:replay 148.2s, test 425.0s, test-storybook:ci 586.2s, typecheck, build, test:debug, typecheck:test, debug:typecheck, test:plugin, test:release, lint). The records were added after that run (docs only).

## Gate record (2026-11-28): B2 (a), B4 fixture, H2

Branch `v3.0-57-58-rest` (worktree `C:/dev/so-57-58`, from master `e8358e7a5`), with 58 H3 (record in 58). Code commits
`38443b06b`, `021b1923e`, `25177f764`, `294c4e166`. Not merged. B1, B3 were already on master (`149a40549`); nothing redone.

- B2 (a), polish targets (65 §3), on by default:
  - Fixture first: `runtime/polishShadow.review.test.ts` "57 B2 (a)" (3): a narrator whose only repetition is "not X, but Y" in
    the newest reply and two earlier ones; master: no ring row (`skip: "no-finding"`), red before the change.
  - `stagecraft/repetition.ts` `constructionSpans` (same loop rule as the report: newest reply plus two of the window), each
    distinct matched text once; `MemberRepetition.constructionSpans` (`runtime/delivery/mine.ts`). `polish/windows.ts` finding kind
    `construction` (`PolishTargets.constructions`, matched through `phraseSpans`, so window logic is unchanged); prompt lists it under
    "Repeated phrases to vary" as "a stock construction this character keeps using". Only shadow polish reads it: the delivery
    note (`repeatedPhrases`) is unchanged, so no play prompt moves.
  - Switch: polish feature control `constructions`, setting `characters.polishConstructions` (on; story policy
    `features.polish.constructions`), copy, Features row text, guide topic `story-polish` (+ compact twin), `docs:guide`,
    `docs:settings`, session baseline settings.
  - Unit rows: `repetition.test.ts` (3), `prompt.test.ts` (1).
  - Live, no-model lane 81 (seeded `--fresh --slim`, `SO_LANE_OFFLINE=1`; frozen bundle `a3a7d981` from this worktree),
    `test/scenarios/v30-57-b2-construction-polish.json` (three `/sendas` narrator replies, planted polish answer, polish switched on in
    memory for the run and put back in the same step): run 1 PASS
    (`<so-lanes>/81/debug/runs/2026-11-28T12-13-39-241Z-so-scenario-run`), run 2 PASS (`...T12-15-52-993Z-so-scenario-run`); ring row
    `construction` "not fear, but", verdict accepted, chat untouched.
  - Red control, staged master bundle `591bd64f` (page reloaded first): step 8 FAIL, ring empty
    (`...T12-29-42-810Z-so-scenario-run`). An earlier control run without the reload ran this branch's code and is void
    (`...T12-27-26-277Z`).
  - Owed: the blind rating (G1 floor: the approved bar, `00-overview.md` §Owner decisions 2026-10-26 4, ≥ 25 real prompts, no
    category below -0.2, flags ≤ control + 2), real polish model. Not run (RM).
- B4, fixture only (65 §2 step 22; the fix waits for the live read, step 24):
  - `engine/life/clock.test.ts` "57 B4" (3): anchored at morning, one reply narrating a flashback and one a real skip, both with the
    read `night`. Flashback leaves story time unchanged: `test.failing` (red today, it moves one part; flips when the fix lands).
    Real skip steps one part a boundary and arrives: green. Both give identical time keys, 3 of 4 parts ahead: code alone cannot
    separate them, so option (b) (ignore a read over half the cycle) would also drop the real skip (65 G2).
  - Existing live evidence: live-suite `timewindow04` (flashback with a present-time cue) expects the present read and passed
    (v2.9 13 C4). The B4 case, a scene told wholly in the past with no present cue, has no live-suite fixture yet.
  - Owed: the live read (RM), which decides between (a) a read-contract flashback marker and (b).
- H2, after the census (65 W2), shared step:
  - Census of model-JSON consumers in `src/` (server plugins parse protocol envelopes, not model text; out of scope):
    - through `normalizeJsonText` (`utils/json.ts`): `copilot/agent/ask.ts:106`, `copilot/agent/parse.ts:15`,
      `copilot/characterTutorial.ts:152`, `copilot/parse.ts:30,50`, `generation/encounters.ts:75`, `generation/parse.ts:87,123`,
      `runtime/briefingDraft.ts:71`, `generation/living/parse.ts:47` (then `repairJsonObject`);
    - own substring parse: `image/prompt.ts:116`, `memory/e0Labels.ts:117`, `sprites/liveHead/synthesis/visionLandmarks.ts:22`;
    - native tool-call arguments: `services/stHost/profileToolBridge.ts:21`;
    - not model JSON (left alone): `extraction/parse.ts:89` (one value token of the line contract, trimmed), studio/user input
      (`AgentWizard`, `GameFields`, `PosesList`, `QuestResolutionsPanel`, `io.ts`), storage and host reads.
  - `foldJsonSpaces` (`utils/json.ts`): NBSP, U+1680, U+2000-200B, line/paragraph separators, U+202F, U+205F, U+2060, U+3000, BOM
    outside string literals become an ASCII space; strings byte-exact (escapes tracked); text with none is the same string.
    Applied in `normalizeJsonText` (every consumer above it) and at the four other sites; `repairJsonObject` folds too and reports
    "decorative spaces replaced".
  - Tests: `utils/json.test.ts` (3, new), `jsonRepair.test.ts` (7 rows), `e0Labels.test.ts` (1). Red before (9 failing).
  - No live gate: a pure parse step (plan rule; no prompt or reply changes).
- Gates: `npm run gates:quick` RED twice (lint max-len x2 and codeHealth S5; then a component's static STAPI import broke
  `playerSurfaces.review.test.ts` (top-level await), made lazy), then green in 221.4 s. Full: `node C:/dev/backups/story-orchestrator/heavy.mjs so-57-58 -- npm run gates -- --jobs=1` (no `--resume`, Storybook included) on `294c4e166`: **all green in 794.6s**, 11 steps (test:replay 96.1s, test-storybook:ci 266.4s 1201 passed, test 238.2s 12285 passed 4 skipped, build, test:debug, typecheck, typecheck:test, lint, debug:typecheck, test:plugin, test:release). Two earlier full runs were RED on real defects, not flakes: run 1 on `021b1923e` test-storybook:ci (axe color-contrast on the raw `so-link-btn` outside the author console scope; 12 plays in OpenInEditor/StagecraftPanel/WorldInfoGatingGroup, plus the gating story's text matcher), fixed in `25177f764` (kit ghost Button); run 2 on `25177f764` test (errorCopy guard: a silent `.catch`), fixed in `294c4e166`. The records were added after the green run (docs only).
- Deviations: B2's live polish answer is planted (plumbing only, per the real-LLM rule the rating stays owed). B4 adds no code by
  design.

## Gate record (2026-11-28, final batch on Vast 62882574): B4 (a) live read

- Real model: Artemis 31B v1.1 on a plain llama-server (GPU 0 of Vast 62882574, the memory stage 1/2 line), lane 91
  (`SO_LANES_ROOT=D:/so-vast-lanes`, plain seed, server plugins off, images/sprites off), frozen bundle `68a3da82` (master src,
  built in `C:\dev\so-final-batch-harness`). Command x2:
  `node scripts/debug/st-lanes.mts run 91 --bundle C:/dev/so-final-batch-harness -- scripts/debug/so-live-suite.mts run --set time --expect-count 5 --no-stop --arm final-b4-r<k>`.
- Both runs, prompt fingerprint `ebef4f5d`: timewindow01 `night`, 02 `afternoon`, 03 `evening`, 04 `morning` PASS; **timewindow05 FAIL**
  (read `night`, expected `flashback`). deltas 4/5, rejected 4/5 (floor 0.9) each run.
- Floor (all five pass in both runs; 05 only on `flashback`): **MISS x2**. The pure flashback is still read as a clock time, the B4
  defect. Per the declared rule the marker stays (owner rule) and the row reopens with the failing reads (reports
  `D:/so-vast-lanes/91/debug/*so-live-suite-final-b4-r{1,2}-report.json`, archived to so-sessions `final-batch-1128`).

### Triage 2026-12-07 (Vast 64420351 GPU0, lane 38): B2 rating not run

Claude. Still owed. The G1 bar needs >= 25 real prompts where shadow polish got a `construction` target; the long 2026-11-30 playtest
chat (341 replies) has no polish ring (`characters.polish` was off there), and the construction loop (newest reply plus two of the window)
is rare, so collecting 25 targets means a polish-on play run of unknown length on the GPU, then raw vs polished pairs for Sol. Needs a
pre-count on a corpus (CPU: how many windows meet the loop rule) before a GPU window is booked.

### B2 construction pre-count, 2026-12-07 (CPU only)

Claude, on the coordinator's order (count first, run only if >= 25 prompts exist or can be made in < 1 GPU-h).
- Method: one-off script (not committed) over every lane copy of a group chat dated 2026-11/12 and >= 300 KB under `C:\dev\so-lanes\*`
  (largest copy per file name): replies grouped per speaker in order, narrator-named speakers with quoted speech removed (the
  `withoutQuotes` rule for omniscient members, approximated by name), and `constructionSpans` (`src/stagecraft/repetition.ts`, the B2 loop
  rule: newest reply plus >= 2 of the 6-reply window) asked after each reply. A firing reply = one polish prompt with a `construction` target.
- Counts (firing / replies): 2026-11-29 playtest 1 / 340; 2026-11-30 (first chat) 6 / 65; 2026-11-30 long playtest 11 / 341; 2026-12-06
  playtest 0 / 139; 2026-12-07 sun-ruins chat 0 / 33; smaller chats 0. **Total 18 of ~918 replies (about 2 %).**
- Verdict: below the 25 prompts the G1 bar needs. At ~2 % a further 7 need ~350 more replies, several GPU hours: not run (cap < 1 GPU-h).
  Still owed; the 18 existing points could seed a later run (polish model over each, raw vs polished pairs) once more play exists.

### B2 construction recount, 2026-12-07 (CPU only)

Claude. Same method as the pre-count (lane group chats dated 2026-11/12 under `C:\dev\so-lanes\*`, largest copy per file name, narrator
quotes removed, `constructionSpans` loop rule after each reply), re-run after the lane 38 E1 turns (one-off script, not committed).
- Total **18 firing replies of 1,270** (was 18 of ~918 plus small chats): the continued 2026-12-07 T2-2 chat (45 replies) and a
  2026-12-07 lane 66 chat (40 replies) add 0.
- Verdict: still below 25; the blind rating was not built or run. Still owed.

### B2 construction recount after the corpus run, 2026-12-08 (CPU only)

Claude. Same method (lane group chats dated 2026-11/12 under `C:\dev\so-lanes\*`, largest copy per file name, narrator quotes removed,
`constructionSpans` loop rule after each reply; one-off script, not committed), after the plan 84 "Corpus run 2026-12-08" (T2-1 lane 64,
92 replies; T1-5 lane 65, 78 replies; T1-4 lane 38, 47 replies).
- Total **18 firing replies of 1,336** (all chat sizes; 18 of 1,146 in chats >= 300 KB). The three new chats add **0 of 217**. The lane 38
  chats of the earlier recount are no longer on lane 38 (re-seeded since), so the denominators are not comparable; the firing count is.
- Verdict: still below 25; the blind rating was not built or run. On this evidence the loop is rarer on fresh play (0 in 217) than in the
  11-29/11-30 playtests (18 of ~750), so more play alone is unlikely to close it soon. Still owed.
