# v3.0 66 — Memory extraction spike, stage 0: diagnosis and a bigger measuring stick

Status 2026-11-27: stage 0 DONE (diagnosis, tooling, eval set, designs). Nothing in the product changed. Stage 1 (§6) is a plan,
not run. No GPU, no model lane, no owner ST touched. Branch `v3.0-66-memory-spike` (worktree `C:\dev\so-66-memory`).

Counts only. No campaign text or names here; the eval set, its labels and every chat window live in the private so-sessions
tree (`evidence/memory-eval/`). Synthetic fixture names and needles below are public repo content (`test/fixtures/`).

## 0. Summary

- **The facts tier is not a recall problem.** On every recorded raw answer we have for the 20 facts fixtures (5 runs, lane 41,
  2026-10-28), 31 of 31 facts misses are the needle written by the model in a session-tier row (`MEMORY type=detail|scene`),
  not missing, not dropped by a guard, not a matcher miss. Today's 26 misses are the same 6 fixtures plus `extractor21`; today's
  runs kept no raw answers, so they are classed from the report text and the recorded runs (§1.2).
- **3 of the 6 persistent fixtures demand a durable fact for what the read contract itself defines as session tier** (a lit
  torch, heading to the docks). The suite's 0.68 floor is therefore partly a definition dispute, and the 20 fixtures are
  1-2 line transcripts with one obvious item, so they cannot measure recall at all.
- **The suite cannot see differences smaller than about 0.3-0.4** (§2). The "within 0.02" rule is finer than one fixture (0.05).
- **On real chats the picture is different** (§3, recorded product, historical builds): of 313 labelled facts 137 (0.44) reach the
  stored facts tier; 92 sit in another tier; 20 were written and then lost to a store guard (mostly the facts-tier cap of 50);
  33 were never written. 46 of 55 labelled secrets matched a shared row (hand check: about half are real private-telling leaks),
  9 of them in a summary (class g, 61 D3).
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
  `liveReadTiers`) and the store guard (`addMemoryEntries` on an empty store).

### 1.1 Recorded raw answers (5 runs, shipped prompt, lane 41 local, 2026-10-28)

Source: `C:/dev/so-lanes/41/server.log` (archived in so-sessions `evidence/phase-c/vast-rows-2026-11-27/lane-41/server.log.gz`;
the file spans several lane lifetimes). 12 complete suite runs found: 5 on the shipped prompt (v3 rescore facts 14, 13, 14, 14, 14 of
20; matches plan 25's base runs), 7 on plan 25 candidate prompts (facts 18-20; excluded). Extracted copies:
so-sessions `evidence/memory-eval/raw-runs/2026-10-28/`.

| tier | misses | class |
|---|---|---|
| facts | 31 | b-tier 31 (session_details: `detail` 25, `scene` 6) |
| intents | 12 | a-misattributed 5 (intents04: the player gets an intent), a-absent 4 (intents14 Petra), b-tier 3 (intents08, 12, 14: the intent written as a MEMORY row) |

- c (guards): 0. The parser rejected no needle-bearing line; `addMemoryEntries` discarded nothing. Note the suite never runs the
  judge verify pass (`extractionCoordinator.ts:302-323`) or any multi-read store guard: it scores the parse of one answer
  (`runtime/liveSuite.ts:222-226`), so (c) is structurally invisible to it. §3 measures (c) on real chats.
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

Facts total 26 misses: b-tier (inferred) 22, f-unrecorded 4. Under any-tier scoring the same answers would read about 20/20
(recorded runs: 20/20 in all 5).

Intents (26 fixture-level fails, 4 runs; precision errors counted per row):

| fixture | rows | class |
|---|---|---|
| intents04 Max | 4 | a-misattributed (player-attributed intent) |
| intents04 Corvin | 3 | **b-matcher**: the row says "night guards look the other way"; needle `guard` is a whole term since scorer v2, "guards" fails (one row then also counts as spurious) |
| intents14 Max | 4 | a-misattributed |
| intents14 Petra | 3 | f-unrecorded (no Petra row); recorded: a-absent 4/5, b-tier 1/5; also e-candidate: her wish is met inside the window (paid before the climb) and the contract asks for "what they are trying to achieve" (`memory/contract.ts:46`) |
| intents08 Tamsin | 3 | f-unrecorded; recorded b-tier 1/5 |
| intents12 Orrin | 2 (a1d4 both) | f-unrecorded; the A1 regression |
| intents07 Nell | 1 (a1d4) | f-unrecorded |
| intents10 Rhys | 1 (a1d4) | a-spurious (an order carried out inside the window) |

A1 reorder (intents 0.82 -> 0.64): the deterministic part is intents12 x2 (its transcript carries an in-character prompt-injection
note); the rest is one-off rows (Nell, Rhys, a third Tamsin/Petra miss) inside run-to-run noise. Without raw answers the cause
cannot be traced further; rerun with `raw` kept before any A1 decision (stage 1 row S1-0).

### 1.3 Fixture validity (judged, second axis)

Of the 6 persistent facts fixtures: e (contract says session) 3 — extractor2 (heading to the docks = scene location), extractor3
and extractor5 (a torch catching = momentary state); e-leaning 2 — extractor (the key is already a delta, `detail` = object) and
extractor17 (a password = `detail` name); genuine 1 — extractor18 (a named ally shot is a significant event). intents04 needs
`guard*` (prefix) or `guards`. intents14 is ambiguous. **Do not edit fixtures in stage 0** (owner decides; a fixture change moves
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

Worse, at temperature 0.1 the 20 facts fixtures are near deterministic: 14 always pass, 6 always fail; repeats add almost no
information. **Statement: the current suite can detect only differences of about 0.3-0.4 on facts and intents, and nothing about
recall in long chats.** It stays useful as a format/regression smoke test.

On the new set (§3): 313 fact labels (248 durable) over 58 windows in 40 sessions; facts-tier recall 137/313 = 0.44 [0.38, 0.49]. With clustering by window, report a window-bootstrap interval; at n ~ 200
paired labels a 0.10 difference is detectable.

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
  miss). Secret negatives, separate check of 10 flagged violations: 5 are real private tellings stored in a shared row, 5 are weak labels
  (narrator-only details, visible behaviour, an unvoiced intention), so secret-label precision is about 0.5 and the secret
  violation count below is an upper bound. Claim violations, check of 6: about 4 real, 2 attributed or conditional rows.

### 3.1 Baseline on the recorded product (historical builds, no model run)

`score-recorded` places each label in its own session: stored memory at session end (`runtime-*.json`: live entries, folded,
superseded, conflicted, judge `verifyDrops`, archive-evicted, epistemic rows), then the parsed raw answer of every read whose
window covered the label's message (`journal.jsonl` audits). Sessions ran builds from 2026-10-01 onwards, so this is a historical
baseline, not master.

| outcome | all 313 | durable 248 | class |
|---|---|---|---|
| hit-facts (stored, facts tier) | 137 (0.44) | 117 (0.47) | hit |
| stored in another tier or folded | 92 | 69 | b-tier |
| written in the facts tier, then gone, tier at cap 50 | 10 | 8 | c-cap |
| archived by eviction | 3 | 3 | c-archived |
| written, then gone, no cap | 2 | 2 | c-store |
| held as conflict | 5 | 4 | c-conflict |
| judge verify drop | 0 | 0 | c-verify |
| a row shares >= 50% of the words but fails the needles | 14 | 10 | b-matcher? |
| a read saw it, nothing written | 33 (0.11) | 23 | a-absent |
| no read window ever covered the message | 17 | 12 | d-unread |

Any-tier recall (hit + b-tier) 229/313 = 0.73 [0.68, 0.78]. Facts-tier 0.44 [0.38, 0.49]. d-scope (read saw the message but the
quote was cut from its prompt) 0.

Negatives (162): violated 68, by kind secret 46/55, claim 20/62, mood 1/21, transient 1/24; by class g-row 59, g-summary 9.


Notes:
- c-cap: the facts tier held 50 entries (cap `DEFAULT_TIER_BUDGETS.facts`, `memory/stores.ts:213`) and plain `capTier`
  (`stores.ts:202-211`) dropped the oldest without a record. Master archives evicted rows when strength retention is on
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

Ranking basis: recorded real chats (§3.1) put most loss in b-tier (92 of 313) and in g (secrets 46/55 flagged, ~half real), then
a-absent (33) and c-cap (10); fixtures put 100% of loss in b-tier. Floors are on the new set, answer-only scoring (`score-answers`), every arm
x3, control x3, paired by label.

1. **K1 one line format with an explicit durability field** — mechanism: drop the FACT/MEMORY duplication; every memory line
   carries `durable=yes|no` (or `tier=facts|session`) decided per item, with the contract's definition rewritten around
   recall-later ("would a character need this in a later chapter?") instead of item type; type stays descriptive. Plug-in:
   `memory/contract.ts` (format + definitions), `memory/parse.ts` (tier from the field, fallback `TIER_FOR_ENTRY_TYPE`),
   `liveTiers.ts` unchanged. Targets b-tier. Cost: prompt + parser, S; rating owed (plan 25's candidate A lost format -0.27 and
   intents precision). Floor: durable facts-tier recall >= control + 0.10 (sign test p < 0.05 over labels) AND any-tier recall
   >= control - 0.02 AND intents precision >= 0.8 on the live suite x2 AND negatives violated <= control.
2. **K2 write-time secret gate (summaries and shared rows)** — mechanism: before a summary or untagged row is stored, check it
   against the held secrets of the window (`heldSecrets.ts`, the same resting filter used at render, `withoutSecretLines`) and
   either drop the sentence or re-ask once with the held list as "never restate"; store the filtered text (keep the raw in the
   derived record for rollback). Plug-in: `memoryCoordinator` short-term/scene summary write path (`memoryCoordinator.ts:211-215`),
   `applyEntries`. Targets g (61 D3). Cost: S-M, no extra model call in the drop variant. Floor: g-summary = 0 and g-row secret
   violations = 0 on the secret windows, facts-tier recall not below control - 0.02, summary length not below 0.8 x control.
3. **K3 extract-then-verify (re-tier + completeness)** — second pass on the same model over the window and the first pass's rows:
   (i) mark each row durable/session, (ii) list durable items the window shows that no row covers (ProMem-style completeness; Mem0's
   update step sees the top stored memories). Plug-in: after `parseSharedReadResponse` in `sharedRead.ts`, before `applyAudit`;
   a new pass role on the read route. Targets b-tier and a-absent. Cost: +1 call per read (~+60-100% read time). Floor: durable
   facts-tier recall >= control + 0.10, unattributed-claim violations <= control, precision of new rows >= 0.8 (hand/Sol check of 30).
4. **K4 focused passes** (split the shared read: deltas+facts / epistemic+intents / memory-detail) — targets intents a-absent and
   misattribution, and frees attention for facts. Cost: 2-3 calls per read; prefix cache helps only if the shared head is identical.
   Floor: intents precision >= 0.8 and recall >= 0.7 on fixtures x3; facts any-tier >= control; read wall time <= 2x.
5. **K5 scope/store budget** — facts cap 50 and eviction (c-cap 10 of 313 on historical builds): confirm master's archive keeps them
   recallable, then measure recall-from-archive on long sessions; scope budget (`extraction/scopeBudget.ts`) showed 0 d-scope on
   fixtures and d-unread 17 / d-scope 0 on real chats (d-unread = message never inside any read window: cadence gaps and session ends). CPU only. Floor: c-cap -> c-archived for 100% on replayed long sessions.
6. **K6 GBNF-constrained output** — targets format/parse (c-parser 0 on every record), so low value now; risk: constrained decoding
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
A new offline driver (stage 1 build, CPU first): `so-memory-eval.mts replay --arm <a> --endpoint <url>` builds the current master's
read prompt for each eval window from the story record (private `test/sessions/adolion-stories.json` and test stories) through
`buildFixtureRun`, posts it straight to llama-server, writes `<item>.response.txt`; `score-answers` scores. Also the 43 suite
fixtures through the same driver (keeps `raw`).

Rows (order):
- S1-0 control on both GPUs, x3 each (also measures GPU-to-GPU drift; must agree within the window-bootstrap CI or stop).
- S1-1 K1 on GPU 0 / control repeat on GPU 1 (x3). S1-2 K2: CPU only (code gate on recorded + replayed summaries), no GPU row.
- S1-3 K3 (two passes) on GPU 0, K4 (split) on GPU 1, x3.
- S1-4 best of K1/K3/K4 + K2 combined, x3; live suite x2 with `raw` (intents/epistemic floors).
- S1-5 A1 reorder rerun with raw kept (one arm x2) to trace intents12.

Time: ~100 reads per arm-run (58 eval windows + 43 fixtures), ~15 s per read (2-6k prompt, ~300 output tokens at ~25 tok/s) ->
~25 min per arm-run; two-pass arms ~45 min. S1-0 3 x 25 min per GPU; S1-1 3 x 25; S1-3 3 x 45; S1-4 3 x 45 + 2 x 5; S1-5 2 x 25.
Two GPUs in parallel: ~6 h wall, plus ~1 h bootstrap and checks: **~7 box hours, about $3 at $0.405/h.** Sol: none needed to score
(needles); K3 precision check 30 rows by hand or one Sol call.

Stop rules: a control that disagrees with itself beyond the CI stops the batch (environment); any arm under the any-tier floor
on the first run is stopped after x2. Floors are §5's, declared here before any arm output exists.

## 7. Review (Astra 6.2)

TBD.

## Owner questions

1. Fixtures extractor2/3/5 (and arguably extractor, 17) ask for a durable fact the contract defines as session tier. Keep them
   (then K1 must move scene/detail items to facts), change their expectation to any tier, or retire them?
2. Should the headline memory number move from the 20-fixture facts tier to the new set's durable facts-tier recall (§3), with
   the suite kept as a smoke test?
3. intents04 needle `guard` -> `guard*` (a scorer-v2 whole-term casualty): a fixture fix, allowed?
4. K2 drop vs re-ask variant for secret-bearing summary sentences?

## Gate record

TBD.
