# v3.0 66 — Memory extraction spike, stage 0: diagnosis and a bigger measuring stick

Status 2026-12-05: K2c ADOPTED as trial `memory.tellingCheck` (off) on `v3.0-x-summaryprivacy` (unmerged); K2s not adopted (§K2c/K2s adoption).

Status 2026-11-28 (later): stage 2 prep BUILT on branch `v3.0-66-s2` (CPU only): K4a as product option `memory.focusedPasses`
(off), R-perm as `memory.permanentFacts` (off), K3a, K2c, K2s, memoryVerify scoring, K2 held-list finding, replay-vs-product gap,
floors and run plan (§8); not run. Status 2026-11-28: stage 1 RUN on Vast (3.7 box hours): no arm passes every floor; K4 meets every measurable floor (intents owed),
K3 fails claims and new-row precision, K1 and K2 fail (§Stage 1 record). Status 2026-11-27: stage 0 DONE (diagnosis, tooling,
eval set, designs). Nothing in the product changed. Stage 1 (§6) was then a plan,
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

### 6.1 Replay driver (built 2026-11-28, branch `v3.0-66-replay`, CPU only)

`scripts/debug/so-memory-eval.mts` gains `parity`, `replay`, `k2-replay`, `selftest`; pure half `lib/memoryReplay.mts`, product half
`lib/memoryReplayProduct.mts` (loads src through the typesafe loader; run with `node --experimental-transform-types`). Tests
`scripts/debug/memoryReplay.test.mts` (12, in `test:debug`; the last spawns `selftest`).

- **Prompt = the product's own code.** Every prompt comes from `runSharedRead` with a capturing model (answers `NO_DELTA`), so the
  driver renders exactly what the read path renders; a recorded judge outcome is replayed as a fake `judgeTyped` (only the residual
  scope matters to the prompt).
- **State rebuild** (`readInputsFor` for a recorded read, `windowInputsFor` for an eval window): engine state from `engineHistory`
  (the last committed state before the read's start = its first read model call minus its duration); stored memory at that boundary
  (rows written later dropped, later supersedes undone, rows a later derived record removed put back, the read's own output dropped:
  created at its boundary and quoted verbatim by its own answer and by no earlier finished read); arcs reopened if resolved later;
  epistemic rows un-retired, own-boundary rows only once their epistemic pass finished before the read; held secrets and the resting
  filter from that list; open promises by `rollbackPromises`; fired transitions from the log; entities carried from the last recorded
  prompt's `Known entities` line plus ledger names gained since (the end-of-session ledger loses order: rolled-back and capped rows
  leave no record); scope keys from the read (eval windows: the nearest earlier recorded read, judged keys included and asked of the
  model, since no judge runs on the boxes); settings from the session's `effective-settings.json`.
- **Parity** (`parity`): a deterministic spread sample of recorded reads from sessions recorded on this tree's read renderer (an
  ancestor build with no change under `src/extraction`, `src/memory` since, tests excluded); byte compare against the audit prompt,
  section diff on a miss (hashes and offsets only), and the wire prompt (instruct wrapper taken from ANOTHER read's payload of the same
  session) against the recorded payload. Writes `evidence/memory-eval/parity.json`.
- **Label**: `replay` and `score-answers` print `EXPERIMENT: isolated-window only, NOT the product read (...)` unless `parity.json` is
  proven (10/10 prompts and every checked wire byte-exact) on this exact HEAD; `run.json` and the score file carry the label.
- **Replay** (`replay --arm <id> --endpoint <url>`): one read per eval window posted to `<endpoint>/completion` (llama-server native),
  wrapper and samplers from a recorded read payload (same-renderer sessions first, recorded in `run.json`); per pass
  `<item>.<pass>.prompt.txt|response.txt`, combined answer `<item>.response.txt` (what `score-answers` reads); resumes by skipping
  answered items; output only under `evidence/memory-eval/runs/<run>/` (`assertPrivate`).
- **Arms**: `control` (shipped read, recorded settings), `A1` (`readLayout: stable-first` alone) and `D4` (`promiseAddressee` alone)
  are real product options. `K1` (durability line before `Output:`), `K3` (second verify pass over the first answer + transcript),
  `K4` (deltas-only pass + memory pass), `K2` (CPU: `k2-replay`, every stored summary write gated with the held list as it stood at
  that write; stub gate = the product's `withoutSecrets`, drop variant) are STUBS: refused without `--stub-arms`, prompts marked
  `STUB`. Their text is the stage-1 work.

Results (counts only, private detail in `evidence/memory-eval/`):
- Parity on `c2c8907a4` (eligible sessions: 1 of 40, `T2/T2-2-p61e4`, the only eval session on the current renderer; its build was dirty):
  **7/10 sampled reads byte-exact**, wire 6/9 exact (1 sampled read has no payload; the 3 wire misses are the 3 prompt misses).
  Diverging sections: neighbours 3, arcs 1, canon 1. Whole session: 18/28 reads exact. **Parity NOT proven**: replay results are an
  isolated-window experiment. Historical sessions (other builds, informational, 10 reads): 0/10, every one diverging in the constant
  rule sections, as expected.
- Plumbing smoke against a local fake endpoint: every arm (control, A1, D4, K1, K3, K4) built and posted 58/58 eval windows; each
  control prompt carries exactly its window's messages (58/58); A1 differs from control on 58/58. Smoke runs deleted.
- `k2-replay --stub-arms`: 40 sessions, 382 summary writes, 257 with a non-empty held list at write time, 58 changed by the stub
  gate; secret labels restated by some summary (lexical): 27 control, 15 gated. Not adjudicated leaks (§5 K2 needs adjudication).

What stage 1 still owes before box time:
1. Parity: the 3 misses are memory-at-time losses the end-of-session blob cannot undo (rows expired at scene ends or deduped without
   a derived record, neighbour order of put-back rows). Either a chronological replay of the audits through the store
   (`addMemoryEntries`/`capAllTiers`, the K5 replay) or a per-read record of the read inputs in the product journal. Only one eval
   session is on the current renderer: proving parity on "a sample of 10" needs fresh sessions on this build (or relabelling the
   other 57 windows as historical-build state rendered by today's renderer).
2. Arm contents: K1/K3/K4 prompt text, K2 gate (drop vs re-ask, owner question 4) and its adjudication pass; K1 needs the parser
   change (`memory/parse.ts`) to score a durable field.
3. Eval windows are 8 messages, product cadence windows are shorter; the read budget trim (`fitReadWindow`) is not applied (no
   token meter offline; none of the 58 prompts is near 32K).
4. The 43 suite fixtures through the same driver (`buildFixtureRun` already keeps `raw`), and the S1-0 control x3 on both GPUs.

### 6.2 Store replay, real arms, decisions (2026-11-28, branch `v3.0-66-arms`, CPU only)

**Parity: proven on the one qualifying session.** The 6.1 misses were not lost data but a wrong clock: the blob stamps every write
with a boundary, and several reads and passes land inside one boundary. `storeClock` (`lib/memoryReplay.mts`, 66 K5) dates each
write by the call that made it, from the journal: a shared-read row by the first audit (in its boundary or the one before) that
quotes it; a pass row (scene summary, short term, supersession, epistemic, ledger) by the first call of that pass that answered in
its boundary; epistemic and ledger rows first by an audit that quotes them (the shared read writes them too); dedup by the first
audit applied in its boundary; a conflict by its `detectedAt`; a retirement by the audit that quotes the retired row. A read's
start = its first read model call less the typed judge call before it (the scheduler takes state, asks the judge, then the model).
`entriesBefore`/`arcsBefore`/`epistemicBefore`/`ledgerBefore` replay the store to that moment; ledger entity order also replays the
ledger lines of every audit applied before it (a row a later rollback or cap removed leaves no stored trace). The 6.1 entity carry
from the previous prompt is gone (not needed, and it read a prompt).
- `parity` on `T2/T2-2-p61e4`: **10/10 sampled reads byte-exact, wire 9/9** (one sampled read has no payload); all 28 reads of the
  session: **28/28, wire 27/27**. Replay runs on this tree now print `EXPERIMENT: product read`.
- Caveat: one session, one build (dirty at record time). This branch changes `src/memory` (K1, off by default), so the eligibility
  rule (no renderer change since the recorded build) now excludes the session and parity is run with `--sessions T2/T2-2-p61e4`.
  The other 39 eval sessions are historical builds: their windows render with today's renderer from replayed state, which is the
  product read of this build for that state, not a replay of what those builds sent. Fresh sessions on this build (Vast) widen it.
- The parity id is the tree, not the commit: `treeId` = HEAD plus a digest of uncommitted `src/` and `scripts/debug/` changes, so a
  dirty tree never inherits a clean tree's proof (seen live: arms run after an edit flipped to isolated-window).

**Arms (all real, no stubs):**
- `K1`: product setting `memory.durableField` (default **off**; Settings > Authoring > Prompt trials `#so-durable-field`). On, the
  read contract replaces the facts/session type list with a recall-later rule and asks `durable=<yes|no>` on every MEMORY line;
  the parser files `durable=yes` in the facts tier and `no` in session details, unmarked lines by type as before
  (`memory/contract.ts` `DURABLE_RULES`, `memory/parse.ts` `MemoryLineOptions`, `parseSharedReadResponse(..., options)`, threaded
  through `readMemoryParts` -> `readTags.durable` -> `runSharedRead`). The arm turns the flag on; scoring parses with the field.
- `K3`: second pass `[MEMORY CHECK]` over the same transcript and the first pass's numbered FACT/MEMORY lines: `KEEP m<n>
  durable=yes|no` per line plus FACT lines for durable items no line covers; `applyVerify` writes the decisions into the first
  answer (a FACT judged not durable becomes a session MEMORY line) and appends the new facts; parsed with the durable field.
- `K4`: three passes over one prompt head with a focus line before `Output:` (deltas+facts / knowledge+state / memory+arcs+scene);
  each pass keeps only its own line kinds, so passes 2-3 reuse the whole prompt prefix.
- `K2` (`k2-replay`): every summary write (live, superseded or later removed: 382 in 40 sessions) gated with the held list as it
  stood at that write (store clock): clean passes; a restating summary is re-asked once with the held list (`--endpoint`), then
  the sentences that still restate a secret are dropped (product `withoutSecrets`). `--adjudicate n`: one Sol call over a spread
  sample of the lexical secret-label hits, judging the control summary and the gated one where the gate changed it.
- `A1`, `D4`, `control` unchanged.

K2 on the recorded writes (drop only, no model): 247 writes had a non-empty held list, 54 restate a held secret and were cut.
Adjudication (Sol `openai/gpt-6.2-sol`, one call, 20 of 34 lexical hits, 28 items, 0 missing): **14 control summaries leak**, 5
still leak after the drop gate. So the control shows leaks (>= 5, §5 K2 precondition met) and the drop alone is not enough; the
re-ask is what stage 1 measures. Private: `evidence/memory-eval/k2-replay.json`, `k2-adjudication/`.

Plumbing (local fake endpoint, every arm, 58/58 eval windows each, `score-answers` complete on each; runs deleted): control, A1,
D4, K1, K3 (116 prompts), K4 (174 prompts), K2 with a fake re-ask (54 re-asked). Eval prompts average ~25k chars (~6k tokens),
the size of the recorded reads (mean 17.1 s, median 15.4 s, p90 29.6 s on the 3090 in `T2/T2-2-p61e4`).

**Box estimate (Vast 2x3090, read = 17 s, 58 eval windows + 43 suite fixtures = ~100 reads per arm-run):** control/K1/A1/D4
~29 min per run; K3 ~42 min (verify pass ~8 s, shorter prompt); K4 ~56 min (passes 2-3 prefix-cached, ~8 s each); K2 re-asks
~54 x 10 s = ~10 min per run. S1-0 control x3 per GPU: 1.5 h wall. Arms x3: K1 1.5 h, K3 2.1 h, K4 2.8 h, K2 0.5 h, A1/D4 live
suite x2 each 0.3 h, S1-4 combined x3 + suite 2.4 h = ~9.6 GPU-hours, ~4.8 h wall on two GPUs. **Total ~7.5 box hours with 1 h
bootstrap and checks (~$3 at $0.405/h).** The 43 suite fixtures still go through `so-live-suite` (an ST lane), not this driver;
eval windows alone halve the arm times.

**Decided by Claude for the owner 2026-11-28** (owner questions 1-4, delegated):
1. Fixtures extractor, extractor2, extractor3, extractor5, extractor17: the facts expectation accepts any tier (`"tier": "any"`:
   FACT or MEMORY rows; live scorer, jest golden check, miss taxonomy).
2. Headline memory number = **durable facts-tier recall on the eval set** (`score-answers` prints `headline`); the 20-fixture
   suite stays as a smoke test.
3. intents04: `modes: {"guard": "prefix"}` on its claim.
4. K2: re-ask once with the held list, then drop the sentence if it still restates a secret.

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

All four decided by Claude for the owner 2026-11-28 (delegated): see §6.2.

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

2026-11-28, stage 1 replay driver, branch `v3.0-66-replay`, code commit `c2c8907a4` (scripts only, worktree `C:\dev\so-66-replay`).
- Tests first: `node --test scripts/debug/memoryReplay.test.mts` 12/12 (incl. `selftest`: byte-exact rebuild of a synthetic session
  on a public fixture through `runSharedRead`).
- `npm run gates:quick`: green 234.0 s (typecheck, defect replay --cached 32/32).
- `node C:/dev/backups/story-orchestrator/heavy.mjs p66r -- npm run gates -- --jobs=1` (no `--resume`, Storybook included):
  **all green in 1244.6 s**, 11 steps (test:replay, test-storybook:ci, test, build, test:debug, typecheck, typecheck:test, lint,
  debug:typecheck, test:plugin, test:release).
- `so-memory-eval.mts parity` on `c2c8907a4`: 7/10 prompts exact, wire 6/9, NOT proven (§6.1). `k2-replay --stub-arms` and a
  fake-endpoint smoke of every model arm (58/58 windows each) ran; smoke runs deleted. No model call, no GPU, no ST, no browser.
- Private evidence (uncommitted, so-sessions): `evidence/memory-eval/parity.json`, `parity-historical.json`, `k2-replay.json`.
- Deviations: parity eligibility uses `src/extraction` + `src/memory` only (`src/engine` changed since the recorded build in
  life-label code that the read prompt does not use); new script files are LF in the working tree (git stores LF either way).

2026-11-28, stage 1 arms, branch `v3.0-66-arms`, code commit `217f45950` (worktree `C:\dev\so-66-replay`).
- Tests first: `scripts/debug/memoryReplay.test.mts` 13/13 (store clock, replay, K1-K4, K2 gate and adjudication parsing, selftest
  through `runSharedRead` with every model arm); `liveSuiteScore`, `memoryMisses`, `memoryEval` tests extended (tier any, headline);
  jest `src/memory/durableField.test.ts` (3) and `parse.test.ts` (durable field).
- `npm run gates:quick`: green 191.7 s (after two red runs: session baseline, Show me targets, a plan-citing comment, settings reference).
- `node C:/dev/backups/story-orchestrator/heavy.mjs p66a -- npm run gates -- --jobs=1` (no `--resume`, Storybook included):
  **all green in 741.4 s**, 11 steps.
- `parity --sessions T2/T2-2-p61e4` on `217f45950`: 10/10 prompts, wire 9/9, PROVEN; all reads 28/28, wire 27/27.
- Model calls: Sol 1 (K2 adjudication, 28 items). No GPU, no ST, no browser. Plumbing against a local fake endpoint only.
- Private evidence (uncommitted, so-sessions): `parity.json`, `parity-all-reads.json`, `k2-replay.json`, `k2-adjudication/`.
- Deviations: parity runs with a named session (this branch changes `src/memory` behind an off-by-default setting, which the
  same-renderer rule cannot tell from a default-render change); the 43 suite fixtures still run through `so-live-suite`, not the driver.

2026-11-28, stage 2 prep, branch `v3.0-66-s2`, code commits `f16167133` + `77d0df192` (worktree `C:\dev\so-66-s2`).
- Tests: jest `src/extraction/focusedRead.test.ts` (5) and `src/memory/parse.test.ts` (R-perm); `scripts/debug/memoryReplay.test.mts`
  18/18 incl. `selftest` (18 checks: `k4aProductParity`, `k4aAttribution`, `k3aVerifyPass`, `k2cPrivacyHeld` new).
- `npm run gates:quick`: green 309.2 s on `f16167133`; on the follow-up red once (two max-len lines, `runtime/types.ts` over its file
  budget), fixed without raising a baseline.
- `node C:/dev/backups/story-orchestrator/heavy.mjs so-66-s2 -- npm run gates -- --jobs=1` on `77d0df192` (no `--resume`, Storybook
  included): **all green in 1017.7 s**, 11 steps. This record was written after the run (docs only).
- CPU runs: K2 drop-only coverage replay; `score-recorded-reads` (all and `--one`, with and without `--perm`); `score-answers --perm` on
  stage 1 control GPU 0 r1; fake-endpoint plumbing for K4a, K3a, K2c, K2s and a dry `verify-answers` (plumbing outputs deleted).
- Model calls: none (Sol/Astra quota exhausted; `verify-answers` ran dry, no TypeSafe call). No GPU, no ST, no browser, no lane.
- Deviations: `verify-answers` passes the transcript speakers as cast (no roster in a run dir); `runtime/types.ts` holds the three
  memory trial flags on one line to stay inside its file budget.

## Stage 1 record

2026-11-28, Vast 62882574 (2x RTX 3090), box use 08:10-11:53 UTC = **3.7 box hours (~$1.50)**. Branch `v3.0-66-s1` (worktree
`C:\dev\so-66-s1`), code tree = master `d809eaac5` throughout (later commits on this branch are docs only; parity re-run after each).
Full timestamped entries: `66-memory-spike-log.md` §Stage 1 run log. Counts only; all answers and labels private
(so-sessions `evidence/memory-eval/`).

Setup
- One plain llama-server per GPU: patched b11888 (the box's only build, as the 2026-11-27 second slot), Artemis 31B v1.1 Q4_K_M + MTP
  draft, 32768 ctx, 1 slot, q8_0 KV, flash-attn, 16 threads; samplers from the recorded read payload (temperature 0.1). No ST on the
  box. Replay over ssh tunnels (local 18960/18961); live suite on lane 57 (owner data copy, images off, frozen bundle `5df3a204` built
  from this tree) through `pod 57 7` (18087).
- Parity on `d809eaac5`: 10/10 prompts, wire 9/9, **proven** (one session, `--sessions T2/T2-2-p61e4`); every replay run is labelled
  `EXPERIMENT: product read`. Caveat unchanged: one session on the current renderer; the other 39 sessions' windows are rendered by
  today's renderer from replayed state.
- Scoring: `score-answers` per run (n = 248 durable labels for the headline, 313 for any tier, 162 negatives); arms vs control by
  per-label majority of 3, paired, 10,000-sample window bootstrap 95% CI, exact sign test on discordant labels (scripts in
  `evidence/memory-eval/s1-tools/`). Floors are §5's, unchanged.

Per row (headline = durable facts-tier recall; CI = window bootstrap of the paired difference)
- S1-0 control x3 per GPU: headline per run 0.13-0.16 (e.g. 36/248 = 0.145, Wilson [0.107, 0.194]); any tier 0.31-0.35. GPU 0 vs
  GPU 1 majority: headline +0.016 [-0.007, +0.042], any tier -0.006 [-0.032, +0.023]. **Stop rule not triggered.**
- S1-1 control repeat x3 on GPU 1: agrees with GPU 1's S1-0 (headline -0.004 [-0.025, +0.020]); against GPU 0 the CI just excludes 0
  (-0.020 [-0.039, -0.004], sign 0/5, p 0.063). Read as a small GPU offset, not an environment stop (each GPU agrees with itself);
  arms were compared with their own GPU's control from then on. **Flagged for the owner** (a strict reading of the stop rule would
  have stopped here).
- S1-1 K1 (GPU 0): r1 headline 0.210 (+0.060 [-0.016, +0.126]) but any tier -0.026, under the control - 0.02 floor, so **stop rule:
  stopped after x2**. r2 +0.052 [-0.023, +0.116], any tier -0.042. **FAIL** (headline floor +0.10, any-tier floor).
- S1-2 K2 drop (CPU): 382 summary writes, 247 with a held list, 54 cut; lexical hits 27 -> 15.
- S1-3 K3 x3 (GPU 0, two passes, 25-26 s a window): headline 0.367 vs 0.149, **+0.218 [+0.139, +0.300]**, 65/11, p < 0.001; any tier
  +0.096 [+0.055, +0.139]; sessionPromoted 5/65 (under the +0.10 ceiling). Unattributed-claim violations 13-16 of 62 vs control 4-5
  (**over** the <= control floor). New-row precision (Sol, 30 of 359 added FACT lines): **22/30 = 0.73** [0.56, 0.86], **under** 0.8.
  **FAIL.**
- S1-3 K4 x3 (GPU 1, three passes, 31-32 s a window vs 19 s = 1.65x): headline 0.270 vs 0.133, **+0.137 [+0.080, +0.199]**, 42/8,
  p < 0.001; any tier **+0.121 [+0.064, +0.174]**; sessionPromoted 6/65. Floors met: any tier >= control, wall <= 2x. Intents floor
  (fixtures x3) **not measurable** in stage 1 (K4 exists only in the driver). Claims 9-12 vs 2-5 and secrets 33-36 vs 24-30 rose (no
  K4 floor declared on them). **No verdict: every measurable floor met, intents owed.**
- S1-4 K2 re-ask + drop (GPU 0): 17 writes fixed by the re-ask, 37 still restating and cut; Sol adjudication of 20 of 34 hits:
  **control 16/20 leak, gated 7/20 leak**; text kept ~0.91. **FAIL** (floor 0). Combined eval row not run: nothing passed, and K2
  does not change reads.
- S1-5 live suites (GPU 0, x2 each): A1 intents precision 0.83 / 0.77, D4 0.80 / 0.83, control 0.82 / 0.83 (GPU 1: 0.91 / 0.80);
  facts 18/20 in every run. **intents12 fails with A1 in 2/2 runs and in 0 of 4 control and 0 of 2 D4 runs: A1 is the cause.**

Which arm wins
- **None passes every declared floor.** K3 has the largest recall gain but fails claims and new-row precision. K4 is the only arm
  that meets every floor stage 1 can measure; its intents floor needs a product build. K1 fails; K2 halves adjudicated leaks
  (16 -> 7 of 20) but misses its zero floor.
- Common cost of the multi-pass arms: unattributed-claim violations roughly triple (labels of kind claim), secrets rise a little;
  part of the extra recall is claims stated as fact.

Recommendation for stage 2
- Build K4 (focused passes over one cached head) as a product option behind a switch (off), run the live suite x3 for its intents
  floor, and add a claim-attribution rule to the memory pass before a rerun of the eval set x3; the 1.65x read time fits the local
  prefix cache.
- Do not adopt K3 as is; if pursued, constrain the verify pass's added facts (attributed evidence; precision >= 0.8 on a fresh
  30-row check) and rerun x3.
- K2: the re-ask cannot remove what the held list does not hold; measure held-list coverage of the 7 gated leaks first (a coverage
  fix, or a judge pass on summaries), then rerun with adjudication.
- Keep A1 off (intents12); D4 is neutral on intents (its GS6 half still owed).
- Owed before any adoption: fresh sessions on the current build to widen parity beyond one session; the blind format rating (K1's
  gate, also sensible for K4).

Stop-rule events
- S1-0: none. S1-1 control repeat: cross-GPU CI just excludes 0, not treated as a stop (flagged above). K1: stopped after x2 by the
  any-tier rule. K3, K4: any tier above floor on r1, ran x3.

Harness notes
- K3 r1's first ~1 min ran twice in parallel (a watcher fired twice); one copy killed; answers are single pass pairs.
- A stale tunnel briefly pointed lane 57 at GPU 1 before the A1 live suite; killed before any fixture ran.
- `--adjudicate` overwrites `k2-adjudication/`: the stage 0 pack was copied to `k2-adjudication-stage0-arms/` first, this run's to
  `s1-4-k2-adjudication/`.

Evidence (private, so-sessions `evidence/memory-eval/`)
- `runs/s1-0-control-g{0,1}-r{1,2,3}/`, `runs/s1-1-control-g1-r{1,2,3}/`, `runs/s1-1-K1-g0-r{1,2}/` (+ `_stopped-s1-1-K1-g0-r3/`),
  `runs/s1-3-K3-g0-r{1,2,3}/`, `runs/s1-3-K4-g1-r{1,2,3}/` (each with `run.json`, `score.json`, per-pass prompts and answers).
- `parity.json`, `s1-0-compare.json`, `s1-1-K1-compare.json`, `s1-3-K3-compare.json`, `s1-3-K4-compare.json`, `k3-precision/`,
  `s1-2-k2-drop.json`, `s1-4-k2-reask.json`, `s1-4-k2-adjudication/`, `s1-live-suite/` (8 reports), `s1-tools/` (scripts, run logs).
- Model calls: Sol 2 (K3 precision, K2 adjudication). No owner ST, no lane 0, no local GPU.

## 8. Stage 2 prep (2026-11-28, branch `v3.0-66-s2`, CPU only)

Built on master `7b2c87b64` (stage 1 record). No GPU, no model lane, no ST, no browser. Floors in §8.3 are written before any
stage 2 output exists.

### 8.1 Arms

- **K4a = product option `memory.focusedPasses`** (Settings > Authoring > Prompt trials `#so-focused-passes`, default **off**).
  It is a spike arm: the owner's "every built feature on by default" rule applies to it only once stage 2 adopts it; until then
  it is off like `memory.durableField` (K1). On, a full shared read (`runSharedRead`, not deltas-only) asks three times over the
  one shipped prompt, each with focus lines before `Output:` (`src/extraction/focusedRead.ts`): deltas+facts / knowledge+state /
  memory+scene+arcs+promises; each pass keeps only its own line kinds, the joined lines are the read's answer (`audit.rawResponse`),
  the head stays the shipped prompt (`audit.prompt`, prefix cache), each pass is recorded (`audit.focusedPasses`). A truncated pass
  truncates the read and the whole read is asked again (the shipped refusal rule). The focus text is stage 1's K4 text, plus an
  **attribution rule** on the deltas and memory passes (the passes that write FACT and MEMORY lines): a claim is written as its
  speaker's ("Ana says ..."), a private telling is never a FACT but a MEMORY line tagged to the one who heard it. The live suite's
  fixture read honours the setting too, so the intents floor is measured on the product path. Threaded like K1: settings ->
  `readMemoryOf` -> `ReadMemory.focused` -> `readTags.focused` (full reads only; part of the contract hash).
  - Driver arm `K4a` (`lib/memoryReplay.mts` `K4A_FOCUS`, `K4A_ATTRIBUTION`) builds the same three prompts. **Parity**: `selftest`
    check `k4aProductParity` runs the product read end to end (`runRead`, focused on) and the driver arm on the same window and fake
    endpoint: base prompt = control prompt, the 3 pass prompts byte-equal, the joined answer equal. Jest
    `src/extraction/focusedRead.test.ts` pins the product side (off = one call with the shipped prompt; on = three calls whose head is
    that prompt; per-pass filtering; truncation; deltas-only stays one call; settings default off).
  - Edge: with every memory read flag off (`readMemory` null) the product cannot turn focused passes on; the driver arm still splits.
    No eval session has all four flags off (`socialActs` defaults on), so the arms agree on the eval set.
- **K3a** (driver arm): K3 whose verify pass is told to add only what the transcript shows happening and to name the speaker when the
  evidence is a character's words; every added FACT then passes a code gate (`addedFactVerdict`): its evidence must resolve to a
  transcript message through the product matcher (`evidenceSources`), and evidence inside quoted speech needs the speaker's name in the
  fact text; otherwise the added fact is dropped (`unresolved`, `no-evidence`, `speech-unattributed`). Re-tiering is K3's.
- **K2c** (`k2-replay --arm K2c --endpoint <url>`): K2 plus a privacy read at every summary write (382): one model call over the
  write's last 16 source messages and the summary (`k2PrivacyPrompt`) lists private tellings as `[hiding] Teller from Target | thing`;
  those items join the held list (`heldFromItems`: content words minus cast and named-person words, kept from everyone), then the K2
  gate runs (re-ask once with the joined list, then drop). Output `k2c-replay.json`, adjudication `k2c-adjudication/`.
- **R-perm = product option `memory.permanentFacts`** (`#so-permanent-facts`, default **off**; spike arm like K4a), from the parallel
  brainstorm (§9.1 #1 on branch `v3.0-66-brainstorm`): a parse rule, no prompt change. A MEMORY line marked `expiration=permanent` is
  filed in the facts tier whatever its type (`memory/parse.ts` `tierOf`; a `durable=` mark, when K1 is on, decides first). Threaded as
  `readTags.permanent` (parse only; the contract hash records it). `score-answers --perm` scores any run with the rule, so every stage 2
  run is scored both ways at no box cost. Reproduced here on stage 1 control GPU 0 r1: headline 36 -> 49 of 248 (0.145 -> 0.198).
- **K2s** (`k2-replay --arm K2s --endpoint <url>`, brainstorm §9.2 #10a, the 61 E1 shape): each summary write rebuilt from the shared
  rows only (live, untagged, not summary or epistemic, sourced in the write's last 16 messages) that pass the resting filter of the held
  set at the write, numbered, no transcript; every sentence must cite a row (`[r1, r3]`), an uncited sentence is dropped
  (`citedSummary`). One model call per write, as K2c. A private telling stored as a tagged row can then never reach a summary.
  Side by side with K2c on the same adjudication sample. (In its output `held` / `withHeldList` count the rows offered, not held items.)
- **memoryVerify in the scoring** (`verify-answers <run-dir> [--dry]`, brainstorm §9.2 #11): the product's own judge (TypeSafe,
  `judge/memory.ts` `buildVerifyRequest`, chunks of `VERIFY_MAX_LINES_PER_CALL`, `verifyVerdict`) over every FACT/MEMORY line of a run,
  against that item's prompt transcript; lines it drops leave the answer, written to `<run>-verified/` (run.json + `verify-drops.json`),
  then scored as any run. The product runs this judge by default before storing; stage 1 scored without it. Deviation from the product
  call: `cast` = the transcript's speakers (the roster is not in the run dir). Dry plumbing on stage 1 K3 r1: 58 items, 334 lines,
  58 calls, score unchanged (dry answers keep everything).
- Every k2-replay now reports **held-list coverage** per lexical hit (`recordedCovers`: a held item at the write states the label,
  needle matcher; `listCovers` with the privacy items) and, when adjudicating, `gatedLeaksCovered` / `controlLeaksRecordedCovered`.

### 8.2 K2 finding: the held list is the wrong side

Question: did the held list at each write contain the secrets behind the 7 summaries that still leaked after stage 1's re-ask + drop?
Method (CPU, private evidence `evidence/memory-eval/s2-k2-coverage-drop.json`, probe `s2-tools/k2probe.mts`): each of the 20 adjudicated
stage 1 hits replayed at its write time by the store clock; held list = `heldListAt` (protecting `[hiding]`/`[unaware]` rows standing
then), held set = `heldAt` (what the gate tests); matched against the label by needles and by word overlap.
- **0 of 7 gated leaks had their secret in the held list at the write** (needles 0/7; word overlap 0/7 among protecting rows). Of the
  16 control leaks, 2 were needle-covered; both were fixed by the gate. Wherever a protecting row matched (5 hits, overlap), the gate
  removed the restatement: the gate (`keptFrom` / `withoutSecrets` + re-ask) is not the failing side.
- Why the 7 were missing: 3 stood only as one-subject `[knows]`/`[suspects]`/`[believes]` rows (the epistemic pass recorded who knew,
  not that it was kept from anyone), 1 got its `[hiding]` row one boundary after the summary (~3 min later), 3 had no matching
  epistemic row at all at the write (one session had an empty held list).
- A code-only widening was tried and rejected on CPU: treating one-subject knowledge rows as held catches 3 of 7 but changes 89-160 of
  382 summary writes and keeps only 0.71-0.86 of summary text (recent-window variants included), under the 0.9 kept-text floor. So the
  list fix needs the model: **K2c** (privacy read at the write). The epistemic pass's own private-telling rule
  (`PRIVATE_TELLING_RULE`) is in the shipped prompt and still missed these; changing it is a product change for a later stage.
- Coverage on all lexical hits (drop-only replay on this tree, same counts as stage 0/1: 382 writes, 247 with a held list, 54 cut,
  hits 27 -> 15): held list covers 5 of 34 hits.

### 8.2a Replay vs product gap (brainstorm §9.4 C3, CPU)

`score-recorded-reads` scores the recorded product reads alone, answer-only, with the same labels and matcher (historical builds,
`evidence/memory-eval/score-recorded-reads*.json`):
- Every recorded read overlapping an eval window (10.66 reads a window on average; 4 of 58 windows have none): headline 138/248 = 0.556,
  any tier 220/313 = 0.70, negatives violated 78/162. With `--perm`: headline 0.589.
- Only the one recorded read overlapping each window most (`--one`): headline 70/248 = 0.282, any tier 130/313 = 0.415, violated 42.
- Replay control (one read over the whole 8-message window, today's renderer): headline 0.13-0.16, any tier 0.31-0.35, violated 29-35.
So most of the gap is repetition: the product reads each message about ten times (cadence windows overlap, rereads), and the union of
those attempts is what reaches the store; a single recorded read sits between the two (~0.42 any tier against ~0.33), the rest being
the historical builds' prompts and shorter windows. Stage 2 floors stay valid as paired comparisons (same windows, same renderer), but
they measure single-attempt recall, a harder task than the store's. An arm whose gain comes from repeat-like variance (K4a's three passes)
may shrink in play, where rereads already supply some of it; S2-7 measures product-length windows to check.

### 8.3 Declared floors (written before any stage 2 output)

Scoring as stage 1: eval set, answer-only `score-answers`, arms x3 vs control x3 run on the same GPU, per-label majority of 3, paired
window bootstrap 95% CI, exact sign test. "Claim labels" = negatives of kind claim (62), "secret labels" = kind secret (55); a label is
violated when its majority of 3 is violated (`negativeViolations`).
- **K4a** (adoption needs every line):
  1. headline (durable facts-tier recall) >= control + 0.10, CI lower bound > 0, sign test p < 0.05;
  2. any-tier recall >= control (CI lower bound > -0.02);
  3. claim labels violated <= control + 2; secret labels violated <= control + 2 (new for stage 2; the control's own spread across
     its runs was 3 labels; stage 1 K4 was +5 to +9 claims and +3 to +9 secrets, so the attribution rule must remove most of it);
  4. sessionPromoted <= control + 0.10 of sessionScored;
  5. read wall time <= 2x control (eval runs, same GPU);
  6. live suite x3 with `memory.focusedPasses` on (product path, frozen bundle of this branch): intents precision >= 0.8 and recall
     >= 0.7 as the mean of 3 runs, no run below 0.7 precision; facts and deltas not below the same-GPU control x3 minus one fixture;
  7. blind format rating (Sol, §8.4 S2-6) not below control - 0.2.
- **K3a**: headline >= control + 0.10 (CI, sign p < 0.05); any-tier >= control; claim labels violated <= control + 2 and secret labels
  <= control + 2; precision of the added FACT lines that survive the gate >= 0.8 on a fresh Sol check of 30 (spread over 3 runs, none
  from stage 1's sample); share of added facts dropped by the gate reported.
- **Every run is scored twice** (shipped parse and `--perm`) and, for K3a, K4a and control, also after `verify-answers` (the product's
  memoryVerify). The verdict for an arm uses the same scoring on both sides (arm-verified vs control-verified, arm-perm vs control-perm);
  the shipped-parse, no-judge comparison is reported alongside.
- **R-perm** (on stage 2's control x3 answers, rescored): headline >= control + 0.03 with CI lower bound > 0; claim labels violated <=
  control + 2 (and after memoryVerify); sessionPromoted <= control + 0.05.
- **memoryVerify as claim guard** (on stage 1 K3 answers, remote judge only): claim labels violated after verify <= control-after-verify
  + 2; of the 30 Sol-judged K3 added facts the judge drops >= 6 of the 8 wrong and <= 3 of the 22 correct (brainstorm §9.2 #11).
- **K2s** (same 20-hit adjudication sample as K2c): adjudicated summary leaks = 0; summary text kept >= 0.85 of control characters
  (labelled safe content when a rating exists).
- **K2c**: control must again show >= 5 adjudicated leaks in the sample, else no verdict; adjudicated gated summary leaks = 0 of the
  sample (stage 1 floor kept); held-list coverage of the adjudicated control leaks (`listCovers`) >= 0.8; summary text kept >= 0.9 of
  control characters; privacy reads complete (382/382, 0 errors).
- **Parity**: replay runs count as the product read only with `parity` proven on the run's tree (10/10, wire byte-exact). Widening:
  with fresh sessions, a sample of 10 reads spread over >= 3 sessions recorded on this tree's renderer must be 10/10.
- Stop rules (stage 1's): a control that disagrees with itself beyond the window-bootstrap CI stops the batch; an arm under the
  any-tier floor on its first run stops after x2; and (brainstorm) claim or secret labels violated above control + 5 on run 1 stops after
  x2 (looser than the +2 floor, so a stop never pre-empts a verdict).

### 8.4 Stage 2 run plan (Vast 2x3090 or the local 3090; not run)

Setup as stage 1 (one plain llama-server per GPU, patched b11888, Artemis 31B v1.1 Q4_K_M + MTP draft, 32K, 1 slot, samplers from the
recorded read payload). Replay through ssh tunnels; live suite and sessions on a lane with a frozen bundle built from this branch.
**Sol / Astra (opencode subscription) is out of quota as of 2026-11-28 12:3x UTC: every Sol step (marked Sol) waits for the quota;
nothing falls back to another model.** TypeSafe (memoryVerify) is a separate key and is not affected.

CPU / remote first, no box time (all built here except C4):
- C1 R-perm: `score-answers --perm` on every run (stage 1 runs now, stage 2 runs as they land).
- C2 memoryVerify over stage 1 control, K3 and K4 answers (`verify-answers`, TypeSafe, ~58 calls a run, ~250 ms each, ~6 min for the
  nine runs); re-score claims; join the 30 Sol-judged K3 facts with `verify-drops.json` (floor in §8.3).
- C3 replay vs product gap: done (§8.2a).
- C4 K5 chronological store replay with R-perm and K4a inflow (facts-tier evictions per session, and whether the archive keeps them):
  not built yet; owed before either option is adopted (both raise facts-tier inflow).

GPU rows:
- S2-0 bootstrap + `parity --sessions T2/T2-2-p61e4` on this branch's tree (this branch changes `src/extraction` and `src/memory`
  behind off-by-default settings, so parity names the session as in stage 1). ~10 min.
- S2-1 control x3 on each GPU (58 windows, ~20 s a read, ~20 min a run): 1.0 h wall. Scored shipped, `--perm`, and verified.
- S2-2 K4a x3 (GPU 1, ~33 s a window, ~33 min a run): 1.65 h. K3a x3 (GPU 0, ~26 s, ~26 min a run): 1.3 h. Each scored shipped,
  `--perm`, verified. Then (Sol) precision check of 30 K3a added facts (one call).
- S2-3 K2c and K2s on GPU 0, same writes: K2c 382 privacy reads (~2-3k token prompts, short answers, ~8 s) ~50 min + re-asks (~54 at
  ~10 s) ~10 min; K2s 372 cited rebuilds (~22 rows, ~250-word answers, ~10 s) ~1.0 h: ~2.0 h. Then (Sol) one `--adjudicate 20` call over
  the same 20 hits for both (stage 1 sample).
- S2-4 live suite x3 with `memory.focusedPasses` on and x3 control, same GPU (43 fixtures; control ~6 min a run, K4a ~10 min): ~0.8 h.
- S2-5 fresh sessions on this build (widen parity): 3 sessions of ~30 turns from the T2 charters on an adolion-fresh lane pointed at the
  box (~90 s a turn with reads) ~2.3 GPU-hours, split across both GPUs once S2-2/S2-3 end; then `parity` over a 10-read sample of the
  4 same-renderer sessions.
- S2-6 (Sol, no GPU) blind format rating: one call per arm, 20 window pairs each (control vs K4a, control vs K3a), order randomized, arm
  labels hidden, rubric = plan 25's format rating. `openai/gpt-6.2-sol` through opencode, never a `-fast` variant.
- S2-7 product-length windows (§8.2a): control and K4a x1 each over the recorded read windows that covered the eval windows (~10 reads a
  window -> ~600 reads, ~20 s / ~33 s) ~3.3 + 5.5 GPU-hours: too large for this batch; run on a 10-window subsample (~1.5 GPU-hours)
  and size the full row from it. Needs a `replay --recorded-windows` mode (not built).

Estimate: GPU hours ~2.0 (S2-1) + 1.65 + 1.3 (S2-2) + 2.0 (S2-3) + 0.8 (S2-4) + 2.3 (S2-5) + 1.5 (S2-7 subsample) = ~11.5 GPU-hours,
~6 h wall on two GPUs, plus ~1 h bootstrap and checks: **~7 box hours, about $2.85 at $0.405/h** (one local 3090 instead: ~12 h, not
while the owner plays). Without S2-7: ~6.3 box hours. Sol calls: 4 (K3a precision, one K2c+K2s adjudication, 2 format ratings), all
waiting on the quota; the GPU rows do not depend on them and can run first.

## Stage 2 record

2026-11-28, Vast 62882574 (2x RTX 3090), branch `v3.0-66-s2-run` (worktree `C:\dev\so-66-s2-run`), code tree = master `06ef68b6e`
(later commits docs only). Box use GPU 1 14:24-19:25, GPU 0 15:54-19:35 UTC (~5.2 h, ~$2.1); local session stopped 17:17-18:28 UTC (quota), box idle
then. Sol calls 4 (planned count). Full timestamped entries: `66-memory-spike-log.md` §Stage 2 run log. Counts only; private evidence in so-sessions
`evidence/memory-eval/` (`runs/s2-*`, `s2-compare/`, `s2-format-rating/`, `s2-2-k3a-precision/`, `s2-tools/`).

Setup and parity
- Same server line as stage 1 (tmux `s2g0`/`s2g1`, box 18180/18181, tunnels 18960/18961, lane tunnel 18087 -> GPU 1). Parity on
  `06ef68b6e`: 10/10, wire 9/9, proven (`--sessions T2/T2-2-p61e4`). Lane 57, bundle frozen from this tree (`88c535e1`).
- Scoring: `s2-tools/s2cmp.mts` (reproduces stage 1's compare exactly): per-label majority, paired window bootstrap 95% CI, sign test;
  negatives per kind by majority; every run scored shipped, `--perm` and after `verify-answers` (TypeSafe memoryVerify).

Verdicts vs §8.3 floors
- Control x3 per GPU: stable (GPU 0 vs GPU 1 headline +0.004 [-0.012, +0.022]; vs stage 1 within CI). Stop rule not triggered.
- **K4a (memory.focusedPasses): FAIL.** Headline +0.161 [+0.109, +0.217] (met, every scoring), any tier +0.169 (met), claims +2 (met),
  **secrets +6 (over +2, every scoring)**, **sessionPromoted +0.108 shipped (over +0.10 by one label; verified +0.077)**, wall 1.72x
  (met), live suite x3 intents precision 0.838 mean / recall 1.00, facts 20/20 vs 18/20 (met), format rating +0.50 (met). Not a floor:
  rejected tier 35/36 -> 25-26/36 in the live suite.
- **K3a: FAIL** (stopped after x2: claims +8 on r1). Headline +0.125 [+0.067, +0.195]; any tier -0.016 (below control); claims +4;
  surviving added-fact precision 23/30 = 0.77 (< 0.8); gate dropped 0.39 of added facts. Format rating owed (quota).
- **R-perm: split, not a pass on a strict reading.** Headline +0.060 / +0.065 (CI > 0) on both GPUs; claims +2 on GPU 0 (met), +3 on
  GPU 1 (over by one label), same after memoryVerify.
- **memoryVerify as claim guard (C2): FAIL.** Claims after verify K3 14 vs 3, K4 10 vs 2; drops 0 of 8 Sol-judged wrong K3 facts.
- **K2c: FAIL.** Control 16/20 adjudicated leaks (precondition met), gated 4/20 (floor 0); held-list coverage of control leaks
  9/16 = 0.56 (< 0.8); kept text 0.877 (< 0.9); privacy reads 382/382. Lexical hits 27 -> 9 (stage 1 re-ask: 16).
- **K2s: FAIL.** 11/20 leak (floor 0); lexical hits 27 -> 31; kept text 1.66 (met).
- K3a format rating (Sol): format -0.55, faithfulness -0.10, coverage +0.05, economy -0.30 (no K3a format floor).
- S2-5 fresh sessions: not run (so-session pins orchestrator roles on DeepSeek, pay-per-token, outside the approval; past the hour budget).
  S2-7: replay mode not built, not run. C4: not built.

Recommendation: adopt none on by default. K2: the privacy read (K2c) is the best summary gate so far (16 -> 4 of 20) but
misses zero, coverage and kept text; K2s (cited rebuild) does not help. K4a is the closest (recall gain large and robust, intents and format floors met) but leaks
more secret labels and drops refusals; next step is a secret/refusal rule on the K4a passes, rerun x3. R-perm is one claim label from
passing on one GPU: candidate for adoption together with a claim-attribution rule. K3a and memoryVerify-as-guard: drop.

## 9. Approach brainstorm (Astra 6.2, 2026-11-28)

Purpose: widen the candidate list beyond §5 before stage 2 spends box time, and verify each idea against the code and the stage 0/1
numbers. Counts only. Brief, raw output and stderr: `C:\dev\so-lanes\reviews\2026-11-28-memory-brainstorm\` (`prompt.txt`,
`astra-raw.txt`, `astra-stderr.txt`). Markers: `[A]` Astra, `[C]` Claude.

**The Astra round did not complete.** `opencode run -m "openai/gpt-6.2-astra#high" --agent plan` (read-only) started, fanned out five
sub-agents over the code, then stopped with `The usage limit has been reached` (opencode subscription quota; `gpt-6.2-sol` refused the
same way; pings at 12:31 and 12:33 UTC still refused). Raw output is one planning sentence, no proposals, so there are no `[A]` rows.
Not re-run on a fallback model (never `-fast`; DeepSeek is a pay-per-token fallback and was not asked for). Everything below is `[C]`:
the brief's ten families checked against the code, three of them measured offline on the stage 1 answers already on disk (no model
call, no GPU). Re-run when the quota resets, with the same brief: `opencode run -m "openai/gpt-6.2-astra#high" --agent plan
"$(cat prompt.txt)" </dev/null` from the repo root; fold its rows in as `[A]` with the same verify-then-mark rule as §7. **Rerun done the same day: §9.5** (all `[A]` rows, verified, with offline measurements and stage 3 candidates).

### 9.1 Offline measurements on stage 1 answers (CPU, 2026-11-28)

Copies of the stage 1 answer files, rewritten or re-read, scored with `score-answers` and `s1-tools/compare.mjs` exactly as stage 1
(majority of 3, paired, window bootstrap, sign test). Private copies: so-sessions `evidence/memory-eval/runs/_c-perm-*`,
`_c-permnr-*` (answers only, prompts not copied).

1. **R-perm: tier by `expiration=permanent`, a parse rule, no prompt change.** Every MEMORY line already carries
   `expiration=scene|session|permanent` (`memory/types.ts:23`, required by `memory/parse.ts:80-81`), but the tier comes from the type
   alone (`TIER_FOR_ENTRY_TYPE`, `memory/types.ts:12`; `tierOf`, `memory/parse.ts:62`). In a control run about 48 of ~145
   session-type MEMORY lines say `expiration=permanent` (revelation ~35, detail ~10, development ~3): the model already marks them
   durable and the parser files them in the session tier. Rule: a session-type line with `expiration=permanent` goes to the facts tier.
   - Control GPU 0: headline 0.149 -> 0.194, **+0.044 [+0.020, +0.078]**, 11/0, sign p 0.001. GPU 1: 0.133 -> 0.185, **+0.052
     [+0.024, +0.090]**, 13/0. Any tier unchanged (by construction). sessionPromoted 0/65 -> 0/65 (GPU 0), 1 -> 1 (GPU 1).
   - Cost: violated negatives per run +4 (GPU 0 35 -> 39.3, GPU 1 31 -> 34.3 mean), almost all claims (one run: claims 5 -> 9,
     transient 0 -> 2; another 2 -> 5): a claim filed as `revelation` is not scored as a violation in the session tier, and is once it
     is promoted.
   - Variant without `revelation` (`_c-permnr`): +0.020 [+0.004, +0.043] (GPU 0), +0.020 [0, +0.045] (GPU 1), violations +1.3 / 0.
     So revelations carry both most of the gain and most of the claim cost.
   - On K4 answers: +0.016 [0, +0.038], 4/0 (K4 vs control becomes +0.153 [+0.102, +0.214]); on K3: 0 (its verify pass sets
     `durable=`, which wins in `tierOf`).
   - Same order of gain as K1 (+0.05/+0.06) without K1's any-tier loss and without a prompt change, so no prefix or format risk. Alone it
     cannot reach the +0.10 floor; it is a free base for every arm.
2. **Self-consistency does not fix K3 precision.** The 30 Sol-judged K3 added facts (`k3-precision/`, 22 correct, 8 wrong) checked for a
   matching FACT line (content-word overlap >= 0.5) in the same window's verify answer of the other two K3 runs: requiring 2 of 3 keeps
   18 of 22 correct and **8 of 8 wrong** (precision 0.73 -> 0.69); 3 of 3 keeps 12 and 6 (0.67). At temperature 0.1 the wrong facts are
   systematic, not sampling noise; voting removes good rows faster than bad ones.
3. **The replay-vs-product gap is unexplained and large.** Answer-only replay: any tier 0.31-0.35, i.e. about two thirds of labels
   never written. Recorded product (§3.1): stored any tier 0.64, never written 0.11. Differences: one read per 8-message eval window vs
   shorter cadence windows and rereads in the product; summaries and other passes in "stored any tier"; the `memoryVerify` judge and
   store guards absent from replay. Until this is split, stage 2 floors measure a harder task than the product's, and an arm that wins on
   replay need not win in play (and the reverse). CPU check owed (§9.4 C3).

### 9.2 Candidates, verified

Each: verdict, mechanism, plug-in (checked), cost per turn, buckets, risks, one floor that can fail.

1. **Tier classifier after the read.**
   - (a) **Code rule R-perm** — `[C]` **accepted** (measured above). Plug-in `memory/parse.ts:62` `tierOf` (already branches on `durable`),
     one rule, behind a `memory.*` switch. Cost 0. Buckets: b-tier only. Risks: facts-tier inflow rises, so c-tier-full (12/313 on
     historical builds, budget 50, `memory/stores.ts:213`) gets worse unless the K5 replay shows the archive (`memory/strength.ts`
     `evictWeakest`) catches it; claims promoted into the facts tier (+3-4 per run) need a claim guard (2 below). No prompt change, so no
     prefix or rollback effect (tier is fixed at parse; rollback drops rows by message as before). Floor: on stage 2's own control x3
     answers rescored both ways, headline >= +0.03 with CI lower bound > 0, claim labels violated <= control + 2, sessionPromoted <=
     control + 0.05.
   - (b) **TypeSafe judge "durable?" question** — `[C]` accepted in part, later. Same chunked call as `memoryVerify`
     (`extractionCoordinator.ts:302-323`, `judge/memory.ts` `buildVerifyRequest`): one more `noul` per line. ~250 ms warm per chunk,
     remote (transcripts already go there for `memoryVerify`). Ceiling: it can only re-tier what was written (control any tier ~0.33).
     Needs a calibration set first; the 313 labels give one (durable vs non-durable, 248/65, plus held-out windows). Floor: calibration
     accuracy >= 0.85 on a held-out third before routing, then headline >= R-perm + 0.05.
   - (c) decider-4b — rejected for now: calibrated for `memoryPairs` only (architecture §Judge), a new use needs its own row.
2. **Store raw, consolidate off-path ("sleep-time")** — `[C]` accepted in part (design, then a driver mode). Mechanism: at scene end,
   before `expireScoped(..., "scene")` (`memoryCoordinator.ts:200`), one pass sees the scene's session rows with ids and the scene
   transcript and answers `PROMOTE m<n>` / `MERGE m<n>,m<k> -> text` citing ids; the derived record (`memory/derived.ts`) takes the cited
   ids as `inputs` (61 E3 shape), so rollback reopens only what a removed input fed. Hindsight is the point: durability is clearer once the
   scene has ended. Cost: one call per scene, off the turn (Artemis ~10-20 s, or Sol). Buckets: b-tier, b-raw-other-tier, some c-store.
   Risks: a promoted claim (needs the claim guard); Sol means scene transcripts leave the machine; ownership token per pass like the
   scene summary. Not measurable with the window driver (eval windows are not scenes): build `replay --scene-end` over recorded scene
   breaks first. Floor: headline (scene-end store) >= R-perm control + 0.08, promotion precision >= 0.9 on a 30-row Sol check.
3. **Self-consistency voting** — `[C]` **rejected** (measured: 9.1 #2). Would also triple read cost.
4. **Mem0-style ADD/UPDATE/DELETE/NOOP against stored facts** — `[C]` rejected for the read. The read-side version is M43-M1
   (`memory/neighbours.ts`, `same=`/`update=` tags): 0 tagged lines in any run on Artemis. The write-side version already exists:
   `memoryPairs` judge (duplicate/update/distinct, `judge/memory.ts`) and the `supersede-verdicts` boundary work. DELETE on read evidence
   contradicts 61 E2 (removal needs stronger evidence than addition). None of it targets b-tier or a-absent, where the loss is.
5. **Stronger remote model for reads (Sol)** — `[C]` rejected for every read (a call per turn on a quota that ran out during this very
   review; seconds to tens of seconds; every transcript leaves the machine; one point of failure for play memory). Accepted in part as the
   consolidation model of 2 (one call per scene) and as an offline oracle: one Sol read over the 58 windows gives an upper bound for what a
   better reader writes into the facts tier, which tells whether the remaining gap is the model or the format.
6. **Entity-centric profiles** — `[C]` deferred. Pieces exist (`memory/ledger.ts`, `memory/entities.ts`, the codex), but relation rows
   (M43-M3) recalled 0.33. A profile is a retrieval/organisation layer; it does not decide what is written or where. Measure through §4
   downstream probes, not the extraction headline.
7. **K5-K8** — K5 store/eviction replay: accepted, CPU, and now needed before R-perm or K4 ship (both raise facts-tier inflow). K6 GBNF
   and 8 (grammar after the thought channel): rejected, c-parser is 2/313 and 0 on fixtures; the cost side (constrained decoding on a
   reasoning task, llama.cpp `json_schema` + `grammar` refusal) is unchanged from §5. K7 cairn cumulative memory: rejected, same shape as
   M43-M1, which missed. K8 memory model on GPU 2: rejected for the product (the local box has one 3090; the second exists only on Vast).
9. **Retrieval-time durability** (store everything with features, decide what to inject per prompt) — `[C]` accepted as framing, not as a
   stage 2 arm. The tier matters through budgets and expiry: session details 40 rows (`stores.ts:215`), a row cap at injection
   (`memory/inject.ts:18`), and `scene` expiry; a durable row in the session tier is lost by eviction, not by its label. One pool with
   strength retention plus entity retrieval would make the tier question moot, but it is a memory redesign whose measure is §4 (used
   later), not the extraction headline.
10. **Structural secret handling.**
   - (a) **Summaries built from cited rows** (61 E1 shape for scene and short-term summaries) — `[C]` accepted, top for g. The summary
     prompt (`memory/contract.ts` summary builders around :265-312, write path `memoryCoordinator.ts:190-225`) gets the shared rows
     that pass the resting filter for the whole group, with ids, and no raw transcript; each sentence cites ids, an uncited sentence is
     dropped; the per-member view keeps a sentence only when every cited row passes that member's filter. A private telling stored as a
     tagged row (`character=`) can then never reach a summary; summary leaks reduce to row leaks. This answers stage 2 §8.2's finding
     (0 of 7 gated leaks were on the held list): the held list stops mattering for summaries. Cost: same one call. Risks: summaries lose
     texture without the transcript (blind rating); untagged private rows still leak (the K2c/epistemic side). Floor: adjudicated summary
     leaks 0 on the stage 1 sample of 20, and labelled safe summary content kept >= 0.85.
   - (b) **Judge secret gate on summary sentences** (TypeSafe: "does this sentence reveal what one character told another in private
     or keeps from someone?") — `[C]` accepted in part: needs no held list, so it covers the gap K2c attacks, at ~250 ms per summary
     instead of a model read. Needs a calibration set (the 34 lexical hits plus the adjudicated 40 summaries are a start, too small for a
     floor alone). Floor: calibration recall >= 0.9 on adjudicated leaks with precision >= 0.7, before routing.
   - (c) **Audience propagation from the witness record** (v2.8 42 B, `extras.witness`) — `[C]` rejected for now: architecture rules
     that nothing consumes it until the W4 floors pass, and 42 W4 FAILED (moved to v3.0).
11. `[C]` **Apply the product's own `memoryVerify` judge in the measurement.** Stage 1 scored K3/K4 without it (no judge on the box), yet
    it is on by default, calibrated 0.97, and its false criterion names exactly the failing bucket ("a character's false claim stated as
    fact", `judge/memory.ts` `VERIFY_CRITERIA`). Running it over the stored stage 1 answers is remote calls only, no GPU. Floor: on K3
    answers after verify, claim labels violated <= control-after-verify + 2, and of the 30 judged added facts the judge drops >= 6 of the
    8 wrong and <= 3 of the 22 correct. If it meets that, K3's stage 1 claim failure was a harness omission, not an arm property.
12. `[C]` **qvink-style per-message memory** (one small summary per message, stored on it, so edits/rollback touch only that message) —
    rejected: N calls a turn, and it does not change the tier decision.

### 9.3 Ranking (headline gain per cost and risk, this owner, one local 3090)

1. **R-perm parse rule** — +0.044/+0.052 measured, 0 calls, no prompt change; needs the claim guard and the K5 replay.
2. **`memoryVerify` in the measurement and as the claim guard** — 0 GPU, ~1 remote call per read (already paid in the product); decides
   whether K3's and R-perm's claim cost is real.
3. **K4a + R-perm** — +0.153 measured on stage 1 answers (K4 +0.137 plus R-perm), 1.65x read time over one cached head; stage 2 §8 adds
   the attribution rule.
4. **Cited summaries (10a)** — 0 extra calls; structural fix for g that does not depend on the held list.
5. **Scene-end consolidation with citations (2)** — 1 call per scene, off the turn; the strongest b-tier idea that keeps reads cheap;
   needs a scene-end replay mode before any GPU time.
6. Judge tier question (1b) and judge summary gate (10b) — cheap at run time, but each needs a calibration set first.
- Rejected: self-consistency, Mem0 read ops, Sol on every read, GBNF/grammar after thought, K7, K8, witness propagation, per-message memory.

### 9.4 Recommended stage 2 arm set (feeds the v3.0-66-s2 run plan, §8 there)

CPU first (no box time until these land):
- C1 R-perm on every arm's answers: score each stage 2 run twice (shipped parse, R-perm parse); report both. Costs nothing on the box.
- C2 `memoryVerify` over stage 1 K3, K4 and control answers (remote judge), re-score claims and the K3 30-row sample (floor in 9.2 #11).
- C3 the gap: answer-only score of each recorded read's raw answer (journal audits, the reads `score-recorded` already maps to labels)
  against the same labels, per covering read and per label; if recorded reads reach ~0.6 any tier, the 8-message windows are the cause
  and stage 2 should also run product-length windows (split each eval window into the recorded read windows that covered it).
- C4 K5 chronological store replay with R-perm and K4a inflow: facts-tier evictions per session, and whether the archive keeps them.

GPU arms (at most 5 with control), x3 each, same-GPU control:
1. control (shipped read), scored with both parses;
2. K4a (§8, attribution rule) + R-perm;
3. K3a (§8, evidence-gated adds) + R-perm, with `memoryVerify` applied in scoring;
4. cited summaries (10a) on the K2 replay path: the 382 summary writes rebuilt from cited rows (one model call each), adjudicated like K2c;
5. K2c (§8) as already planned, for a side-by-side with 4 on the same adjudication sample.
Stop rules: stage 1's (control self-disagreement; any tier below control - 0.02 on r1 -> stop after x2), plus claims or secrets above
control + 5 on r1 -> stop after x2 (looser than the +2 floor, so a stop never pre-empts the verdict).

Owner notes:
- The stage 1 claims floor (`<= control`, control 4-5 of 62) was a strict no-net-loss rule: one label fails it. Stage 2 §8's `control + 2`
  is the better form; stage 1's K3 verdict stands as recorded (floors are not retuned after a run).
- R-perm is a parse rule over what the model already says; it would ship behind a `memory.*` switch like K1 once its stage 2 floor
  passes, and needs no blind format rating (the prompt does not change).

### 9.5 Astra round (2026-11-28, opencode gpt-6.2-astra#high)

Rerun of the §9 brief once the quota came back: `opencode run -m "openai/gpt-6.2-astra#high" --agent plan` (read-only; its trace
shows file reads only, no sub-agents). Brief, raw output, stderr: `C:\dev\so-lanes\reviews\2026-11-28-memory-brainstorm\`
(`prompt.txt`, `astra-raw-2.txt`, `astra-stderr-2.txt`). Astra saw §8/§9 and the C3 numbers, not stage 2 output. Each item was
checked against the code (the file:line cited below were read) and, where no model call is needed, measured on the stage 1 answers
on disk (CPU, no model call, no GPU; the stage 2 run, its worktree and its evidence untouched). Private: so-sessions
`evidence/memory-eval/astra-tools/` (scripts), `astra-compare/` (outputs), `runs/_a-*` (derived answer copies). Markers `[A]` Astra,
`[C]` Claude. No extra Astra call was needed.

In one line: Astra agrees with §9 on R-perm first, scene-end promotion fifth and on every rejection (voting, GBNF, Sol on every
read, GPU 2); it disagrees on the reader order (a KEEP-only re-tier and K3a above K4a); its strongest points are measurement and
privacy defects, and those hold in the code.

#### 9.5.1 Offline measurements for this round (stage 1 answers, scored as stage 1: majority of 3, paired, window bootstrap, sign test)

1. **K3 four-way ablation on the same first pass** (Astra §1): `applyVerify` with the verify answer's FACT lines or KEEP lines
   removed; "both" reproduces the stored K3 answers 174/174. Against the first pass alone (GPU 0, x3):
   - KEEP only (re-tier, no new rows): headline **+0.097 [+0.047, +0.151]**, 29/5; any tier 0; claim labels 3 -> 6;
     sessionPromoted 1 -> 1. Against the R-perm-parsed first pass: **+0.044 [+0.008, +0.080]**, claims 5 -> 6.
   - adds only: **+0.129 [+0.088, +0.174]**, 32/0; any tier +0.099; claims 3 -> 11, secrets 26 -> 30; sessionPromoted 1 -> 5.
   - both (= K3): +0.234 [+0.158, +0.312]; adds on top of KEEP +0.137 [+0.093, +0.184], claims 6 -> 14.
   - first pass alone vs control GPU 0: -0.016 [-0.044, +0.004] (the first pass is a control read).
   K3's claim failure is the adds (+8 claims). The re-tier half costs +3 claims, as R-perm does, and beyond R-perm buys +0.044.
2. **Re-tier oracle ceiling** (Astra §6.2): durable labels written in some tier but not the facts tier, majority of 3: control GPU 0
   53 (41 carried by a session-tier MEMORY row, 30 of those not `expiration=permanent`), GPU 1 62 (49 / 37). The rest sit in
   rejected DELTA lines (15-16), `[knows]` rows (12-13), arcs (8-9) and ledger rows (3), which no row classifier reaches. A perfect
   re-tier of session rows would add about +0.17 over the shipped parse and +0.12-0.15 over R-perm (30-37 of 248).
3. **Admissible-row rescore** (Astra §2.1): the scorer parses with `qualityByKey: {}` (`scripts/debug/so-memory-eval.mts:167`),
   so every DELTA line is rejected as `unknown quality`, and `scoreAnswers` (`scripts/debug/lib/memoryEval.mts`) counts rejected
   rows toward any tier (it excludes only the four non-asserting epistemic tags) and as negatives. Rejected rows carry 8-13 of 313
   any-tier hits per control run (K3 6-11, K4 4-5) and 0-1 violations. Without them K3 any tier is +0.102 [+0.058, +0.146] (stage 1
   +0.096) and K4 +0.134 [+0.076, +0.191] (+0.121); the headline is unaffected (a rejected row is never facts tier). No stage 1
   ranking changes. Stage 2 keeps the legacy score (declared); stage 3 reports the admissible any tier beside it.
4. **The gap, per label** (Astra §1): `score-recorded-reads` pools every read overlapping the WINDOW for every label
   (`so-memory-eval.mts:264-286`). Pooling only the reads covering the label's own message: headline 134/248 (window pooling 138);
   exposures per durable label mean 6.43, median 5 (not 10.66); 24 labels have no covering read. **New:** the first recorded read
   covering each label alone reaches headline **85/248 = 0.343** (99 = 0.40 with R-perm) and any tier 133 of the 248 durable,
   against 0.13-0.16 headline and 90-95 durable any-tier for the replay's single read of the same window. That first read ends at the
   label's message (median 0 messages after it; recorded read windows median 8 message ids, mean 12.4). So §8.2a's "most of the gap
   is repetition" is half of it: repetition takes one product read 0.34 -> 0.56; one product read vs one replay read is 0.15 -> 0.34
   (historical builds' prompts, and the label being the newest message). The replay shows the same recency: control any tier
   0.47-0.55 for labels in a window's last two messages vs 0.23-0.27 for those 5-8 from the end (facts tier 0.08-0.22, no clear
   slope). Consequence: gains measured on 8-message windows (K4a, K3) may shrink on product windows where each label is read as the
   newest message; product-length windows move from optional (S2-7) to required before adoption (S3-1).
5. **Audience as scored vs as injected** (Astra §2.2): the scorer clears a secret when a row is tagged to its holder, in any tier;
   the product hides a tagged row from other speakers only in the facts tier (`src/memory/inject.ts:75`), turns an unresolved tag
   into an untagged row (`src/extraction/sharedRead.ts:176` `castMemory`), and `sharedTierView` returns rows unchanged when nothing is
   held (`src/memory/heldSecrets.ts:105-107`). Rescoring tagged non-facts rows as shared moves stage 1 secret majorities by 0-1
   (control 7-11 tagged session rows a run, K4 11-14): a real hole, little used on stage 1. But K4a's `ATTRIBUTION_RULE`
   (`src/extraction/focusedRead.ts:8`) tells the model to write a private telling as a `character=` MEMORY line, usually a session
   type: the K4a secret score reads those as private while the product shows them to every member. Rescore stage 2 K4a this way
   once its runs are final (S3-0).
6. **Scene expiry on promoted rows** (Astra §3 1b): expiry goes by `expiration`, not tier (`src/memory/stores.ts:158-160`, run at
   scene end `memoryCoordinator.ts:200`), so a row promoted with `expiration=scene` is wiped at the next scene end although the
   answer-only score credits it. Measured: 1 of 57 (KEEP only) and 1 of 91 (K3) durable facts-tier hits ride only on scene-expiring
   rows; 0 for control, R-perm and K4. Real, negligible today; a re-tier implementation sets expiry with the tier.
7. `[C]` **R-perm behind K3a's evidence gate** (from Astra's point that span resolution is not attribution): promote a permanent
   session row only when `addedFactVerdict` keeps its evidence. Verdicts on 274 lines (control x6): kept 94, speech-unattributed 81,
   unresolved 99. Headline vs control +0.016 / +0.020 (R-perm alone +0.048 / +0.056), claims 4 -> 5 / 3 -> 5. **Rejected**: the gate
   removes two thirds of the gain and one claim. A third of the model's evidence strings do not resolve to a message, which also
   predicts that K3a's gate drops many correct adds.

#### 9.5.2 Astra's items, verified

Critiques of stage 1:
1. `[A]` K3 is three decisions (classify, add, admit): separate them on the same first pass. **Accepted, measured** (9.5.1 #1).
2. `[A]` The gap is a difference of estimands; window pooling over-credits; `--one` is maximum overlap, not a typical read.
   **Accepted**: pooling is small (-4 labels), the single-read difference is large (9.5.1 #4).
3. `[A]` Any tier counts parser-rejected rows; negatives turn rejected text into flags. **Accepted, measured**: real, small, no
   ranking change (9.5.1 #3).
4. `[A]` Audience tags are not enforcement; K3's FACT demotion keeps only importance, text and evidence, dropping holder, entity
   and key (`scripts/debug/lib/memoryReplay.mts:447-455`, read). **Accepted**: the product hole is verified, the K4a exposure is
   owed (9.5.1 #5).
5. `[A]` memoryVerify judges faithfulness, not durability, audience or attribution; it drops below 0.2, downweights below 0.5 and
   keeps a missing score (`src/judge/policy.ts:45-46`, `src/judge/memory.ts:44-49`; the "0.97" in §9.2 #11 is its calibration
   accuracy, not a cutoff). **Accepted**; stage 2 C2 confirmed it (drops 0 of 8 wrong K3 facts).
6. `[A]` Claims are a sentence regex (incl. `if`) counted only in the facts tier, so a promotion makes a claim flag without changing
   a word. **Accepted** as the reading of every re-tier result (R-perm and KEEP +3 each): the claims were already written,
   unattributed, in the session tier; tiering exposes them. Floors stand.
7. `[A]` Unmeasured: time to a usable row, survival through store guards, injected tokens, later use, privacy at the sinks, reply p95
   on the one-slot controller; a truncated focused pass retries the whole read (`focusedRead.ts:50` `joinedFinish`). **Accepted**
   into stage 3 (9.5.4).
8. `[A]` Keep claims as a veto (`control + 2`), report harmed and repaired labels separately, add a session-cluster bootstrap.
   **Accepted in part**: stage 3 reports harmed/repaired and a session-cluster line; stage 2's declared floors are not touched.
9. `[A]` K2 adjudication samples hits on CONTROL text, so an arm-only leak is never adjudicated (`so-memory-eval.mts:523`, read).
   **Accepted**: stage 3 adds arm-only hits and a blinded 40-write non-hit sample (S3-5).
10. `[A]` K2s is not E1: a sentence passes when ANY cited id is valid and citations are stripped (`memoryReplay.mts:725-737`), and
    scene summaries record `inputs: []` (`memoryCoordinator.ts:204`). **Accepted**: an extractive variant (model selects row ids,
    code renders the approved row text) goes to stage 3; product cited summaries need real `inputs`.

Designs:
11. 1a R-perm first. **Agreed.** Stage 2 so far (GPU 1): +0.065, claims +3 against a +2 floor (fails on that GPU; GPU 0 pending).
12. 1b KEEP-only re-tier or a durability judge, second. **Accepted in part**: the ablation answers the Artemis KEEP-only arm
    (+0.044 over R-perm, claims +1), so no GPU arm; a typed classifier (TypeSafe use) stays, ceiling about +0.12 over R-perm
    (9.5.1 #2). decider-4b has no route: agreed.
13. 2 Scene-end promotion from private candidates. **Agreed** with §9.2 #2; Astra's additions accepted: snapshot before
    `expireScoped`, id selection first (no merged prose), candidates never injectable or mirrored.
14. 3 Self-consistency rejected (the existing check kept 8/8 wrong). **Agreed.**
15. 4 Mem0 operations at WRITE time: entity/key retrieval per verified proposition, forced pair choice, DELETE only with removal
    evidence (61 E2). **Accepted in part** (§9.2 #4 moves from rejected to deferred): the read-side miss shows the operation was
    never elicited, not that retrieval failed; pair relation and supersede exist (`src/judge/memory.ts:53-80`). It targets duplicates
    (c), not b-tier; after K5.
16. 5 Sol: never every read by default; verify-only by ids, scene-end, or an offline comparator; Sol is also the labeller, so a Sol
    reader's lexical score can be inflated by style match. **Agreed**; the labeller point is new and accepted.
17. 6 Entity profiles as a read-only index grouped by holder first. **Agreed** with §9.2 #6 (deferred; measured by §4 probes).
18. 7 K5 store replay mandatory, a cap change not. **Agreed** (C4, still owed).
19. 8 GBNF last; no product `grammar_lazy`/`grammar_triggers` hookup (0 matches in `src/`). **Agreed.**
20. 9 K7 cairn at canon boundaries with versioned, audience-safe ids, never a per-read fact list. **Accepted in part** (§9.2 #8 K7
    moves from rejected to deferred): this is not M43-M1's shape; it belongs to plan 61 E1, not to extraction.
21. 10 K8 GPU 2 has no intrinsic gain. **Agreed.**
22. 11 Retrieval-time durability as a shadow selector. **Agreed** with §9.2 #9 (framing; measured by §4).

Privacy:
23. Audience is a row property, enforced before ranking in every tier; an unknown holder quarantines, never shares. **Accepted, top
    of the privacy track**; 0 calls, no prompt change, a prerequisite for K4a adoption (9.5.1 #5).
24. Cited summaries as selection first. **Accepted** (item 10).
25. Source-audience propagation: the strongest end state, blocked by W4. **Agreed** with §9.2 #10c.
26. A sentence privacy judge as a veto only, never a grant; floor on a 100-sentence golden with >= 30 leaks. **Agreed** with §9.2
    #10b; Astra's floor adopted.

Stage 2 arm set:
27. Astra's set (control, KEEP-only, K3a, K4a, cited selection) vs the running one (control, K4a, K3a, K2c, K2s; R-perm and verify as
    rescores). **Accepted in part**: KEEP-only is answered by the ablation; Astra's "defer K2c" is not taken (K2c is running and tests
    the held-list side, K2s the source side). No change to the running stage 2.

Count: 27 items; 22 accepted or agreed, 5 accepted in part, 0 rejected. Rejected from this round: `[C]` R-perm-e (9.5.1 #7).

#### 9.5.3 Merged ranking (`[A]` + `[C]`, with stage 1, the ablation and stage 2 so far)

Extraction, by headline gain per cost and risk on one local 3090:
1. **R-perm** — +0.048 to +0.065, 0 calls, no prompt change. Held only by the claims floor (+3 on stage 2 GPU 1): needs item 3.
2. **K4a** — stage 2 r1 +0.185 headline, +0.169 any tier, 1.71x read time, format rating met; claims +4, secrets +4 on r1. Adoption
   needs its §8.3 floors x3, audience enforcement (privacy 1) and the product-window check (S3-1), since part of its gain may be what
   a newest-message read already gets.
3. **Claim guard before facts-tier admission** (new, `[A]` + `[C]`): every b-tier lever pays in unattributed claims (R-perm +3,
   KEEP +3, K3 adds +8, K4 +5 to +9); memoryVerify does not catch them (C2) and an evidence gate costs the gain (9.5.1 #7). One typed
   question per facts-tier candidate ("a character's claim or a private telling stated as plain fact?"), its own calibrated use; a
   flagged row stays in the session tier, never dropped. ~250 ms per chunk, remote.
4. **Typed durability classifier** — ceiling about +0.12 over R-perm; the Artemis KEEP pass got +0.044 over R-perm. Worth a
   calibration set only once item 3 exists.
5. **Scene-end promotion from private candidates** — one call a scene, off the turn, with hindsight; untested, needs
   `replay --scene-end`.
6. **K3a** — waits for stage 2; the adds carry +0.137 and +8 claims, and its evidence gate is weak (9.5.1 #7).
Later: K5 retention changes (after C4), Mem0 write-time pairs, entity index, retrieval-time selection, cumulative canon. Rejected:
voting, GBNF, Sol on every read, GPU 2, R-perm-e, unconstrained K3 adds, memoryVerify as claim guard (C2).

Privacy track (gates adoption; not ranked by headline): 1. audience as a row property in every tier (0 calls); 2. cited summaries,
extractive selection first (stage 2 K2s measures the prose form); 3. sentence privacy judge as a veto; 4. source-audience
propagation after W4.

Where `[A]` and `[C]` differ: `[A]` ranks KEEP-only and K3a above K4a, `[C]` had K4a + R-perm third and memoryVerify second. The
ablation sides with `[C]` on KEEP-only (small beyond R-perm) and with `[A]` on K3 (the adds, not the re-tier, carry both the gain
and the harm); stage 2's K4a r1 keeps K4a above both. memoryVerify as claim guard is out (C2 failed, as Astra predicted).

#### 9.5.4 Stage 3 candidates (after stage 2; floors declared here, before any of these runs)

Scoring as stage 2 unless stated. Added from stage 3: admissible any tier beside the legacy number, per-label harmed/repaired
counts, a session-cluster bootstrap line (sensitivity only, never the verdict).

CPU / remote, before any box time:
- **S3-0 rescores of stage 2 answers** (minutes): product-audience secret score for K4a and control (9.5.1 #5); floor: K4a secret
  labels violated under product audience <= its scorer count + 1. Admissible any tier for every arm (reported).
- **S3-2 audience enforcement** (product code, 0 calls): a `characterId` row is hidden from other members in every tier; an
  unresolvable tag quarantines the row instead of sharing it. Floor: 100 generated cases (tier x correct/wrong/unknown holder x
  empty held list x edit x draft switch): 0 unauthorized appearances in the member prompt, resting view, mirror, canon and player
  Memory tab, with a positive control showing the row to its holder; K4a stage 2 answers through it lose <= 0.01 headline.
- **S3-3 claim guard calibration** (TypeSafe + Sol): 120 facts-tier candidate rows from stage 1/2 answers (60 matching claim labels,
  60 durable hits), Sol-labelled blind, split by session. Floor before routing: claim recall >= 0.80 and false demotion of durable
  hits <= 0.05 on the held-out half. Then R-perm + guard on stage 2 control x3: headline >= control + 0.03 (CI lower > 0), claim
  labels <= control + 2. ~120 TypeSafe calls, 1-2 Sol calls.
- **S3-4 durability classifier** (only if S3-3 passes; Astra's floor): 100 held-out-by-session session-type rows, promotion
  precision >= 0.90, recall >= 0.60; then headline >= R-perm + 0.05 with claims <= control + 2.
- **S3-5 K2 adjudication widened** (Sol, 1 call): for K2s and K2c, arm-only lexical hits plus a blinded 40-write non-hit sample:
  0 confirmed leaks. Plus an extractive cited-selection variant (ids only, code renders) on the same 382 writes: 0 confirmed leaks,
  >= 0.85 of labelled safe content kept (box ~372 calls x ~6 s = ~0.6 GPU-h).
- Builds: `replay --recorded-windows` (S2-7's mode), `replay --scene-end`, and the C4 K5 store replay. K5 floor (Astra's): across 40
  sessions every confirmed retention eviction traces to an archive event; entity-query recall@4 >= 0.80 for eligible evictions; no
  verdict on an empty denominator.

GPU:
- **S3-1 product-length windows**: control and the stage 2 survivor (K4a and/or R-perm parse) x1 over the recorded read windows that
  cover the eval windows (~620 reads; fixed recorded store unless C4 exists). Floor: survivor headline (per label, union over the
  reads covering its message) >= control + 0.05, CI lower > 0, and at least half of its eval-window gain (else the 8-message windows
  overstated it). ~620 x 18 s + 620 x 31 s = ~8.4 GPU-h, ~4.5 h wall on two GPUs; a 10-window pilot first (~1.5 GPU-h), same floor
  reported as a pilot.
- **S3-6 scene-end promotion** x3: end-store headline >= R-perm control + 0.08; promotion precision >= 0.9 on a 30-row Sol check;
  claim labels <= control + 2. ~40 sessions x ~8 scene ends x ~15 s = ~1.3 GPU-h a run, ~4 GPU-h.
- **S3-7 downstream probes** (§4) for whatever is adopted, §4's floors (lift >= +0.25, used(on) >= 0.6, contradiction <= 0.05,
  secret leak 0). ~3 GPU-h.
- **S3-8 reply latency on the one-slot controller**: control vs survivor, 3 matched 30-turn sessions: p95 reply wait <= 1.25x
  control, no dropped or queued-out reads. ~2.3 GPU-h.

Estimate: 8.4 (S3-1) + 0.6 (S3-5) + 4.0 (S3-6) + 3.0 (S3-7) + 2.3 (S3-8) = ~18 GPU-h, ~9.5 h wall on two 3090s plus ~1 h bootstrap:
**~10.5 box hours, about $4.3 at $0.405/h.** Minimum useful set (S3-1 pilot, S3-6 x1, S3-8): ~5 GPU-h, ~3.5 box hours, ~$1.4. S3-0,
S3-2 and S3-3 come first and decide whether R-perm and K4a are adoptable at all.

## Instrument audit (2026-11-28)

Question (owner): are stage 1/2's weak numbers partly the measuring instrument (matcher, labels, truncated answers, the prompt) rather
than the reader? Branch `v3.0-66-instrument` (worktree `C:\dev\so-66-instrument`), CPU + Sol only, no GPU. Counts only; every pair,
label and verdict is private (so-sessions `evidence/memory-eval/instrument-audit/`).

### Criteria (written before any audit output was looked at)

Pools: stage 2 control (`s2-1-control-g{0,1}-r{1,2,3}`) and K4a (`s2-2-K4a-g1-r{1,2,3}`) answers, scored as shipped (`score-answers`,
no `--perm`). A *hit* = a label x run pair whose needles match a non-rejected row in any tier (the scorer's any tier minus parser-rejected
rows); a *miss* = no row matches.
1. **Matcher validity.** 30 hits + 30 misses (each 15 control, 15 K4a; seeded random, one pair per label), Sol blind to the matcher
   verdict and the arm: does any numbered answer line state the labelled fact (any wording, any tier; negated, reversed or merely
   topical = no)? Matcher false-positive rate FP = hits Sol rejects / 30; false-negative rate FN = misses Sol accepts / 30, Wilson 95%.
   **Pass: FP <= 0.10 and FN <= 0.10.** Flag the instrument as biased if either > 0.20, or if the arms' error rates differ by >= 4 of 15.
   Correction model: corrected any-tier hits = hits x (1 - FP) + misses x FN (rates per arm when the arms differ by >= 4 of 15, else
   pooled); for the headline the same with the facts-tier subset (FP among sampled facts-tier hits; FN = misses whose Sol-cited line is
   a facts-tier row).
2. **Label quality.** 40 fact labels (seeded random over the 313, durable and session in proportion), Sol (separate call) against the
   window transcript: real (the transcript shows it as true in the story, not a claim or a guess), durable/session flag right, attributed
   right. **Pass: <= 6 of 40 labels with any error (0.15).** Flag "too noisy to carry the +0.10 floors" if > 10 of 40.
3. **Truncation / thinking.** Every saved `*.response.txt` of stage 1 and 2 (per pass and combined): empty, unclosed reasoning or
   channel block, ends mid-line without a final newline after the last line kind, `n_predict`/`stop` limit recorded in `run.json`
   where present, no FACT/MEMORY line at all. **Pass: <= 2% of answers truncated or empty in every arm, and no arm more than 2 points
   above its control.** Misses concentrated in truncated answers (miss rate there >= 0.15 above the rest) would flag a cause.
4. **Prompt audit.** Read 3 rendered control prompts and the K4a pass prompts. **Pass: no instruction pair that cannot both be followed
   for tier assignment** (tier definitions vs FACT/MEMORY formats vs the facts-tier rule); every overload or ambiguity is listed with a
   file:line reference either way.
5. **Parity breadth.** Count eval sessions recorded on a renderer-equivalent build (no `src/extraction`, `src/memory` change since the
   recorded build). If >= 1 besides `T2/T2-2-p61e4`: `parity --sessions` on 2-3 of them, **pass = 10/10 prompts, wire byte-exact**.
6. **Re-score.** Stage 1 and 2 verdicts recomputed with the corrections from 1-3 (model above; truncated answers excluded pairwise
   when check 3 flags them). A verdict *flips* only if the corrected point estimate crosses its declared floor on the same side as
   the shipped one fails/passes.
7. **Supplementary (added after checks 1-3 had reported, before its own output): paired Sol re-match.** 80 seeded-random durable
   labels x {control `s2-1-control-g1-r1`, K4a `s2-2-K4a-g1-r1`} = 160 items, shuffled, arm hidden, same question as check 1. Sol
   facts-tier recall per arm (a cited line that is a facts-tier row) vs the matcher's on the same 80 labels and runs; paired diff with a
   label bootstrap. Reported only (no verdict of its own); it tests the correction model's prediction that the arm gap shrinks by
   about (1 - FP - FN).

### Results (2026-11-28; Sol `openai/gpt-6.2-sol` 8 calls, no GPU, no ST)

Tools and outputs (private): `evidence/memory-eval/instrument-audit/` (`tools/`, `matcher/`, `labels/`, `paired/`, `truncation.json`,
`context.json`, `leak.json`, `negctx.json`, `rescore/`, `parity-master.json`). Seeds `66-instrument*`; Sol saw no matcher verdict or arm.

1. **Matcher validity: FAIL (FN).** FP 3/30 = 0.10 [0.03, 0.26] (at the pass line); **FN 9/30 = 0.30 [0.17, 0.48]** (over the 0.20 bias
   flag). Arms: FP 2/15 control, 1/15 K4a; FN 4/15 control, 5/15 K4a (differ by 1, under the 4-of-15 flag). Hand re-read of the 9 Sol
   "states it" misses: 6 clear, 3 partial (2 of 3 needle groups), so FN >= 0.20 on the strictest reading. Causes seen: whole-term needles
   miss inflections (`gun` vs "guns", `advance` vs "advances"); every needle group must sit in ONE row (a fact split over two rows
   misses); needle groups that demand an incidental detail of the label (a third group the answer has no reason to state).
   Predeclared correction (pooled; any tier factor 1 - FP - FN = 0.60, headline 1 - 0.077 - 0.286 = 0.64 from the facts-tier subsets):
   levels rise (control any tier ~0.32 -> ~0.49) and every paired arm gap shrinks by that factor.
   **Supplementary paired re-match (item 7) refutes the shrink:** on 80 durable labels, one run per arm, Sol facts-tier recall control
   12/80 = 0.15 (matcher 8), K4a 33/80 = 0.41 (matcher 26): gap **+0.263 [+0.175, +0.375]** vs the matcher's +0.225 [+0.138, +0.313];
   any tier control 0.50 (matcher 0.31), K4a 0.69 (0.48), gap +0.188 vs +0.163. The matcher misses more of the arm with more lines
   (Sol-only facts-tier credits control 5, K4a 9), so its errors are not uniform per miss: it understates levels by about 1.3-1.6x and
   understates, not overstates, the K4a gap.
2. **Label quality: PASS.** 5/40 labels with an error = 0.125 [0.055, 0.26] (<= 6): 3 are a character's claim labelled as a fact
   (0.075 [0.03, 0.20]), 2 durable flags wrong (1 each way), 0 attribution errors, 0 unsupported.
3. **Truncation / thinking: PASS.** Over 1,624 combined answers and 2,610 pass files (stage 1 + 2): 0 empty, 0 unclosed reasoning or
   channel blocks (every answer opens with an empty thought block the parser strips; checked: no line lost), 0 combined control answers
   ending inside a quote; 3 pass files end inside a quote (K4 deltas 2, K4a deltas 1); 2 control answers are repetition loops (50 and
   111 duplicate lines; `repeat_penalty 1`, DRY off); answers near the 2048-token `n_predict` all end with a scene line. Max share per arm
   0.6%; too few to test miss concentration. 67/870 control answers omit the SCENE line after the arcs (format, not cut-off). Instrument
   gap: the replay driver drops `finish` (`lib/memoryReplay.mts` `complete` returns it, `so-memory-eval.mts` `replayCmd` never writes it)
   and does not re-ask a length-cut read as the product does, so a cut-off is detectable only by heuristics.
4. **Prompt audit: FAIL (one instruction cannot be followed together with what is scored).**
   - **Window-end state leak (the main finding).** `windowInputsFor` (`lib/memoryReplayProduct.mts:170-173`) rebuilds the store at the
     window's END (`stateAt(lastMessageId <= to + lag)`, then `windowReadAt`), so rows the product already wrote from the window's own
     messages appear in the prompt as context. **78 of 313 labels (68 of 248 durable = 0.27 [0.22, 0.33]) are stated by a context line
     sourced inside the window**: STORED MEMORIES 57 (`memory/neighbours.ts:46`, "read-only; never copy them as new lines"), canon
     `Fact(n)` 23, open arcs 22 (`memory/contract.ts:7`, "do not copy or re-output"). The reader is told not to write what the score then
     asks for, or copies it. It copies: the model never uses `same=`/`update=` (0 and 1 of ~2,500 FACT/MEMORY lines in 8 runs), and hit
     rates on these labels are about twice the rest (control headline 0.24 vs 0.11, K4a 0.45 vs 0.25, single-run pairs). 11 of 55 secret
     labels are likewise already in a shared STORED MEMORIES row (a product leak upstream, handed to the reader).
   - Tier definitions overlap (`memory/contract.ts:95-104`): `fact` = "an established truth" vs `detail` = "a specific fact, name,
     object" and `revelation` = "something revealed" (session tier); `relationship` vs `development`. The model is asked for durability
     twice, by type family and by `expiration=` (`:122`); the parser files by type only (`memory/types.ts:12`), discarding the second
     (R-perm's gain).
   - Two formats for the facts tier with no content rule for the first: `FACT importance=... text="fact text"` inside the DELTA block
     (`extraction/contract.ts:70`) and `MEMORY type=fact|event|...`.
   - Claim vs hearsay: `CLAIM_RULE` (`memory/contract.ts:41-42`, rendered twice: memory block and knowledge block) says record that the
     character said it; `HEARSAY_RULE` (`:44`) forbids FACT, MEMORY and [knows] for a repeated rumour but says "at most record that they
     said it", leaving no line kind to do it in.
   - Recency: the last instruction before `Output:` is `STEP_READ_REMINDER` (`extraction/stepRead.ts:6`, direction qualities only),
     ~100 lines after the memory rules, behind ~25 quality-question lines of up to ~900 characters (prompt ~150 lines, ~23k chars).
   - K4a passes 2-3 keep `STEP_READ_REMINDER` right before "THIS PASS: write only knowledge lines / only MEMORY lines" (a DELTA cue in a
     pass that forbids DELTA); the memory pass's `ATTRIBUTION_RULE` speaks of FACT lines the pass may not write
     (`extraction/focusedRead.ts:8-20`).
5. **Parity breadth: not runnable (0 eligible).** Of 56 recorded sessions none was recorded on a renderer-equivalent build; the newest
   (`T2/T2-2-p61e4`, 2026-11-27) is 23 renderer files / 15 commits behind master. `parity --sessions T2/T2-2-p61e4` on this tree
   (master `e7a59d264` + docs): 10/10, wire 9/9, proven. Widening needs >= 3 fresh sessions on the current build (S2-5, not run);
   the 39 other eval sessions stay historical-build state rendered by today's renderer.
6. **Re-score: no verdict flips.** Each arm vs its own GPU's control, majority of 3, shipped parse:

   | comparison | headline as run | excl. 78 leaked labels | x 0.64 (model): as run / excl. | any tier as run / excl. |
   |---|---|---|---|---|
   | S2 K4a vs control g1 | +0.161 [+0.109, +0.217] | +0.133 [+0.081, +0.191] | +0.103 / +0.085 | +0.169 / +0.145 |
   | S2 K3a vs control g0 | +0.125 | +0.111 | +0.080 / +0.071 | -0.016 / -0.013 |
   | S2 R-perm g1 / g0 | +0.065 / +0.060 | +0.050 / +0.044 (CI > 0) | +0.042 / +0.038 | 0 |
   | S1 K4 vs control g1 | +0.137 | +0.106 | +0.088 / +0.068 | +0.121 / +0.102 |
   | S1 K3 vs control g0 | +0.218 | +0.217 | +0.139 / +0.138 | +0.096 / +0.098 |
   | S1 K1 (x2) vs control g0 | +0.020 | +0.011 | +0.013 | -0.093 / -0.077 |

   K4a stays FAIL: secrets +6 as run, +4 with the 29 negatives already in a stored context line removed (30 vs 26), over +2 either way;
   its sessionPromoted miss (+0.108) clears on the leak-free set (5/55 vs 1/55 = +0.073), and its headline holds +0.133 there; the
   uniform matcher model would put the leak-free headline at +0.085, but item 7 shows the matcher understates the gap, so that floor is
   not judged failed. K3a stays FAIL (any tier, claims, precision). R-perm stays split (claims +3 on GPU 1, not recomputed on the
   leak-free set; its gain stays > 0 and >= 0.03 on every correction). Stage 1 K4 (no headline floor) keeps any tier > 0; K3 keeps
   failing on claims and precision; K1 fails on headline under every correction (its r1 any-tier stop would not have fired under the
   model, -0.016 vs -0.02; verdict unchanged). Control headline on the leak-free set: 0.083-0.106.

**Biggest underlying problem:** the eval prompt's context is taken at the window's end, so 27% of durable labels are already in it as
product-written memory the reader is told never to copy; arms that copy more look better (K4a's gain on those labels +0.21 vs +0.14 on
the rest) and the "never copy" rule makes a correct reader look worse on them. Second: the lexical matcher misses about a third of
stated facts (levels understated about 1.3-1.6x; gaps not inflated). Neither flips a verdict; both make the absolute numbers (control
headline 0.13) look worse than the reader is.

**Fix before the next GPU stage:**
- Rebuild eval-window inputs at the window's START (store, arcs, canon as of the last write before `window.from`), or drop context rows
  sourced inside the window; re-render, re-prove parity, rerun control x3 (scores are not comparable across the change).
- Matcher: a blind semantic pass (Sol or a calibrated TypeSafe use, one per label x answer) as the verdict scorer, the needle match kept
  as a cheap lower bound; at least let needle groups span the rows of one answer, default needles to prefix, drop incidental groups
  (then a fresh 30/30 check).
- Replay: record `finish` per pass and re-ask a length-cut read as the product does; match the product's DRY/`repeat_penalty` if loops
  recur.
- Prompt (product, its own stage): one durability signal (type or `expiration`), a defined FACT line or none, a line kind for
  "X says ...", memory rules nearer `Output:`; in K4a passes 2-3 drop `STEP_READ_REMINDER`.
- Parity: fresh sessions on the current build before any adoption claim.
## Stage 3 record (branch `v3.0-66-s3` from `v3.0-66-astra` `e4b301f0f`, CPU and remote only)

### S3-3 procedure (written 2026-11-28 ~19:00 UTC, before any label or judge call)

- Set (`s3-claimguard/set.json`, private): facts-tier rows (shipped parse plus R-perm) from every finished stage 1/2 run (26 runs:
  stage 1 control/K3/K4, stage 2 control/K4a/K3a r1-r2), deduplicated per window; a row is a claim candidate when it violates a
  claim label (scorer rule), a durable candidate when it states a durable fact label and no claim label. 60 + 60 drawn round-robin
  over labels (27 claim labels, 60 durable labels), 37 sessions, 46 windows. Split by session, balanced: dev 30/30, held-out 30/30.
- Truth = Sol label, blind (row order hashed, candidate class hidden): CLAIM (a character's claim, belief, accusation or private
  telling written as fact; narration never shows it), FACT (shown true, or the note names who says it), UNSUPPORTED (transcript does
  not support it). Two calls (`openai/gpt-6.2-sol`, never `-fast`), one per half. UNSUPPORTED rows are left out of both rates.
- Guard = `src/judge/claimGuard.ts` (one TypeSafe noul per row, the memoryVerify request shape, chunked per window), wording fixed
  before the dev run. Threshold chosen on dev only: the lowest of 0.5 / 0.6 / 0.7 / 0.8 / 0.9 whose dev false demotion is <= 0.05;
  then fixed and run once on held-out. No rewording after the dev run (a rewording would need a new held-out set).
- Floor (§9.5.4, held-out): claim recall (Sol CLAIM rows demoted) >= 0.80 and false demotion (Sol FACT rows that are durable
  candidates, demoted) <= 0.05. Both rates reported with counts; under 20 Sol-CLAIM rows in held-out = no verdict.
- Only if it passes: R-perm + guard on stage 2 control x3 (demoted rows back to the session tier), headline >= control + 0.03 with CI
  lower > 0, claim labels <= control + 2; then S3-4.

### S3-0 rescore of stage 2 answers (CPU; finished runs only: K4a g1 x3 complete, K3a r1 only)

Tool `s3-tools/audience3.mts` (private), evidence `s3-compare/s3-0-audience.json`. Four readings of the same parsed answers; secret
labels violated by majority of 3 (K3a: single run). "Unresolved" = a `character=` tag that matches no roster id or card name.

- K4a g1 x3: scorer (tag private in every tier) 37; every tier hidden, unresolved shared 37; product today (facts tier only,
  unresolved shared) 37; S3-2 enforced (unresolved quarantined) 36.
- Control g1 x3: 31 / 31 / 31 / 30. Control g0 x3: 29 / 29 / 29 / 28. K3a g0 r1: 26 / 26 / 26 / 25.
- **Floor (K4a secret labels under product audience <= scorer + 1 = 38): PASS** on both product readings (37). Per run the product
  reading adds 0-1 (K4a 35/35/36 -> 36/35/36; controls +0-1). K4a writes 37-46 tagged rows a run, all session tier, 4-16 of them with
  unresolved tags (controls 7-15, 1-2 unresolved); they rarely state a secret label's needles, so the hole costs ~1 label today.
- Admissible any tier (rejected DELTA rows out), majority of 3: K4a 149 (legacy 155), control g1 94 (102), control g0 92, K3a r1
  106 (114). K4a vs control g1: +55 labels admissible against +53 legacy; no ranking change.
- Headline through S3-2 enforcement (quarantined rows removed): K4a 71 -> 71, controls 31 -> 31 and 32 -> 32 (loss 0, floor <= 0.01).

### S3-2 audience enforcement (product, setting `memory.rowAudience`, on)

- Built: `memory/rowAudience.ts` (`resolveHolder`, `audienceRows`, `storedHolders`); `MemoryInjector` applies it before the held-
  secret view wherever the resting view or a member view is built (resting prompt, per-member staged prompts, `restingEntries` ->
  mirror, canon, chapter recall, read neighbours; `blocks()`), plus `sharedRows` for the read's facts list (`getFacts`), arc summary
  input, chapter seal input, the warden's facts, the player's Memory tab (`playerRows`) and `/so-mem list` in player view. A read's
  `character=` tag that names nobody is stored as `?<name>` (quarantined: nobody's audience) instead of being dropped (shared); a
  FACT tag resolves to the roster id (it was stored raw, so a name tag hid the fact from its own holder too). Off = the shipped rule
  (facts tier only, unknown memory tag shared). Settings Models > Knowledge tracking `#so-row-audience`; guide topic
  `private-memories`; `docs:guide` + `docs:settings` regenerated; session baseline lists the key.
- Behaviour change, by design: the resting prompt between drafts no longer carries the last speaker's own tagged facts; each member
  gets its rows when drafted (`runtimeManager.test.ts` updated, plus an off-setting test keeping the old rule).
- **Floor: 128 generated cases (4 tiers x holder correct / other member / card name / unknown x held list empty or not x edited x
  draft order) through the real `MemoryCoordinator`: 0 unauthorized appearances** in the resting prompt, `blocks()`, `restingEntries`,
  the read facts, canon prose and canon facts, the player Memory tab rows, the WI mirror and every other member's drafted prompt; the
  holder saw its row in 96/96 resolved cases; a plain shared row reached every shared sink in all 128 (positive control). Negative
  controls with the setting off show the old hole (session row at rest and in another member's prompt). `secretAudience.review.test.ts`.
- Rollback: audience is a read-time view; rollback-then-view equals the view of the replayed store (test), and every `*.property`
  suite passes. Replay parity on this tree: 10/10 prompts, wire 9/9 (the replay applies the setting only when a session recorded it on).
- K4a stage 2 answers through it: headline loss 0 (S3-0).
- **Live gate 2026-11-28 (Claude): GREEN x2**, `test/scenarios/v30-66-s3-row-audience.json`, no-model lane 33, frozen bundle
  `86b26aac` (staged master dff07e757, start = end = frozen in both rows), `st-lanes.mts batch --lanes 33 --repeat 2 --strict --bundle staged`:
  2/2 GREEN, 0 incomplete (summary `C:\dev\so-lanes\batch-2026-11-28T23-32-04-599Z.json`, rows
  `C:\dev\so-lanes\33\debug\batch\2026-11-28T23-32-04-599Z\v30-66-s3-row-audience-run{1,2}\`). Synthetic group `SO-RA66 Mill`
  (3 empty cards, made before the batch, removed after by `so-assets.mts remove --marker SO-RA66`); images, sprites, judge off.
- Method: one mocked shared read (`extract` debugResponse, real parse + holder resolution + store) plants 5 rows; markers never in the
  chat. Per view (resting, each member via `onMemberDrafted(<ST character index>)`) it reads the applied `story_orchestrator_memory_*`
  blocks and ST's dry-run prompt (`ctx.generate` dry run, the payload-golden capture); 0 model calls (fetch tripwire).
- Stored holders, both runs: tagged `ash` session -> `ash`, tagged `ash` fact -> `ash` (facts), tag = Bryn's card name -> `bryn`,
  untagged -> none, tag `zed` -> `?zed`.
- On, both runs, block and dry-run prompt agree in every cell: Ash session row and Ash fact only in Ash's drafted prompt (absent at rest,
  Bryn, Cael); card-name row only in Bryn's; plain row at rest and in all 3 members (positive control); `?zed` row in no view.
- Off (negative control), both runs: the Ash session row, the card-name row and the `?zed` row reach the resting prompt and every member
  (the old hole); the Ash fact stays Ash-only (the facts-only rule); a fresh read's unknown tag is dropped (stored untagged, shared).
  Setting restored by fixture cleanup (`rowAudience` back to the default, no stored delta).
- Cleanup both runs: residue sweep clean, no sandbox chat left, fixture cleanup ok. Attention only: 2-3 `text-completions/props` 500s
  per row (the dry run probing the absent backend on a no-model lane; not a generation).
- No product defect found; scenario only.

### S3-3 claim guard: FAIL (held-out)

- Set built as declared (120 rows, dev 30/30, held-out 30/30 by candidate class, 37 sessions, 46 windows); question
  `src/judge/claimGuard.ts` (unit tested, not routed). TypeSafe: 46 calls (23 a half), 120/120 answered, p50 148-166 ms.
- Sol labels: the first attempts hit the opencode usage limit (4 calls to 19:19 UTC, 0 answered); after the quota reset, 2 calls
  (one a half, `openai/gpt-6.2-sol`), 120/120 labelled. Dev: CLAIM 29, FACT 26, UNSUPPORTED 5; held-out: CLAIM 26, FACT 27,
  UNSUPPORTED 7. Sol called 15 of the 60 "durable hit" candidates CLAIM (9 dev, 6 held) and 15 of the 60 claim candidates FACT: the
  label matcher's classes are loose in both directions.
- Dev, per threshold (claim recall / false demotion of Sol-FACT durable candidates): 0.5 0.966 / 0.444; 0.6 0.897 / 0.444;
  0.7 0.828 / 0.389; 0.8 0.621 / 0.167; 0.9 0.172 / 0. Declared rule (lowest threshold with dev false demotion <= 0.05) -> **0.9**.
- **Held-out at 0.9: claim recall 2/26 = 0.077 (floor >= 0.80), false demotion 0/20 = 0 (floor <= 0.05): FAIL.** No threshold
  meets both on held-out either (0.5: 0.846 / 0.25; 0.7: 0.692 / 0.10; 0.8: 0.50 / 0.10). The question does not separate a
  character's claim stated as fact from a narrated fact well enough to demote without losing durable facts.
- Consequence: R-perm + guard and **S3-4 not run** (S3-4 needs S3-3 to pass). R-perm's claims cost stays unguarded; a second
  wording would need a fresh held-out split (this half is spent).
- Evidence (private): `s3-claimguard/set.json`, `sol/{dev,held}.{prompt,answer,labels}`, `guard-{dev,held}.json`, `score.json`.

### Builds (CPU, plumbed on a fake endpoint; plumbing runs deleted)

- `replay-recorded --arm <id> --endpoint <url> [--pilot n] [--plan]` + `score-recorded-windows <run> [--perm] [--against <run>]`
  (`lib/memoryReplayModes*.mts`): one product read per recorded read window (every audit with a window, prompt or not) that covers a
  labelled message of an eval window, inputs rebuilt by `readInputsFor` at the read's start; per label, the union of the answers of
  the reads covering its message; paired diff with window bootstrap and sign test. Plan: 58 windows -> **470 reads** in 38 sessions;
  pilot 10 windows -> **104 reads**.
- `replay-scene-end [--endpoint] [--sessions] [--limit]` + `score-scene-end <run> [--perm]`: at each recorded scene end (scene summary
  row), the session-tier rows sourced in that scene (untagged, not withheld by the held set then) are offered with ids and the scene
  transcript; the model answers `PROMOTE m<n>` only; promoted rows join the facts tier of the end store. Plan: 40 sessions, **245 scene
  ends, 1405 offered rows**; end-store headline without promotions (R-perm) 130/248 = 0.524.
- `store-replay [--perm]` (C4/K5): every recorded session's facts and session rows rewritten in store order through the product's
  `addMemoryEntries` + `evictWeakest` (caps 50/40) + archive recall (`recallCandidates` + `selectRecall`, top 4).
  - **K5 floor (>= 40 sessions, every eviction archived, entity recall@4 >= 0.80, non-empty): PASS.** 55 sessions. Shipped tiers:
    1807 facts writes, 121 evictions in 10 sessions, 121 archived, 0 lost, recall 7/7. R-perm: 2150 writes, 264 evictions in 16
    sessions, 264 archived, 0 lost, recall 40/41 = 0.976.
  - Caveats: use stamps are stripped (no replayed injections), so eviction order is age, not use; K4a inflow is not replayed (its
    answers are per eval window, not chronological); eligible is small (most facts rows carry no entity).
- Not built: S3-5 extractive cited-selection arm (and its Sol adjudication, quota).

### GPU plan (box time; nothing run)

- S3-1 pilot first: 104 reads x (18 s control + 31 s K4a) = **1.4 GPU-h**; full 470 x 49 s = **6.4 GPU-h** (~3.2 h wall on two GPUs).
- S3-6 scene-end x3: 245 calls x ~12 s = 0.8 GPU-h a run, **2.5 GPU-h**.
- S3-7 downstream probes 3.0 GPU-h; S3-8 latency 2.3 GPU-h; S3-5 extractive 0.6 GPU-h once built.
- Total ~14.8 GPU-h, ~7.5 h wall on two 3090s + ~1 h bootstrap: **~8.5 box hours, ~$3.4 at $0.405/h**. Minimum useful (S3-1 pilot,
  S3-6 x1, S3-8): ~4.5 GPU-h, **~3 box hours, ~$1.2**. S3-1 needs a stage 2 survivor (K4a and/or R-perm) from the stage 2 record.

### Stage 3 gate record (2026-11-28)

- `npm run gates:quick -- --base v3.0-66-astra`: green (typecheck, typecheck:test, lint, jest related, replay --cached).
- `node C:/dev/backups/story-orchestrator/heavy.mjs so-66-s3 -- npm run gates -- --jobs=1` on `713806e87`: test:replay, Storybook
  (included), test, build green; test:debug red on one timing test in an unrelated file (`so-r4-spike.test.mts`, arm p95 2.52x vs
  2x under the serial chain's load; 3/3 green alone). Then `npm run gates -- --jobs=1 --resume` on the same tree: **all green**
  (3 steps reused). A merge must cite a run without `--resume`.
- Earlier runs on `9e1f69c90`: Storybook red twice on different unrelated stories (timeouts, axe concurrency) and test:release red
  on a real miss (no plan 24 matrix row for the new feature `row-audience`; row added in `713806e87`).
- Live gate: not run (no ST lane or model in this task); `memory.rowAudience` changes what reaches each member's prompt, so a lane
  run with a group and a tagged row is owed before merge.
### Stage 3 GPU status (2026-12-07, Vast 64420351 GPU1, ~3.5 GPU-h; detail: `66-memory-spike-log.md` on branch `v3.0-66-s3`)

- Survivor K4a; R-perm moot (S3-3 FAIL); S3-5 moot (extractive arm never built, K2c already 4/20 leaks). Replays on `5dfacd9dc` (parity
  10/10; master `0b91e6e81` fails parity on the questions section).
- **S3-1 pilot (10 windows, 104 reads): met, as a pilot.** K4a vs control union headline 26/49 vs 15/49, +0.224 [+0.107, +0.386], 11/0;
  1.22x the eval-window gain on the same windows (+0.184). K4a lengthCut 19/104 reads (knowledge-pass loops). Full S3-1 owed for a verdict.
- **S3-6 x1: FAIL.** End-store headline vs R-perm +0.016 [+0.004, +0.033] (floor +0.08); claims +2 (met); Sol promotion precision
  16/30 = 0.53 (floor 0.9). Not rerun.
- **S3-8: one matched pair only (pilot, no verdict).** p95 first-token reply wait K4a 34.7 s vs control 32.0 s (1.08x, floor 1.25x);
  0 failed reads, 0 scheduler errors; read-coverage leg not measured (capture bug). Two more pairs owed.

## Instrument fix (2026-11-28, branch `v3.0-66-instr-fix` from master `5adbe809e`, CPU and TypeSafe only)

Owed by the instrument audit (fixes 1-3 of "Fix before the next GPU stage"). No GPU, no ST, no Sol call (the truth is the audit's
existing Sol verdicts). Counts only here; every pair and verdict is private (so-sessions `evidence/memory-eval/instr-fix/`).

### Procedure and floors (written 2026-11-28 before any validation or rescore output)

1. **Window-start context** (`memoryReplayProduct.mts` `windowInputsFor`, default `context: 'start'`; `'end'` keeps the stage 0-2
   inputs for comparison). Store, arcs, canon facts, held knowledge, promises, ledger names and engine state are taken at
   `windowStartAt` = just before the first recorded read whose window reached `window.from` (never later than the old end time),
   and every row, arc, knowledge row and promise sourced at or after `window.from` is dropped as well (`rebuildInputs` option
   `sourcedBefore`; default Infinity, so `readInputsFor` and parity are unchanged). Check: `window-context` counts labels a context
   line states (canon `Fact(n)`, STORED MEMORIES `[m]`, open arcs) and those whose matching line is a row sourced inside the window.
   **Pass: 0 labels stated by an in-window context line under `start`** (the audit counted 78 under `end`; the tool must reproduce a
   comparable count under `end`, else the check itself is wrong). `selftest` gets `windowEndLeaks` (old inputs carry an in-window row
   and a later write) and `windowStartClean` (new inputs carry neither). `parity` must stay 10/10 prompts, wire byte-exact.
2. **Semantic scorer** (`lib/memoryEvalSemantic*.mts`, TypeSafe `jev-latest`). Per answer and tier one request: the answer's notes
   (facts tier = facts-tier rows; any tier = every asserted, non-rejected row) as state, one noul per labelled fact of that window
   asking the audit's Sol question ("does any note state this fact; any wording; topical, partial, negated or reversed = no").
   - Truth: the audit's Sol verdicts, check 1 (60 label x run pairs) and item 7 (160), deduplicated by label x run. any-tier truth =
     Sol "states"; facts-tier truth = Sol "states" and a cited line is a facts-tier row. Split by label (sha256 of `66-instr-fix|label`,
     parity): dev / held-out, so both arms of a label fall on one side.
   - Threshold (dev only): from {0.3, 0.4, 0.5, 0.6, 0.7, 0.8}, among thresholds with false accept <= 0.10 on both tiers, the one with
     the highest summed recall (any + facts); ties to the higher threshold. None qualifies = the scorer is not used. Fixed, then held-out
     is scored once; no rewording after the dev run (a rewording needs a new split).
   - **Floor (held-out, both tiers): recall vs Sol >= 0.85, false accept <= 0.10, recall >= the needle matcher's held-out recall +
     0.10, per-arm recall gap (control vs K4a) <= 0.20; under 20 Sol positives in a tier = no verdict.**
   - Pass: the semantic scorer is the verdict scorer for the recall lines (headline, any tier, sessionPromoted); the needle matcher
     stays as the lower bound beside it. Negatives (claim, secret, mood, transient) stay on the matcher: the audit measured the matcher
     only on facts, so the scorer is not validated for them. Fail: the matcher stays the verdict scorer and the scorer is reported only.
   - Reported, no verdict: a lenient needle matcher (every needle a prefix; and a cross-row variant where needle groups may sit in
     different rows of one answer) against the same truth.
3. **Finish reason**: `replay` and `replay-recorded` write `finishes` (item -> pass -> `stop`|`length`) and `lengthCut` to `run.json`.
   Not built: re-asking a length-cut read as the product does (reported per run instead; a run with lengthCut > 2% of items is flagged).
4. **Rescore of stage 2 (offline, no GPU).** The window-start fix changes prompts, so existing answers cannot be re-run; the rescore
   applies what can be applied offline: (a) the matcher as run (reproduces the record), (b) the matcher without the audit's 78 leaked
   labels, (c) the semantic scorer (if it passes) as run, (d) semantic without the 78. Comparisons: K4a vs control g1, K3a vs control g0,
   R-perm (control `--perm` vs control) g0 and g1; per-label majority of 3 (K3a: 2), paired window bootstrap, sign test (`pairedDiff`).
   A recall line *flips* when a corrected point estimate (and, for the headline, the CI lower bound) crosses its §8.3 floor on the
   other side from the record; a verdict flips only if every failing line of that arm then passes (negative-label lines are matcher
   lines and do not change here).

### Semantic scorer v1: FAIL (held-out), and the v2 procedure (written before any v2 or fresh-truth output)

- v1 (question as in step 2; truth 213 label x run pairs, 122 labels, dev 108 / held 105; 230 TypeSafe calls, 36 s): dev rule picked
  0.3 (false accept 0.02 / 0). **Held-out: recall any tier 0.377, facts tier 0.343** (floor 0.85), false accept 0 / 0, arm recall gap
  0.22 / 0.27 (> 0.20); needle matcher on the same held pairs 0.739 / 0.686. FAIL on every recall line. Cause found on reading the
  prompts after the run: v1 told Jev that a note stating *part* of the fact does not count, while the audit's Sol question accepts a
  partial paraphrase that asserts the core; Jev's p is near 0 for most Sol positives (43 of 125 under 0.1).
- Lenient needle matcher on the same truth (reported only, as declared): prefix needles held recall 0.797 / 0.800, false accept
  0.028 / 0.029; prefix + cross-row 0.870 / 0.857, false accept 0.056 / 0.029. Its held numbers have now been seen, so it cannot be
  judged on this truth either.
- **v2 procedure.** Jev question v2 = the audit's Sol question wording (core of the fact, partial paraphrase counts; mention-only,
  negated, reversed, wrong person, guess = no), otherwise as v1. Dev = the 213 audit pairs (spent for v1 only); threshold rule as in
  step 2. **Held-out = a fresh Sol set**: 80 durable labels not among the 122, seeded order (`66-instr-fix-fresh`), x {control
  `s2-1-control-g1-r2`, K4a `s2-2-K4a-g1-r2`} = 160 pairs, shuffled by key, arm hidden, the audit's Sol prompt (plus "do not spawn
  sub-agents"), 4 packs of 40, `openai/gpt-6.2-sol`. Floors as in step 2 for both candidates: Jev v2 (threshold from dev) and the
  prefix + cross-row matcher (no parameter). Same truth rules (facts-tier truth = a cited line is a facts-tier row). If both pass, the
  **cross-row matcher is the verdict scorer** (deterministic, no calls); else whichever passes; else the shipped matcher stays.

### Resume note (checkpoint 2026-11-29 ~00:00 UTC, PC restart)

- Done: code `b2541a6ae` (window-start context, finish per pass, scorers, `window-context`); selftest all checks true (incl.
  `windowEndLeaks`, `windowStartClean`); parity `T2/T2-2-p61e4` 10/10, wire 9/9; `window-context`: end 78 labels (68 durable) stated by
  an in-window context line = the audit's count, **start 0** (15 labels still in context from rows sourced before the window).
  Full gates green on `b2541a6ae`: vast-gates run `20261128T232334-dbtqjq` (box + local half; run before the 2026-11-29 no-local-gates rule).
  Matcher/cross-row rescore of stage 2 written (`instr-fix/rescore/*.json`); the matcher reproduces the record exactly.
- Mid-way: fresh Sol truth packs built (`instr-fix/fresh/pack-1..4.prompt.txt`, 160 pairs), not answered: opencode quota hit
  (resets ~00:30 UTC 2026-11-29). Jev v2 is already cached on the 213 dev pairs.
- Next (SO_SESSIONS_ROOT=C:/dev/story-orchestrator/test/sessions, in C:/dev/so-66-instr-fix):
  1. `node --experimental-transform-types scripts/debug/so-memory-eval.mts semantic-fresh --ask`
  2. `... semantic-truth --from "<E>/instr-fix/fresh" --name truth-fresh` (E = evidence/memory-eval)
  3. `... semantic-validate --held <E>/instr-fix/truth-fresh.json --name validate-v2`; also score the cross-row matcher on the fresh truth
     (in the same output: `crossRow.held`); apply the v2 floors and the preference rule above.
  4. If Jev v2 passes: `semantic-score <run> [--perm]` for the 11 stage 2 runs, then `SCORERS=semantic EXTRA="--threshold <t>"` rescore.
  5. Write results + gate record here, update INVENTORY rows; any code change -> gates only via
     `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-66-instr-fix --remote-only -- --skip=test:debug,test:plugin`.

### Results (2026-11-29, resumed after the PC restart)

- **Fix 1, window-start context: PASS.** `window-context`: the stage 0-2 (`end`) inputs give 78 labels (68 durable) stated by a context
  line sourced inside the window, the audit's count exactly; the `start` inputs give **0**. 15 labels (13 durable) are still stated by
  context rows sourced before the window (legitimate context). Context lines over the 58 windows: 1392 -> 1075. `selftest`: every check
  true, including `windowEndLeaks` and `windowStartClean`. `parity --sessions T2/T2-2-p61e4` on this tree: 10/10 prompts, wire 9/9,
  proven. Scores from runs before the fix are not comparable with runs after it, so control has to be rerun.
- **Fix 3, finish reason: BUILT.** `replay` and `replay-recorded` write `finishes` and `lengthCut` to `run.json`. Not built: re-asking a
  length-cut read (counted per run instead).
- **Fix 2, semantic scorer: FAIL, no scorer replaces the matcher.**
  - Fresh Sol truth: 4 calls, `openai/gpt-6.2-sol`, 160 pairs (80 durable labels x control g1 r2 / K4a g1 r2), 0 conflicts; Sol
    positives any tier 88, facts tier 38.
  - Jev v2 (dev = the 213 audit pairs, 362 calls): the dev rule picked 0.3. Dev recall 0.744 / 0.712, false accept 0.011 / 0.013.
    **Held-out (fresh): recall 0.614 any tier / 0.632 facts tier** (floor 0.85); false accept 0 / 0.008; arm recall gap 0.06 / 0.23
    (facts over 0.20); the needle matcher on the same pairs reached 0.625 / 0.658. **FAIL**: under the recall floor, no better than the
    matcher, and facts-tier arm bias.
  - Prefix + cross-row matcher (held-out, fresh): recall 0.648 / 0.737, false accept **0.111** / 0.033. **FAIL** on recall, and on false
    accept for the any tier. Its 0.87 / 0.86 on the audit pairs did not hold on fresh pairs.
  - Consequence (rule declared above): the shipped needle matcher stays the verdict scorer. On fresh random durable pairs its recall
    against Sol is 0.625 (any tier) and 0.658 (facts tier), the audit's FN of about 0.30-0.35 again. A labelled-pair Sol check stays the
    only correction.
  - Arm gap on the fresh pairs (single run each, 80 labels, paired bootstrap): Sol facts-tier K4a - control **+0.075 [-0.025, +0.175]**,
    matcher +0.037, cross-row +0.025. Any tier: Sol **+0.150 [+0.050, +0.263]**, matcher +0.013, cross-row +0.063. As in audit item 7,
    the matcher understates K4a's gain rather than inflating it, but on these labels the facts-tier gain itself is smaller than on the
    audit's 80 (+0.263).
- **Rescore of stage 2 (offline; matcher verdict scorer, cross-row reported).** Per-label majority, paired window bootstrap
  (`instr-fix/rescore/*.json`):
  - The matcher as run reproduces the record exactly: K4a vs control g1 headline +0.161 [+0.109, +0.217], any tier +0.169,
    sessionPromoted +0.108; K3a vs control g0 headline +0.125, any tier -0.016; R-perm headline g1 +0.065 / g0 +0.060.
  - Matcher without the 78 leaked labels: K4a headline **+0.133** [+0.081, +0.191], any tier +0.145, sessionPromoted **+0.073**
    [+0.019, +0.132]; K3a headline +0.111, any tier -0.013; R-perm headline +0.050 [+0.017, +0.087] (g1) and +0.044 [+0.016, +0.079] (g0).
  - Cross-row (reported only): K4a headline +0.194 as run and +0.167 without the leaked labels; K3a any tier -0.019 / -0.026; R-perm
    +0.069 / +0.065 as run and +0.056 / +0.050 without them.
  - **Verdict flips: none.**
    - K4a: one recall line changes side. sessionPromoted clears its +0.10 floor without the leaked labels (+0.073), as the audit found.
      K4a still FAILs on secret labels (+6, a matcher negative line this fix does not touch).
    - K3a still FAILs on any tier (below control in every reading), claims and precision.
    - R-perm: headline >= +0.03 with CI > 0 in every reading; it stays split on claims (+3 on GPU 1, a negative line).
    - The leak hits every arm alike (each arm's prompt carried the same leaked context). So the stage 2 gaps survive the fix, while the
      absolute levels drop (control headline 0.125 -> 0.083 without the leaked labels).

### Gate record

- 2026-11-28 23:23 UTC, before the no-gates-on-the-PC rule (owner 2026-11-29) arrived:
  - `npm run gates:quick`: green, typecheck 47.5 s, defect replay 32/32 killed.
  - `npm run test:debug`: 1921/1921.
  - `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-66-instr-fix`, run
    `20261128T232334-dbtqjq` on `b2541a6ae`: box all green in 259.3 s (build, typecheck, test:replay, typecheck:test, lint, test:release,
    debug:typecheck, test, test-storybook:ci); local half green (build, test:debug, test:plugin). No `--resume`.
- Later commits are docs only (no gate needed). TypeSafe calls 230 (v1) + 362 (v2); Sol calls 4 (fresh truth).

### Next GPU rows (Vast, not run; 68 step 3 + plan 69's arms on the fixed instrument)

Same setup as stage 2. The batch tree's parity must be proven first (10/10).
- GPU 1: control x3 (~1.0 h) + K4a x3 (~1.65 h) + 69 C+K4a x3 (~1.65 h).
- GPU 0: control x3 (~1.0 h) + 69 C x3 (~1.0 h) + 69 C+P x3 (~1.0 h), then live suite x3 for control / C / C+P / C+K4a (~1.4 h).
- Bootstrap + parity ~0.5 h. **~4.9 h wall, ~5-6 box hours with retries, ~$2.0-2.5 at $0.405/h** (69 §10 estimates 6.2 box hours for
  the same batch).
- Scoring: matcher as the verdict scorer; no leak-free label set needed any more (start inputs); `finishes` / `lengthCut` per run.
  Supplementary per comparison: a paired Sol re-match (80 durable labels x arm, 4 Sol calls), since the matcher's FN (~0.35)
  understates gains.
- Plan 69's branch rebases on this one (its `replay` hunk and `memoryReplayClean.mts` do not overlap these edits).

## Re-measure 2026-11-29 (fixed instrument; Vast 62882574; branch `v3.0-69-build`)

68 step 3 + plan 69's arms on the window-start instrument. Counts only; every run, pair and verdict is private (so-sessions
`evidence/memory-eval/`: `runs/m69-*`, `m69-compare/`, `m69-tools/`, `instr-fix/m69-fresh-g{0,1}/`).

Setup
- Tree: `v3.0-69-build` rebased on master `5dfacd9dc` (instrument fix and S3-2 included). Replays ran on `de28c1ad7` (control, K4a, C,
  C+P, C+K4a r1-r2) and `0bd968b3a` (C+K4a r3); later commits moved clean-contract text into a lazy chunk (main bundle budget) and
  were checked byte-identical on the recorded prompts (8 C, 8 C+P, 24 C+K4a prompts, fake endpoint, 0 differ). `parity --sessions
  T2/T2-2-p61e4` 10/10, wire 9/9, proven on every tree a run started on; `selftest` all true (shipped checks + the 69 clean checks).
- Box: same server line as stages 1-2 (patched b11888, Artemis 31B v1.1 Q4_K_M + MTP, 32768 ctx, 1 slot, q8_0 KV), tmux
  `m69g0`/`m69g1` from `run-mem0.sh`/`run-mem1.sh` (the plan 38 servers `p38a`/`p38b` stopped first), drivers on the PC through
  tunnels, resumable. Serving 03:55-07:12 UTC (~3.3 box hours, ~$1.35). **The box became unreachable at 07:12:49 UTC** (ssh
  `Connection refused` on the Vast proxy, checked for over an hour); not restarted from here (no Vast API by rule).
- Scoring: needle matcher (verdict), per-label majority (x2 arms: both runs), paired window bootstrap 95% CI, exact sign test,
  `m69-tools/cmp.mts` (= stage 2's `s2cmp.mts` + admissible view + lengthCut). Every run lengthCut 0 (C+K4a r3: first attempt's
  finish record overwritten by the resume; 2 of 58 windows unanswered when the box went away).

Rows (arm vs same-GPU control x3; headline = durable facts-tier recall of 248, any tier of 313)
- Control x3 per GPU: headline 28/32/24 (GPU 0), 28/29/25 (GPU 1); any tier 102-109; GPU 0 vs GPU 1 +0.016 [-0.007, +0.043]. Stop rule
  not triggered. 18.2-19.1 s a window. Levels sit below stage 2's (31-33) as the leak fix predicted.
- **K4a x2** (stop rule: claims 8 vs control 1 on r1, over +5): headline **+0.173** [+0.124, +0.235], 47/4; any tier +0.128
  [+0.082, +0.174]; claims +5 (6 vs 1); **secrets +4** (31 vs 27); sessionPromoted 4 vs 1 of 65 (+0.046); wall 1.66x. Verified (memoryVerify):
  headline +0.157, secrets +3, claims +5. **FAIL** (claims, secrets over +2).
- **C x2** (stop rule: secrets 30 vs 24 on r1, over +5): headline +0.032 [-0.021, +0.084]; any tier **-0.048** [-0.096, 0]; admissible
  any tier -0.058 [-0.100, -0.007]; claims 4 vs 3; **secrets 28 vs 24 (+4)**; against control r1-r2 only (same n): headline +0.048, any
  tier 0, secrets 28 vs 19. Wall 1.03x. **FAIL** (secrets; any tier non-inferiority; neither claims < control nor any tier +0.03).
- **C+P x3**: headline +0.028 [-0.027, +0.082] (floor +0.03, CI > 0); any tier -0.010; claims 5 vs 3; secrets 23 vs 24;
  sessionPromoted 0 vs 2. Wall 0.98x. **FAIL** (headline). `filing-counts`: 0 promoted, 54-67 facts-type rows a run demoted (the model
  writes non-permanent expiration on fact-type rows); scored with R-perm's promote-only rule instead, the same answers give **+0.101**
  [+0.045, +0.158] at claims 8 vs 3.
- **C+K4a x3**: headline **+0.093** [+0.042, +0.151], 30/7 (floor +0.10); any tier +0.121; claims **6 vs 1**; secrets 28 vs 27 (met);
  sessionPromoted 4 vs 1; wall 1.47x; vs K4a x2 headline **-0.081** [-0.137, -0.024] (floor >= K4a - 0.02), secrets 28 vs 31.
  **FAIL** (headline, claims, vs K4a).
- R-perm (control answers rescored): +0.056 [+0.033, +0.084] GPU 0, +0.044 [+0.019, +0.070] GPU 1, claims +3 / +4 (over +2), as in stage 2.

Sol re-match (fresh 80 durable labels, the instrument fix's truth set and prompt, arm hidden, single run r2 each; 12 calls `openai/gpt-6.2-sol`)
- GPU 0: facts tier C - control **+0.113** [+0.025, +0.200], 13/4; C+P - control +0.025 [-0.075, +0.125]. Any tier C +0.087, C+P +0.100.
- GPU 1: facts tier K4a - control **+0.275** [+0.175, +0.375], 23/1; C+K4a - control +0.075 [-0.037, +0.175]; C+K4a - K4a **-0.200**
  [-0.325, -0.063]. Any tier K4a +0.250, C+K4a +0.200.
- Agrees with the matcher on direction for every arm; the matcher understates gains again (C +0.032 matcher vs +0.113 Sol). No
  verdict changes: every failing arm fails a negative-label line the re-match does not touch.

Plan 69 extra floors
- Claim kind precision (Sol, 30 claim rows, 10 per clean arm, 1 call): **21/30 = 0.70** (floor 0.8): C 5/10, C+P 8/10, C+K4a 8/10;
  speaker right 28/30. FAIL.
- False demotion (durable labels the control holds in the facts tier that the arm states only in a claim row): C 2/29 = 0.069 (floor
  0.05, over), C+P 1/29, C+K4a 1/25. False [knows] for claim labels: 0 in every arm and control. Claim routing: not measurable with the
  matcher (attributed rows are exempt from claim violations by design).
- Format ratings (3 Sol calls): not run, every arm already failed a declared line.
- Live suite x3 per arm: **owed**. Lane 57, bundle frozen from this branch (`e8ec848b`, gates run `20261129T065814-zo8bwt`): control r1
  complete (intents precision 0.78, recall 0.58, facts 18/20, deltas 43/43, rejected 36/36); r2 cut at 27/43 and every later run
  incomplete when the box went away.

Recommendation (Claude, 2026-11-29)
- **K4a: keep off.** Largest and most robust recall gain on both scorers (matcher +0.17, Sol +0.28), but claims +5 and secrets +4 on the
  fixed instrument (stage 2: secrets +6). Its next step is unchanged: a claim/secret rule on the passes, not adoption.
- **C (clean contract, type decides): keep off.** Sol sees a facts-tier gain (+0.11) the matcher misses, but secrets +4 (+9 against the
  same number of control runs), any tier below control, claim precision 0.5 for this arm.
- **C+P (expiration decides): keep off.** The model does not use `expiration=permanent` the way the rule needs (54-67 fact rows a run
  demoted); headline +0.028 misses +0.03.
- **C+K4a: keep off.** Loses most of K4a's gain (-0.08 matcher, -0.20 Sol) and keeps K4a's claim excess.
- **R-perm: keep off**, unchanged: +0.04-0.06 headline, claims +3/+4.
- Owed if any arm is reopened: live suites x3 (box), C+K4a r3's 2 windows, format ratings.

## K2c/K2s adoption, built 2026-12-05 (branch `v3.0-x-summaryprivacy`, Claude)

Owner 2026-12-05: continue with GPU-free rows. Read first: `v3.0-66-s3` holds no K2c/K2s product code (stage 3 is S3-2 audience,
merged); K2c/K2s exist only in the replay driver.

- **K2c adopted as a trial**, `memory.tellingCheck` (Settings → Authoring → Prompt trials `#so-authoring-summary-privacy`), **default
  off** (decision Claude 2026-12-05: it calls the model and rewrites summary text, so it is not a deterministic privacy guard; stage 2
  measured 16 -> 4 of 20 adjudicated leaks, floor 0 missed). At every short-term and scene summary write: one privacy read over the
  write's last 16 messages lists private tellings (`[hiding] Teller from Target | thing`); a summary restating one, or a held
  secret, is re-asked once with the held list (knowledge rows + read items), then sentences still restating it are dropped
  (`withoutSecrets`, resting view). A failed privacy read falls back to the held list. Journal: outcome and counts only.
- One source: prompts, parser and gate are `src/memory/summaryPrivacy.ts`; the K2 replay driver (`scripts/debug/lib/memoryReplay.mts`)
  re-exports them, so a replay measures the product text (its 18 tests pass unchanged). The gate is `runtime/summaryPrivacyGate.ts`,
  reached through the trials kit (lazy).
- **K2s not adopted** (decision Claude 2026-12-05): 11 of 20 leaked (control 16), lexical hits rose 27 -> 31, and summaries grew 1.66x;
  61 E1 already carries citation-based privacy for canon.
- Deterministic part: none added. Decision Claude 2026-12-05: a write-time drop on the held list alone duplicates the render-time
  resting filter (every shared tier already renders through it) and 66 §8.2 showed the leaks are list misses, which only the model
  read finds.
- Tests: `runtime/secretSummaryPrivacy.review.test.ts` (negative control off: a private telling no knowledge row holds reaches the
  kept-out member; on: privacy read + re-ask removes it from every member and the resting prompt for both summary tiers; a stubborn
  re-ask is dropped to the clean sentence; a clean summary costs one call; a failed read still gates on the held list).
- W-G2 arm `summaryPrivacy` prepared; plan 24 matrix row `summary-privacy-read`.
- Floors (declared 2026-12-05, before any product run): K2c's stage 2 floors rerun on the product path through `k2-replay`
  (adjudicated leaks 0 of 20, held-list coverage >= 0.8, kept text >= 0.9) plus the W-G2 arm, Sol + Opus N >= 48, no item below -0.2.
  Owed (GPU).
- Main bundle 1,299,984 B with master d52438731 merged.
- Gate record 2026-12-05: `npm run gates:quick` on 6fbea951f: typecheck, typecheck:test, lint, defect replay green; jest related red only on `startupWiring.review.test.ts` (green alone on the same tree: load flake). `node --test scripts/debug/memoryReplay.test.mts` 18/18. Full `npm run gates` held until master carries the bundle trim (coordinator 2026-12-05). No ST, page or GPU.
- Full gates 2026-12-05 (Claude): first `npm run gates` on fbf9d7b20 red at test (the model-call role census in `passProfiles.test.ts` lacked `runtime/summaryPrivacyGate.ts`, role synthesis) and test:debug (stale local campaign story index, recopied); census fixed in eb8a60e95, then `npm run gates` (no --resume) all green in 390.5 s; main bundle 1,225,983 B. Merged to master as eb8a60e95.
