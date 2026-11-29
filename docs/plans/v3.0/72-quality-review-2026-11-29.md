# v3.0 72 — Quality review: patterns, measurement, gaps (2026-11-29)

Owner's question (2026-11-29): which patterns from similar apps (RAG, agent harnesses) do we use, and what should change to
improve or measure the quality of our features. Review by Claude. Nothing here is built; each proposal is a candidate row.

Evidence: the owner playtest chat of 2026-11-29 (`test/sessions/evidence/owner-playtest-2026-11-29/journal.jsonl`, private;
counts only), the plugin source, plan records. 95 committed boundaries in the sample window.

## 1. What we are, in other apps' terms

Story Orchestrator is a stateful RAG + multi-agent pipeline wrapped around one visible generation. Mapping:

- **Retrieval-augmented generation**: lore selection (`loreSelect*`, judge-scored, 1.5 s budget, exclusive narrowing), memory
  tiers and the WI mirror, archive recall, canon; all assembled into the prompt by `INJECTION_REGISTRY` with token budgets
  (`requestBudget`, `scopeBudget`). Late lore placement keeps the prefix cacheable (a KV-cache-aware prompt layout).
- **Access-controlled retrieval** (the RAG pattern for multi-tenant/ACL'd corpora): held secrets, resting filter, per-drafted-member
  rendering, copier filter. This is our strongest and best-tested part (`secret*.review.test.ts`, audience contract).
- **Structured extraction / write-back**: the shared read turns prose into typed deltas (blackboard), reconciled and applied at a
  boundary; curator and living director propose typed ops validated at the write edge. Equivalent to "LLM proposes, schema disposes".
- **Router / classifier models**: the TypeSafe judge (15 uses seen today) as a cheap classifier in front of expensive steps
  (who speaks, picture cue, lore relevance, memory verify, warden).
- **Planner / director agents**: talk director, living director, expansion planner + critic (generator/critic loop).
- **Output guardrails**: thought-leak repair, empty-reply recovery, cross-voice trim, own-name repair, polish.
- **Event sourcing / transactions**: boundary commit, serialized apply queue, rollback ≡ replay, write-ahead effect ledger,
  run-ownership tokens (cancellation). This is closer to a database than to a typical chat app, and it is well guarded.
- **Offline eval harness**: live suite with per-tier floors, recorded goldens, payload goldens, journeys, judge calibration rows,
  replay backend (class R), defect replay, blind Sol rating packs.

## 2. What already works well

- Correctness of state (rollback, ownership, ledgers) is guarded by tests and census guards; regressions there are rare.
- Every feature has a switch and a guide topic; every check has a consequence and a firing fixture.
- Floors are predeclared and never retuned after a run (no p-hacking).
- Extraction accuracy has a real scored suite (facts/rejected tiers).

## 3. Gaps, ranked by value for cost

### G1. No per-turn trace (highest value)
One player turn fans out into many hidden calls: in the sample, 1698 judge calls (~18 per boundary) and 538 side model calls
(~5.7 per boundary: read 167, inner 163, synthesis 108, director 63, curator 25, lore 10), plus N replies. The journal has rows,
but no turn id ties them together, no parent/child structure, no critical path. We cannot answer "why did this turn take 3 minutes"
or "what did this turn cost" without hand-joining logs.
- Proposal: a `turnId` (chat, player message id, revision) minted at the player send and carried by every judge call, model call,
  boundary work item and reply (OpenTelemetry-style spans: start, end, parent, route, tokens, outcome). A per-turn waterfall in the
  Author console and an export for offline analysis.
- Metrics it unlocks: time-to-first-reply, critical-path share per component, calls and tokens per turn, cost per feature.
- Note: `usage.input/output` are `null` for every local model call in the sample; token accounting is missing for llama.cpp routes
  (the server returns `timings`/`tokens_evaluated`; read them).

### G2. Path-blocking calls queue behind background calls (measured today, fix is cheap)
Judge median latency in the sample: director 9.5 s, pictureCue 10.5 s, scene 9.0 s, stall 11.5 s, against 0.15-0.6 s for the
same provider when idle (memoryPairs 147 ms, expressions 607 ms). The judge plugin runs at most 2 calls in flight per user,
FIFO, with no priority (`story-orchestrator-judge` `maxInFlight` 2). A director decision (blocks the next voice) waits behind
scene/adversity/idle/tone checks fired at the same boundary. Side model calls show the same shape on the single text GPU:
read median 19.6 s, inner 11.6 s, synthesis 15.0 s, sharing the GPU with the replies.
- Proposal A: two lanes in the judge plugin: `path` (director, lore, pictureCue when shown, warden on the loud request) and
  `background` (everything else); path calls jump the queue and get a reserved slot. Measure director p50/p95 before/after.
- Proposal B: on the rented box, route side passes (read, inner, synthesis, curator) to the second GPU (a second Artemis server)
  and keep GPU 0 for replies. Measure reply wait and side-pass lag before/after.

### G3. Implicit feedback from play is not captured as data
Swipes, edits, regenerates, deletes, the player's Flag button and the owner's playtest notes are the best quality signal we have
(like thumbs up/down in a RAG product). Today they trigger rollback correctly, but nobody counts them against the features that
produced the turn, and playtest findings (C1-C37) are hand-written notes turned into fixes by hand.
- Proposal: a feedback ledger keyed by `turnId` (swipe, edit distance, regenerate, delete, flag + note), joined to the features
  active on that turn (the trace from G1). Weekly report: swipe/edit rate per feature-on vs off, per checkpoint, per model.
- Proposal: "flag to fixture": a flagged moment exports the turn's inputs (payload, snapshot, window) into a replayable fixture
  under the private sessions repo, so each playtest finding becomes a regression case automatically.

### G4. Retrieval quality is unmeasured
We measure extraction (write path) but not retrieval (read path): did the prompt contain what the reply needed, and how much of
what we injected was dead weight?
- Context precision: share of injected blocks the reply used (judge or embedding attribution per block, sampled).
- Context recall: needle tests already exist in the campaign lab (12 planted needles); promote them to a scored, versioned suite
  with a floor, run on the box nightly.
- Prompt composition telemetry: tokens per injected block per turn (payload goldens are static; this is live).

### G5. Feature value is assumed, not shown (ablations)
127 shipped features, all on by default by owner rule, several below or without a floor. That rule is fine for debugging, but we
have no number for the marginal value of most features, and their interactions cost latency (G2).
- Proposal: an ablation harness on the replay backend: replay a recorded playtest chat with feature X off vs on, rate the
  replies blind (Sol rating packs already exist), report win rate and latency delta per feature. Run on the rented GPUs.
  This turns "on by default" into "on because it wins N%" or a recorded miss.

### G6. Story progression has no online audit
C13 and C36 were transitions that fired too early from loose reads; both were found by playing, not by a metric.
- Proposal: per fired transition, record the evidence span(s) that satisfied each gate leaf; flag "early fire" when a transition
  fires within its checkpoint's first boundaries, on a single read, or on evidence that names no player act; sample fired
  transitions for a judge/Sol "was this earned?" check. Metric: early-fire rate per story.
- Campaign route walks (simulated) already test the graph; this adds the read-to-gate link they cannot see.

### G7. Guardrail rates are not tracked as KPIs
Cross-voice trims, thought leaks, empty replies, own-name repairs, refusals are journaled one by one. Their rate per 100 replies,
per model and preset, is the cheapest model-quality dashboard we could have, and it would have shown C6 as a trend.
- Proposal: compute these rates from the journal per session and keep them in the session digest; alert on a jump.

### G8. Judge drift in production
Calibration rows exist per provider x model x use, but nothing samples live calls against a reference after calibration.
- Proposal: sample a small share of live judge calls per use for an offline Sol re-label; track agreement over time; a use that
  drifts below its floor raises the existing `uncalibrated` path.

### G9. Evidence tooling data quality
The playtest journal tail holds 7987 lines, 4825 unique (40% exact duplicates; every judge row appears twice), so naive counts
double. Proposal: dedupe in `so-journal follow` by event key (at + kind + messageId + summary hash), and make every analysis read
through one loader.

### G10. Real-model regression runs are rare and manual
The default gate for model paths is real-model browser validation, but those runs are batched, owed, and often skipped for
hardware reasons ("live owed" rows in INVENTORY). With a rented box this can be a schedule, not a decision.
- Proposal: a nightly real-model batch on the box (scenarios of the last day's merges + live suite + needles), results trended
  per metric in one file, the morning digest naming regressions.

## 4. Suggested order

1. G2-A judge priority lanes (small, measurable today).
2. G9 journal dedupe (tiny; every later metric depends on it).
3. G1 per-turn trace with token accounting (foundation for G3, G4, G5, G7).
4. G7 guardrail KPIs and G3 feedback ledger (cheap once G1 exists).
5. G2-B side passes on the second GPU; G10 nightly box batch.
6. G6 transition audit; G4 retrieval metrics; G5 ablations; G8 judge drift sampling.

## Unresolved questions
- Owner: should "on by default" stay unconditional, or become "on until an ablation shows a loss" once G5 exists?
- Owner: keep the second rented GPU for side passes (G2-B) during play, or reserve it for lanes and nightly batches?
- Owner: is per-turn cost (tokens, judge calls) a metric you want shown, or only latency and quality?
