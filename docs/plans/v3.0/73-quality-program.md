# v3.0 73 — Quality program: build plan 72's findings (2026-11-29)

Decision (owner 2026-11-29): plan and build every finding of plan 72 (G1-G10). The rented Vast GPUs are for fixes and
development first; any open dev work has priority over other GPU use. Recorded by Claude.

Each workstream works in its own worktree and branch, runs full gates only on the Vast box (`scripts/remote/vast-gates.mjs`
`--remote-only -- --skip=test:debug,test:plugin`; plugin/debug test files touched are run file by file with `node --test`),
records its finding/change/gate record as its own `##` section below, and is merged by Claude after green gates.
Every feature added is on by default (owner rule) and gets its guide/settings copy.

## Shared definitions
- **turnId**: `<chatId>:<player message id>:<swipe-or-revision>` of the player line a piece of work serves; work that serves no
  player line (hydrate, author actions) carries `turnId: null` and a `cause`. Pure helper in `src/runtime/turnTrace.ts` (G1 owns it;
  other workstreams import it, or compute the same string from journal rows offline).
- **Path vs background**: a call is `path` when a visible reply or the next voice waits on it (talk director, lore select inside
  its budget, warden note for the loud request, picture cue when the picture is shown in-turn); everything else is `background`.

## Waves
- Wave 1 (now, parallel): W-A G2-A judge priority lanes; W-B G9 journal dedupe + G7 guardrail KPIs (scripts, offline);
  W-C G1 per-turn trace + token accounting; W-D G6 transition audit.
- Wave 2 (after W-C lands): W-E G3 feedback ledger + flag-to-fixture; W-F G4 retrieval metrics (needles suite, prompt
  composition telemetry); W-G G5 ablation harness on the replay backend (GPU); W-H G8 judge drift sampling.
- Infra (Claude, after the GPU-1 lane checks finish): W-I G2-B side passes on the second rented GPU; W-J G10 nightly
  real-model batch on the box.

## Status
- W-A, W-B, W-C, W-D: started 2026-11-29.

## Unresolved questions
- Owner (from 72): "on by default" vs "on unless an ablation shows a loss" once W-G exists.
- Owner (from 72): per-turn cost shown to you, or only latency and quality.

## W-A judge priority lanes (G2-A, built 2026-11-29, Claude)

Finding (72 G2): in the owner playtest the talk director's judge call took a median 9.5 s and pictureCue 10.5 s, against
0.15-0.6 s for the same provider idle. Two FIFO queues stood between a path call and the provider: the page's judge gate
(`src/judge/gate.ts`, capacity = the plugin's `maxInFlight`, 2) and the plugin's per-user limiter (`maxInFlight` 2, 2 s queue,
then 429). A director call waited behind the scene/stall/adversity/idle/tone checks fired at the same boundary. Note: the ring's
`latencyMs` starts after the page gate (`sent` in `askJudge`), so the page-gate wait was never in that number; the new `queueMs`
field measures it separately.

Change:
- `src/judge/lanes.ts`: `JudgeLane = path | background`, `JUDGE_PATH_USES`, `judgeLaneOf(use)`, `laneReserve(capacity)` (1 slot
  when capacity >= 2, none at 1, so a one-slot provider never starves background).
- Page gate: two lanes in one queue. A path waiter is served before any background waiter; a background call never takes the
  last free slot (it runs only while `running < capacity - reserve`); a path call bypasses waiting background calls.
- Plugin (`story-orchestrator-judge` 1.10.0): the same rule in `createLimiter` per user and provider; lane from header
  `X-SO-Judge-Lane` (missing or unknown = `path`, the old FIFO). Rate/token pacing, adaptive back-off, 429/Retry-After and the
  2 s queue deadline are unchanged.
- Measurement: the plugin answers `X-SO-Judge-Queue-Ms` (time from arrival to slot, pacing included), counts per lane in
  `/status` `lanes.{path,background}` (served, refused, wait p50/p95/max over the last 200), and logs a path call that waited
  >= 1 s. The page adds its own gate wait: `JudgeResult.queueMs` = page gate + plugin queue; every ring row in
  `extras.judge.calls` gets `lane` and `queueMs` (absent on cached rows).
- Switch `sidePass.judgeLanes` (Settings > Models > Side passes, on). Off = every call rides `path`, which is exactly the old
  FIFO with no reserve: the before/after arm.

Path uses (decided 2026-11-29, Claude; plan 73 definition):
- `director`: the judge's speaker pick (`JudgeRuntime.director`, raced with the LLM director in `talkDecide`); the next voice waits.
- `lore`: lore select inside its turn budget (`loreSelect.ts` first asks and the on-path retry); the off-path re-ask after a
  cool-down (`askWithin` `later`) is `background`.
- `warden`, `wardenLore`: the continuity warden's calls whose note goes into the next loud request (agency, house rules,
  attention and voice ride these calls).
- `pictureCue`: its only caller is the automatic in-turn picture decision (`ImageRuntime.onReply`).
- Everything else is `background`: scene, stall, typed, memoryVerify, memoryPairs, curatorFilter, critic, divergence,
  directorCritic, canon verify, beatSame, expressions, adversityTrend/idleCheck/toneCheck, probe.
- Candidate not moved: `expressions` (sprite expression for the reply on screen); kept background until a measurement says the
  sprite waits visibly.

Stagger or skip background at a boundary when a path call waits: not built. Path-first ordering plus the reserved slot bound a
path call's wait to one in-flight call's service time; dropping background calls would lose samples (adversity/idle/tone are
trend windows) and the plugin's 2 s deadline already sheds background overload as `busy`. Revisit if `lanes.path.waitP95Ms`
stays above ~1 s.

Cost: background throughput drops to capacity - 1 (1 of 2 slots on TypeSafe); a burst of 8 memoryPairs now runs one at a time
(`judgeGate.review.test.ts` peak 1).

Tests:
- `server-plugin/story-orchestrator-judge/plugin.test.mjs` (`node --test`, local, 50 pass 1 skipped): background never takes
  the last slot, a queued path call goes before earlier background calls, one-slot control (no reserve), lane header + queue-ms
  header + status lanes, lane stats percentiles; status shape updated.
- jest: `src/judge/gateLanes.test.ts` (page gate rules, path use list), `src/runtime/judgeLanes.test.ts` (tagging per use,
  caller override, switch-off control, ring `lane`/`queueMs`, page + plugin wait sum, no queue on a cache hit),
  `loreSelect.test.ts` (off-path re-ask is `background`), `judgeGate.review.test.ts` (peak 1 for background).

How to measure the gain live (owed, GPU/real play): play a stretch with `sidePass.judgeLanes` off, then on, same story and
provider; compare per use p50/p95 of `latencyMs + queueMs` for `director` and `pictureCue` from the journal's judge rows
(`so-journal export`, or `extras.judge.calls`), and the plugin's `/status` `lanes` (path wait p95 should drop toward 0, background
wait rise). Before this change there is no `queueMs`; the playtest's 9.5 s director median is the old baseline for latency.

Gate record:
- local: `npx tsc --noEmit` clean; `npx tsc -p tsconfig.test.json` clean; eslint on changed src files clean;
  `node --test server-plugin/story-orchestrator-judge/plugin.test.mjs` 50 pass, 0 fail; `npm run docs:settings` regenerated.
- Vast run 20261129T155249-clhh9k (1cd28283b): red, `test` only: `sceneBurst.review.test.ts` expected two scene reads in
  flight at once; scene is background, so the second now waits for the reserved slot. That test is about burst dedupe, not
  priority: its harness sets `lanes: () => false` (c5691dc6b).
- Vast run 20261129T155800-790wn6 (c5691dc6b): GREEN, no --resume (build, test:replay, typecheck, typecheck:test,
  debug:typecheck, test:release, lint, test, test-storybook:ci); test:debug and test:plugin skipped per owner rule (plugin
  test file run locally above).
