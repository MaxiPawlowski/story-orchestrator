# v3.0 38 — Side-pass hygiene bundle

**Status: PLANNED 2026-10-30** (harvest 2026-10-30, index `30-harvest-index.md`). Nothing built. Size: S each, M total.
**Measured 2026-11-28** (cost and value of every side pass, offline): rows R1-R8 below, ranked. Nothing built.
Small, independent items in the v2.8 69 bundle style, landed separately by gate class: privacy tests (H4, H5), checks (H6),
parser (H1), prompt (H2), vector order (H7).

## Problem

- A director or wizard answer with a trailing comma costs a whole retry on the remote route.
- Retry feedback echoes unbounded model text back into the next prompt.
- "Every feature on by default" is only honest if switching one off really removes its data from every prompt.
- Injected blocks can print empty labels (`(, attitude: )`), wasting tokens and churning the prefix when a field flips.
- Two extensions can silently corrupt what SO reads: an in-reply tracker footer, and a `fetch` wrapper that rewrites every
  generation body.
- Vector consolidation re-embeds the same text three times per row.

## Evidence

- Harvest 2026-10-30: `lattice.md` P3 (local JSON syntax repair, `model-json.js`), P4 (closed-vocabulary retry feedback);
  `dooms-enhancement-suite.md` P3 (off means unseen, three leaks after a switch
  went off); `bb-interactive-map.md` P4 (no empty labels); `simply-loreandtracker.md` P1 (footer conflict row);
  SUMMARY §Security (TavernOS HUD wraps `window.fetch`, deserves an info check like `transcript-copiers`); `vectfox.md` P1.
- Ours: `normalizeJsonText` strips fences only (`src/utils/json.ts:1-7`); living parse slices `{…}` and returns `null`
  (`src/generation/living/parse.ts:35-43`); retry echo `src/generation/living/prompt.ts:99`;
  payload goldens have no feature-off cases (`test/scenarios/payload/`); conflicts list
  `src/services/stHost/extensionConflicts.ts:61-65`; consolidation queries 3x per row (`src/runtime/consolidationMatches.ts:28-35`).

## Items

- **H1 JSON repair.** Pure `repairJson` in `src/utils/json.ts`: after a strict parse fails, drop trailing commas, comments
  outside strings, convert single-quoted strings, escape raw control chars; never complete, infer or pick a fragment; size
  bound; then the full validator. Used by `generation/parse.ts`, `living/parse.ts`, `copilot/parse.ts`; the model-call row
  records `repaired: true`. First count parse-stage refusals in recorded runs; build only if >= 1 in 50 director/wizard
  calls. MIT: rewrite, not port.
- **H2 Bounded retry feedback.** Retry issues: at most 16, each <= 160 chars, model-produced strings quoted as data
  (`"…"`), never the rejected answer. Test: a critic issue containing an instruction does not change the next prompt's
  header lines.
- **H3 Naming hint: dropped (Sol review).** Living ops and encounters only use existing cast/canon people
  (`src/generation/living/types.ts:35`, `living/prompt.ts:71`, `generation/encounters.ts:44`); no op creates a person, so
  there is nothing to hint. Reopen with a person-creation path and a measured name-collapse problem.
- **H4 Off means unseen.** Generated payload golden case per **chat-overridable** feature id with a stored slice
  (enumerated from `src/engine/featurePolicy.ts:15`, not a hand list: codex, factions, labels and carry are not switches;
  witness has no prompt consumer yet and is excluded until one exists). Each case first proves, switch on, that the seeded
  slice reaches the tested consumer (positive control); then chat override off -> `expect.payloadAbsent` on every `story_*` block, the
  recap, canon and next-turn preview ("row in store AND no live rows", gotchas). A leak found here is a defect (fix-now).
- **H5 No empty labels.** One assertion over golden blocks: fails on `\(\s*,`, `:\s*[,.)]`, or a label line with nothing
  after the colon.
- **H6 Conflict rows.** `extensionConflicts.ts`: `reply-tracker-footer` (Simply-LoreAndTracker, folder + key + flag from the
  report) as a `degrades` check, feature `memory`; `generation-body-rewriter` (TavernOS HUD folder) as `info`, the
  `transcript-copiers` shape. Firing fixtures. Do not strip footer text from the read window without a measured fixture.
- **H7 Nested vector thresholds.** Every row is in the collection, so raw results always hold the row itself: remove self
  first, then decide. Query same-topic (0.55) first; no other row -> skip the dup queries; then 0.82, skip 0.88 when
  empty. Only when the configured thresholds are ordered (assert; else query all). Same `MatchSets`. Also
  `createNearDups.ts` two bands.

## Invariants touched

- Owner rule 2 (blind rating): H2 changes the director's retry prompt on the authoring route and H1 changes which
  authoring answers are accepted. Neither changes play prose directly, but both change future graph content: gate them on
  replay of recorded director/wizard calls (H1: every accepted document equals the strict parse of the hand-fixed text;
  H2: refusal-after-retry rate on >= 25 recorded retries not worse than control, CL). If the owner counts director output
  as player-facing, add a blind rating before adoption (owner question).
- Held secrets: H4 is a privacy-adjacent proof.
- Prefix (13): H5 reduces churn; no item adds per-turn text to the play prompt.
- One check registry (H6): consequence + player copy + firing fixture.
- Floors untouched (H7 is an order change, thresholds unchanged).
- Thinking and inner voice untouched.

## Floors (predeclared, informational)

- H1: 0 accepted documents that differ from a strict parse of the hand-fixed text over 40 malformed fixtures; 0 repairs
  of truncated documents.
- H2: refusal after retry not worse than control on >= 25 recorded retries (header bytes unchanged is a structural test
  of layout only, not proof that quoted feedback cannot steer the model).
- H4: 0 leaks across all features (any leak is fixed, not recorded).
- H7: identical match sets on 50 groups (self-match fixtures included); query count down (record).

## Tests and gates

- jest per item; payload goldens (H4, H5) via `so-payload-golden capture` + `diff`; `checksRegistry.test.ts` (H6);
  counting fake `VectorHost` (H7).
- `npm run gates` per landing; live gate no-model lane for H4/H6.

## GPU / rating

- None on the play route. H2 CL replays recorded calls on the authoring model (opencode `openai/gpt-6.1-sol`, subscription).

## Measurement 2026-11-28

Offline, no GPU, no lane. Tool: `node scripts/debug/so-sidepass-cost.mts <session dir> ... --out <file>` (lib
`scripts/debug/lib/sidePassCost.mts`, test `scripts/debug/sidePassCost.test.mts`). It pairs payload-tail requests with
llama-server `timings`, labels each side request by the model-call row that started with it (start and duration within
1.5 s), reads `gen_started` and time to first token per swipe from the chat export, and counts value signals from journal
summaries and extras. Counts only. Private per-session output: so-sessions `evidence/sidepass-38/sessions.json`.

Sessions (newest build first; counts only, no campaign content):
- **A = T2-2-p61e4** (2026-11-27, bundle d01eaa37, 30 player turns, 40 replies, 69 min). Artemis 31B v1.1 on a rented 3090
  text slot: plain llama-server, **1 slot, no controller, no member cache**. Authoring on opencode Sol (remote). Complete
  tails: 246 model calls, 791 judge calls, 230 side requests (215 labelled). **Judge saturated**: 3 lanes shared the
  TypeSafe account, 2-7 % of judge calls answered; every judge number in A is a fallback cost, not a judge cost.
- **B = T1-6-2/-5/-6** (2026-11-01, Vast 3090 b11888 + MTP, 4 slots, authoring fell back to local Artemis, judge healthy).
  Tails died early; numbers come from the 300-call rings over the window both rings cover (77, 24 and 43 min; 15, 5 and 18
  turns). Payload timings only for B-5.
- Not used: T1-3-6/-10 (backend down, 196 of 300 reads `transport`), older T1-T7 (pre-v3.0).

Harness caveat: `so-session turn` waits for scheduler idle before each send (settle median A 27.6 s, B 18.8-64.9 s). A real
player who types faster would meet reads, epistemic and ledger passes in flight; here no off-path pass was in flight when a
reply request started (A: 0 of 40). Contention of off-path passes with the reply is **not measured**, only bounded by the
settle time.

### Where the player's wait goes (A)

- Player send to first reply request: median **23.4 s**. `gen_started` to request: median 10.9 s. Time to first token:
  median 10.5 s. Decode: median 21.5 s. Time with nothing streaming between the send (or the previous reply) and each reply
  request: **26.0 s a turn**.
- What overlapped that dead time (overlaps, not additive): lore-select judge 12.1 s/turn, inner beat 8.5, talk director
  (LLM) 4.3, director judge 1.9, short-term compaction 0.5, typed/scene/tone/idle/adversity judge 0.3 each. Everything else 0.
- GPU seconds a turn (prompt + predicted ms from `timings`): side passes **38.4 s**, replies about 42.6 s (TTFT + decode x 1.33
  replies a turn). Side passes are ~47 % of the GPU on this setup. B-5 (4 slots, local authoring): 85 vs 80 s.
- Prefix cache: side prompts had 0-5.5 % cached tokens (inner 5.5 %, every other pass 0). On a single slot each side pass
  replaces the chat's KV state, so every reply re-prefills: 10.5 s TTFT for a ~6-8k token prompt at ~670 tok/s prompt speed is
  a full prefill (inferred; streamed reply timings are not captured). The controller's member cache (09) answers this on the
  owner's 3090; a plain rented slot does not have it.

### Per pass

Per pass: calls per player turn / wall s per turn / GPU s per turn / median prompt tokens in / median out / path / value.
A unless marked B. "Dead" = seconds a turn inside the player's dead time.

- **read** (shared extraction read: cadence, scene, cue, reconcile): 0.93 / 16.0 / 14.4 / 5464 / 403 / off-path, dead 0 /
  24 of 27 reads accepted at least one delta, 56 accepted, 13 rejected; 7 of 7 stall re-checks resolved. B: 1.1-2.0 calls,
  38-58 s wall a turn (4 slots contended). Highest value; keep.
- **inner** (inner beat: prefetch at the boundary plus `ensureFor` when drafted, wait cap `INNER_DRAFT_WAIT_MS` 3000): 3.43 /
  18.7 / 10.4 / 1605 / 38 / **on path** (dead 8.5 s/turn; inside `gen_started` to request 3.6) / journal: 129 "used", 23
  "unused" (beat built, never drafted: 22 % of 103 calls), 5 unusable. B: 3.5-3.8 calls, 29-39 s wall a turn; in B-5 an inner
  call was in flight at a reply request for 13.2 s/turn (multi-slot contention).
- **director** (talk control LLM, after the judge): 1.57 / 8.4 / 3.1 / 1254 / 10 / **on path** (dead 4.3 s/turn) / decisions:
  director 38, rules 23, silence 26 (of the director's), spotlight 7, mention 4, fallback 9, judge 4. In A the judge timed out
  first (1.5 s), so every LLM call paid judge plus LLM in series. In B the judge answered (median 265-853 ms) and the LLM
  director ran 0-5 times a ring.
- **epistemic**: 0.40 / 4.6 / 3.9 / 3100 / 231 / off-path / 86 epistemic rows at the end (31 held secrets).
- **ledger**: 0.40 / 3.5 / 2.5 / 1104 / 169 / off-path / 165 ledger rows at the end.
- **curator** (WI curator): 0.30 / 2.3 / 1.2 / 1728 / 65 / off-path / 11 ops proposed in 9 passes; 0 applied (the session
  baseline sets `acceptMode: review` and nobody reviews in a player session: 7 pending, 4 rejected). B: 0-2 applied of 5-10.
  **Value under the product default `auto` is unmeasured.**
- **loreCreate**: 0.13 / 2.5 / 0.8 / 2054 / 140 / off-path / 0 entries proposed in A, 1 in B-2, **0 created anywhere** (create
  waits for the author).
- **sceneSummary** 0.27 / 1.5 / 0.8; **shortTerm** 0.13 / 0.9 / 0.7 (4 compactions, 0 refused; overlapped dead time
  0.5 s/turn); **canon** 0.10 / 0.5 / 0.4; **supersession** 0.07 / 0.4 / 0.1; **arcSummary** 0.03 / 0.1 / 0.1. All off-path;
  outputs feed the memory tiers (no per-call value signal).
- **living director** (authoring): A remote, 0.10 calls a turn, 3 proposals, 3 applied (12 ops). B-5 on the **local
  fallback**: 85 calls, 1013 s of local GPU in the ring, 44 passes, **12 proposals, all failed (refused)**, 0 applied.
- **expansion generation + critic** (authoring): A remote, 0.10 + 0.13 calls a turn; 1 chain inserted, 2 stale. B local:
  0.6 calls a turn, 24 s wall a turn, 813 output tokens median; 1 inserted, 1-2 failed a session.
- **meanwhile** (agenda proposals, curator route): 4 passes, 9 proposals, 9 applied (auto), 3 lines refused. Small and used.
- **polish**: A no route. B remote, shadow mode: 0.4-1.2 calls a turn; shadow verdicts only, nothing reaches the reply by
  design.
- **chapter seal, scene test, briefing draft, image director, suggestions, ask**: 0 calls in these sessions (no chapter ended,
  images off, no clicks).
- **judge** (TypeSafe, remote, no GPU): A 23.2 calls a turn (lore 8.0, warden 2.4, director 1.8, typed 1.8, memoryPairs 1.3,
  scene 1.3, adversity/idle/tone 1.2 each, wardenLore 1.1, memoryVerify 0.9, rest under 0.3). B 16-27 a turn, all answered,
  median 150-850 ms (scene up to 1.3 s). On the reply path only `loreSelect` and `director`. Lore select: 76 forced picks, of
  which **38 (50 %) never reached the reply** (`lore-force-lost`). Each selection asks every chunk at once with a 1500 ms
  timeout, then retries busy/timeout chunks once after up to 1000 ms cooling (`runtime/loreSelect.ts`), and a selection runs
  at `MESSAGE_SENT` and again per drafted member, so a saturated judge costs ~3-4 s a selection on the path. Decision-model
  quality and routing: plan 67 (branch `v3.0-67-judge-audit`); not repeated here.

## Rows

Ranked by expected seconds off the player's wait per turn, then GPU share, then risk. Every row keeps its feature on (owner
rule); rows change cadence, gating, path or route only. Floors are predeclared and informational (a miss is recorded, never
retuned). Savings are estimates from A and B above; each row re-measures with `so-sidepass-cost.mts` on a session of the same
charter, before and after.

1. **R1 Lore-select wait budget on the reply path.** One selection per player turn per scope (key: chat, last player message,
   checkpoint, scope hash); later members of the same round reuse it unless their member filter changes the candidate set. No
   retry on the path when the judge saw `busy`/`timeout` in the last 60 s: lexical fallback now, retry off-path for the next
   turn. Total path budget 1500 ms a turn.
   Saving: A up to ~11 s/turn (12.1 s dead overlap); healthy judge (B-5) ~1.5-2 s/turn. Judge calls about -5 a turn.
   Floor: on replayed recorded selections with a healthy judge, picked set identical on >= 0.9 of turns; forced-lost share not
   above control (A 0.50); payload goldens unchanged when the judge answers; 0 turns over the 1500 ms budget.
2. **R2 Talk director: skip the LLM when the rules or the judge decided; never in series.** The LLM director runs only when the
   judge abstained or fell back and more than one candidate remains after mention/addressed narrowing; one candidate is the
   rules pick. When both are needed, start them together; the first usable answer wins, the other is cancelled.
   Saving: A ~3-4 s/turn (4.3 s dead plus 1.9 s director judge, series to parallel); B ~0.5 s. GPU up to 3.1 s/turn.
   Floor: j5-group-direction green x2; on replay of recorded talk decisions the chosen speaker matches control on >= 0.9;
   silence/hand-back rate within +-10 % of control.
3. **R3 Inner beat: prefetch only who will speak, never wait twice.** Prefetch at the boundary only for the talk pick (top 2
   when undecided), not every candidate; `ensureFor` keeps the 3 s cap and skips waiting on an in-flight prefetch older than
   3 s. Inner stays on.
   Saving: A ~3 s/turn dead; GPU -22 % of inner (23 unused of 103) = ~2.3 GPU s/turn; B similar share.
   Floor: beat present on >= 0.9 of drafted generations where control had one; unused share <= 0.10 (A 0.22). Owner rule
   (thinking and inner voice on): raise before adopting; no blind rating while beat presence holds.
4. **R4 Side passes off the chat slot (plain llama-server only).** When the profile is plain llama.cpp (no controller), send
   side passes with a fixed `id_slot` on `--parallel 2` so the chat slot keeps its KV state; with the controller nothing
   changes (member cache restores, 09). Gated by a `/props` `total_slots` probe.
   Saving: TTFT A 10.5 s to est. 3-4 s a reply (09 warm switch 3.8 s), ~8 s/turn; costs ~0.5 GiB VRAM and +0.2 s TTFT (06
   parallel-2 measurement).
   Floor: payload goldens byte-identical; context-over-server unchanged (per-slot n_ctx reported); TTFT median down >= 30 % on a
   10-turn model-lane row; 0 chat-slot erases (`/slots`).
5. **R5 Zero-value passes in a player chat: cadence, not off.** (a) Curator and lore-create in `review` mode with Author view off
   and nothing reviewed in this chat: run at checkpoint change only (not on scene breaks), lore-create only when the curator
   names an uncovered entity. (b) Living director on a local fallback route: stop after 2 refused drafts per frontier (B-5: 12
   of 12 refused in 85 calls). (c) Polish in shadow mode: 1 call a turn at most.
   Saving: no path time; GPU A ~1.5 s/turn, B-5 up to ~40 GPU s/turn when the living fallback loops.
   Floor: curator/lore ops proposed per checkpoint not lower than control under `auto` on a replay of recorded passes; living
   applied proposals not lower than control on the remote route (A 3 of 3); refused-draft calls on the local route <= 2 per
   frontier.
6. **R6 Judge boundary uses: one request, not five.** adversityTrend, idleCheck, toneCheck, scene and warden fire together on
   each boundary (A: same millisecond). Send their questions as one judge request, or skip a use whose input window hash did
   not change since its last answer.
   Saving: no path time; judge calls about -4 a boundary (A 23 to ~18 a turn); fewer `busy` fallbacks for the two path uses on a
   shared account. Coordinate with 67 (§0: budget already contended; ride existing requests).
   Floor: answers per use identical on replayed recorded inputs; fallback share not higher.
7. **R7 Epistemic and ledger skip after an empty read.** When the read accepted 0 deltas and produced no knowledge/ledger
   candidate lines (A: 3 of 27 reads empty), skip both for that window.
   Saving: small (A ~0.1 calls/turn, ~1 s wall a turn); off-path.
   Floor: epistemic/ledger rows at session end not lower than control on replay; held-secret review tests green.
8. **R8 Measurement owed (no product build).** (a) A model-lane row where the player does not wait for idle (sends 5 s after
   each reply): side passes in flight at reply requests and TTFT, both setups. (b) Capture streamed reply `timings` (`cache_n`)
   in `st-payload` so R4 is measured, not inferred. (c) Stop `/props` floods evicting the payload ring (B-2: 3699 `/props`
   requests; every generate after minute 8 was lost): skip `/props` in the recorder.

H1-H7 are unchanged and independent of R1-R8: H items change accepted output, R rows change cost.

Expected total (A: single slot, saturated judge): R1 to R4 together take dead time from 26 s to est. 8-11 s a turn and TTFT
from 10.5 s to 3-4 s. With a healthy judge and the controller (the owner's 3090) the gain is R2 plus R3 (~4-5 s a turn) and
R5's GPU share.

## Unresolved questions

- H6 `generation-body-rewriter`: detect TavernOS by folder only, or also probe `window.fetch !== nativeFetch`? Default
  folder + settings key (a probe would flag our own debug wrappers).
- R1-R3 change what reaches a reply when a wait is cut (a missing beat, a lexical lore pick, a rules speaker). Count that as
  play-prose change needing a blind rating, or accept the beat/pick/speaker agreement floors? Default floors only.
- R4 needs `--parallel 2` on rented plain slots (Vast runbook): acceptable VRAM (~0.5 GiB) on a 32K Artemis slot?
- Session baseline runs the curator in `review`: switch the T-charters to the product default `auto` so curator value is
  measurable?

## Gate record

### Measurement 2026-11-28 (branch `v3.0-38-sidepass`)

- Docs plus an offline script: `scripts/debug/so-sidepass-cost.mts`, `scripts/debug/lib/sidePassCost.mts`,
  `scripts/debug/sidePassCost.test.mts` (6 tests). No product code changed.
- Run: `node scripts/debug/so-sidepass-cost.mts test/sessions/T2/T2-2-p61e4 test/sessions/T1/T1-6-2 test/sessions/T1/T1-6-5
  test/sessions/T1/T1-6-6 --out test/sessions/evidence/sidepass-38/sessions.json` (private, so-sessions).
- Gates on 85414e0b6: `npm run gates:quick` green 341.0 s. `node C:/dev/backups/story-orchestrator/heavy.mjs so-38-sidepass --
  npm run gates -- --jobs=1`: test:replay and test-storybook:ci green, then RED at `test`: `src/judge/judge.test.ts` "falls back
  on timeout..." exceeded jest's 5000 ms under box load (file untouched by this branch). Rerun with `--resume` (flake, no code
  change): test 267.6 s, build, test:debug (includes `sidePassCost.test.mts`), typecheck, typecheck:test, lint,
  debug:typecheck, test:plugin, test:release all green; replay and Storybook reused green on the same tree. Not a clean
  non-resume run: owed before any merge.
