# v3.0 38 — Side-pass hygiene bundle

**H4 BUILT 2026-12-05** on `v3.0-x-offunseen` (unmerged; §H4 off means unseen, built 2026-12-05): 5 leaks fixed; payload goldens owed.

**Status: PLANNED 2026-10-30** (harvest 2026-10-30, index `30-harvest-index.md`). Nothing built. Size: S each, M total.
**Measured 2026-11-28** (cost and value of every side pass, offline): rows R1-R8 below, ranked.
**R1-R5 built 2026-11-28** on `v3.0-38-build` (unmerged; §Build R1-R5): offline replays done; GPU rows 2026-11-29: R1 forced-lost PASS, R2 j5 x2 PASS, R4 TTFT MISS (-2.5 % vs -30 %); R3/R5 floors and goldens owed. H1-H7 and R6-R8 not built.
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

## Build R1-R5 2026-11-28 (branch `v3.0-38-build`)

Owner approval: 68 (2026-11-28), R3 included because the inner voice stays on. Floors are the ones in §Rows, unchanged,
written there before any measurement below. Every row is its own install-wide switch under `sidePass.*`, on by default
(owner rule), author-only rows on Settings → Models → Side passes (`#so-side-pass-*`), feature `side-pass-hygiene`.

- **R1 lore-select wait budget** (`sidePass.loreBudget`, `LORE_PATH_BUDGET_MS` 1500, `LORE_BUSY_MEMORY_MS` 60 000):
  `LoreSelector.askWithin` keeps one deadline per player turn (chat, player row, checkpoint, scope hash); each selection
  waits only until that deadline, so a later member of the round (or a swipe) does not wait again. A chunk answering after
  the deadline lands in the round's score cache (`landLate`, run-checked), which `holdRound` already shares with later
  members. Within a minute of a `busy`/`timeout` answer a refused chunk is re-asked off the path after its cool-down, never
  waited for; otherwise the on-path retry stays, bounded by the deadline. Switch off = the old `askAll`.
- **R2 talk director** (`sidePass.directorSkip`, `runtime/talkDecide.ts`): one candidate with silence not allowed is the
  rules pick (no judge, no director; a chain step only when the director would have run); a player line naming one member
  stays the mention pick without the director; when judge and director are both needed they start together, the first
  usable answer wins and the director's request is aborted when the judge wins. Switch off = judge, then director, in series.
- **R3 inner beat** (`sidePass.innerWait`): `ensureFor` does not wait on an in-flight prefetch older than 3 s
  (`INNER_STALE_PREFETCH_MS`) and never starts a second draft-time call after waiting on a young one. **Deviation: the
  "prefetch only the talk pick" half was built, replayed offline and not adopted** (decision Claude 2026-11-28, below):
  the boundary prefetch keeps `likelyNextSpeakers` and the existing fan-out (`lead` = 1 member, `top2` = 2).
- **R4 side slot** (`sidePass.sideSlot`): when the reply connection is llama.cpp Text Completion on a plain llama-server
  (`/props` `total_slots` >= 2 and no `so_broker`, which the controller gateway now adds to its `/props`), side requests on
  a llama.cpp profile with the same URL carry `id_slot` = last slot (`stHost/sideSlot.ts` port, set by lazy
  `runtime/sideSlotHost.ts`), and non-dry Generate payloads in the story chat carry `id_slot: 0` (`runtime/chatSlot.ts`),
  so the chat slot keeps its KV state. The controller is untouched: its gateway already pins chat/side slots
  (`slots.chat|side`) and the RAM member cache owns slot state, so the extension sends nothing there. Probe = the cached
  (60 s) `servedContext` `/props` read, no new request.
  VRAM: the runbook's plain server already runs `--parallel 4 --kv-unified` (49152 shared), so R4 costs nothing there
  (side requests go to slot 3, the chat to slot 0). A one-slot rented server needs `--parallel 2 --kv-unified` at the same
  `--ctx-size` (one KV pool, per-slot `n_ctx` unchanged, so `context-over-server` reads the same); the cost is the second
  slot's compute buffer, ~0.5 GiB and +0.2 s TTFT per the 06 parallel-2 measurement. Without `--kv-unified` the per-slot
  context halves and `--ctx-size` must double (KV doubles). `--no-slots` hides `/slots`: the R4 measurement run needs it off
  to count chat-slot erases.
- **R5 cadence** (`sidePass.cadence`): (a) curator in `review` with Author view off and no author decision in this chat
  (`curatorQuiet`: no decline, no accepted/applied non-warden op) is not scheduled on scene breaks (checkpoint changes keep
  it); lore creation in that state asks only when a name two facts share is covered by no entry or cast member
  (`loreUncovered.ts`, skip `covered`, no call). (b) living director on a local fallback authoring route (resolved
  `source: "fallback"` profile) pauses after 2 failed drafts per frontier (`pausedAfterRefusals`, journaled once; `due`,
  branch and prefetch). (c) shadow polish asks at most once a player turn (`rate-limited` record otherwise).

Thinking and the inner voice are untouched (owner rule). Code budgets: `livingCoordinator.ts` was at the 560 coordinator
budget, so the journal text and the pause rule moved out (`livingProposals.proposalJournal`, `sidePassCadence`); the
stagecraft lore deps left `wireCoordinators` (`stagecraftLore`). Main bundle 1,297,548 B (budget 1,300,000; R4's plan and
the lore-name scan live in lazy chunks).

### Offline measurements 2026-11-28 (counts only, sessions A = T2-2-p61e4, B = T1-6-2/-5/-6, plus T1-6-1)

- **R1** replay of recorded lore judge latencies (per player turn, selections clustered, path wait = sum of each
  selection's slowest chunk): healthy judge (B) **46 of 48 turns finish inside 1.5 s** -> picks identical on 0.96 of
  turns (floor >= 0.9: **PASS**, estimate from latencies, not a full selection replay); turn wait median 0.53-0.73 s, p90
  1.0-1.5 s, unchanged by the budget. Saturated judge (A): 0 of 104 lore calls answered, path wait median 7.9 s, p90
  11.7 s, mean 8.8 s a turn -> capped at 1.5 s (**~7.3 s a turn off the path**; plan estimate up to ~11). T1-6-1 (4
  contended slots) 4 of 10 turns inside. 0 turns over budget holds by construction (unit tests); forced-lost share and the
  payload goldens with a judge that answers are **owed on the GPU row**.
- **R2** replay of recorded talk decisions and judge-director calls: A 85 decisions (director 38, rules 23, fallback 9,
  spotlight 7, judge 4, mention 4), 57 judge-director calls of which 52 timed out (90 s of judge wait in 30 turns), 47
  director LLM calls; B 34 decisions, 32 by the judge, 2 by the director, 3 LLM calls. **No one-candidate pool in any of the five sessions**,
  so the skip saves no LLM call there; the parallel start saves the judge wait in front of each LLM call (A ~47 x 1.5 s =
  **~2.3 s a turn**; plan estimate 3-4 s). Chosen speaker vs control: the director answered in 5-11 s against the judge's
  1.5 s timeout in every recorded case, so the first usable answer is the series answer: **1.0 on replay** (floor >= 0.9),
  silence/hand-back unchanged. j5-group-direction x2 **owed on the GPU**.
- **R3** replay of the prefetch pick against the next voice actually drafted, 243 prefetch boundaries in 5 sessions:
  current pick (`likelyNextSpeakers`, top 1) hit 81 (0.33); talk-informed pick (named-and-unanswered first, no repeat
  inside the round) 69 (0.28); named-then-current 57; the last speaker 80; current + last speaker (2 calls) 148 (0.61).
  The talk-informed pick is worse, so it was not adopted; R3 ships only the waits. Expected effect on the R3 floors: beat
  presence may drop slightly (no wait on a prefetch running > 3 s, no second draft-time call); the unused share is not
  moved by this build (A 0.22 vs floor 0.10: **expected MISS**, recorded, not retuned). Both **owed on the GPU row**.
- **R4** no offline number: TTFT median down >= 30 % on a 10-turn row, 0 chat-slot erases and byte-identical payload
  goldens are **owed** (GPU, plain llama-server with `/slots` on).
- **R5** unit-proven: <= 2 refused drafts per frontier on a local route (control: none on a remote route), one polish call
  a turn, no lore-creation call without an uncovered name. Proposals-per-checkpoint under `auto` and living applied
  proposals on the remote route are unchanged by construction (the rules only act in `review`+quiet and on `fallback`
  routes); the replay floors are **owed** with the GPU rows.

### Owed GPU rows (Vast, after the final-batch run; ask the owner before starting box servers)

- j5-group-direction x2 (R2), the TTFT 10-turn model-lane row on the plain server with `/slots` on (R4, also R1 path wait),
  replayed decisions on a fresh session of the T2 charter with `so-sidepass-cost.mts` before/after (R1-R5).

### GPU rows resume note 2026-11-29 ~00:20Z (interrupted by the owner's PC restart)

- Branch rebased on master 1ec77c14a (clean; guide pages regenerated, bfef05b67); bundle df91f07b frozen on the lanes.
- Box 62882574 (up since 23:51Z for this work): tmux `p38a` = GPU 0, 1 slot, port 18280, `--no-slots`, log /tmp/p38a.log;
  `p38b` = GPU 1, `--parallel 2 --kv-unified`, slots endpoint on (owner OK), port 18281, log /tmp/p38b.log. **Left running.**
  VRAM measured at load: 1 slot 21,393 MiB, 2 slots 22,014 MiB: **R4 costs +621 MiB**.
- Lanes (SO_LANES_ROOT=D:/so-vast-lanes): 93 = control (sidePass all off) on pod 5 (18085 -> 18280), 94 = arm (all on) on pod 6
  (18086 -> 18281); offline seeds with the firewall (server plugins on, so the judge plugin answers; 8188 and 18888 blocked, seen in
  server.log), judge enabled, `--judge-lanes 2`, images/sprites off. Drivers `D:/so-vast-lanes/p38/laneA.sh|laneB.sh`, log rows.log.
- Interrupted mid-row `v30-38-ttft` (new scenario, 10 turns; partial, not a verdict): control firstTokenMs 4901, 4342, 4583, 7719,
  6330 (5 turns); arm 4565, 4840, 4532, 5398 (4 turns). Not counted; rerun whole.
- Stopped cleanly: drivers killed (taskkill /T), lanes 93/94 stopped, pods 5/6 released (exit 0). Not yet run: forced-pick x2 arms
  (R1 forced-lost), j5-group-direction x2 (R2), R3 presence/unused from the ttft journals, payload goldens (owner rule 2026-11-29: no
  lane batches on the PC unless unavoidable; goldens dropped for now, owed), so-evidence archive.
- Resume: `export SO_LANES_ROOT=D:/so-vast-lanes MSYS_NO_PATHCONV=1 SO_DETACHED_RUN=1`; `node scripts/debug/so-pod.mts up 5` and
  `up 6` (background); `node scripts/debug/st-lanes.mts start 93 94 --judge-lanes 2`; check PONG + judge status; then
  `nohup bash D:/so-vast-lanes/p38/laneA.sh` and `laneB.sh` (they re-freeze the bundle per row). After: pull/release pods 5/6,
  `so-evidence.mts archive --label p38-gpu`, keep the instance running.

### GPU rows result 2026-11-29 (Vast 62882574, resumed 02:44Z after the PC restart)

- Setup as the resume note: lanes 93 (control, sidePass all off) / 94 (arm, all on), frozen bundle df91f07b, pods 5/6 on
  box servers p38a (1 slot, `--no-slots`) / p38b (`--parallel 2 --kv-unified`, slots on). Light PC lane drivers (no gates,
  no batches beyond these rows); 8000/lane 0/9222/local GPU/controller/ComfyUI untouched.
- Evidence: `so-evidence.mts archive --label p38-gpu --lanes 93,94 --pods 5,6` -> `test/sessions/evidence/phase-c/p38-gpu`
  (186 files, problems []); pods 5/6 pulled + released exit 0; lanes 93/94 stopped. (Unscoped archive refused on pod 9,
  not this work.) Box hours for this work ~3.3 h (23:51Z-03:05Z incl. the restart gap); instance and tmux p38a/p38b left running.
- **R4 TTFT, `v30-38-ttft` 10 turns, rerun whole** (both GREEN 1/1, batch 2026-11-29T02-44-19-913Z):
  - control 93 firstTokenMs 6154 6563 5054 4895 5295 6953 7189 7815 7503 8702, median **6758**;
  - arm 94 4387 5153 5074 5422 6423 7251 6756 7408 7514 7589, median **6590**: **-2.5 % vs floor -30 %: MISS** (recorded,
    not retuned).
  - Server side (pods requests.jsonl, row window, prompts > 2000 tokens, 24 each): prefix reuse 0.039 (1 slot) vs 0.147
    (2 slots); prompt ms 87.8 s vs 79.2 s. Slot split on the arm: slot 0 (chat) 19 requests, slot 1 (side) 34; control all
    54 on slot 0. Erase/clear lines in either server log: 0. VRAM +621 MiB.
  - Reading: pinning works and reuse rises, but TTFT is dominated by the full-prompt eval of each turn (Gemma SWA restores
    only from a checkpoint before the first differing token), so the -30 % floor is not reachable by R4 alone.
- **R1 forced-pick** (`live-v24-05-forced-pick`): both arms GREEN, forced ["one entry"], lost [] -> forced-lost share **0/1 on
  both arms (PASS)**. Payload goldens with a live judge: **owed** (owner rule 2026-11-29, no lane batches on the PC).
- **R2 j5-group-direction x2** on the arm: GREEN x2 (7/7 automated each, 134 s / 160 s), **PASS**.
- **R3 presence/unused**: **owed**; the ttft scenario records no inner-beat outcomes (needs a journal tail on the row).
  Two-prefetch question stays open.
- **R5 replay floors**: **owed** (not measured on these rows).
- Run headers: start captures exited 3 on both lanes (not diagnosed), end captures exit 0; no header diff claimed.

## Unresolved questions

- H6 `generation-body-rewriter`: detect TavernOS by folder only, or also probe `window.fetch !== nativeFetch`? Default
  folder + settings key (a probe would flag our own debug wrappers).
- R1-R3 change what reaches a reply when a wait is cut (a missing beat, a lexical lore pick, a rules speaker). Count that as
  play-prose change needing a blind rating, or accept the beat/pick/speaker agreement floors? Default floors only.
- R4 needs `--parallel 2` on rented plain slots (Vast runbook): acceptable VRAM (~0.5 GiB) on a 32K Artemis slot?
- Session baseline runs the curator in `review`: switch the T-charters to the product default `auto` so curator value is
  measurable?
- R3: the talk-informed prefetch pick replayed worse (69 vs 81 of 243) and was dropped; the unused-share floor (<= 0.10)
  then has no lever in this build. Try the 2-call `top2` arm (current pick + last speaker, 148 of 243 hits) as an owner
  decision on GPU cost, or accept the miss?
- R4 on the Vast plain server: the runbook's `--parallel 4 --kv-unified` already gives the slots; the measurement row needs
  `--no-slots` dropped for one run to count chat-slot erases. OK to restart the box server for that (after the final batch)?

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

### Build R1-R5 2026-11-28 (branch `v3.0-38-build`, code a6c4c9cc7 + bb9895359)

- `npm run gates:quick`: green 238.2 s (typecheck, typecheck:test, lint changed, jest related, defect replay cached).
- Full gates on Vast CPU, no `--resume`: `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree
  C:/dev/so-38-build` on bb9895359 (snapshot e0f963dd9, run 20261128T234156-eadbqw): build, test:replay, typecheck,
  typecheck:test, lint, test:release, debug:typecheck, test (156.2 s), test-storybook:ci (303.5 s) ok on the box; build,
  test:debug, test:plugin ok here. GREEN. The first run (a6c4c9cc7) was RED on two census guards (ownership site rows,
  a silent catch), the plan 24 matrix row, and test:debug's so-run-header unlaned test timing out while a local lane was
  up; all fixed or cleared in bb9895359, rerun from scratch.
- Main bundle 1,297,548 B at the live check (budget 1,300,000).
- Live (no-model lane 61, offline seed, images/sprites off, frozen bundle 76aea616 from this worktree; never the owner's
  ST, GPU or controller): `sidePass` defaults all on; Settings -> Models -> Side passes shows the five switches in Author
  view; each toggles off (stored as `{"<key>":false}`) and back (delta empty). The first check caught
  `setGlobalSettings` dropping the new section (fixed in settingsStore). Scenarios `--sandbox` on the same bundle:
  v28-35-living-rollback (17 steps), v28-40-living-divergence-prefetch (43), v30-51-director-choice (23),
  v28-25-curator-constant-review (24): all ok, cleanup clean. Real-model live gate NOT run (GPU rows owed, see §Build);
  **the real-LLM gate is not green**.
- Offline replays: scratch scripts over the private session evidence (counts above), not committed.
- Not merged, pushed, staged or installed.

## H4 off means unseen, built 2026-12-05 (branch `v3.0-x-offunseen`, Claude)

Owner 2026-12-05: continue with GPU-free rows while the Vast box is down. Built as a deterministic jest review test, not as payload
goldens (decision Claude 2026-12-05: goldens need an ST lane and capture ST's dry run; the same question is answered per consumer
without a page, and the goldens stay owed below).

- `src/runtime/offMeansUnseenChat.review.test.ts`: a guard over `STORY_FEATURE_IDS` (`engine/featurePolicy.ts`): every feature id is
  either covered by an off-means-unseen case or listed out of scope with a reason (no stored memory slice, not a prompt/player
  surface, witness has no consumer), never both; a new feature fails the guard until classified. Each covered feature first resolves
  off for the chat (`resolveFeatures` chat override, source `chat`) while the install keeps it on.
- Covered (9), each case seeded with a marker word, positive control on, then the same stored slice with the chat override off:
  memory (resting prompt, staged blocks, ledger block, the read's facts list, the player's Memory tab, every drafted member, the WI
  mirror), chapters (story-so-far text in macro mode, `story_previously`, the Previously recap switch), inner (a fresh stored beat),
  promises (promisee block, the read's open list, hooks, player list), deferrals (the player's thread list), rumors (member block,
  disclosures, author rows, no new spread), agendas (a plan with ways pauses, inter-character promises dropped; aim and landed steps
  stay by the feature's own copy, "Off pauses plans"), patterns (player projection and recap lines), memory lore (memory blocks
  injected unscanned).
- Leaks found and fixed (defects, fix-now):
  1. memory off still listed stored rows in the player's Memory tab (`snapshotBuilder` `memoryShown`; now `shownMemory`, empty when
     memory is off);
  2. memory off still handed stored facts to the read prompt and the warden (`MemoryCoordinator.getFacts`);
  3. chapters off still answered `{{story_so_far}}` / `{{story_previously}}` (a story with `memory.story_so_far: "macro"`) and kept the
     Previously recap on (`chapterKit` `shows`; `featureSettings` now switches `recap` off with the feature);
  4. deferrals off still marked a thread "(put off)" in the player's thread list.
  5. chapters off still showed the player the sealed chapter list (owner decision below).
- Main bundle: about +230 B over master d52438731 (1,299,771 B); full gates wait for the bundle-trim branch (coordinator 2026-12-05).
- Owed: payload-golden feature-off cases via `so-payload-golden` on a no-model lane (plan's original form); the patterns narrator hint
  is gated in `managerWiring.wirePatterns` and not reached by the test.

- Decision (owner 2026-12-05): with chapters off for a chat, the player's already-sealed chapter list hides too (off means unseen);
  `snapshotBuilder.chapterParts` passes no records while `memory.chapters.seal` is off, the records stay stored. Test: the
  "already-sealed chapter list" case in `offMeansUnseenChat.review.test.ts`.
- Gate record 2026-12-05: `npm run gates:quick` on bb60f1112: typecheck, typecheck:test, lint, jest related green; defect replay red on a baseline timing flake (plan 38 R1 lore-budget test, untouched here) while two other gates runs loaded the PC. Full `npm run gates` held until master carries the bundle trim (coordinator 2026-12-05). No ST, page or GPU.
- Full gates 2026-12-05 (Claude): `npm run gates` (no --resume) all green in 473.8 s on the merged branch; main bundle 1,225,316 B. Merged to master as a78beb83c.
