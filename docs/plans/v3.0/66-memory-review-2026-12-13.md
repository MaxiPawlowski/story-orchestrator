# Memory report review, 2026-12-13

Owner requested a review of [memory.html](../../onboarding/memory.html) and the engine. Codex reviewed master at
`30b9807a9` and the S3 run record at `v3.0-66-s3` (`619202ae4`). Recommendations only. No owner decision,
feature status, floor, default or playtest change. This follows [75 A](75-playtest-review/A-continuity.md)'s practice
of checking what the speaker received before interpreting the reply.

## What the evidence supports

- Keep the owner walkthrough, costs, failures, open issues and the test picker. Put the experiment history below the
  decision. Show build, route, judge availability, corpus, sample unit, control, result, floor, default and evidence
  link separately. A measured miss, an inconclusive trial, an unrun trial and a disabled default answer different questions.
- Lines 40–45, 120, 169–174. The missing result is the incremental value of memory blocks for the same history.
  [73 W-F](73-quality-program.md#L632) already measured answers. Full window returned 12/12 answers. A 16-message
  window with memory returned 6/12, 5/12 detected in blocks. One answer matched without a detectable block hit.
  Scene history had 3 hits, session details 3 and story so far 1, with overlap. Established facts had zero.
  This credits neither the sixth answer to memory nor the six misses to extraction alone.
- Lines 43, 123, 134, 156. Separate storage, rendered speaker prompt, and actual disclosure. [66 §3 and §8](66-memory-spike.md)
  found shared or wrong-holder matches for 46/55 secret labels, 5 real leaks in 10 checked, and 0/7 surviving summary
  leaks covered by a held secret at write time. [75 A](75-playtest-review/A-continuity.md#L150) found no held secret
  in an excluded speaker's shared blocks in two chats. Different populations and tests. The 128 row-owner cases
  cannot measure missed secrets. Count mistaken withholding after a disclosure too.
- Lines 54–61. Eight messages is a fallback, 24 a cap (`extraction/cadenceWindow.ts`). Judge verification depends
  on availability. In-window filtering targets recaps with exceptions (`memory/inWindow.ts`). Established priority
  is subject to filtering and budget (`memory/inject.ts`). Rollback property scope excludes general capping and
  prose canon, includes cited canon and allows lost beats evicted from the ring (`memory/rollbackReplay.property.test.ts`).
- Lines 135–138, 170, 202. [66 log](66-memory-spike-log.md#L266) stage 2 K4a claims +2, secrets +6.
  [Corrected run](66-memory-spike.md#L1591) claims +5, secrets +4, facts +0.173, any tier +0.128, read wall time
  1.66x. The +0.275 is a separate single-run evaluation on 80 labels. S3-8 branch log lines 468–480 reports pooled
  first-token p95 0.97x, median 18.7 to 20.3 s, two emulated pairs, coverage measured on two pairs. Keep the pass
  scoped to that setup. Investigate 19/104 length cuts before a full rerun.
- Lines 218, 222–233. Distinguish derived witnesses from `memory.witness` (off). Name the switches for retention
  and privacy trials separately from `strengthRetention` and `stickyRecall` (on). [85 C3](85-fixes-2026-12-11.md#L145)
  already implements multi-chat point selection. Use it. Link the run record on each card. Provide a selectable
  text export if clipboard access fails and show when local saving fails.

## Local probes and implications

Synthetic English inputs, Node v22.22.0, TypeScript loaded in memory. Function results establish reachable behavior.
They do not estimate incidence or prove a generated reply leaked information.

1. `runSharedRead` with a fixed model return. Window message 8 says “We waited on the bank.” Supply a crossing
   DELTA, FACT and scene MEMORY, each citing “We crossed the river”. Delta rejected, fact and memory returned with
   undefined message IDs. Cite “We waited on the bank” instead and all three pass with ID 8, even though waiting
   does not establish crossing. See `extraction/sharedRead.ts` lines 77–104 and 313–350. By inspection
   `runtime/coordinators/extractionCoordinator.ts` lines 249–270 falls back to the window end, which can also
   influence origin. Inactive verification retains rows and `judge/memory.ts` keeps a null score. Record separately
   whether evidence was located, who said it, and what it establishes. Measure before rejecting unaligned but true
   paraphrases. Keep unverified assertions out of authoritative consumers until corroborated.
2. `heldSecrets` with Alex hiding “Alex resigned” from Sam produces zero protections after name removal.
   “The spare key is under the flowerpot” is protected verbatim, but `keptFrom` returns false for “Look beneath
   the planter for the duplicate key”. With the same secret and a matching suspects, believes or intends row for
   Pat, Pat enters the knower set while Sam stays excluded. Test explicit audience, uncertain belief and private
   guesses separately, including derived summaries. Preserve explicit restrictions across rewrites. Audit the
   raw transcript as a distinct source. See `memory/heldSecrets.ts`, `words.ts`, `rowAudience.ts`.
3. `promoteNamed` promotes a pending Veldor at message 1 on “Veldor does not exist.” at message 2.
   Mention is sufficient by design. A promotion removes a barrier, it does not guarantee canon entry.
   Measure questions, corrections, denials, and name acceptance without acceptance of the surrounding claim.
4. `nearDuplicateIds` marks the first of “Alex owes Sam ten coins” and “Sam owes Alex ten coins” as redundant
   for two ordinary rows. This is selection suppression, not deletion. Test reversed roles, changed amounts,
   negation and time before approximate suppression. Preserve both directions when warranted.
5. `cadenceWindowFrom(9, 10)` returns 10, a one-message read. Track coverage after token trimming and refusals.

## Recommended sequence

1. Trace the seven W-F retrieval misses. Count read coverage, accepted source, write, current validity, audience,
   candidate generation, suppression reason, final speaker payload and reply. Use existing audits, provenance,
   injection fates and captured prompts. Check for leakage through other blocks. Distinguish absent, ignored,
   contradicted, correctly withheld and unnecessarily repeated. Keep private data in so-sessions.
2. Run [66 §4, S3-7](66-memory-spike.md#L206) on the baseline, 60 facts across 15 chats, keeping its floors.
   Pair with the blind W-G2 continuity review. Hold the transcript, state, cast, thinking, inner voice, judge
   route and generation settings fixed. Withhold specified memory blocks only, verify the final prompt diff.
   Separate the 16-message stress test from natural context. Sample also turns needing silence, corrections,
   changed states, unauthorized speakers and ordinary turns. Group uncertainty by chat, report ties and raw
   counts. A small diagnostic arm supplying only the correct permitted fact can distinguish a delivery failure
   from a model that ignores good evidence. Use separate multi-turn trials for write, retention and compaction.
3. Reuse versioned ledger keys for mutable state where identity is clear. Keep events as history. Check all
   downstream views after correction, edit, reload and rollback. Avoid a universal expiry for durable facts.
4. Candidate ablations in isolated forks are neighbour reads, query expansion and use-driven reinforcement.
   Count unique useful contributions, errors, token cost and latency. Keep audience filters and rollback fixed.
   Preserve the baseline. Defer more narrative layers, embeddings, global rewrites and full K4a until the
   failing stage is known. Stop conditions on unsupported claims and secrets stand.

## Gate record

- 2026-12-13 Codex. Documentation-only review. Local Node probes above exited 0. No live run, GPU use, private
  session regrading or product changes. No build gates required for documentation.
