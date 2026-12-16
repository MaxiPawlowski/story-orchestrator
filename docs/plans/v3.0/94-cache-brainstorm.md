# v3.0 94 — Per-member cache for Qwen 4: brainstorm (2026-12-16)

Owner 2026-12-16: "can we reinvent the per-character cache, or in parts? our use case is custom, brainstorm".
Claude brainstorm. Nothing here is decided or built; D1 numbers decide which ideas are worth building.

## What changes with Qwen 4

- `qwen4exp` is hybrid: 3 of every 4 layers are linear-attention recurrent layers (fixed-size state per sequence), 1 of 4
  is full attention (normal KV) (`C:\dev\qwen4-local\llama.cpp\src\models\qwen4exp.cpp:153-158`).
- A recurrent state cannot be rewound to an arbitrary prefix. Reuse needs a saved state at exactly the point where two prompts
  diverge (like Gemma's SWA checkpoints today, `--ctx-checkpoints`). Partial-prefix reuse "for free" does not exist.
- The good side: that state is small and constant. A snapshot costs the recurrent state plus the KV of only 1 layer in 4, so
  keeping many snapshots in RAM is far cheaper than Artemis's full KV per member.
- 3B active parameters: cold prefill may already be fast. If 30K tokens prefill in a few seconds, most of this list is not
  worth building. **D1 measures cold prefill at 8K/16K/30K first.**
- Any LoRA scale change clears the slot (`server-common.cpp:312-323` `lora_should_clear_cache`); the RAM prompt cache keys by
  LoRA config.

## Our traffic, for reference

One player turn = N member replies (each prompt: shared system/lore + member card + transcript + per-turn injections at
depths 1-4 + member's private block), plus side passes over the same transcript (story read every 3 turns, inner beat,
director, judge, scene/summary passes). The transcript grows by a few messages per turn; swipes and edits rewind it.

## Ideas

1. **Fork at the shared point.** Lay prompts out as [shared prefix: system, lore, transcript] then [member tail: card, private
   block, injections]. Save one snapshot at the end of the shared prefix per turn; each member restores it and prefills only
   its tail. Needs per-member content after the transcript. Today cards sit at the top, and the owner rule is to never move
   per-turn blocks or join cards for cache gains without a blind rating, so this is a rated layout trial, not a default.
2. **Boundary snapshots, append only.** Save a snapshot after each committed boundary (end of the last reply). The next turn
   restores it and prefills only the new messages. Keep a ring of the last K boundaries, so a swipe or edit restores the
   boundary before it instead of a cold prefill. This matches our rollback model (boundary = unit).
3. **Side passes fork from the transcript snapshot.** Reads, inner beat, director and judge put the transcript first and
   their instruction last, then restore the transcript snapshot and prefill only the instruction. Caveat: plan 66 A1
   (stable-first read layout) cost intents −0.18 on Artemis. Re-measure on Qwen before adopting.
4. **Output-head LoRA keeps the cache.** StyleTune changes only `lm_head`, so the hidden states, recurrent state and KV are
   identical with and without it. Small llama.cpp patch: `lora_should_clear_cache` returns false when every enabled adapter
   targets only `lm_head`. Then base side passes and RP replies share the same snapshots. BaseRP touches inner layers and
   cannot. An argument for StyleTune if quality is close.
5. **Drop the thought from the cached path.** ST does not send earlier thoughts back, so the state after generation (which
   contains the thought) is never a prefix of the next prompt. Snapshot at end-of-prompt (before generation), then append the
   visible reply text next turn. A small prefill per reply instead of a full one.
6. **One tail block for every per-turn injection.** Today memory, lore, objective and private blocks land at depths 1-4
   inside the transcript, so the prefix breaks four messages from the end every turn. For Qwen, a single block after the last
   message (or depth 0) keeps the whole transcript cacheable. Needs a blind rating (quality first), like idea 1.
7. **Warm while the player types.** After the last reply lands, prefill the new messages into the boundary snapshot and
   pre-build the likely next speakers' tails (speaker direction already predicts them). The reply then prefills only the
   player's line.
8. **Parallel forks for side passes.** MoE decode is cheap. Run the story read, inner beats and director as parallel
   sequences forked from one snapshot (`n_parallel`, sequence copy of the recurrent state) instead of one after another.
9. **A snapshot store keyed by token hash.** A RAM store in the controller: key = hash of (model, adapter set, tokens up to
   the snapshot point), value = state. Lookups only on exact hash, never "longest prefix", which is the only safe rule with
   recurrent state. Our member cache already erases the slot after side passes; this replaces it with explicit snapshots.
10. **Smaller wins that need no layout change:** pin the system/lore prefix snapshot per story (changes only on checkpoint
    lore swaps); keep the engram n-gram table resident (it is lookup only, no state).

## Order, if D1 shows prefill matters

1. Measure: cold prefill 8K/16K/30K, warm reuse with `--cache-ram` and `--ctx-checkpoints`, snapshot size and save/restore time.
2. Cheapest first: 2 (boundary snapshots) and 5 (end-of-prompt snapshot). They need no prompt-layout change and no rating.
3. Then 4 (LoRA patch), if StyleTune is the chosen adapter.
4. Then the layout trials 1, 3 and 6, each with a blind rating and the plan 66 read instrument, against the current layout.
5. Then 7 and 8 (scheduling).

## Questions for D1

- Does `--ctx-checkpoints` already save recurrent checkpoints for `qwen4exp`, and how far apart?
- Snapshot size at 30K (recurrent state + 1/4 KV)? Save and restore time to RAM?
- Does Qwen 4's prompt-processing speed make any of this unnecessary?
