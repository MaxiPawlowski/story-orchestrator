# Plan 40 — A3 long context: chunked history compaction (+ D6 structural cut check)

**Status 2026-12-11: ON by default (plan 85 D1/B5; A3-R passed 2026-12-07). Was 2026-10-30: BUILT on `v3.0-a3-compaction` (CPU), behind `memory.chapters.compact` = **off** until the blind Sol
rating passes. D6: no clean structural cut found, nothing changed, miss stays recorded.** Source: `00-overview.md` A3,
`gpu-queue-2026-10-30.md` §3 C-A3 / C-D6, research `research/context-chunking-web.md` §3 idea 3 and
`research/fable-context-slicing.md` §7. Base: `v3.0-harvest-1030-fixes` @96e74c62 (chapter-fold M05 fix next door).

## Why

Once a chat fills the prompt budget, ST's Text Completion fit loop (`script.js:4902-4925`) drops the oldest message on
every generation, so the history start moves every turn and every member's cached prefix dies after the head (Fable §7:
~30 s re-prefill per member turn at 32K). Dropping a large leading chunk at once, only when the history passes a high
mark, keeps the prompt start fixed for many turns.

## What was built

- `src/memory/historyCompaction.ts` (pure, no imports): `compactionBand(contextTokens)` = high 75 % / low 50 % of ST's
  prompt budget, keep at least 12 messages; `compactionCut(costs, band)` replays the chat's growth (the cut moves only when
  the kept history passes high, then drops to low in one step); `planCompaction(entries, band, ceiling)` clamps the cut so
  no message past `ceiling` leaves.
- `src/runtime/compactHistory.ts` (chapter kit chunk, lazy): at the generate interceptor, after the chapter fold
  (`wiring/talk.ts`), it marks a **leading** run of rows `Symbol.for("ignore")` (same mechanism and leading-only rule as
  the M05 fold fix, so Chat Completion gets no interior hole and the fold + compaction union is one block).
  Ceiling = `min(readCoverageEnd(extraction audits), memory.shortTermSummaryEnd)`: compaction never removes a message the
  story read and the short-term summary have not covered. No read yet, memory off, quiet/impersonate, or no budget: nothing.
  A journal line (ids and token counts only) when the cut moves.
- Setting `memory.chapters.compact` (Chapters and long-chat context, Story → Features control `compact`), default
  **false**; settings copy, `featureState` UNMAPPED_CONTROLS row, `docs/guide/setup/settings-reference.md`
  (`npm run docs:settings`), guide bundle (`npm run docs:guide`), session baseline `compact: false`.
- Invariants:
  - Rollback ≡ replay: the cut is a pure function of the rows, the prompt budget, the audits and
    `shortTermSummaryEnd`, all of which rollback already restores; the port's `compactedTo` drives only the journal line.
    Test: prefix replay property (`historyCompaction.test.ts`) and rollback-to-earlier-message (`compactHistory.review.test.ts`).
  - Held secrets: compaction only removes rows and adds no text; the memory tiers that stand in for the dropped messages
    are the existing resting-filtered tiers. Test: kept rows reach the prompt byte-identical, nothing added.
  - Never past the last read window: ceiling clamp, test "never drops a message past the last read window or the
    short-term summary".
  - Thinking / inner voice untouched (no preset, sampler, reasoning or inner-beat path changed).

### Default (was an exception to "every built feature on by default")

`memory.chapters.compact` shipped **off** until rating row **A3-R** passed (2026-12-07, record below). **On by default since
2026-12-11** (owner, plan 85 D1; flipped in plan 85 B5). Since plan 85 B4 the band is sized from the room history actually gets
(the prompt budget minus the measured head of the last prompts of that chat and member), see plan 85 §Gate record.

## Rating prep (A3-R, owed: GPU)

Tool: `scripts/debug/so-compaction-rating.mts` (+ `lib/compactionRating.mts`, tests `scripts/debug/compactionRating.test.mts`).
Arms per recorded chat prompt: **trim** = ST's message-by-message fit under the budget; **compact** = this plan's cut
(same pure module), then ST's fit. No recorded chat reaches 32K (max 17.3K), so the budget is simulated at 8,192 tokens
(ratio-preserving stand-in; stated limitation: a native 32K chat, e.g. from the owner playtest, is the better corpus).

- CPU part DONE 2026-10-30 (`arms`, over `C:\dev\so-lanes\42\debug\v29gpu2\payloads.jsonl` and
  `45\debug\s6h\payloads.jsonl`): 43 chats, 346 chat prompts, 18 compaction moves, 52 candidate points right after a move
  (within 3 prompts), 16 chosen. Offline prefix reuse (chars, same member consecutive prompts, 265 pairs):
  trim p50 0.312 of the prompt reused, 131 trunk moves; compact p50 0.636, 66 trunk moves. Arms written to
  `C:\dev\so-lanes\rating\a3-compaction\` (private: prompts hold chat text; repo gets numbers only).
- Floors (predeclared, never retuned): >= 24 rated pairs; compact preferred or tied in >= 45 % of pairs; mean overall
  compact - trim >= -0.15; mean continuity compact - trim >= -0.20.
- Commands owed (GPU on the owner's "resume", controller running, model alone not required: functional row):
  1. `node scripts/debug/so-compaction-rating.mts gen --url http://127.0.0.1:18888 --seeds 1,2` (16 points x 2 arms x
     2 seeds = 64 Artemis generations from the recorded request bodies, thinking as recorded; est. ~25 min derived from
     ~20 s/reply).
  2. `node scripts/debug/so-compaction-rating.mts pack` (32 blind A/B pairs, sealed key).
  3. `node scripts/debug/so-compaction-rating.mts rate` (Sol `openai/gpt-6.1-sol`, owner-approved 2026-10-30; ~32 calls).
  4. `node scripts/debug/so-compaction-rating.mts score` -> `verdict.json`; pass = flip the default to on, record it.
- Also owed after a pass: real-LLM live gate on a model lane with a chat past the budget (ST context lowered to 8K on a
  lane copy), checking the journal line, the boundary/rollback path and `so-payload-golden prefix` drift per member.

## D6 — P5 matcher structural cut: not built

Tried: collapse branch spawns that land in the same dedupe group (pattern, rev, next, bindings) to the one dedupe would
keep, before allocating (equivalent by the dedupe ordering). Persisted state byte-identical (791,630 B), but on the P5
fixture the count of branches entering `dedupe` was unchanged (42,700 old and new): every spawn there is already
unique per group; the churn is the 16 start spawns per check ref plus the per-delta `added`/`removed` copies, which only
a state-format change would cut (not clean: changes persisted state and its rollback). Timings under a saturated machine
(parallel builders, CPU 100 %) were noise (old 5.8-6.5 / new 4.4-7.7 ms interleaved). Reverted; P5 stays a recorded miss
(0.03-0.19 ms over 2 ms on a quiet machine), floor not retuned.

## Unresolved questions

- Pre-story rows (chat started before the story) are inside the compactable range once read coverage passes them; fine?
- Should the next-turn preview (`foldPreview`) also count compacted rows? Not done (UI-rework zone).
- 32K native corpus: rate again on the owner's first long chat, or accept the 8K stand-in?

## Gate record 2026-10-30 (v3.0 40 build, branch v3.0-a3-compaction)

- Base `v3.0-harvest-1030-fixes` @96e74c62; `npm run worktree:setup` run. Commits `0e9ade8d` (A3 product), `b2f86e5b`
  (rating prep, plan, D6 record), this record.
- `npm run gates:quick -- --base v3.0-harvest-1030-fixes` per slice: green (395.0 s, 286.0 s).
- `npm run gates -- --no-storybook` (full, no `--resume`, waited for a free slot per the coordinator's two-run limit):
  `gates: all green in 646.4s` (typecheck, typecheck:test, test, build, debug:typecheck, lint, test:replay, test:release,
  test:debug, test:plugin).
- Storybook alone on port 6235 (`npm run storybook:build`, then http-server + test-storybook `--maxWorkers 2`):
  Test Suites 169 passed / 169, Tests 1025 passed / 1025.
- Main bundle `dist/index.js` 1,267,640 B (budget 1,300,000); compaction code rides the chapter kit chunk (only
  `readCoverageEnd` import and one call line in `wiring/talk.ts`).
- Offline A3-R `arms` run: numbers in §Rating prep (CPU, recorded lane payloads, no model call).
- NOT run: real-LLM live gate and the A3-R generation + Sol rating (no GPU, owner "resume" owed); lane check (no staging,
  unmerged branch). D6 timings taken on a saturated machine: informational only.
- Deviations: `memory.chapters.compact` default off (exception above); no `story-guide.md` paragraph (it is an install
  setting, documented in the generated settings reference); no change to `ChapterRecordControls.tsx` (UI-rework zone): the
  control appears through `featureControls.ts` on Story → Features / Defaults.

## Gate record 2026-12-07: A3-R rating + 8K real-LLM live gate (Vast 64420351 GPU0, lane 38)

Claude. Artemis 31B v1.1 on the box's GPU0 llama-server through the tunnel `127.0.0.1:18088` (plain llama-server, not the
controller); master bundle 9b8fdd78 (no `src`/`scripts` change since). Private text stays in `C:\dev\so-lanes\rating\a3-compaction\`
and `C:\dev\so-lanes\38\debug\l38\40a3\`; numbers only here.

A3-R rating (floors predeclared 2026-10-30, not retuned):
- `node scripts/debug/so-compaction-rating.mts gen --url http://127.0.0.1:18088 --seeds 1,2`: 64 replies, 1,717 s, exit 0.
- Tool bug found (recorded, not fixed: freeze): the recorded prompts end in a prefilled `<|channel>thought\n`, so the reply has no
  opening tag and `splitReasoning` kept the thought in the reply text. Corrected on the data before packing (one-off
  `C:\dev\so-lanes\rating\a3-split.mjs`, raw copy `replies.raw.jsonl`): reply = text after the first `<channel|>`; 62 split, 2 never
  closed their thought (both trim arm, seed 2) and stay empty replies (rated as `(empty)`).
- `pack` refused: "pack names an arm: arm" (the leak guard matches the English word "arm" in the shared recent-messages context;
  the replies hold none of trim/compact/compaction/arm). Built with the tool's own `buildPairs`/`packLeaks` through a one-off
  (`C:\dev\so-lanes\rating\a3-pack.mts`, seed `a3r-1207`): 32 pairs, the guard run on the replies alone = no hit; the context is the
  same trim-arm prompt for both letters, so it carries no arm signal. Key sha256 f745c555…6316.
- `rate` (Sol `openai/gpt-6.2-sol`, the current default; the plan's 6.1-sol is retired): 30 rated, 2 refused twice with no JSON
  object (both seeds of one point). No second rater named in the plan.
- `score` -> `verdict.json`: **PASS**. pairs 30 (floor >= 24); compact preferred or tied 15/30 = 0.50 (>= 0.45); mean overall
  compact - trim +0.166 (>= -0.15; 4.033 vs 3.867); continuity +0.300 (>= -0.20; 4.333 vs 4.033). Sensitivity (informational): without
  the two empty-trim pairs 13/28 = 0.464, overall -0.036, continuity +0.143, still above every floor, thin on preference.
- Pass rule says "flip the default to on": **not flipped** (feature freeze, plan 70 D2; a code change needs full gates). Owed: owner
  decision + the flip with `npm run gates`.

8K real-LLM live gate (MW1-A1 rides it):
- Session `node scripts/debug/so-session.mts start T2-2 --lane 38 --no-seed --orchestrator "Story Orchestrator (Memory RunPod|Inner GPU1)" --bundle staged`
  (`test/sessions/T2/T2-2-5`, valid), the long T2-2-3 chat opened and adopted (boundary 45, 83 rows, ~7.5K tokens of chat text), ST
  `max_context` 8192 on the lane (response length 1400), `memory.chapters.compact` on via `so-session setting`. Turns:
  `so-session.mts turn` over a lane-only neutral line file. Arm on (`memory.compactionTokens` true): 8 turns, boundary 45 -> 62;
  arm off: 8 turns, 62 -> 80. Thinking on, judge on, all roles Artemis.
- Journal line: **ok**, 5 `compacted N older messages out of the prompt` lines in 16 turns (on: 3, off: 2), each naming the cut and
  the memory-tier coverage end; ST `max_context` stayed 8192 across turns.
- Boundary/rollback: **ok**. `so-session delete <dir> last` after the off arm: rollback `happened`, boundary 80 -> 79, chat 134 -> 133;
  the next real turn re-planned the cut on the shorter chat (journal: cut 97 -> 91) and committed (boundary 81).
- MW1-A1 floor (0 above-boundary prefix pairs between cuts, on arm): **FAIL**. `node scripts/debug/so-payload-golden.mts prefix <payloads-on.jsonl>`:
  14 member reply pairs, all above the boundary; split by cut times from the journal: 11 between cuts (all fail), 3 across a cut.
  Off arm: 16 pairs, 13 between cuts, all fail. The first difference sits right after the same early history row each time (about
  4.5-5.2K chars in, prompts ~30K chars): the next older row is dropped or restored turn to turn, i.e. the history window under the cut
  still shifts by a row between cuts (ST's message fit at 6,792 tokens of prompt room, or the chunked-history trial running after the
  cut; not diagnosed further). Real tokens vs estimate makes no difference here (both arms 100 %): the band (75 %/50 % of context for
  history alone) leaves no room for the head and per-turn blocks at 8K. Side-pass pairs: report only.
- Restored afterwards: `max_context` 32768, `memory.chapters.compact` off, `compactionTokens` on; `so-session.mts stop` exit 0, no problems.
- GPU (box GPU0): gen 29 min + live gate ~61 min (22:15-23:16Z).
- Owed: the compaction band vs head/injections at small contexts (finding above) before MW1-A1 can pass; the default flip decision.
