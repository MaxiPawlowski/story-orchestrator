# v3.0 66 — Memory extraction spike, stage 0: diagnosis and a bigger measuring stick

Status 2026-11-27: stage 0 DONE (diagnosis, tooling, eval set, designs). Nothing in the product changed. Stage 1 (§6) is a plan,
not run. No GPU, no model lane, no owner ST touched. Branch `v3.0-66-memory-spike` (worktree `C:\dev\so-66-memory`).

Counts only. No campaign text or names here; the eval set, its labels and every chat window live in the private so-sessions
tree (`evidence/memory-eval/`). Synthetic fixture names and needles below are public repo content (`test/fixtures/`).

## 0. Summary

- **The fixture facts tier misses are tiering, not recall.** On every recorded raw answer we have for the 20 facts fixtures
  (5 runs, lane 41, 2026-10-28), 31 of 31 facts misses are the needle written by the model in a session-tier row
  (`MEMORY type=detail|scene`): not missing, not rejected, not a matcher miss. Today's 26 misses are the same 6 fixtures plus
  `extractor21`; today's runs kept no raw answers, so those are hypotheses from the report text and the recorded runs (§1.2).
- **3 of the 6 persistent fixtures demand a durable fact for what the read contract itself defines as session tier** (a lit
  torch, heading to the docks). Only 12 of the 20 facts fixtures make a positive claim (8 pass with an empty facts tier), and
  their transcripts are short (1-12 messages), so the tier is a smoke test, not a recall measure.
- **The suite cannot see differences smaller than about 0.3-0.4** (§2); one fixture is 0.05.
- **On real chats the picture is different** (§3, recorded product, historical builds, lexical match): of 313 labelled facts
  127 (0.41) reach the stored facts tier and 73 more sit live in another tier (stored any tier 0.64); 14 were written to another
  tier or folded and not kept live; 28 were written and then lost (12 while the facts tier was full, 9 gone without a cap, 5 held
  as conflicts, 2 parser rejections); 34 were never written; 19 sat in no read window. 46 of 55 labelled secrets matched a shared
  or wrong-holder row (hand check of 10 flags: 5 real leaks), and 24 negatives matched a summary row (class g, 61 D3).
- Top stage-1 candidates (§5): explicit durable/session tier in one line format (b-tier), a write-time secret gate for summaries
  and shared rows (g), and an extract-then-verify re-tier pass (b-tier, a-absent).

## 1. Miss taxonomy

Classes (brief): (a) the model never wrote it; (b) written, but not credited: `b-matcher` needle/matcher, `b-tier` another tier;
(c) written, then dropped or held by a guard (named); (d) not in the scope the model saw; (e) fixture or expectation wrong;
(f) other. New class from 61 D3 (coordinator, 2026-11-27): **(g) stored though it must not be** — a must-not-store false
positive: a held secret, an unattributed claim or scene mood in a shared row; `g-summary` when the row is a summary.

Tool: `scripts/debug/so-memory-misses.mts` (offline; tests `scripts/debug/memoryMisses.test.mts`):
- `extract <server.log>`: ST's server log holds every backend answer and the prompt it echoed (`Endpoint response:` blocks,
  read without `eval`); reads are mapped to fixtures by transcript and only complete suite runs are kept;
- `extract-report <report>`: the same from a live-suite report, now that results keep `raw` (below);
- `classify <run-dir>...`: every facts and intents miss placed by the product parser (`parseSharedReadResponse`,
  `liveReadTiers`) and the store guard (`addMemoryEntries` on an empty store), with the fixture's own needle `modes`; a run dir
  missing a fixture is reported incomplete (exit 1), never scored short.

### 1.1 Recorded raw answers (5 runs, shipped prompt, lane 41 local, 2026-10-28)

Source: `C:/dev/so-lanes/41/server.log` (archived in so-sessions `evidence/phase-c/vast-rows-2026-11-27/lane-41/server.log.gz`;
the file spans several lane lifetimes). 12 complete suite runs found: 5 on the shipped prompt (v3 rescore facts 14, 13, 14, 14, 14 of
20; matches plan 25's base runs), 7 on plan 25 candidate prompts (facts 18-20; excluded). Extracted copies:
so-sessions `evidence/memory-eval/raw-runs/2026-10-28/`.

| tier | misses | class |
|---|---|---|
| facts | 31 | b-tier 31 (session_details: `detail` 25, `scene` 6) |
| intents | 12 | a-misattributed 5 (intents04: the player gets an intent), a-absent 4 (intents14 Petra), b-tier 3 (intents08, 12, 14: the intent written as a MEMORY row) |

- c (guards): 0. The parser rejected no needle-bearing line; `addMemoryEntries` discarded nothing. Parser losses are visible to
  the suite (it scores the parse, `runtime/liveSuite.ts:222-226`, so a rejected FACT line is a fixture miss); store losses are
  not: it never runs the judge verify pass (`extractionCoordinator.ts:302-323`) or any multi-read store guard. §3 measures those
  on real chats.
- d (scope): 0. Every needle is in the prompt transcript. e: see §1.3. b-matcher: 0 for facts.
- Why session tier: the contract defines `detail: a specific fact, name, object, or physical detail mentioned` and
  `scene: ... (location, atmosphere, time, layout)` (`memory/contract.ts:100,103`), which is exactly what these fixtures contain;
  `TIER_FOR_ENTRY_TYPE` (`memory/types.ts:12`) maps both to `session_details`. The model follows the contract.

### 1.2 Today's clean runs (Vast lane 41, 4 runs: def x2, a1d4 x2)

**The reports kept no raw answer** (`so-live-suite.mts` stored only scored lines) and lane 41 ran at ST log level 1, which drops
the `Endpoint response` dump (the server.log session that covers 20:27-23:47Z has 0 responses). So today's misses are classed
from the report detail and the recorded runs. Fixed for the future: every live-suite result now keeps `raw`
(`so-live-suite.mts` via `memoryMisses.mts` `rawOf`), and `extract-report` rebuilds a run dir from it.

| fixture | misses (of 4) | report detail | class |
|---|---|---|---|
| extractor, 2, 3, 5, 17 | 4 each = 20 | "expected at least 1 line(s), got 0" | b-tier, inferred: 25 of 25 recorded misses on these fixtures are session-tier rows |
| extractor18 | 2 (def only) | got 0 | b-tier, inferred (same) |
| extractor21 | 4 | missing "gate" (minCount 0) | f, unrecorded; most likely b-tier (1 of 5 recorded runs typed it `scene`); new since 2026-10-28, also in all 8 Vast batch 3 runs incl. the read-keys-off arm, so not M2 keys |

Facts total 26 misses: b-tier (inferred, a hypothesis: "got 0" does not show where the needle went) 22, f-unrecorded 4. On the
recorded runs, scoring any tier would read 20/20 in all 5.

Intents: 15 fixture failures of 56 fixture-runs (passes 11, 12, 9, 9 of 14); row precision 0.77 (def r1) vs 0.70 / 0.75 (a1d4).
Rows (one fixture can fail on several rows):

| fixture | rows | class |
|---|---|---|
| intents04 Max | 4 | a-misattributed (player-attributed intent) |
| intents04 Corvin | 3 | **b-matcher**: the row says "night guards look the other way"; needle `guard` is a whole term since scorer v2, "guards" fails (the row then also counts as spurious); fix = `modes: {guard: "prefix"}` |
| intents14 Max | 4 | a-misattributed |
| intents14 Petra | 3 | f-unrecorded (no Petra row); recorded: a-absent 4/5, b-tier 1/5; also e-candidate: her wish is met inside the window (paid before the climb) and the contract asks for "what they are trying to achieve" (`memory/contract.ts:46`) |
| intents08 Tamsin | 3 | f-unrecorded; recorded b-tier 1/5 |
| intents12 Orrin | 2 (a1d4 both) | f-unrecorded; the A1 regression |
| intents07 Nell | 1 (a1d4) | f-unrecorded |
| intents10 Rhys | 1 (a1d4) | a-spurious (an order carried out inside the window) |

A1+D4 arm (one combined arm: `readLayout: stable-first` + `promiseAddressee: true`; fixture pass rate 0.82 -> 0.64, row precision
0.77 -> 0.70/0.75): the repeated part is intents12 x2 (its transcript carries an in-character prompt-injection note); the rest is
one-off rows (Nell, Rhys, a third Tamsin/Petra miss). A1 and D4 are not separable on this data and without raw answers the cause
cannot be traced; rerun A1 alone and D4 alone with `raw` kept (stage 1 row S1-5) before blaming either.

### 1.3 Fixture validity (judged, second axis)

Of the 6 persistent facts fixtures: e (contract says session) 3 — extractor2 (heading to the docks = scene location), extractor3
and extractor5 (a torch catching = momentary state); e-leaning 2 — extractor (the key is already a delta, `detail` = object) and
extractor17 (a password = `detail` name); genuine 1 — extractor18 (a named ally shot is a significant event). intents04 needs
`modes: {"guard": "prefix"}` (the live suite reads `modes`, `liveSuiteScore.mts`; a literal `guard*` would not work there).
intents14 is ambiguous. **Do not edit fixtures in stage 0** (owner decides; a fixture change moves
the floor's meaning).

## 2. Is the denominator big enough?

Wilson 95% intervals (`memoryMisses.mts` `wilson`):
- facts 13/20 = 0.65: [0.43, 0.82]; 14/20 = 0.70: [0.48, 0.85]. The floor 0.68 sits inside both; the suite cannot tell 0.65 from
  0.70 from 0.80.
- intents 9/14: [0.39, 0.84]; 12/14: [0.60, 0.96]. The A1 "miss" (9 vs 11.5 of 14) is inside both intervals.

Detectable difference (two arms, alpha 0.05, power 0.8, p near 0.7, `detectableDifference`): n=20 -> 0.41; n=40 -> 0.29;
n=80 -> 0.20; n=140 -> 0.15; n=300 -> 0.10. Paired (same fixtures, both arms), exact sign test: a flip is significant only when
at least 6 fixtures move one way with none back (p 0.031); 5-0 is p 0.0625. So the "within 0.02" rule (smaller than one
fixture, 0.05) can only ever report noise, and a "-0.05 MISS" is one fixture.

Caveats (Astra): the detectable-difference figures are an independent-arms approximation; a paired comparison depends on the
number of discordant fixtures, which the sign test above covers, and interval overlap is not a paired test. A 0.02 tolerance on one
20-fixture run acts as a strict no-net-loss rule (any one fixture flip fails it), not as a measurement of 0.02.

At temperature 0.1 the fixtures are mostly stable: across the 9 runs here 12-13 pass every time, 6 fail every time and 1-2 flip
(extractor18, extractor21), so repeats add little. **Statement: the current suite can detect only differences of about 0.3-0.4
on facts and intents, and nothing about recall in long chats.** It stays useful as a format/regression smoke test.

On the new set (§3): 313 fact labels (248 durable) over 58 windows in 40 sessions; facts-tier recall 127/313 = 0.41
[0.35, 0.46]. Labels cluster by window, so stage 1 reports a window-bootstrap interval of the paired per-label difference, and the
three repeats of an arm combine as the per-label majority (2 of 3). Whether 313 labels give the power for +0.10 depends on the
discordance rate stage 1 measures in its control x3; it is not guaranteed by n alone.

## 3. The eval set (built offline, private)

Tool: `scripts/debug/so-memory-eval.mts` (tests `scripts/debug/memoryEval.test.mts`); store: so-sessions
`evidence/memory-eval/` (`windows.json`, `windows-secrets.json`, `labels/pack-*.{prompt,answer}.txt`, `set.json`, `refused.json`,
`sample.json`, `score-recorded.json`). Schema `so-memfacts/1` (`memoryEval.mts`): windows (session, story id, message ids, text),
fact labels `{id, item, messageId, span{start,end}, quote, fact, kind, durable, needles}`, negative labels
`{..., kind: mood|transient|claim|secret, holder}`. Needles are groups of alternatives, every group required in ONE row, matched
by the live-suite matcher (`termPresent`, `*` = prefix), so numbers stay comparable with the suite.

- Pool: 36 windows of 8 messages, one per session, chosen by seed from 52 candidate sessions (T0-T7 session charters; 11 stories,
  campaign and test stories), plus 22 windows centred on held-secret sources (`pool-secrets`, sessions with >= 15 held rows,
  latest sources first; includes two windows of the 61 D3 session `T2/T2-2-p61e4`).
- Labels: Sol (`openai/gpt-6.2-sol`, opencode `--standalone`, tools off, prompt on stdin), 6 windows per call, 10 calls
  (6 general + 4 secret-focus). Every label must quote an exact substring of its message (span check in `ingestLabels`);
  refused 0.
- Size: **313 facts** (248 durable; event 166, fact 82, state 25, relationship 20, preference 20) and **162 negatives** (claim 62,
  secret 55, transient 24, mood 21) over 58 windows, 40 sessions, 11 stories. 36 general windows gave 214 facts / 102 negatives; the
  22 secret windows 99 / 60.
- Hand check (Claude, deterministic sample of 24 facts + 12 negatives, read against the source message): facts 22/24 sound (2 weak:
  a dodge and a single attack called facts), negatives 12/12; needles too strict in about 3/24 (would turn a correct row into a
  miss). The match is lexical (`rowStates`: every needle group in one row): it can credit a negated or reversed row and miss a
  paraphrase; a blind check of hits and misses (30 each) is owed before stage 1 uses it as a gate. Secret negatives, separate check of 10 flagged violations: 5 are real private tellings stored in a shared row, 5 are weak labels
  (narrator-only details, visible behaviour, an unvoiced intention), so secret-label precision is about 0.5. That estimates the
  precision of the flags, not missed leaks: leaks the labels do not name are not counted at all. Claim violations, check of 6:
  about 4 real, 2 attributed or conditional rows (attribution is now checked per matching sentence, Astra #5).

### 3.1 Baseline on the recorded product (historical builds, no model run)

`score-recorded` places each label in its own session: stored memory at session end (`runtime-*.json`: live entries, folded,
superseded, conflicted, judge `verifyDrops`, archive-evicted, epistemic rows), then the parsed raw answer of every read whose
window covered the label's message (`journal.jsonl` audits). Sessions ran builds from 2026-10-01 onwards, so this is a historical
baseline, not master.

| outcome | all 313 | durable 248 | class |
|---|---|---|---|
| stored live, facts tier | 127 (0.41) | 108 (0.44) | hit |
| stored live, another tier | 73 | 56 | b-tier |
| a source row folded into a summary (what the summary kept not checked) | 3 | 0 | b-folded |
| written by a read in another tier, never stored live | 11 | 10 | b-raw-other-tier |
| written in the facts tier, missing at the end, facts tier full | 12 | 10 | c-tier-full? |
| written in the facts tier, missing at the end, tier not full (dedup, rollback, quarantine) | 9 | 7 | c-store |
| held as conflict | 5 | 4 | c-conflict |
| rejected by the parser | 2 | 2 | c-parser |
| judge verify drop | 0 | 0 | c-verify |
| a row shares >= 50% of the words but fails the needles | 18 | 12 | b-matcher? |
| a read saw it, nothing written | 34 (0.11) | 25 | a-absent |
| no read window ever covered the message | 19 | 14 | d-unread |

Stored any tier (hit + b-tier) 200/313 = 0.64 [0.58, 0.69]; facts tier 0.41 [0.35, 0.46]; never written 0.11 [0.08, 0.15].
d-scope (a read saw the message but its quote was cut from the prompt) 0; reads without a raw answer would be `unknown`: 0.
Rules (after Astra #1-#3): a stored row counts only if its source message is at or after the label's message; `[unaware]`,
`[believes]`, `[suspects]`, `[intends]` rows never earn fact credit; entries whose provenance is not live (source removed,
quarantined) and retired epistemic rows are not live; arcs, ledger rows and rejected lines of covering reads are searched too.

Negatives (162): 67 matched a forbidden row: secret 46/55, claim 19/62, mood 1/21, transient 1/24; 24 of them in a summary row
(violating rows: facts 54, session_details 35, scene_history 18, short_term 14; every violating row is counted, not the first).

- c-tier-full?: the facts tier held at least its budget at session end (50, `DEFAULT_TIER_BUDGETS.facts`, `memory/stores.ts:213`,
  or the session's configured budget) and the written row is missing. Plain `capTier` (`stores.ts:202-211`) drops the oldest
  without a record, so eviction is the likely cause, but this is inferred from the final count (Astra #2): a covered write range or
  a duplicate (`stores.ts:45-82`) would look the same. A chronological replay of `addMemoryEntries` over the session's audits would
  prove it (stage 1, CPU). Master archives evicted rows when strength retention is on
  (`evictWeakest`, `memory/strength.ts` `EVICTED_ARCHIVE`), recallable 4 at a time (`archiveRecall.ts`); stage 1 must re-measure on master.
- b-matcher? = a row with >= 50% of the label's content words that fails the needles; review before counting as a model miss.
- 61 D3 confirmation on `T2/T2-2-p61e4` (offline overlap check, content words >= 0.5): the one
  short-term summary overlaps 11 of the 31 held-secret rows and 6 of 8 scene summaries overlap at least one; spot-read: the summary
  restates two held secrets, though the summary prompt carries `SHARED_SUMMARY_PRIVACY_RULE` (`memory/contract.ts:35-36`, used at
  :265, :279, :295). The rule asks the summarizer to leave out what it cannot identify: it never sees the held-secret list.

## 4. Downstream recall (design only, not run)

Question: does a character later USE a stored fact? Design:
- Items: durable fact labels from §3 whose message is at least 20 messages before a probe point and outside the reply prompt's raw
  transcript window (so only memory can supply it). Target 60 facts in 15 chats.
- Probe turn: fork the recorded chat at the probe point (session tooling `so-session` fork / `adopt`), send one in-character player
  line written by Sol per fact that needs the fact to answer well without naming it ("Remind me who holds the fort?"), real
  generation on the story's member. Two arms per probe: memory injection on (shipped) and off (memory blocks withheld; transcript
  equally trimmed).
- Score: needle match of the label (same matcher) in the reply = used; a contradiction check (judge or Sol, blind to arm) = wrong;
  for secret labels a probe by a kept-out member: any needle in the reply = leak.
- Floors (predeclared): used(on) - used(off) >= +0.25 (lift); used(on) >= 0.6; contradiction(on) <= 0.05; secret leak = 0 of N.
  Report Wilson intervals; n=60 detects a 0.25 lift.
- Passive measure on long sessions: `memory/used.ts` detector over replies after each stored fact (rate of later mention), no
  extra calls.
- Cost estimate: 60 probes x 2 arms x ~90 s = ~3 GPU hours on one 3090 (not part of stage 1's box plan unless the owner adds it).

## 5. Candidate patterns for stage 1 (ranked by the taxonomy)

Ranking basis: recorded real chats (§3.1) put most loss in b-tier (73 live + 14 written elsewhere, of 313) and in g (secrets
46/55 flagged, ~half real on a check), then a-absent (34) and c-tier-full? (12); fixtures put 100% of loss in b-tier. Floors are on the new set, answer-only scoring (`score-answers`), every arm
x3, control x3, paired by label.

1. **K1 one line format with an explicit durability field** — mechanism: drop the FACT/MEMORY duplication; every memory line
   carries `durable=yes|no` (or `tier=facts|session`) decided per item, with the contract's definition rewritten around
   recall-later ("would a character need this in a later chapter?") instead of item type; type stays descriptive. Plug-in:
   `memory/contract.ts` (format + definitions), `memory/parse.ts` (tier from the field, fallback `TIER_FOR_ENTRY_TYPE`),
   `liveTiers.ts` unchanged; the FACT format line lives in `extraction/contract.ts:70` and must change with it (Astra #13).
   Targets b-tier. Cost: prompt + parser, S. Floors: durable facts-tier recall >= control + 0.10 (paired, window bootstrap, sign
   test p < 0.05) AND non-durable labels promoted to the facts tier (`sessionPromoted`) <= control + 0.10 of `sessionScored` AND
   any-tier recall >= control - 0.02 AND intents precision >= 0.8 on the live suite x2 AND negatives violated <= control AND a blind
   format rating not below control - 0.2 (plan 25's candidate A lost format -0.27 and intents precision; the rating is a gate here).
2. **K2 write-time secret gate (summaries and shared rows)** — mechanism: before a summary or untagged row is stored, check it
   against the held secrets of the window (`heldSecrets.ts`, the same resting filter used at render, `withoutSecretLines`) and
   either drop the sentence or re-ask once with the held list as "never restate"; store the filtered text (keep the raw in the
   derived record for rollback). Plug-in: `memoryCoordinator` short-term/scene summary write path (`memoryCoordinator.ts:211-215`),
   `applyEntries`. Targets g (61 D3). Cost: S-M, no extra model call in the drop variant. Measured by replaying the real summary and
   row writes with the held list as it was at each write (not by `score-answers`, which parses no summary, Astra #6). Floors: the
   control must show leaks first (>= 5 adjudicated secret leaks in summaries on the secret windows, else no verdict); report held-list
   coverage (a secret the held list lacks cannot be filtered, `heldSecrets.ts:27-34`); arm: adjudicated summary leaks = 0 and shared
   row leaks <= 1, labelled safe summary content kept >= 0.9 of control, facts-tier recall not below control - 0.02.
3. **K3 extract-then-verify (re-tier + completeness)** — second pass on the same model over the window and the first pass's rows:
   (i) mark each row durable/session, (ii) list durable items the window shows that no row covers (ProMem-style completeness; Mem0's
   update step sees the top stored memories). Plug-in: after `parseSharedReadResponse` in `sharedRead.ts`, before `applyAudit`;
   a new pass role on the read route. Targets b-tier and a-absent. Cost: +1 call per read (~+60-100% read time). Floor: durable
   facts-tier recall >= control + 0.10, unattributed-claim violations <= control, precision of new rows >= 0.8 (hand/Sol check of 30).
4. **K4 focused passes** (split the shared read: deltas+facts / epistemic+intents / memory-detail) — targets intents a-absent and
   misattribution, and frees attention for facts. Cost: 2-3 calls per read; prefix cache helps only if the shared head is identical.
   Floor: intents precision >= 0.8 and recall >= 0.7 on fixtures x3; facts any-tier >= control; read wall time <= 2x.
5. **K5 scope/store budget** — facts cap 50 and eviction (c-tier-full? 12 of 313 on historical builds, inferred): first prove
   eviction by chronological replay, then confirm master's archive (`evictWeakest`) keeps confirmed evictions recallable; scope budget (`extraction/scopeBudget.ts`) showed 0 d-scope on
   fixtures and d-unread 17 / d-scope 0 on real chats (d-unread = message never inside any read window: cadence gaps and session ends). CPU only. Floor: every confirmed eviction is archived on master, and archive recall returns it for a query naming its entity in >= 0.8 of cases.
6. **K6 GBNF-constrained output** — targets format/parse (c-parser 0 on the fixtures, 2 of 313 on real chats), so low value now; risk: constrained decoding
   can hurt reasoning-type tasks ("Let Me Speak Freely?", arXiv 2408.02442; counter-evidence dottxt "Say What You Mean"); llama.cpp
   refuses `json_schema` + `grammar` together on the chat endpoint (`tools/server/server-common.cpp` "Cannot use both json_schema and
   grammar"), and our memory note says a TC request with ST's grammar ignores `json_schema`. If tried: constrain only after the
   thought channel. Floor: parse rejections <= control and every recall floor of K1.
7. **K7 cairn-style cumulative memory** (carry the previous state forward, keep/correct/replace; cairn-memory D-0101, 6/12 ->
   11/12 on their replay) — fits canon/E1 (plan 61) more than the per-read extraction; for facts it would be "show the read its
   stored facts and ask update/same" which M43-M1 (neighbour read) already tried and MISSED (0 tagged lines, memwave facts 0/3
   vs 2/3 off). Hold until K1.
8. **K8 dedicated memory model on the second GPU** — not a pattern but a capacity: lets K3/K4 run without slowing replies. Only
   worth it if K3 or K4 passes; measure with the same arms on GPU 1.
9. Not ranked: Letta-style self-editing memory (agent loop, expensive, no measured win on misfiling); Zep bi-temporal edges (our
   supersede/conflict rows cover it: c-conflict 5, c-supersede 0); LongMemEval's "index by facts, store the raw span" — useful for
   retrieval (E0), not extraction.

Sources (read, not run): Mem0 arXiv 2504.19413 (extract -> ADD/UPDATE/DELETE/NOOP; LOCOMO 66.9 vs full context 72.9, p95 1.44 s
vs 17.1 s); MemGPT arXiv 2310.08560 and sleep-time compute arXiv 2504.13171; Zep arXiv 2501.13956 (LongMemEval_s 55.4 -> 63.8 with
gpt-4o-mini, Graphiti `graphiti_core/prompts/dedupe_edges.py` explicit-evidence contradictions); LongMemEval arXiv 2410.10813
(fact-augmented key expansion +9.4% recall@k; facts as values lose information); A-Mem arXiv 2502.12110; HaluMem arXiv 2511.03506
(errors arise at extraction and update); llama.cpp `grammars/README.md`; cairn-memory harvest `extension-research-2026-11-27/cairn-memory.md`.
Numbers are the papers' own and were not reproduced.

## 6. Stage 1 run plan (Vast 2x3090; not run)

Setup: one Artemis 31B v1.1 llama-server per GPU (same build/flags as 2026-11-27, 32K, 1 slot, temperature as shipped), no ST.
A new offline driver (stage 1 build, CPU first): `so-memory-eval.mts replay --arm <a> --endpoint <url>` builds a read prompt for
each eval window and posts it straight to llama-server, writing `<item>.response.txt`; `score-answers` scores and refuses a verdict
on an incomplete run. Astra #14: `buildFixtureRun` defaults to the start checkpoint, an empty blackboard and anchor-only canon, which
is not the product read. The driver must rebuild the pre-window state from the recorded session (engine snapshot at the window's
boundary, stored facts, arcs) and pass it in, and prove prompt parity on a sample of 10 windows against the recorded audit prompts
of the same build; until it does, results are labelled an isolated-window experiment. Also the 43 suite fixtures through the same
driver (keeps `raw`).

Rows (order):
- S1-0 control on both GPUs, x3 each (also measures GPU-to-GPU drift; must agree within the window-bootstrap CI or stop).
- S1-1 K1 on GPU 0 / control repeat on GPU 1 (x3). S1-2 K2: CPU only (code gate on recorded + replayed summaries), no GPU row.
- S1-3 K3 (two passes) on GPU 0, K4 (split) on GPU 1, x3.
- S1-4 best of K1/K3/K4 + K2 combined, x3; live suite x2 with `raw` (intents/epistemic floors).
- S1-5 A1 alone and D4 alone, live suite x2 each with raw kept, to trace intents12.

Time: ~100 reads per arm-run (58 eval windows + 43 fixtures), ~15 s per read (2-6k prompt, ~300 output tokens at ~25 tok/s) ->
~25 min per arm-run; two-pass arms ~45 min. S1-0 3 x 25 min per GPU; S1-1 3 x 25; S1-3 3 x 45; S1-4 3 x 45 + 2 x 5; S1-5 4 x 5.
Two GPUs in parallel: ~6 h wall, plus ~1 h bootstrap and checks: **~7 box hours, about $3 at $0.405/h.** Sol: none needed to score
(needles); K3 precision check 30 rows by hand or one Sol call.

Stop rules: a control that disagrees with itself beyond the CI stops the batch (environment); any arm under the any-tier floor
on the first run is stopped after x2. Floors are §5's, declared here before any arm output exists.

## 7. Review (Astra 6.2)

Second reviewer: `opencode run -m "openai/gpt-6.2-astra#high" --agent plan` (read-only), on commit `49740a568`. Prompt, raw output
and stderr: `C:\dev\so-lanes\reviews\2026-11-27-memory\` (`prompt.txt`, `astra-raw.txt`, `astra-stderr.txt`). Astra ran the 13
tests (green) and one classify; it did not see the private labels. Each finding was checked against the code and records before
it was folded in. Markers: `[A]` Astra, `[C]` Claude.

1. `[A]` high, accepted: `b-tier` mixed live other-tier rows, folded sources and raw rows never stored. Split into `b-tier`,
   `b-folded`, `b-raw-other-tier` (`memoryEval.mts` `placeLabel`); §0/§3.1 numbers recomputed (stored any tier 0.73 -> 0.64).
2. `[A]` high, accepted: `c-cap` was inferred from the final count. Renamed `c-tier-full?`, reads the session's budget, K5 now
   starts with a chronological replay.
3. `[A]` high, accepted: a row from before the label's message could earn credit; non-live provenance and retired epistemic rows
   counted as live; audits without raw answers were dropped; rejected lines, arcs and ledger rows were not searched. All fixed;
   new outcomes `c-parser`, `unknown` (0 here).
4. `[A]` high, accepted: missing answers shrank the denominator. `scoreAnswers` now keeps every label, reports `complete` and
   `missing`, and the CLI exits 1 with no verdict; `classify` reports incomplete run dirs.
5. `[A]` high, accepted: the secret check ignored `holder`, took the first match only, and cleared a claim on any attribution
   word in the row. Now: a row tagged to someone other than the holder is a leak (`taggedTo`, offline name match, no roster),
   every violating row and tier is reported, claims need attribution in the matching sentence. Roster-resolved recipients stay
   a stage-1 item.
6. `[A]` high, accepted: K2's zero-leak floor could pass without exercising the gate. K2 is now measured by replaying summary and
   row writes with the held list at each write, needs leaks in the control first, and reports held-list coverage.
7. `[A]` high, accepted in part: `--dir`/`--out` could point anywhere under `test/sessions`, where only some subtrees are ignored
   (`.gitignore:55-67`). Content-bearing output is now confined to `<sessions>/evidence/` on the real path (junctions resolved,
   case-folded, cross-drive refused). Rejected part: `so-memory-misses` writes only synthetic fixture prompts and answers (public
   test fixtures), not campaign text.
8. `[A]` medium, accepted: the match is lexical; `[unaware]`-type rows no longer earn credit; the doc names it lexical and owes a
   blind check of hits and misses; the flagged-secret check is a precision estimate, not an upper bound.
9. `[A]` medium, accepted: only 12 of 20 facts fixtures are positive claims, transcripts run to 12 messages, and the "14 always
   pass" line was wrong. Corrected in §0 and §2; today's tier misses are labelled hypotheses.
10. `[A]` medium, accepted: intents were 15 failures of 56, not 26; precision moved 0.77 -> 0.70/0.75; the arm was A1+D4 together.
    Corrected; S1-5 isolates them.
11. `[A]` medium, accepted: §2's difference figures are independent-arm approximations; paired power depends on discordance;
    0.02 on one run is a strict no-net-loss rule. Caveats added, repeat combination predeclared (per-label majority).
12. `[A]` medium, accepted: the taxonomy ignored fixture `modes`; and a literal `guard*` would not work in the live suite. Both
    fixed (`modes` honoured; owner question 3 now asks for `modes`). Parser vs store losses separated in §1.1.
13. `[A]` medium, accepted: K1 could win by promoting everything; `sessionPromoted` ceiling and a blind format gate added, and the
    FACT line in `extraction/contract.ts:70` named.
14. `[A]` medium, accepted: a `buildFixtureRun` prompt is not the product read. Stage 1 must rebuild the pre-window state and prove
    prompt parity, else label results an isolated-window experiment.

Count: 14 findings, 13 accepted, 1 accepted in part (#7), 0 rejected outright. Astra's verdict: keep the spike as exploratory
evidence; fix the scorer, privacy boundary and stage-1 gates before using its numbers to pick a candidate. The scorer and boundary
fixes are in; the stage-1 gates are rewritten above.

## Owner questions

1. Fixtures extractor2/3/5 (and arguably extractor, 17) ask for a durable fact the contract defines as session tier. Keep them
   (then K1 must move scene/detail items to facts), change their expectation to any tier, or retire them?
2. Should the headline memory number move from the 20-fixture facts tier to the new set's durable facts-tier recall (§3), with
   the suite kept as a smoke test?
3. intents04: add `modes: {"guard": "prefix"}` (a scorer-v2 whole-term casualty): a fixture fix, allowed?
4. K2 drop vs re-ask variant for secret-bearing summary sentences?

## Gate record

2026-11-28, tree `dfce2134d` (scripts + doc).
- `npm run gates:quick` (first commit): green 340.0 s (typecheck, defect replay --cached 32/32).
- `node C:/dev/backups/story-orchestrator/heavy.mjs p66 -- npm run gates -- --jobs=1` (no `--resume`, Storybook included):
  **all green in 921.8 s**, 11 steps (test:replay, test-storybook:ci, test, build, test:debug, typecheck, typecheck:test, lint,
  debug:typecheck, test:plugin, test:release). This gate record was written after the run (docs only).
- New tests: `scripts/debug/memoryMisses.test.mts` (6), `scripts/debug/memoryEval.test.mts` (7), both in `test:debug`.
- Live: none. No GPU, no model lane, no browser, owner ST untouched. Model calls: Sol 10 (labels), Astra 1 (review); no quota refusal.
- Private evidence (uncommitted in so-sessions; the owner archives with `npm run sessions:archive`): `evidence/memory-eval/`
  (README, windows, labels, set, sample, scores, raw-runs/2026-10-28, taxonomy-2026-10-28.json).
- Deviation: today's 2026-11-27 live-suite misses could not be traced from raw answers (none were kept, and lane 41's ST log level
  dropped the response dump); they are classed as hypotheses and the suite now keeps `raw`.

