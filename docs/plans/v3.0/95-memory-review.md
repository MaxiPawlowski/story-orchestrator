# v3.0 95 — Memory review

## Status and decisions

- 2026-12-13, owner. Asked codex for an exhaustive review of the memory report (`docs/onboarding/memory.html`) and engine; codex recorded it in 94 §A and [66-memory-review-2026-12-13](66-memory-review-2026-12-13.md).
- 2026-12-16, owner. Split 94: this plan holds memory and starts first; Qwen stays in [94](94-model-fit-qwen4.md).
- 2026-12-16, Claude. Scope for the first pass, in order (the rest of the codex review stays below as backlog until these report):
  1. Fix the three defects codex reproduced, each with a failing test first: (a) FACT/MEMORY rows whose evidence is not in the window pass while a DELTA citing the same text is refused, and the coordinator anchors them to the window end; (b) a player denial ("X does not exist") promotes a provisional name; (c) the near-duplicate filter merges rows with roles reversed ("A owes B" vs "B owes A"). CPU only, gates per change.
  2. Trace the 7 needle (73 W-F NF2) retrieval misses stage by stage from the recorded audits and prompts: read coverage, accepted, written, still valid, audience, candidate, suppressed (why), final payload, reply. CPU only.
  3. Value test: memory blocks on vs off on identical history (66 §4 / S3-7 facts plus a W-G2 blind continuity rating, 48 pairs, Sol + Opus), plus the small "correct fact supplied" diagnostic arm. GPU; after the owner playtest.
- Correct the onboarding page per A1 (8 messages is the fallback, evidence checks differ per artifact) once step 1 lands.
- Memory work beyond this is paused until step 2 and 3 report (owner 2026-12-13: memory gets a deep look this week).

## Step 2 result (2026-12-16, Claude) — [needle trace](95-needle-trace-2026-12-16.md)

- No needle is lost before storage: every needle was read 2-5 times, written, and still live at probe time.
- The misses are lost at the audience stage: a `[hiding]` secret is kept from every non-knower (`memory/heldSecrets.ts`
  `allowed`: default deny, knowers = the hider and echoes), so the narrator, never a knower, loses every row that restates a
  player-character secret (58 of 132 rows in the run). 6 of 7 misses (model-1) and 7 of 7 (model-2, a second run of
  2026-11-30 that plan 73 does not record) end there; the 7th is the scene budget.
- Re-running selection with that filter off: retrieval 5 -> 11 of 12 (model-1), 5 -> 10 of 12 (model-2); an upper bound.
- **Owner decision 2026-12-16: the narrator knows the secrets** (option A). The story's narrator (`view: "omniscient"` member)
  counts as a knower of `[hiding]` secrets; the characters a secret is hidden from still never see it; the narrator gets a rule to
  know without revealing it in front of characters who do not know. Option B (block only the named targets) and C (keep) declined.
  Needs plan 66's leak checks re-run (CPU harness first; GPU leak floors with step 3).
- Also found: selection does not follow the question (facts block byte-identical across 24 probes), half the session rows were
  archived, the first memory-arm probe reused the window-arm prompt (harness: one discarded dry generation after hiding).

## Codex review (moved from 94 §A, 2026-12-13)

### A1. Revise the report

- Keep the walkthrough, failures, open issues, cost estimates and test picker. Put a one-screen decision summary first and collapse the detailed experiment history and repeated flow diagram. Add per-stage results, observed calls and tokens per 100 turns, GPU time, time-to-first-token and round latency, and useful corrections per feature.
- Record build, route, judge availability, corpus, sample unit, control, result, floor, default and source for each experiment. Separate a missed floor, inconclusive result, unrun trial, inactive feature and an owner-set default. Distinguish derived witnesses from `memory.witness` (off), and privacy and retention trials from the enabled `strengthRetention` and `stickyRecall` settings. Reuse 85 C3 for cross-chat ratings. Add selectable text when clipboard export fails and show a local-save failure.
- Clarify the flow. A read normally runs every three boundaries. Eight messages is a fallback and 24 a cap before token trimming. Evidence checks vary by artifact. The judge may be unavailable. History-in-window suppression applies to specific recap tiers with exceptions. Established rows have priority subject to filters and budget. Rollback tests cover the cited canon and allow already-evicted beats, with general capping and the prose canon outside the equivalence claim.
- Report secret recognition, stored audience, rendered prompt exposure and disclosure in the generated reply separately. Plan 66 found 46/55 shared or wrong-holder matches, 5 real leaks among 10 checked, and 0/7 surviving summary leaks whose secret was held at write time. K2c went from 16/20 to 4/20 and missed its zero-leak floor. The 128 row-owner cases had zero leaks in their scope, and plan 75 found zero held secrets exposed in the shared blocks of two reviewed chats. Test excessive withholding after disclosure too.
- Put the NF results up front. Visible history gave 12/12 retrieval and 12/12 answers. With the last 16 messages and memory blocks, retrieval was 5/12 against the 0.67 floor and answers were 6/12, at the answer floor. Scene history supplied three hits, session details three, and story-so-far one, with overlap. The facts tier supplied zero. One answer matched without a detectable prompt hit. One run with 12 probes leaves the incremental benefit of memory unresolved.
- Keep K4a runs separate. Stage 2 had +2 unsupported claims and +6 secrets. The corrected run had +5 and +4 respectively, durable-fact recall +0.173, any-tier recall +0.128 and read wall time 1.66x. The +0.275 readout came from a separate single-run rematch of 80 labels. S3-1's ten-window pilot showed +0.224 and 19/104 length cuts. S3-8 passed pooled first-token p95 at 0.97x, with median 18.7 to 20.3 s, two emulated one-slot pairs and coverage measured for two pairs. Keep the existing floors and investigate loops ahead of the full 58-window S3-1.

### A2. Fix candidates and evidence

1. **Evidence and authority.** A synthetic read returned a FACT and MEMORY with no source match while rejecting the DELTA citing the same absent text. A present quote also passed despite failing to establish the assertion. The coordinator can anchor unaligned rows to the read's end and verification retains them on unavailable or null judge results. Track evidence location, originating speaker and claim support separately. Measure true paraphrase loss before tightening, and keep unverified assertions out of authoritative consumers until corroborated. Preserve distinctions among authored truth, observed events, dialogue claims, belief, suspicion, rumor, model inference and contradicted history. Prevent a weak claim from gaining authority through summary, canon and director reuse.
2. **Provisional names and lore.** A player's explicit denial promoted a provisional name in the synthetic probe. Test questions, corrections, denials, positive adoption and acceptance of a name alone. Check canon and director with a real model. Plan 88 A4b still needs calibrated lore contradiction detection and queue hookup. Evaluate once a suitable judge route exists.
3. **Vigency and state.** A stale permanent fact survived 436 prompts in the reviewed record. Use existing versioned ledger keys for mutable state where identity is clear. Preserve events as history and distinguish active, past, superseded and uncertain state. Check downstream views after correction, swipe, edit, reload and rollback. Avoid universal expiry for durable facts.
4. **Audience and perspective.** Synthetic tests showed a short secret disappearing after name removal, a paraphrase bypassing lexical recognition, and matching `suspects`, `believes` and `intends` rows admitting a non-excluded character as a knower. Preserve explicit restrictions through summaries and consolidation. Distinguish suspicion, belief, witnessed or told knowledge and authorized disclosure. Check raw history and host copier blocks separately. The probes establish code behavior and leave in-game incidence unmeasured.
5. **Similarity.** The deduplicator suppressed one of two ordinary rows with debtor and creditor reversed. Preserve relation direction, amount, polarity and time when available, reusing ledger structure and existing relation rows. Test ambiguous identity as well as near duplicates. The observed failure was selection suppression.

### A3. Measure value and remove unnecessary complexity

- Trace the seven W-F retrieval misses through read coverage and trimming, extraction, evidence, storage, consolidation, validity, audience, candidate selection, deduplication, budget, final speaker payload and reply. Use the existing audits, provenance and injection fates. Separate absent, ignored, contradicted, correctly withheld and needlessly repeated.
- Reuse 66 §4 / S3-7's 60 facts across 15 chats and its declared floors. Run paired arms on identical state and history with memory injection off and on. Add a smaller diagnostic arm with the correct permitted fact supplied explicitly. If only the supplied fact helps, inspect acquisition and delivery. If even that arm fails, inspect the task, rubric and model's use of evidence. Verify the prompt diff and other routes by which the model could learn the answer.
- Complement fact probes with W-G2 blind continuity ratings using its 48-pair, agreement and sign-test rules. Include normal turns, withheld knowledge, stale or corrected state, rumors, unknown answers, irrelevant recall, swiped events and cross-chat isolation. Report ties, raw counts and uncertainty by chat. Label negatives, check replay parity in at least three new sessions and add a second labeler. Track whether memory affects behavior without appearing verbatim.
- Distinguish artificial short-history stress from natural context growth. Follow up over 10, 30 and 100 turns and, where useful, 300 and 600+ turns. Check reloads, edits, swipes and chapter sealing. Use multi-turn interventions for retention, extraction and compaction.
- Run a lean-memory comparison and ablate neighbour reads first, followed by query expansion, use detection, sticky recall, strength retention and old/new verdicts. Include relation rows and social acts where sample size allows. Measure unique useful information, contradictions, tokens and latency for facts, details, rolling summary, scenes, ledger, canon and chapters. Keep audience and rollback protections across arms. Watch the feedback loop where a selected memory is echoed, credited as used and then selected more often.
- Defer new summary layers, embeddings, vector storage, a general graph, full LLM reconsolidation and full K4a until the failing stage is known. Compare archival recall and structured relations before considering hybrid retrieval. Keep K4a available as a trial. Reuse scenes, private memories, relationships, acts and inner voice for later episodic and emotional recall. Reuse hilos, agendas, ledger and promises for outstanding commitments and a future “since they last spoke” feature. Chapter perspective, player memories and promise highlighting remain follow-ups.
- Review order from the conversation. Trace missing facts and audit source-less rows first. Start the value test, instrumentation repairs, lean baseline and provisional-name checks early. Schedule the lore judge check with calibration. Put cross-chat ratings, full K4a, wave 3 and turning promises on later. K4a should be retested after the chosen reader is known.

## Gate record

- 2026-12-16, Claude. Split from 94; docs only.
