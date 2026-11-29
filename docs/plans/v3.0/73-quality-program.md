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

## W-C per-turn trace
Built by Claude 2026-11-29, branch `v3.0-73-c` (code `ad5db15fa`..`d5e70ddf4`), not merged.

Design
- `turnId` = `<chatId>:<player message id>:<swipe>.<fnv1a(text)>` (`runtime/turnTrace.ts` `turnIdOf`/`turnRevision`/`parseTurnId`;
  parse splits from the right, so a chat id holding `:` survives). Minted on the player's `MESSAGE_SENT` (`runtime/wiring/trace.ts`,
  subscribed first in `startRuntime` so lore select and other `MESSAGE_SENT` work stamps the new turn). Work stamps the open chat's
  current turn when it STARTS; work before any player line in this page session gets `turnId: null`, `cause` "no player line ...";
  copilot/Ask passes `cause: "author"`, briefing `cause: "briefing"`.
- Span: `{turnId, cause?, spanId, parent?, chatId, kind (reply|judge|model-call|boundary-work|read|effect|image), name, route, startedAt,
  endedAt, ms, queueMs?, firstTokenMs?, tokens {input, output}, outcome}`. `runtime/traceLog.ts` singleton: one `TraceRing` per chat
  (cap 2000 spans, 200 turns, 12 chats), in memory only, not persisted.
- Sources: judge (`runtime/judge.ts` askOnce: span from ask to answer, `queueMs` = wall - plugin latency, i.e. gate + availability
  wait); model calls (`modelCallCore.ts`, a fallback attempt's parent = the failed first attempt); boundary work (`runBoundaryWork`:
  span `boundary N`, one child per item that ran); scheduled run jobs (`runtime/tracedWork.ts` `TracedScheduler`, a subclass
  of `ExtractionScheduler` wrapping `job.run`: kind `boundary-work`, name `job:<reason>`, `queueMs` = scheduled to started,
  parent = the boundary item that scheduled it, one span per retry attempt); the extraction read itself is its `model-call`
  span (`read:read`), its scheduler queue time is not traced (scheduler.ts sits at the 600-line budget); replies
  (`GENERATION_STARTED` non-dry, non quiet/impersonate -> `MESSAGE_RECEIVED`/`STOPPED`/`ENDED`, name = drafted member,
  `firstTokenMs` from the first `STREAM_TOKEN_RECEIVED`, streaming only); host effects (`traceMethods` on the applier built in
  `effectsApplierHost.ts`: applyCheckpoint, applyEarnedEffects, fireActiveReplies, fireNpcReplies, restoreFor,
  releaseWorldInfo, outcome ok/refused/error); pictures (`image/runtime.ts` `direct`). Kind `read` is reserved
  (no source yet). Traced wrappers return the wrapped promise itself (`tracedWork.ts` `timed`): an extra `await` layer added
  microtask ticks and broke three tick-counting review tests (run `20261129T162155-9gg7fa`).
- Records: `JudgeCallRecord` and `ModelCallRecord` gain `turnId`, `cause`, `spanId` (judge also `queueMs`); journal `judge` and
  `model-call` events carry `turnId`/`spanId` top level. Judge client (`src/judge/client.ts`) untouched (W-A owns it); only the
  record type gained the fields.
- Tokens: `utils/tokenUsage.ts` `readTokenUsage` (used by `stHost/modelReply.ts` `readUsage`): OpenAI `usage`, then llama-server
  `/completion` `tokens_evaluated`/`tokens_predicted`, then `timings.prompt_n + cache_n`/`predicted_n`, then Ollama
  `prompt_eval_count`/`eval_count`. Verified in ST: `src/endpoints/backends/text-completions.js` posts llama.cpp to `/completion`
  and `response.send(data)` passes the server JSON through unchanged; `public/scripts/custom-request.js` `sendRequest` with
  `extractData: false` returns that JSON, which `requestModelReply` reads. Same precedence as the harness's
  `scripts/debug/lib/promptBatch.mts` `backendTokens`. Replies have no token count (ST's own `Generate` path).
- Surfaces: Author console, Pipeline section, "Turns" (`components/drawer/TurnWaterfall.tsx`, lazy, kit `Section`/`Badge`,
  stories `TurnWaterfall.stories.tsx`): last 5 turns from `snapshot.consoleAuthor.trace` (read by the lazy `authorConsole` slice, so only in Author view;
  cached by ring version), per turn wall time, first reply, judge/model calls, tokens (+ unmetered calls), critical-path share, one bar per
  span (40 shown), critical spans marked `data-critical`. Debug: `await storyOrchestratorTrace.export(turnId?)` (lazy
  `runtime/turnTraceView.ts`) -> `{version, chatId, turns: [{turnId, startedAt, messageId, spans, summary}], untraced}`.

Measure (from the export)
- Time to first reply: `turns[i].summary.firstReplyMs` = first `reply` span's `startedAt + firstTokenMs` (its `endedAt` when the
  reply did not stream) minus the turn's `startedAt` (player `MESSAGE_SENT`).
- Critical path: walk back from the reply span that ends last (`criticalPath`): repeatedly take the span that ended latest at or
  before the current span's start (25 ms slack), skipping container spans (`boundary N`). Share per kind =
  `summary.share[kind]` = sum of `ms` of critical spans of that kind / `summary.wallMs` (player send to last reply end);
  `share.untraced` = 1 - `criticalMs / wallMs` (time on the path nothing traced, e.g. ST prompt build, host waits).
  Offline: `jq '.turns[] | {wall: .summary.wallMs, ttfr: .summary.firstReplyMs, share: .summary.share}'`.
- Per-turn cost: `summary.judgeCalls`, `summary.modelCalls`, `summary.tokens` (`unknown` = calls with no count).

Gates
- Local (owner rule, no jest here): `npm run typecheck`, `npm run typecheck:test` clean; eslint on changed prod files clean.
- Unit tests: `runtime/turnTrace.test.ts` (turnId, revision, null+cause, ring cap, projection, nesting, critical path, totals,
  export), `utils/tokenUsage.test.ts` (OpenAI, llama-server, timings, Ollama, unknown), `runtime/judgeTrace.review.test.ts`
  (judge record turnId/spanId/queueMs).
- Vast `npm run gates -- --skip=test:debug,test:plugin` (`--remote-only`, no `--resume`) on `d5e70ddf4`: run
  `20261129T163451-at3d60` all green in 420.2 s. Earlier reds on this branch: `20261129T155742-1bbgrk` (S3 file budget:
  scheduler/effectsApplier/snapshotBuilder were at exactly 600 effective lines, so their tracing moved outside them; the judge
  test read the wrong chat's ring), `20261129T160933-rwsrma` (traced methods not assignable for test stubs; tracedWork pulled
  `@extraction/index` into the applier host), `20261129T162155-9gg7fa` (extra microtask ticks, above).
  `test:debug` and `test:plugin` were not run (owner rule, no tests on the PC; Linux box skips them).
- Main bundle (`dist/index.js`, production webpack on the box): merge-base `25d5ea3e4` 1,250,236 B -> `d5e70ddf4` 1,258,028 B
  (+7,792 B; budget 1,300,000 unchanged). Waterfall, critical path and export ride lazy chunks; main holds the ring, the
  turnId helper, the event wiring, the traced wrappers and the token parser.

Owed
- Real-model live check (owner rule): not run. Only lane 72 had a model and belonged to another run; staging this unmerged build
  would change the code under every lane and the owner's ST. Owed: one turn on a model lane, then `storyOrchestratorTrace.export()`
  shows a reply span with `firstTokenMs`, ~18 judge spans and side model spans with non-null llama.cpp tokens under one turnId.
- Not traced: lore select's own budget wait, warden note, talk director decision as its own span (its judge/model calls are traced),
  TTS/sprites. Reply tokens. Persisting the ring (in memory only; a reload starts empty).
- Guide copy: author-only diagnostic, no setting; no guide topic added.
