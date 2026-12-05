# Plan 01 — v2.7 carry-over: owed acceptance and model-driven carry-in

**Status (2026-10-07): the v2.7 follow-up plan (split, owner 2026-10-07).** Its measurement-only items run in v2.7 39
stage B1 on the same pod (39 §B1 rows from v2.8 01); C4's live checks run in 39 C5; §A runs in 39 C5 and §C was built
as v2.7 33 W1. What stays here is build work and model experiments: C12 batching, C11-F2, C11-F7, C11-F1, the C3 fix,
§D, §E's gate lift + Studio control, §F, §G. Nothing here is built or run yet (written 2026-10-03, items decided by the
user then). Overview: `00-overview.md`.
**Gate tiers** (00-overview §Gate taxonomy): implementation D (R4 lift, C12 batching, C11 F2/F7, any C3 fix);
acceptance RP, CL and LI per row.

## Why

v2.7 now runs real-model acceptance itself (v2.7 39, re-scope 2026-10-07), so the owed rows and the measurements moved
there. This plan keeps the work that a 39 result unlocks, built after v2.7 freezes. It depends on 39:

| Here | Needs from v2.7 39 |
|---|---|
| C3 fix (if any) | B1-C3: the recorded cause per timeout (4000 ms budget, plugin queueing or provider) |
| C12 batching | B1-C12: lore-select requests per turn (the "before" count) |
| C13-b digest build | B1-C13b: W4 (b) PASS (or the row's absence recorded at 39 B0) |
| §E R4 gate lift + Studio control | B1-R4: the 16 pairs rated, preference and p95 latency |
| §G session | 39 C5 runs 33 W2 on the same over-steer card shape; this plan's card and contract stand |

A row here closes only with its acceptance tier green.

**C13-b was built on 2026-10-13 under the owner's override of the B1-C13b condition** ([40](40-build-now-no-gpu.md)); its record is "C13-b curator digest: Gate record" below. Its real curator calibration is still owed.

## A. Owed acceptance of merged v2.7 work

**Absorbed (2026-10-07): every row below runs in v2.7 39 C5 (O-rows) from zero; kept here as history.** A row 39 records
as failed comes back here only by the user's decision (39 rule 8).

Source: each plan's gate record. Tier D rows are owed live checks that need no model. They close in v2.7 when its live
gate runs, and are listed here only so nothing is lost. If v2.7 freezes without them, they become v2.8 rows.

| # | Built in | Owed check | Tier | Source |
|---|---|---|---|---|
| O1 | v2.7 01 docs | fresh install (adolion-fresh lane, our settings cleared) reaches a first real reply using only in-app guidance | RP (or a CL profile, named in the record) | `v2.7/01-docs-and-in-app-guidance.md` §Gates "Live", §Not run |
| O2 | v2.7 01 docs | `assert-player-clean` with Help open, Show-me landings, the settings-header "?", the inline legend | D | same, §Not run |
| O3 | v2.7 02 C6 | one real image cue on a beat with and without `player_name` (no internal checkpoint name in the prompt) | LI + CL (director profile) | `v2.7/02-v26-carry-in.md` §Gate record C6–C10 |
| O4 | v2.7 02 C7 | fired vs unfired `Appearance:` entry: only the fired one reaches the image prompt | LI + RP (lore must fire in real play) | same |
| O5 | v2.7 02 C8 | `illustrate: false` beat produces no automatic cue; a chapter look override applies | LI | same |
| O6 | v2.7 02 C9 | narrator/system member gives no card-description look | LI | same |
| O7 | v2.7 02 C10 | one real curator pass on a story with `stagecraft.exclude`: the excluded entry is never shown or written | CL (curator profile) | same |
| O8 | v2.7 02 C2 | group story with a held `[hiding]` row + Summarize/chat vectors on → row and `#so-hud-setup` in player mode, clear when off. After the K1 fix (v2.7) the player copy must be identical with and without held secrets | D (seeded row) | `v2.7/02-v26-carry-in.md` §Gate record C2; review K1, F34 |
| O9 | v2.7 08 warning | `fix` overlay + harvest on → row, HUD chip and harvest line after 5 real replies, in player and author view; `thinking` overlay → none | RP | `v2.7/08-thinking-per-story.md` §Gate record |
| O10 | v2.7 10 option C | edit the newest reply in a playing chat → pipeline `catching-up` until the re-read audit lands | CL (read role) | `v2.7/10-sp2-recommit-v2.md` §Gate record |
| O11 | v2.7 09 commitment | `so-journal.mts show` on a held commitment row from real play | CL | `v2.7/09-commitment-double-negatives.md` §Gate record |
| O13 | v2.7 02 C1 | the SP5.b story-owned scenario in real replies (the scenario reaches the prompt and the reply follows it), beyond v2.8 16's C1–C5 dry-run plumbing (tier D there); the real-reply acceptance of SP5 (decided by the user 2026-10-03, as recommended) | RP | `v2.7/02-v26-carry-in.md` C1; v2.8 16 |
| O13b | v2.7 02 C1 | wizard/agent model input changed by C1: the guide topic list gains `scenario`, the `experimental-effects` topic text changes, `setCheckpointEffects` tool doc names `scenario`. Acceptance: one agentic-wizard authoring run on a cloud profile proposes a valid `effects.scenario` when asked and never otherwise (W1-style checks, ×2) | CL (authoring profile) | `v2.7/02-v26-carry-in.md` C1 |
| O16 | v2.7 03 (D5) | wizard/agent prompt line changed: every story needs its group, one-member rosters included (`agent/prompt.ts`, `finish.ts`). Acceptance: one agentic authoring run for a one-character story creates/asks for a group with that member (and the narrator when the story has one), ×2 | CL (authoring profile) | `v2.7/03-group-chats-only.md` §Gate record |
| O14 | v2.7 02 C13 | promoted SP8 curator tiers under a real curator pass (C13-b covers prompt changes only) | CL (curator profile) | `v2.7/02-v26-carry-in.md` C13 |
| O12 | every merged v2.7 plan | its own "Live: NOT run" line, as recorded at merge | per row | each gate record |
| O15 | v2.7 07 A7 briefings | independent second-model content review of every story and Saga chapter briefing (spoiler terms beyond `check_player_copy.py`, agreement with the authored player copy); rater named in the record, never the user (rule 11). v2.7 closes A7 on its deterministic checks only | CL (second-model rater) | `v2.7/07-adolion-campaign.md` A7 |

The v2.7 close-out walks its gate records and adds any row missing here before v2.7 freezes.

## B. Carry-in from v2.7 02 (model-consuming)

| # | Item | What | Tier | Gate |
|---|---|---|---|---|
| C3 | **Warden and lore-check timeouts — fix** | pooled over the playtest, warden calls timed out 7.2% and lore-check calls 3.9%, both above J2's 1-in-50 bar. **The cause measurement moved to v2.7 39 B1-C3** (2026-10-07). Here: the fix the recorded cause calls for, nothing tuned before it; none if B1-C3 passes ×2 | D impl; CL (TypeSafe) acceptance | formal `so-judge timeouts` ×2 after the fix (was v2.6's owed R4); the floor stays 1 in 50, never retuned |
| ~~C4~~ | **Separate-arm live checks — moved** | no code owed (the separate arm was built in v2.6 04 §L7). Live checks moved to v2.7 39: R4 latency in B1-C3, R6 and G-L7 J8 on/off as C5 rows C4-R6, C4-J8 (2026-10-07) | — | v2.7 39 |
| C12 | **Lore select costs 5 judge requests per turn — batching** | campaign lab finding C11. **The per-turn count moved to v2.7 39 B1-C12** (2026-10-07). Here: batch the questions into fewer requests (v2.8 13 notes extra questions on an existing call cost almost nothing) | D impl; CL | floors: lore-select answers unchanged on the frozen fixture; requests per turn recorded after, against B1-C12's before |
| C11-F2 | **`commit_evidence` per value** | today per quality, not per value (campaign F2). Commitment semantics change (Sol split item 3) | D impl; CL acceptance | its own short plan section first (problem, floor, gate); then jest + the live suite's commitment fixtures |
| C11-F7 | **Chain voice ignores `no_repeat`** | model-driven chain behaviour (campaign F7) | D impl; RP acceptance | own plan section first; acceptance in the final suite |
| C11-F1 | **Judge-typed evidence cut to 160 chars** | evidence handling (campaign F1) | assign after its plan | Sol split item 3: its downstream acceptance effects must be stated before it is placed. Display/journal parts go to v2.7 |
| C13-b | **SP8 digest or prompt changes — build** | exact promotion of the measured tiers/spans is v2.7 02 C13 (deterministic). **The W4 (b) digest measurement moved to v2.7 39 B1-C13b** (2026-10-07). Here: build the digest or prompt change only after B1-C13b passes ×2 | D impl; CL | the SP8 floors from `v2.6/03-sp8-restated.md`, re-run on the built change, never retuned |
| ~~C14-b~~ | **Enlarged extraction inputs — moved** | already a v2.7 39 C5 acceptance row (acceptance, not a measurement); not repeated in B1 | — | v2.7 39 C5 |

### C3 fix: Gate record (2026-10-09, branch `v2.8-warden-timeouts`)

Finding F-B1c-2 (v2.7 39). The floor stays 1 timeout in 50 per use and the warden budget stays 4000 ms
(`CONTINUITY_TIMEOUT_MS`). Neither was changed.

**Cause per timeout.** These are the warden and lore-check (`wardenLore`) timeouts of the three B1 C3 plays: the 3090
local variant (2026-10-08), B1 attempt 2 run 1 on the pods, and the restarted pod run. The calls come from
`so-b1-judge-causes` (`calls.jsonl`) and the journal tail. Consolidation windows come from the `so_consol_<ms>`
collection names in each lane's ST `server.log`.

| Run | warden | wardenLore | ST busy with our consolidation embeddings | page stall after the answer arrived | queued behind a page-aborted call, or TypeSafe 429 retries |
|---|---|---|---|---|---|
| 3090 local variant | 7 / 118 | 2 / 114 | 9 | 0 | 0 |
| attempt 2 run 1 (pods) | 7 / 114 | 3 / 108 | 8 | 2 | 0 |
| pod restart | 11 / 151 | 3 / 141 | 10 | 0 | 4 |

Each timeout falls into one of these three classes:

1. **ST busy with our consolidation embeddings (27 of 33).** The call started 6–3,782 ms after a consolidation pass
   opened its scratch collection. ST computes `transformers` embeddings on its own Node thread: `src/transformers.js`
   sets the wasm backend to `numThreads = 1`, and the work ran at about 130 ms per text. A pass embedded the whole group
   in one insert, then ran three parallel band queries per entry. The judged walk then did the same work a second time
   for `wider`, which differs only in a Jaccard threshold. So the plugin did not get to serve the request: in the
   samples its served count did not move for 4 s.
   - On the 3090, warden calls that started inside a consolidation window timed out 7 times in 14. Calls outside one
     timed out 0 times in 104.
   - A probe on an idle lane (`probe.js`) measured the stall directly. A judge call with nothing else running took
     about 250 ms. During a 40-text insert it took 5,336 ms, and ST did not answer a `/status` ping for 5,225 ms.
     During three parallel queries a judge call took 1.1–1.8 s.
2. **Page stall after the answer arrived (2).** The plugin answered in 2.6–2.9 s, but the page did not get to read the
   answer until after 5 s. The page's budget timer then fired late and won the race.
3. **Queued behind a page-aborted call, or TypeSafe 429 retries (4).** A call the page had given up on still held one
   of the plugin's two per-user slots until TypeSafe answered (up to 10 s), so the next warden call queued behind it.
   During the same stretch TypeSafe returned 429s (5–15 busy answers), and one call was retried.

None was caused by request size: the warden request was 0.6–6.8 K state chars, far under the TypeSafe limits. None
was the provider's latency tail either: on the scored runs provider p95 was 2.45 s (3090) and 2.75 s (attempt 2), inside
the 4000 ms budget.

**Fixes** (each with a deterministic test):

| Commit | Fix | Test |
|---|---|---|
| `dca285e5` | Judge plugin 1.7.0. When the page closes a call, the plugin cancels the upstream request and frees the slot. A closed request also leaves the plugin queue (counted in `served.cancelled`, not as a refusal) and skips the 600 ms retry. The page now expects plugin 1.7.0. | `plugin.test.mjs`: four F-B1c-2 cases plus a control; three of them fail on the old plugin. |
| `8b46324f` | Consolidation's vector requests wait while any judge call is open (`JudgeRuntime.whenIdle`, at most 15 s per wait, `runtime/vectorYield.ts`). Inserts go 4 texts per request, the three band queries run one at a time, and the judged walk reuses the single embedding pass (`buildConsolidationMatches`). | `runtime/wardenVectorCollision.review.test.ts`, with a control in which the same pass reaches the server while a warden call is open. Ownership census rows updated. |
| `44bade38` | A judge budget timer that fires more than 250 ms late, because the page itself was blocked, waits once more for 1000 ms. This applies to both `askJudge`'s race and the transport's abort (`budgetTimer`). A timer that fires on time still times out at the budget. | `judge/stallGrace.test.ts`, with an on-time control. |

**Live (owner's RTX 3090).** Controller `:18888` profile `fast` (32K, 1 slot, GGUF v1m), lane 10 seeded fresh with
`adolion-fresh` (images and sprites off), ST `max_context` 32768, judge share 3. The play is the C3 journey from
2026-10-08: SP6 saga, control arm, the shipped judge uses, warden `auto`. The scripts are `c3-run.sh` and
`prep-local.sh`, copies of the b1c ones. These runs are diagnostic and never fill a manifest slot.

| Run | Build | Turns | warden calls / timeouts | wardenLore calls / timeouts | `so-b1-judge-causes score --row B1-C3` |
|---|---|---|---|---|---|
| before: 3090 local variant, 2026-10-08 | `2e9ae27b` (bundle `a52734d6326e`) | 80 | 118 / 7 | 114 / 2 | FAIL |
| after fixes 1 and 2 | `8b46324f` (bundle `d618f1c430c1`) | 75 | 118 / 1 | 112 / 1 | PASS |
| after all three fixes | `44bade38` (bundle `a6be919c6438`) | 71 | 114 / 0 | 111 / 0 | PASS |

- **Inside consolidation windows:** warden timed out 7 / 14 before, then 0 / 9 and 0 / 9 after.
- **Residual timeouts in the middle run:**
  - Warden timed out at 5,475 ms although its answer had arrived at 2,869 ms (page-stall class). Fix 3 covers this.
  - wardenLore was never served within 4 s while nothing else was in flight and no consolidation was running. The
    data cannot attribute this one, because the samples carry no server-side timing.
- **Final run:** three answers arrived past the budget and were kept: warden 4,920 ms, wardenLore 5,520 ms and scene
  5,272 ms.
- **Not touched here:** director timeouts (36 of 155 in the middle run; budget 1500 ms against a p50 of about 960 ms).
  This is a separate use and outside this item.
- **Second ×2 leg:** still owed. The C3 gate (`so-judge timeouts` ×2) is two runs on one build; this record has one
  run on each of two builds.

Private evidence is in `test/sessions/evidence/phase-c/c3fix-2026-10-09/`, ready for `npm run sessions:archive`: the
calls, journal, score records, lane server logs, probe results and the attribution scripts and output.

**Gates.**

- `npm run gates -- --no-storybook` on `44bade38`: all green in 362.6 s. The steps were build, typecheck,
  typecheck:test, test:debug, debug:typecheck, lint, test:plugin, test:release, test:replay and test. jest ran 609
  suites, 7,062 passed and 1 skipped. Storybook was skipped (`test-storybook:ci`).
- `npm run typecheck:test`: clean.
- The first gates run, on `8b46324f` before the version pin was bumped, was red at `pluginVersionCheck.test.ts`: the
  page still expected judge plugin 1.6.0. `src/utils/pluginVersions.ts` now expects 1.7.0 (in `dca285e5`).

### A3 Gate record (WIP 2026-10-10, stopped on owner quota, gates not run)

Done: C12 per-scene lore score memo (`runtime/loreSelect.ts`, tests), C11-F1 rating guard on the whole source message, C11-F2 per-value `commit_evidence` (schema, validator, guard, Studio field + story, guide text). In progress: C11-F7 (`talkControl.ts` edited, 2 talk tests red). Next: fix F7 tests, R4 story-level `reasoning` + Studio control, C13-b measurement arm, plan sections, docs:guide, gates.

### A3 Gate record (2026-10-11, B1, branch `v2.8-carry-over`)

Built (all deterministic, default on):

- **C11-F7 chain voice** (`runtime/talkControl.ts`). A chain no longer repeats a voice while `no_repeat` is on (the default):
  - the judge, director and scripted paths all resolve the next voice through the same narrowed candidate pool; a voice already used, or one that is no longer a candidate, ends the chain;
  - `no_repeat: false` keeps repeats up to `max`.
  - Yield to the player is unchanged and now also covers the first decision: `intercept` re-checks that its chain is still the live one after the decision answers, so a player line during that wait ends the chain and nothing is started or journaled. A failed trigger ends its own chain.
  - The two red tests were two chain tests whose scripted judge answers repeated a voice (`Finn` twice). They now state `no_repeat: false`, because they test repeat sequencing, not the default.
  - New tests: scripted duplicate ×`no_repeat` true/false, a judge naming a used voice cannot bypass the pool, a player line during the first decision (`talkChainYield.review.test.ts`). The existing `talkChainYield` and `voiceStart` cases are unchanged and green.
  - Guide topic `talk-control` updated (docs:guide, docs:settings run, no drift).
- **C12** per-scene lore score memo (key now names the window and the scannable entries). **C11-F1** rating guard on the whole source message. **C11-F2** per-value `commit_evidence` (schema, validator, guard, Studio field, guide).
- **§E R4.** Story `reasoning` default (schema, validator, Studio "Reply thinking" select with a `low` + talk-control warning); `armFor` resolves checkpoint, then story, then install; the `spikes.reasoningEffect` override is on by default, as the owner's rule for built features requires, below its floor and unmeasured.
- **C13-b measurement arm.** `runtime/curatorIndexArm.ts` (title index for entries outside the scene, full text for the 16 best matches, edits to title-only entries refused), wired into `so-role-calibration --curator-index-pad <file> [--curator-index]`. The digest is not built into the product (its gate is a measured B1-C13b ×2).
- **§G** card `T6-5` in `test/sessions/charters.json` (+ `lane-plan.json`, `14-cards.md`).

Gates run in the worktree (none of the full `npm run gates`, which the coordinator runs):

- `npx jest` on talkControl, talkChainYield, voiceStart, checkpointReasoning, replyEffort, loreSelect, loreAborted, curatorIndexArm, copilot, spikeFlags, roleCalibration: 39 suites, 524 tests passed.
- `npm run typecheck`: clean. `npm run typecheck:test`: clean. `npm run lint`: 0 errors, 2 warnings in files this plan does not touch (`BriefingHost.stories.tsx`, `LiveHead.tsx`).
- `npm run gates:quick`: green in 66.0 s (typecheck, typecheck:test, lint changed, jest related 476 suites passed / 1 skipped, 6,057 tests passed, defect replay `--cached`).
- Storybook for `QualityCommitEvidence`, `QualityEditor`, `StoryEditor` stories: not run (rule 11); owed to the full gates.

Owed (each with its protocol; none run, no lane, no model, no GPU used):

- **C11-F7 RP acceptance:** the final suite's group-chain play. One send in a chained group, ≥ 3 distinct voices, no repeat with `no_repeat` default, a player line between voices ends the chain, one wrapper only (`so-payload` tail).
- **C12 CL:** lore-select requests per turn after, against B1-C12's before; answers unchanged on the frozen fixture (`so-live-suite`).
- **C11-F2 CL:** the live suite's commitment fixtures with a per-value map.
- **C13-b CL:** `node scripts/debug/so-role-calibration.mts --role curator --curator-index-pad <private pad of ≥ 40 entries>` with and without `--curator-index`, ×2 each, against the SP8 floors from `v2.6/03-sp8-restated.md`. The digest ships only after the index arm passes ×2; the floors are not retuned.
- **R4 RP:** 16 more blind pairs (4 of 20 exist, `test/sessions/rating-pack/R4/status.json`), rated by a second model; floor arm ≥ 60 %, p95 ≤ 2× control. A miss is recorded; the override stays on.
- **C3:** the second `so-judge timeouts` ×2 leg on one build.
- **LI:** nothing in this plan is image work.
- **§D, §F (M1–M5), §G run, §H (H1 recorder first, then H2), §A rows:** unchanged, still owed.

### C13-b curator digest: Gate record (2026-10-13, branch `v2.8-build-digest`)

Built under the owner's override of the measure-first condition ([40](40-build-now-no-gpu.md)). The old condition, an index arm passing x2 against the SP8 floors, is not met and not claimed. Real curator calibration stays deferred and the floors are unchanged.

**What ships (default on, no flag, no setting).**

- **Trigger.** A curator pass whose shown entries number 40 or more (`CURATOR_DIGEST_MIN_ENTRIES`). Below that the request is byte-identical to before (`curatorTiers.review.test.ts` keeps its SHA-256 pin untouched).
- **Selection** (`stagecraft/digest.ts`, the measured arm's selection moved into the product). A whole-word match of an entry's title (before " - ") or keys against the checkpoint name, objective, canon and open threads; the best 16 by hits (ties by authored order) keep their text, shown in authored order.
- **Index.** Every other entry is one title line grouped by initial with its on/off state, at most 300 (`CURATOR_DIGEST_INDEX_LIMIT`). Entries past the cap are not listed, a line says how many, and they cannot be named.
- **One code path.** `runtime/curatorIndexArm.ts` is now a thin adapter over the same functions, for `so-role-calibration --curator-index`. A test pins the digest's prompt to the arm's pre-build prompt by SHA-256, so the measured text and the shipped text are the same.
- **Where it applies.** `StagecraftCoordinator.runCuratorPass`, after the judge pre-filter (`curatorFilter`): a failing or off filter leaves the whole scope, which the digest then bounds; a filter that narrows below 40 leaves the plain prompt. The prompt's references, the parse, the plan, protected-span refusal and tier routing all read one vocabulary, `digest.listed`: every entry the prompt shows, full or title-only, in the original shown order. `entryRef` (`#uid`, or `#book.uid` when two books share a uid) is computed over that list only, so a displayed reference resolves to the entry beside it, and an unlisted entry can be neither named nor counted into a book ordinal.

**Guards.**

- **Proposal edge.** `refuseTitleOnlyEdits`: a rewrite or patch of a title-only entry is dropped ("only the title of this entry was shown") and joins `refused`, so the next prompt's DECLINED block carries it. An on/off flip of a title-only entry stays allowed (as measured) and its card gets `seen: "title"`.
- **Write edge.** `CuratorWriter.writeOp` refuses any rewrite or patch whose record is marked `seen: "title"`, before it reads the host. An author who edits a title-only flip into a rewrite on the card is refused the same way. `reopened()` keeps the mark when a rollback sends an op back to review.
- **Unchanged and now covered under a digest:** protected spans (a title-only entry with a span cannot be switched off), constant-entry review (a constant title-only entry waits even in auto, even with `so:auto`), checkpoint-gated and author-excluded entries (never in the prompt, index or vocabulary; refused at the write edge), create semantics (the create pass keeps its full-text prompt, create ops pass the digest untouched), stale ownership (a chat switch during the model call discards the pass), rollback (before-image restore of title-only flips).
- Audit: `lastPass.digest {full, titleOnly, unlisted}` and a line in the curator panel.

**Intentional request and payload changes (declared).**

- **Curator request, only for 40+ shown entries.** The `ENTRIES YOU MAY TOUCH` list becomes: up to 16 full entries (same rendering as before), then `OTHER ENTRIES (title only: you have not seen their content, so you may only [disable] the ones [currently on], or [enable] one [currently off]):`, then initial-grouped title lines. On the 50-entry synthetic scope the prompt is 19 % of the full-text prompt (floor ratio 0.40 unchanged). The RULES and output lines are unchanged.
- **Reference basis (follow-up 2026-10-13, integration review).** The first build rendered references against all shown entries but parsed against `[...full, ...titleOnly]`, which reorders books and drops unlisted entries, so a displayed `#2.12` could resolve to the other book's entry. Rendering and parsing now share `digest.listed`. The measured arm's prompt is unchanged (a single book, nothing unlisted): its SHA-256 pin, `d40364d7...`, is unchanged, and so is the `curatorTiers.review.test.ts` pin for scopes under 40 entries. Prompts differ from the first build only where it was wrong or ambiguous: references in a scope that has unlisted entries, and the next bullet.
- **Same title in two or more listed entries:** a title-only line carries its book, `#1.3 "Shared" (Book A) [currently on]`, the form a full entry already uses and the parse already accepts. A title that is unique in the list has no suffix. Not in the measured arm's pad, which has no duplicate titles.
- **Over 300 shown entries:** one extra line, `(N more entries are not listed, so you may not touch them)`.
- **Unchanged:** every request for fewer than 40 shown entries; the create-pass request; the continuity warden, judge and every other prompt; no golden or pinned hash was edited.
- **Wizard guide text.** Compact topic `stagecraft` in `copilot/guideTopics.ts` gains one sentence and loses two clauses of wording (it must stay under 800 characters); this is read by the wizard's `readGuide`.
- **Stored state.** Optional `seen` on a proposal op record and optional `digest` on `lastPass`; no blob version change, nothing migrates.

**Deterministic checks run (worktree `so-build-digest`; no model, TypeSafe, GPU, browser, lane or ST involved).**

- New: `runtime/coordinators/curatorDigestBooks.review.test.ts` (8: two books with colliding uids with the relevant entry in the later book and title-only entries in the earlier, later book wholly unlisted, later book partly unlisted, bare number against ordinal refs, duplicate titles across books, blank/missing/empty books, blank-titled entry, below-threshold references; each asserts the proposed op's book and uid, the applied write's book and uid, and that unlisted targets are refused). Mutation checks: the old reordered vocabulary fails 1 of the 8; rendering ordinals over unlisted entries fails 2. `stagecraft/digest.test.ts` (15: threshold, whole-word matching, ranking and cap, 300-title bound, extra context, prompt rendering, plan-edge marking, create ops untouched, create prompt unchanged), `runtime/coordinators/curatorDigest.review.test.ts` (18: below-threshold request unchanged, relevant selection, nothing relevant, very large scope, empty and fully hidden scope, title-only rewrite/patch refusal and decline memory, flip card/apply/rollback, write-edge refusal with a control, author conversion, protected span, auto tier, constant, gated/excluded, stale chat, filter failure and narrowing, reopen keeps the mark), the arm-prompt SHA pin in `curatorIndexArm.test.ts` (unchanged), and in `digest.test.ts` the one-vocabulary properties (every listed reference parses back to its entry; a whole earlier book unlisted; numeric clash). Mutation check: removing the write-edge guard fails 2 of the 18.
- `npm run typecheck`, `npm run typecheck:test`, `npm run lint` (0 errors, 2 existing warnings), `npm test` (after the reference-basis follow-up): 687 suites passed, 1 skipped; 7,925 tests passed, 1 skipped. `npm run build`: main bundle `dist/index.js` 1,250,477 B (budget 1,300,000).
- `npm run gates:quick`: green in 84.9 s after the follow-up (typecheck, typecheck:test, lint changed, jest related 139 suites / 1,689 tests, defect replay `--cached`; 97.4 s and 138 suites / 1,676 tests on the first build). Storybook for `StagecraftPanel.stories.tsx` not run; owed to the full gates.
- `npm run docs:guide` run (guide source and `docs/guide/author/fields/lore-and-memory.md`, `src/guide/pages.generated.ts` changed; the other regenerated files differed only by line endings and were not kept). `docs:settings` not needed: no setting or settings copy changed.

**Tooling note.** `scripts/suite/defect-replay.mjs --cached` fails with an empty `jest --listTests` error in a worktree that has no `.build/defect-replay-cache.json` (it passes every tracked file as an argument), and `trackedFiles` ignores untracked new files. Here the cache was seeded from another worktree's copy and the new files were staged; 32 of 32 mutants were killed.

**Deferred (not run, not claimed).**

- **CL:** the real curator calibration of the digest, `so-role-calibration --role curator --curator-index-pad <private pad of 40+ entries>` with and without `--curator-index`, x2, against the SP8 floors (validity 0.9, opShape 0.85, decision 0.7, ratio 0.40). A miss is recorded, the digest stays on, the floors are not retuned.
- **Browser/lane:** a real curator pass over a 40+ entry synthetic book on a lane (digest line in the panel, title-only flip applied and rolled back); the parent's staging.
- **Campaign:** no change and no pin bump. The digest is not authored content, adds no story field and no setting; the campaign's current curator book is under 40 entries, so its curator request is unchanged. Revisit if that book grows past 40.

## C. SP2 re-commit after edit, v2 — option A (approved)

**Absorbed (2026-10-07): built as v2.7 33 W1 (floors V0–V8 verbatim there); its live rows run in v2.7 39 (C4 J6 with W1
on, C5, row 33 W1 V7-live). Kept here as history.**

From `v2.7/10-sp2-recommit-v2.md` (old 08). The user's answer to its decision 1, verbatim: "Yes, i do. This is actually
an important feature for me." Option C (the "catching up after your edit" status) is built in v2.7 10; A is built here.

- **Design (A).** The spike's three steps (roll back; re-enqueue untouched writes and commit; one read of the edited
  text; commit), plus:
  1. a settle window per message id, so a burst becomes one cycle on the last text;
  2. a hold in the interceptor's `hold` slot that waits for a pending cycle, **loud generations only, 15 s cap**; on
     timeout go ahead and journal "the edit was not read in time" (decision 3: "Whatever u recommend");
  3. the cycle takes a `RunOwnership`;
  4. re-stage what `GENERATION_STARTED` set;
  5. a defined C12 interaction: re-fire the transition only when the edited text still satisfies the gate.
- **Step 0 (review A12, refined).** Identify the post-processor the user actually runs, and trace its event order
  against our boundary (does its rewrite land before or after our commit?). Recast-shaped bursts stay as regression
  fixtures (scripted emitter); Recast itself need not be installed. Also explain v2.6's 180 s "no audit" case from
  `test/measurements/v2.6-03/sp2/`.
- **Floors** (predeclared, unchanged from v2.7 10 §Floor; R5′ approved in decision 4):

| # | Condition | Floor |
|---|---|---|
| V0 | step 0 | the "no audit" case explained; the user's post-processor's event order traced |
| V1 | re-commit ≡ replay | 800/800 over 4 seeds × 200 cuts; both negative controls unequal |
| V2 | one cycle per settled burst | R3 (a)–(f) + a burst of 2–5 rewrites = 1 cycle on the last text |
| V3 | post-processor leg live (measured first) | the next request carries the settled text in every burst case, ×2 |
| V4 | editor leg live | 4 of 4, ×2 |
| V5 | cost | R5′: extra reads per settled edit net of displaced reads ≤ 1; hold p95 recorded |
| V6 | hold safety | a hung read releases at the cap; the reply goes out; journal row present |
| V7 | C12 interaction | edit of the gating reply with an onEnter post ends like a replay of the edited chat |
| V8 | rollback journey | J6 green ×2 with the flag on |

- **Gates.** `npm run gates`; ownership census row for the new async writer; fault-matrix row for the new mutation
  shape; bundle budget: `scripts/release/buildChecks.mjs` `BUNDLE_BUDGET_BYTES` = 1,250,000; prod bundle `dae0b664a5f8`
  (2026-10-03) is 1,115,323 B, headroom 134,677 B (review A15). Live: V3/V4 real-LLM on an adolion-fresh lane ×2, J6 ×2,
  run-header diff around the batch. Tier: D impl, RP + CL (read role) acceptance.
- Ships behind a dev flag until V0–V8 pass twice (rule 9), then default on (it is a correctness fix the user asked
  for; the switch stays for one release).

## D. Funded thinking A/B (one candidate)

From `v2.7/12-model-choice.md` decision 4 (answer "yes") and `v2.7/12a-model-switch-checklist.md` §2 (review F04).
Keep Artemis v1.1 unless the candidate wins.

- **Candidate:** Cydonia 24B v4.3 or Skyfall 31B v4.2 (one; chosen at step 1 of 12a, recorded with GGUF source and
  sha256).
- **Kit:** `C:\dev\so-lanes\artemis-think\`, the existing 20 blind turns and A/B bodies.
- **Floors** (`v2.7/12-model-choice.md` §Floor): damage and loops ≤ the incumbent's on the same bodies and seeds
  (0/20, 0/20); with thinking, empty replies ≤ 2/20 and wrong speaker 0 in group bodies; blind preference ≥ 60 %
  (rater: Astra, delegated); then T0/T1/T3 subset ×1.
- **Budget:** about 2–3 pod-hours, recorded in `test/sessions/BUDGET.md` before the run.
- If it wins: 12a §3 in order. If not: record the numbers and close. Tier: RP.

## E. Story and checkpoint thinking level (R4)

From `v2.7/08-thinking-per-story.md` option B (decisions 1 and 3: yes; 6: Astra rates). The warning (option A) is built
in v2.7 08; option C (turning thinking on from a non-thinking setup) is refused (decision 2).

- **Mechanism:** story `reasoning` default → checkpoint `effects.reasoning` → install `extraction.replyEffort`, through
  the existing `armFor`; lift the `__SO_DEV__ && spikes.reasoningEffect` gate in `replyEffortLive.ts` only after R4
  passes. It sets a level within a setup that thinks; never opens a thought.
- **Studio:** a story-level control; a warning on `low` where talk control drafts a group (budget 128 broke form 4/40).
- **Floor (R4, unchanged):** blind A/B on 20 climax turns across 2 stories, arm preferred ≥ 60 %, p95 latency ≤ 2× the
  control; arm = checkpoint `high`, control = install `medium`. Data: 16 more pairs (4 of 20 exist,
  `test/sessions/rating-pack/R4/status.json`). **The pairs and their ratings are collected in v2.7 39 B1-R4**
  (2026-10-07, data only); the lift and the Studio control stay here and start from that record.
- ~~**Also owed:** the reply-effort ST live gate~~ → v2.7 39 C5 row **R4-live** (2026-10-07: acceptance of shipped code,
  not build work).
- Gates: `npm run gates`; live per CLAUDE.md runtime tier; guide topic + registry entry (rule 10). Tier: D impl, RP
  acceptance.

## F. Frozen v2.6 measurements (owner: this plan)

v2.6 is frozen; its unmeasured floors are owned here (review F17, C3, D10). Each runs on the current build, with the
floor exactly as v2.6 declared it.

| # | Measurement | Floor source | Data today | Unblocks | Tier |
|---|---|---|---|---|---|
| M1 | **Q-M5** archive recall, with **P3** (query by recent messages) as an arm | `v2.6/07-chapters-and-saga-memory.md:502` (+0.10 needle recall, no rise in wrong answers) | Q-M pack 1/20 pairs | D10 default; v2.8 21 E0/spike order | CL + RP |
| M2 | **Inner voice B2** (reasoning harvest) floors: intent precision ≥ 0.80, meta-commentary rejected ≥ 0.95; the live-suite `intents` tier (scorer not built) | `v2.6/06-inner-voice.md:63-67,271` | none found | harvest default; v2.8 20 L5 | RP |
| M3 | **Inner voice C** (inner beat) pack | `v2.6/06-inner-voice.md` §C | C3 pack 1/30 | beat default; v2.8 20 L5 | RP |
| M4 | **W6** wizard pack | v2.6 plan 11 | 1/10 | — | CL |
| M5 | the other Part B measurements still unrated (03 spikes, 05 R3, 07 Q-M1..Q-M7, 12 B/C) | `v2.6/00-overview.md` status row | see each pack's `status.json` | per plan | per row |

Ratings of Adolion content go to Astra (delegated) or a second model, never the user (rule 11). The `intents` tier
scorer is built first (D) so M2 can count.

## G. Claude's over-steer session (from v3.0 04)

The D6/T22 decision stays deferred in `v3.0/04-d6-t22-revisits.md` (decision 6: "defer"). The user's answer to its
decision 5, verbatim: "i'll play it, but add a tesst case so that claude also plays it." This plan owns Claude's half
(review C9, refined: the session floors already exist in v3.0 04; the card and its completion contract were missing).

- **Charter card** in `test/sessions/charters.json` (validated, `14-cards.md` regenerated): one session of ≥ 40 turns
  on a story whose outcome qualities stay at `evidence_from: any`, warden accept mode `auto`, `agencyCheck` on.
  Claude plays a player who sometimes declares outcomes and sometimes goes silent (the two near-miss shapes from v2.6
  T1). Runs on an adolion-fresh lane with the overview's baseline settings.
- **Completion contract** (the full v3.0 04 hand-off, Sol r3 R3-08): the session is VALID (so-session stop exit 0);
  the digest counts agency notes **raised, accepted and applied** per 100 turns, every reply the check flagged, replies
  that narrated the player, and declarations counted as world outcomes; **every applied note** (the eligible set for
  the T22 80 % / zero floors) carries one rating, `helpful | invisible | OOC | over-corrected`, from a second-model
  rater named in the record (Adolion content: never the user, rule 11); the T0–T7 journal count v3.0 04 asks for is
  attached. A note without a rating leaves the session **incomplete**, not scored. Each counted case is quoted in the
  session dir (private `so-sessions`, not the public repo). The v3.0 04 floors are then scored against this session
  and, separately, against the user's.
- It does not decide D6/T22. It produces the evidence v3.0 04 decides on. Tier: RP (replies) + CL (judge).

## H. Send latency: vector queries on ST's server (deferred from v2.7, owner 2026-10-08)

Speed only, no correctness issue: the player's line always posts, in order, and nothing is lost. Measured on lane 10 (C3 local run, 4 turns): 1.6-3.6 s from Send to the player's line. 0.4-0.9 s of that was lore select awaiting its judge call inside `MESSAGE_SENT`, fixed in v2.7 (`43a16f4a`, `runtime/loreSelectTiming.ts`). The remaining 1.2-2.7 s is ST's own pings and saves before `sendMessageAsUser`, slow because ST's Node server is busy running our `/api/vector/query` calls (transformers on its CPU, bursts of three) during the send.

| # | Work | Gate |
|---|---|---|
| H1 | Attribute every `/api/vector/query` burst during a send to its caller (consolidation bands, held-claim detection, others) | recorder run, per caller |
| H2 | Keep those calls out of the send window: defer while a loud generation is opening, or batch | click-to-line p50 and p95 before and after, same lane, x2; no change in memory outcomes (jest goldens) |

## Gates (plan close)

- Every row still owned here (§B C3 fix, C12, C11-F2/F7/F1, C13-b; §D–§G) carries its own gate above; the plan
  closes when every row is green or explicitly re-assigned with the user's agreement. §A, §C and the moved §B rows
  close in v2.7 39.
- `npm run gates` for every code change (E, C12, C11-F2/F7, C3 fix, C13-b, the `intents` scorer).
- Real-LLM rows ride the v2.8 final suite where they are regression, and run on their own where a decision waits on
  them (rule 8).

## Links

v2.7 01, 02, 08, 09, 10, 12, 12a (sources); v3.0 04 D6/T22 (the decision this session feeds); v2.8 13 (C12 batching
shares the judge request shape); v2.8 15 (R5′ changes if the cue and scene reads merge); v2.8 20 (inner voice L5 needs
M2/M3); v2.8 21 (Q-M5 before its spike).

## Review 2026-10-03

Applied: F02 (option A scheduled, §C), F04 (funded A/B, §D), F17 + D10 (owner for Q-M5/P3 and the frozen v2.6
measurements, §F), C3 (inner-voice promotion owner, §F), C9 refined (Claude's card + completion contract, §G), A12
refined (actual post-processor, Recast-shaped fixtures, §C step 0), A15 refined (`buildChecks.mjs` + named build, §C),
Sol split items 2, 3, 4, 5 (§A, §B), F15 (tiers per row). Not placed here: K1/K2/K3 and C14's picker (v2.7).

Round 3 (Sol): R3-02 (O15), R3-08, R3-20 (O13; decided by the user 2026-10-03, as recommended) applied.

## CPU owed runs 2026-12-05 (v3.0 82, Claude)

- C13-b real curator calibration + C12 CL requests-per-turn: not run, blocked: needs a cloud curator model (DeepSeek, not approved) next to TypeSafe.
