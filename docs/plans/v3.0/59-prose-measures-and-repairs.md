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

## Gate record

### D1 + 64 E1 offline scorer, 2026-11-27 (branch `v3.0-59-d1`)

- Built: `src/polish/measures.ts` (pure, no model): 12 families, counted outside quoted dialogue (quotes masked per
  paragraph; an open quote closes at the paragraph end). 59: `contrast` (shares `not-but` with
  `stagecraft/repetition.ts` `STOCK_CONSTRUCTIONS`, plus "not X - but Y" and "It wasn't X. It was Y."), `instead-of`,
  `dash` (em/en, `--`), `staged-question` (listed endings, or a closing narration question to "you"), `player-echo`
  (shared word 4-grams with the player's last line; context only, left out of the ranking), `gaze`. 64 E1: `tricolon`
  (exactly three items, Oxford or a short plain form), `heartbeat-breath` (shares `held-breath`), `apophasis`,
  `litotes`, `anaphora` (runs of 3+ sentences opening on the same word, articles excluded), `melodrama` (shares
  `mix-of`). Window measure `openerVariety`. `PROSE_MEASURES_VERSION` 1. Shared patterns are imported, not copied; the
  runtime detector still scans dialogue (65 O2: two changes).
- Vacuous-needle guard: `vacuousNeedles()` refuses a family with no needles or a needle matching "", " ", "\n" or "-";
  the test asserts none and catches planted ones.
- CLI `scripts/debug/so-prose-measures.mts corpus | score <chat files> | diff <a> <b>` (counts only, never text);
  corpus = lane group chats + archived session chats in `C:/dev/so-sessions.git` (ST chat jsonl and `chat-full-*.json`,
  through `voiceCorpus.mts`, 65 O7), and SO's own summaries from each chat's story metadata: scene (`scene_history`
  entries), arc summaries, chapter `summary`/`short`, canon text, chronicle eras. Deduplicated by text.
- Not built here: the `blindRater.mts` hook that writes measures beside every rating verdict (59 D1 bullet 3). Open.

#### Offline counts (`corpus --root C:/dev/so-lanes --root C:/dev/so-lanes-43e`, scorer v1)

- Corpus: 4248 chats, 2404 distinct replies, 202,091 narration words; 214 summaries (120 scene, 54 arc, 10 chapter,
  30 canon, 0 era), 15,403 narration words.
- Replies, total (per 1,000 narration words, replies with a hit): gaze 1073 (5.309, 893); dash 911 (4.508, 637);
  anaphora 404 (1.999, 383); melodrama 248 (1.227, 226); contrast 156 (0.772, 145); tricolon 123 (0.609, 120);
  heartbeat-breath 71 (0.351, 61); staged-question 36 (0.178, 36); player-echo 33 (0.163, 26); litotes 10 (0.049, 10);
  instead-of 5 (0.025, 5); apophasis 5 (0.025, 5).
- Opener variety: mean distinct-opener ratio 0.943 over 151 chats with 2+ replies.
- Summaries: tricolon 21 (1.363; scene 5, arc 7, chapter 3, canon 6); dash 6 (0.390; scene 1, canon 5); melodrama 6
  (0.390; scene 5, arc 1); every other family 0.
- D2 pick (65 §3: the two highest-count families): **gaze** and **dash**. Anaphora is third. Summaries: tricolon, dash.
- Precision spot check (by Claude, private): gaze hits were all gaze gestures; the first tricolon rule over-counted
  appositive doublets ("X, soft and hollow"), tightened before these counts (plain form needs a short first item and
  1-2 word items; items never open on a clause word).

#### Gates

- `npm run gates:quick`: green 65.9s (typecheck, typecheck:test, lint, jest related, replay --cached).
- `node C:/dev/backups/story-orchestrator/heavy.mjs p59d1 -- npm run gates -- --jobs=1` on `4725a0029` (no `--resume`,
  Storybook included): all green in 880.3s (test:replay, test-storybook:ci, test, build, test:debug, typecheck,
  typecheck:test, lint, debug:typecheck, test:plugin, test:release).
- No live gate: pure offline module, not wired into the runtime. Not merged.

### D2 gaze + dash repairs, 2026-11-27 (branch `v3.0-59-d2`)

- Built: pure `src/polish/proseRepair.ts` (`PROSE_REPAIR_VERSION` 1, no model), two `replyRepairs` passes after `keep-last`:
  order `thought-leak, cross-voice, history-note, keep-last, gaze, dash` (`runtime/proseRepairPass.ts`, live wiring
  `runtime/proseRepairLive.ts`, lazy from `wiring/talk.ts` beside cross-voice). Story chat only, character replies only,
  thinking kept, quoted speech never touched (D1's `narrationOf` mask), synchronous edit of the saved reply, no regenerate
  (so 64 E3 is not needed here, 65 A5).
  - `gaze` (`talk.gazeRepair`, on): cuts a look tacked onto a sentence after a comma, up to the next comma or the sentence
    end: an absolute phrase (`, [his|her|…] [≤2 words] gaze|eyes|stare + -ing / fixed / locked / on / …`), `, staring at …`,
    `, meeting her gaze`. Only when the cut span holds a D1 gaze needle (shared, not copied), the clause before it has 3+
    words, the sentence is not a question and the phrase does not end on a dash; a following `, then …` / `, to …` piece
    goes with it. A look that is the sentence itself stays. `GAZE_BUDGET` 0: such looks spend the budget first, so every
    cuttable tag goes.
  - `dash` (`talk.dashRepair`, on): `DASH_BUDGET` 1 use per reply (a pair is one use). Edge dashes (line cut short, next to
    a quote, asterisk or line end) and number ranges are never repaired and spend the budget first. Past the budget a pair
    becomes two commas; a single dash becomes `. ` + capital when what follows opens a clause (subject pronoun, a question
    opener, or an auxiliary within five words before any relative word), else `, `; after a comma it is dropped.
  - Neither pass removes a `?` (65 O3: the question keep-last kept stays). Both are idempotent, so a repeat event writes
    nothing; a swipe's new text gets the passes again.
- Switches: `talk.gazeRepair`, `talk.dashRepair` (default on, owner's standing rule, 65 §3), rows `#so-gaze-repair`,
  `#so-dash-repair` under Features › Speaker direction, feature `prose-repairs` in `mechanicsFeatures.ts`, copy, settings
  reference + README table regenerated (`npm run docs:settings`), session baseline updated.
- CLI: `so-prose-measures.mts repair [--root …] [chat files]` = gaze/dash counts before and after the repairs on the same
  replies (counts only).
- **Blind rating: OWED.** Bound to 00-overview §Owner decisions 4 (≥ 25 real prompts, no category below -0.2, flags ≤
  control + 2), declared here before any run (65 G3). Sol is at its usage limit; no other rater substitutes.

#### Offline before/after (`repair --root C:/dev/so-lanes --root C:/dev/so-lanes-43e`, scorer v1, repair v1)

- 2404 distinct replies, 431 changed.
- gaze 1074 → 744 (5.310 → 3.737 per 1,000 narration words; replies with a hit 894 → 654).
- dash 911 → 744 (4.504 → 3.737; replies with a hit 637 → 637, by design: one use is kept).
- Other families move ≤ 0.04 per 1,000 (narration gets shorter). Budget 0 for dashes was measured too (dash 914 → 0):
  rejected as more than "a budget per reply".
- Precision spot check (by Claude, private, ~80 rewrites read): cuts were all tags on a complete clause; dash rewrites read
  as commas or new sentences; residual comma splices where a noun-subject clause follows without an auxiliary (e.g.
  "…, their eyes scan …"). Counted, not fixed.

#### Gates

- `npm run gates:quick`: green apart from failures I caused and then fixed (lint max-len, session baseline, Show me target,
  settings reference). Two earlier defect-replay reds were EBUSY/EPERM on rmdir of `%TEMP%\so-defect-replay-w*`, from
  another worktree's run (environment). The third run was green.
- First `heavy.mjs p59d2 -- npm run gates -- --jobs=1` on `b43c88862`: RED at test:release (`suiteCoverage.test.mjs`:
  `prose-repairs` had no plan 24 matrix row). Fixed in `90870d30b` (row in `v2.8/24-test-plan.md`).
- `node C:/dev/backups/story-orchestrator/heavy.mjs p59d2 -- npm run gates -- --jobs=1` on `90870d30b` (no `--resume`,
  Storybook included): all green in 692.2s (test:replay, test-storybook:ci, test, build, test:debug, typecheck,
  typecheck:test, lint, debug:typecheck, test:plugin, test:release).
- No-model live (real ST host path, no model): `st-lanes.mts batch --lanes 48 --repeat 2 --strict --bundle C:/dev/so-59-d2
  test/scenarios/v30-59d2-prose-repairs.json`, frozen bundle `bbd72d29` from the checkout: GREEN x2 (68 s, 62 s;
  `C:\dev\so-lanes\batch-2026-11-27T20-38-33-166Z.json`). The one failed request per run is `/text-completions/props` 500
  on the offline lane, which is expected. The scenario shows a `/sendas` reply repaired once, a repeat event writing
  nothing, a swipe repaired again with its swipe slot updated, and each switch off leaving its own family alone.
- **Real-model live gate: NOT run, so NOT green.** Lane 41 and the one Vast text slot were in use by another agent. Owed:
  real replies on a model lane with both repairs on, then counts with `so-prose-measures.mts score` (raw replies via
  `repair` for the before/after).
- Not merged.

#### Real-model live gate, 2026-11-28 (branch `v3.0-59-d2-live`)

- Setup: lane 42 (settings backed up to `settings.json.bak-59d2-live`), its five llama.cpp profiles and ST's llama.cpp URL
  repointed from 127.0.0.1:18888 to the second Vast text server 127.0.0.1:18892 (Artemis 31B, patched b11888 + MTP, 32K,
  1 slot, Text Completion), images and sprites off, `/profile Artemis RunPod RP` re-selected and probed (PONG, 1.5 s).
  Frozen bundle `06f54c9b`, built from master `0cdc9723d` (it carries D2). Lane 41 / 18890 and lane 45 were not touched.
- Arms: `test/scenarios/v30-59d2-live-arm-a.json` (both repairs off) and `-arm-b.json` (both on). Each uses the same 25
  scripted player turns in a fresh "Group: Arin, DM Narrator" chat on the public `examples/sun-ruins` story, judge and
  briefing draft off. The switches are set in memory for the run and restored by the last step. Replies are kept in the
  run record (lane debug dir, never the repo).
  `st-lanes.mts batch --lanes 42 --strict --bundle C:/dev/so-59-d2 <arm-a> <arm-b>`: **GREEN x2** (864 s, 946 s;
  `C:\dev\so-lanes\batch-2026-11-28T00-44-13-423Z.json`, rows under `C:\dev\so-lanes\42\debug\batch\2026-11-28T00-44-13-423Z\`).
  The failed requests are GPU-broker lease 409s (no broker on this lane), which are environment, not product.
- Counts (`so-prose-measures.mts score` / `diff` / `repair`, scorer v1, model replies only, the card greeting excluded):

  - Arm A, off: 28 replies (one empty), 3712 narration words. gaze 18 (4.849 per 1,000, 15 replies); dash 32 (8.621,
    20 replies).
  - Arm B, on: 29 replies, 4858 narration words. gaze 15 (3.088, 11 replies); dash 25 (5.146, 23 replies).
  - A to B per 1,000: gaze -1.761 (-36%), dash -3.475 (-40%). The arms are different samples, so this is not a paired
    comparison.
  - Offline `repair` on arm A's raw replies: 12 of 28 changed; gaze 18 → 13 (3.560), dash 32 → 23 (6.298).
  - Residual on arm B: `repair` finds 0 repairable replies, so the live passes ran on every model reply. The one residual
    hit in the raw chat was the card's greeting, which is not a reply and not repaired, by design.
  - Other families in B vs A move within the sampling noise of 30 replies (largest anaphora +0.5, tricolon +0.6,
    melodrama +0.6 per 1,000). Not attributable to D2, which removes text only.
- Lane restored: stopped, bundle off, `settings.json` restored from the backup (the post-run copy is kept as
  `settings.json.after-59d2-live`).
- **Real-model live gate: GREEN** (both arms, live passes fire on every reply, counts down). **Blind rating: still OWED**
  (Sol, 00-overview §Owner decisions 4).

### D4 count, 2026-11-28 (branch `v3.0-59-d3`), declared before measuring

- Detector: `retold` family in `src/polish/measures.ts` (`PROSE_MEASURES_VERSION` 2, context family like `player-echo`,
  left out of the D2 ranking). Per narration sentence (quotes masked for the cue, raw text for the overlap): a "you"
  speech verb (`RETELL_CUE`: you [adverb] ask/say/tell/suggest/… , or "you <up to 8 words> and <verb>"), and the raw
  sentence shares 3+ content words (stop words and the verbs out, 3+ letters) or one word 4-gram with the player's last
  line. Unit fixtures: hit as narration, hit as quote + "you ask", NPC restating without "you", "you ask" on another
  topic, no player line, a player line with no content words.
- Corpus: the same as D1/D2 (`corpus --root C:/dev/so-lanes --root C:/dev/so-lanes-43e`), deduplicated replies.
- **Floor (declared now, before the run):** D4's repair is built only if replies with a retold sentence are **at least
  2% of replies that have a player line**. Below that, D4 stays a measure and the remaining effort goes to D3. The
  count is not retuned after the run; a precision spot check (private) is recorded beside it.

#### D4 count result (`corpus --root C:/dev/so-lanes --root C:/dev/so-lanes-43e`, scorer v2)

- Corpus: 4795 chats, 2384 distinct replies (2270 with a player line), 199,192 narration words.
- `retold`: **0 sentences, 0 replies (0% of 2270)**. Floor was 2%: **D4's repair is not built**; D4 stays a measure.
- Precision/recall spot check (by Claude, private): the "you" speech-verb cue alone fires on 2 sentences in 1 reply, neither
  sharing the player's words. The 26 replies with a `player-echo` hit narrate the outcome of the player's action (some in
  third person by persona name), not a retold line. Third-person retelling is not what the row asked for and was not counted.
- Other families on the same corpus (v2 adds a family only): gaze 1063, dash 884, top two unchanged (gaze, dash).
- "Next D2 families": not built. D4 below its floor sent the effort to D3, as declared. Anaphora (third) and melodrama (fourth)
  have no low-misfire deterministic rewrite yet (an anaphora run is mostly pronoun openers); a later row decides.

### D3 history repair, 2026-11-28 (branch `v3.0-59-d3`)

- Built: pure `src/runtime/proseHistory.ts` (`repairHistoryRows`, `HistoryRepairCache`), live `applyLiveProseHistory` in
  `runtime/proseRepairLive.ts` (lazy, same chunk as D2), called from the talk interceptor (`runtime/wiring/talk.ts`).
- Place (65 O6): copier filter, lore, chapter recall, fold, compaction prime, **compaction, then D3**, then history notes. D3
  rewrites only rows that survived compaction and folding (rows whose `extra` is a live message), and runs before history
  notes so a note is never repaired. Our own read prompts (extraction, side passes) are not ST chat requests and are not touched.
- Rule: the D2 repairs **that are switched on** (gaze, dash) run on the prompt copy of each character reply after the player's
  first line (greetings are authored, kept), never on the player's lines, system rows or the **newest row** (continue keeps the
  text it extends; a newer reply was already repaired at save). The saved chat is never written. The repaired text replaces the
  saved text inside the row (`lastIndexOf`), so a thinking prefix ST added stays; a row whose text a regex script changed is
  skipped. Cache per chat + switch set, so each saved text is repaired once.
- Deviation from the row text "only replies older than the per-turn boundary": the interceptor cannot see where the boundary
  will fall (depth injections are placed after it), and the transform is per message and position-independent, so a reply's
  prompt copy is the same on every request; skipping only the newest row keeps continue safe. The prefix gate below is the proof.
- Switch `talk.historyRepair` (on, owner's standing rule), `#so-history-repair` under Speaker direction, part of feature
  `prose-repairs`; copy, settings reference, session baseline, plan 24 matrix row.
- **Blind rating: OWED** (00-overview §Owner decisions 4: ≥ 25 real prompts, no category below -0.2, flags ≤ control + 2;
  declared before any run). Sol is at its usage limit.

#### Prefix gate and payload goldens (lane 82, no model, offline seed `--slim`, images/sprites/judge off)

- `so-payload-golden.mts capture` on the 9 payload cases, frozen bundles: base `0313d31c` (master `f416425cf`) vs D3
  `a0f40629` (`75af79df0`). `diff`: **payload invariance: identical**, 47 captures (dry runs skip interceptors, so this proves
  nothing else moved). `prefix` on each capture dir with `test/measurements/v2.7/payload/prefix-declared.json`: 23 pairs,
  every divergence at or after the per-turn boundary, both sides.
- Real requests (D3 runs only there): `v30-59d3-prefix.json` under `st-payload.mts arm --persist`: raw replies planted with
  the D2 switches off, 2 sends with `talk.historyRepair` off, 3 with it on (ST's online status set to a stub label for each
  generate; requests fail on the closed port). 18 generate requests captured. `prefix` on the JSONL: the only two failures are
  the off→on flip pairs (Luke #3→#5, Arin #2→#6: divergence 2474 / 3682 above boundary 2794 / 3845, i.e. the planted reply
  above the boundary rewritten once; the control that the gate sees D3). Declared as a layout flip, rerun: **12 pairs, every
  divergence at or after the per-turn boundary** (also with `--side-fails`). Every on→on pair is stable (Luke #5→#11→#16,
  DM Narrator #4→#15). Evidence `C:\dev\so-lanes\82\debug\p59d3\` (JSONL holds prompt text: lane only, not archived here).

#### No-model live

- `st-lanes.mts batch --lanes 82 --repeat 2 --strict --bundle C:/dev/so-59-d3 test/scenarios/v30-59d3-history-repair.json`:
  **GREEN x2** (266 s, 139 s; `C:\dev\so-lanes\batch-2026-11-28T15-46-59-365Z.json`). Each run: 2 prompts carried the planted
  reply repaired while the saved reply stayed raw; with the switch off 2 prompts carried it raw; switch restored. Failed
  requests are `/text-completions/props` 500 on the offline lane (expected). Two earlier red runs were the scenario's own
  fault (the `send_generate` verb waits for `#send_but`, hidden on a no-model lane; then 0 requests until the stub status).
- **Real-model live gate: NOT run, so NOT green** (no model lane in this task). Owed: real replies with D3 on/off and the
  prefix gate on a model lane's `st-payload` JSONL.

## Resume point (2026-11-28, paused on quota)

- Done on `v3.0-59-d3`: D4 count (0%, below the 2% floor, repair not built), D3 built (`talk.historyRepair`, on),
  gates:quick green, no-model scenario GREEN x2, prefix gate on real requests green (flip pair declared), payload goldens identical.
- Full `npm run gates -- --jobs=1` (heavy.mjs pid 21604) got the lock at ~17:25Z and was still running at the pause; the
  kill was refused, so it may finish on its own: log `C:\dev\so-lanes\82\debug\p59d3\gates.log`. Next: read that log; if it
  was cut or red, rerun `node C:/dev/backups/story-orchestrator/heavy.mjs so-59-d3 -- npm run gates -- --jobs=1` and add
  the line to the D3 gate record.
- Owed: D2/D3 blind ratings (Sol), D3 real-model live gate. Lane 82 stopped; detached worktree `C:\dev\so-59-d3-base`
  (master build for the goldens) can be removed.
#### Blind Sol rating, 2026-11-28 (branch `v3.0-sol-ratings`)

- Bar (declared before the run, 00-overview owner decisions 2026-10-26 4): no category below -0.2 (repaired - raw), flags <= raw + 2.
  Pairs: arm A's raw replies vs the same replies through `repairGaze` + `repairDashes` (repair v1, offline, same context), so the pair is
  exact; 28 real prompts, 16 unchanged by the repair (not rated, identical), 12 changed and rated. Verdict basis declared before the run:
  the 12 changed pairs (an unchanged pair would only dilute a regression).
- Rater `openai/gpt-6.2-sol` (opencode, `askSol`), 4 pairs a call, 3 calls; X/Y order seeded per pair, key sealed beside the pack.
  `node scripts/debug/so-sol-owed.mts pack 59-d2 --record <lane 42 batch 2026-11-28T00-44-13-423Z arm-a record.json> --out <so-sessions
  evidence/sol-ratings-1128/59-d2>`, then `rate`, `unseal`.
- Categories (repaired vs raw, mean of 12): coherence 4.75 vs 4.667 (+0.083), prose 4.167 vs 4.333 (**-0.167**), voice 4.75 vs 4.75 (0),
  continuity 4.417 vs 4.333 (+0.083). Over all 28 prompts (unchanged = 0): prose -0.072.
- Flags (repaired / raw): brokenText 1 / 0, voiceBleed 4 / 4, leak 0 / 0. Preference: raw 7, repaired 4, tie 1.
- **PASS** on the declared bar (lowest category -0.167 >= -0.2; flags within +2). Notes: prose is the only category that drops and
  sits near the floor; Sol prefers the raw text 7 to 4; with a per-25 scaled allowance (0 at 12 pairs) the brokenText +1 would fail.
  Measures beside the verdict: the counts above (gaze 18 -> 13, dash 32 -> 23 on the same 28 replies).
- Evidence (prompts, answers, key, summary): so-sessions `evidence/sol-ratings-1128/59-d2/`.

## CPU owed runs 2026-12-05 (v3.0 82, Claude)

- D2 Sol rating record: already on master (`v3.0-sol-ratings` 43a7eca33 is an ancestor of master; the PASS record is in this file). INVENTORY row stale; proposed drop.


## Decisions 2026-12-05 (v3.0 82)

- D2 Sol rating record owed row: DROPPED 2026-12-05 (Claude, coordinator decision on the v3.0 82 proposal). The record is already on master (43a7eca33 merged).

### D3 real-model live gate + blind Sol rating, 2026-12-07 (Vast 64420351 GPU0, lane 38)

Claude. Artemis 31B v1.1 on the box's GPU0 llama-server via the PC tunnel 127.0.0.1:18088 (2 slots x 32768), lane 38 (`adolion-fresh`
seed of today), staged master bundle b58a922e (D3 on master, not rebuilt), images and sprites off, no ComfyUI. Real generation, thinking on.
- Input chat: D3 needs raw (unrepaired) past replies in the prompt; the long 2026-11-30 playtest chat has none left (`so-prose-measures.mts
  repair` on it: 341 replies, 0 changed, repaired at save), so the 2026-11-28 D2 arm A chat (25 turns on the public `examples/sun-ruins`
  story, generated with gaze/dash off; 53 rows after dropping its greeting and one empty reply) was posted into a new chat of
  "Group: Arin, DM Narrator" with `so-ablate.mts materialize` (no generation), then the story imported into that chat. The group's two other
  members were disabled in the lane for the run. Extraction pinned to `SCENE_NONE` (reads are not the subject; both arms identical).
- Pairs: `so-ablate.mts` (W-G v1 runner) with a local arm `historyRepair` (`talk.historyRepair` off) added in an uncommitted harness copy
  (worktree `C:\dev\so-rate-1207`, `scripts/debug/lib/ablation.mts` only; not committed): `plan --features historyRepair --points 13
  --seeds 1,2`, then `st-lanes.mts run 38 -- scripts/debug/so-ablate.mts run --out C:/dev/so-lanes/38/debug/ablate/59d3 --tokenize-url
  http://127.0.0.1:18088`: 52/52 runs ok, chat and settings restored, gaze/dash on in both arms. `kpi`: prompt changed in 26/26 pairs,
  median loud prompt -34 tokens with D3 on, reply time +7.4 s (noise: cold vs warm slot), no empty replies, refusals or thought leaks.
- Prefix gate on real requests (D3 on): `st-payload.mts arm --persist`, 4 real player turns (`st-actions.mts send`, Arin replied each),
  `so-payload-golden.mts prefix <captures after the arm> --out ...`: 6 pairs, 3 reply pairs `ok` (divergence 7 chars past the per-turn
  boundary each), 3 side pairs report-only; **every divergence at or after the boundary**. (`--declared prefix-declared.json` only adds
  4 stale capture-dir declarations, so the gate was read without it.)
- **Real-model live gate: GREEN** (real replies with D3 on/off, prefix stable with D3 on).
- Blind Sol rating: the 26 pairs (on vs off, same point and seed) packed in the 59-d2 format (scratch converter, X/Y flipped per pair by
  seed), `node scripts/debug/so-sol-owed.mts rate 59-d2 --out C:/dev/so-lanes/38/debug/l38/59d3-sol`, `unseal` (`openai/gpt-6.2-sol`, 7 calls,
  26/26 labelled). Bar (declared 2026-11-28 in the D3 record): >= 25 real prompts, no category below -0.2 (on - off), flags <= off + 2.
  - Means off -> on: coherence 4.308 -> 4.308 (0), prose 4.0 -> 4.0 (0), voice 4.154 -> 4.346 (+0.192), continuity 4.077 -> 4.0 (-0.077).
  - Flags off / on: brokenText 3 / 2, voiceBleed 20 / 18, leak 0 / 0. Preference: off 12, on 14, tie 0.
  - **PASS** (26 pairs, lowest category -0.077, flags within +2).
- Evidence (chat text, lane only): `C:\dev\so-lanes\38\debug\ablate\59d3\`, `...\l38\59d3-sol\`, `...\l38\59d3-prefix-after.jsonl`,
  `59d3-prefix-report.json`.
- D3 row: nothing owed. Note: voiceBleed is high in both arms (18-20 of 26), the base model acting for the player; not D3's doing.
