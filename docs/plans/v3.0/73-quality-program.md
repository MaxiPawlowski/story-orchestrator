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
- W-B: built on branch v3.0-73-b (scripts only), see its section.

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
## W-B journal dedupe and guardrail KPIs
Branch `v3.0-73-b` (worktree `C:\dev\so-73-b`), 2026-11-29, Claude. Scripts only, nothing under `src/`.
### G9: why the playtest journal doubled
- Cause: two `so-journal.mts follow --out .../journal.jsonl` processes appended to the same file. The first started at the
  session start (2026-11-28 23:52Z), the second at 2026-11-29 11:24:54Z (its session row is file line 2518). The second started
  with an empty in-memory seen set, so it replayed the page's whole journal ring (first duplicate: line 2519 = line 170), and from
  then on both wrote every new event. Every duplicate occurs exactly twice and none exists before the second start. Not a reload
  or a poll overlap: inside one process the key set already survived reloads.
- Snapshot 2026-11-29 (file still growing under the running tails): 8310 lines, 4999 unique, 3311 duplicates (judge 1166 of 2898,
  model-call 522 of 1071, status 543 of 1428, delta 227 of 681, audit 76 of 204).
- Fix (applies to the next tail start; the two running tails were left alone):
  - one row key for the writer and every reader, `journalRowKey` in `scripts/debug/lib/journalLoad.mts`: chat + at + kind +
    boundary + messageId + sha1(summary, detail). The journal has no monotonic index (it is re-derived on every poll), so the key
    is content. Detail stays in the key (two accepted deltas with different evidence are two rows, Astra 2026-09-20).
  - `follow --out` reads the existing file first and never writes a row already in it: a restarted tail no longer replays the ring.
  - `follow --out` holds `<out>.lock` (pid + start): a second tail on the same file is refused while the holder is alive, a dead
    holder's lock is taken over, a clean stop releases it.
  - storyId dropped from the in-process key (the row never carried it; a storyId flip on reload could re-emit).
- Shared loader `scripts/debug/lib/journalLoad.mts` (`parseJournal`, `loadJournal`, `loadJournalRows`, `journalRows`,
  `dedupeJournalText`, `journalKeys`), now used by every journal reader: `so-session.mts` digest, `so-sidepass-cost.mts`,
  `so-memory-eval.mts`, `lib/memoryReplay.mts` (reads, model calls), `lib/j6dReplay.mts`, `lib/judgeTimeouts.mts`
  (`so-judge` timeouts, `so-b1-judge-causes`). `scripts/spike/sp3` left as is (spike).
### G7: guardrail KPIs
- `node scripts/debug/so-kpi.mts <journal.jsonl|session dir> [--json] [--baseline <prev.json>] [--no-payloads]`
  (`lib/guardrailKpi.mts`, pure). Per chat, per reply route and overall: replies = committed boundaries (manual author moves
  excluded; loud-generation payload captures reported beside it), and per 100 replies: cross-voice trims (all three cuts of
  `crossVoicePass.ts`), cross-voice kept, own-name repairs, thought-leak repairs, empty/thought-only replies (the 4 summaries of
  `emptyReply.ts`), refusals, failed replies, note echoes, question trims, polish calls. Judge latency p50/p95 per use over
  answered uncached calls (fallbacks and cache hits as result counts); side model-call latency p50/p95 per role/pass over ok calls.
- The summaries are the product strings, pinned verbatim against their source files by a test (drift fails `test:debug`).
- Reply route = model + api + sampler fingerprint of the streamed requests in `payloads.jsonl[.gz]` beside the journal (majority
  per chat). Gaps: the preset name is never sent, so "preset" is a sampler fingerprint; prose repairs (gaze, dash) and polish
  rewrites are not journaled, only polish model calls are (the G1/W-C turn trace should carry reply model, preset and repairs).
- Jump flag vs `--baseline` (exit 1): a rate above baseline + max(2 per 100, 50%) with >= 20 replies on both sides; a p95 above
  baseline x1.5 and +200 ms with >= 10 answered calls on both sides.
- `so-session.mts digest` writes the report as `kpi` in findings.json, appends it to findings.md and prints the overall rates.
### First baseline: owner playtest 2026-11-29 (journal snapshot above, counts only)
- Saved beside the private evidence as `kpi-baseline-2026-11-29.json` (gitignored, not in this repo).
- Replies 97 (committed boundaries; 94 in the main chat), loud generations 282; one reply route (Artemis 31B v1.1, llama.cpp,
  one sampler fingerprint) for 96 of 97 replies (1 reply without payloads).
- Per 100 replies: cross-voice trims 0, cross-voice kept 2.06 (2), own-name repairs 7.22 (7), thought-leak repairs 0, empty or
  thought-only 4.12 (3 asked again, 1 left for the player), refusals 0, failed replies 0, note echoes 0, question trims 0,
  polish calls 0.
- Judge, calls / answered / p50 / p95 ms (other results):
  - adversityTrend 90 / 89 / 5125 / 10378 (timeout 1)
  - beatSame 15 / 15 / 372 / 3166 (cached 2)
  - canonVerify 10 / 10 / 1719 / 4374
  - director 85 / 78 / 1098 / 10221 (timeout 7, cached 2)
  - divergence 48 / 47 / 4661 / 8715 (timeout 1)
  - expressions 374 / 370 / 843 / 9589 (timeout 4)
  - idleCheck 90 / 88 / 4043 / 9626 (timeout 2)
  - lore 166 / 140 / 2758 / 6349 (timeout 26)
  - memoryPairs 79 / 79 / 182 / 442
  - memoryVerify 116 / 116 / 300 / 3812
  - pictureCue 51 / 50 / 2677 / 9740 (timeout 1, cached 1)
  - scene 91 / 54 / 5083 / 9181 (timeout 37)
  - stall 20 / 20 / 4985 / 11603
  - toneCheck 90 / 88 / 3281 / 8446 (timeout 2)
  - typed 143 / 142 / 1183 / 6099 (invalid 1, cached 4)
  - warden 180 / 175 / 2267 / 6221 (timeout 5)
  - wardenLore 84 / 84 / 1317 / 4453
- Side model calls, calls / ok / p50 / p95 ms (other results):
  - read 149 / 147 / 19553 / 78418 (timeout 2); read/epistemic 9 / 9 / 27564 / 48293; read/ledger 9 / 9 / 10281 / 69458;
    read/supersession 2 / 2 / 7885 / 43024; read/suggestions 1 / 1 / 4117 / 4117
  - inner 166 / 145 / 11168 / 23618 (timeout 14, transport 7)
  - director 64 / 11 / 14880 / 21012 (lapsed 51, transport 2)
  - curator 25 / 16 / 7749 / 34068 (timeout 6, transport 3)
  - lore/loreCreate 10 / 9 / 21996 / 55504 (timeout 1)
  - synthesis/shortTerm 81 / 78 / 14970 / 51961 (transport 3); synthesis/canon 11 / 10 / 26490 / 81068 (timeout 1);
    synthesis/arcSummary 8 / 6 / 11357 / 39385 (timeout 2); synthesis/sceneSummary 6 / 6 / 6060 / 55863;
    synthesis/supersession 6 / 6 / 5741 / 6228
  - authoring/living 1 / 1 / 28042; authoring/critic 1 / 1 / 4649 (opencode harness)
- Reading: judge p95 sits at 6-12 s on most uses (the shared TypeSafe queue, W-A's subject); scene answers 59% and lore 84% of
  its calls; the director model call lapses on 51 of 64 calls (the judge decides first, 38 R2).
### Gate record
- Scripts only, no `src/` change, so no remote `npm run gates` (and `test:debug` is skipped on the box anyway).
- `npx tsc -p scripts/debug/tsconfig.json --noEmit` (the `debug:typecheck` step): clean.
- `node --test` on the new and touched test files, all pass, 0 fail: `lib/journalLoad.test.mts`, `lib/guardrailKpi.test.mts`,
  `so-journal.test.mts` (2 new G9 tests: a second tail refused and a stale lock taken over; a restart does not replay),
  `lib/sessionDigest.test.mts`, `lib/judgeTimeouts.test.mts`, `j6dReplay.test.mts`, `memoryReplay.test.mts`, `sidePassCost.test.mts`,
  `memoryEval.test.mts`, `lib/memoryReplayModes.test.mts` and the `lib/session*.test.mts` set.
- `so-kpi.mts` run on the owner playtest journal (numbers above); `--baseline` against its own report: no jump, exit 0.
- Not run live: a fresh `so-journal follow` against a page (the owner's two tails are still running; the fix applies to the next start).
## W-G ablation harness
Branch `v3.0-73-g` (worktree `C:\dev\so-73-g`), 2026-11-29, Claude. Scripts only, nothing under `src/`.
### Design
- `node scripts/debug/so-ablate.mts plan|run|restore|materialize|kpi|pack|rate|score --out <dir>` (pure parts in
  `scripts/debug/lib/ablation.mts`). Out dir holds chat text: `<lane>/debug/ablate/<label>` (`so-evidence archive` now copies
  `debug/ablate`).
- Input: a recorded chat on a lane (the lane copy's `group chats/<id>.jsonl`) or a fixture transcript (`materialize` posts it into
  a new chat of the open group, no generation; not exercised live yet).
- Points: the newest N player lines answered by a member. A cell = point x seed. Each cell runs arm `on` (every switch as
  found, shared by all features) and one `off:<feature>` arm per feature; arm order rotates cell by cell (interleaved).
- Each run: cut the chat back to the point's player line (`deleteMessage` tail cut, the product's rollback path), wait for the
  scheduler, write the arm's switches (settings delta + runtime refreshers + `saveSettingsNow`, read back), set ST's text
  completion seed (llama.cpp honours it), `/trigger await=true` the member who answered in the recording, wait for the
  scheduler to drain again (background cost attributed to the run), then keep the reply, the session-journal rows since the
  run started and every captured request (`st-payload` capture; prompt tokens via the server's `/tokenize`, `/apply-template`
  for chat bodies). `--lead k` replays k earlier recorded player lines (compact send + trigger) so boundary-time features get turns.
- Before the first run: chat rows (`/api/chats/group/get`), the stored settings object and the seed go to `backup.json`;
  images and sprites are switched off. At the end (also on failure) the chat is saved back whole (`/api/chats/group/save`,
  `reloadCurrentChat`), the stored settings object is put back and the seed restored: `cleanup.json`.
- `kpi`: per arm reply ms, settle ms, judge calls/fallbacks/p50, side model calls and their ms per run, prompt tokens (loud,
  side), guardrail rates through `guardrailKpis` (W-B); per feature the paired median (on - off) over cells and how many pairs
  had a different final prompt.
- `pack`/`rate`/`score`: blind A/B pairs (on vs off of one feature, same cell; features mixed, A/B by seeded draw, key sealed
  apart; byte-identical continuations are ties and never sent), Sol `openai/gpt-6.2-sol` through opencode with tools off
  (`refuseModel` refuses `-fast` and DeepSeek; prompt and system say "do not spawn sub-agents"), score unseals and applies the rule.
- Known limits: the switch flips right before the reply, so state the feature made before the cut stays (a one-reply window
  measures its request-time effect; boundary-time features need `--lead`); the model server is shared with lane 72, so latency
  carries its load (arm rotation spreads it evenly, it does not remove it); seeds fix sampling, not batching noise.
### Decision rule (predeclared 2026-11-29, committed in 872ce5475 before the first run; `DECISION_RULE`, sha in plan.json)
Per feature, over N rated pairs (byte-identical replies count as ties): SHOWS VALUE when N >= 20 and wins/N >= 0.55 (win = Sol
prefers the feature-on reply); SHOWS A LOSS when N >= 20 and losses/N >= 0.55; otherwise NO MEASURED VALUE (N >= 20) or
INSUFFICIENT (N < 20). Latency/cost deltas are reported and decide nothing. A feature whose effect lands after the measured
reply is reported as cost only unless the run gave it lead turns. `score` refuses when the rule differs from the plan's.
### First run (w-g-1, 2026-11-29, finished 21:02 UTC)
- Lane 45 (adolion-fresh copy, retargeted to pod 7 = GPU-1 Artemis at 127.0.0.1:18087, bundle frozen 94fbc26f, judge lanes 2,
  images/sprites off), its recorded group chat (30 player lines, 42 replies). Features inner, living, scene; 10 points x seeds
  1,2 = 20 cells, 80 runs (one shared `on` per cell), lead 0, ~3.3 min per run. 80/80 ok; cleanup ok (chat back to 72 messages,
  stored settings identical to the backup, seed -1). The lane server log shows 85 llama-server error/context-full events in the
  window (pod 7 is shared with lane 72; none of our 80 runs failed).
- Cost, paired median on - off over 20 cells (positive = what the feature adds; reply ms is noisy, lane 72 shared the server):
  - inner: reply -2.5 s, settle +2.6 s, side prompt tokens +650; final prompt differed in 17/20 pairs. Per arm mean side
    model-call ms per run 117 s (on) vs 93 s (off).
  - living: reply -8.5 s, settle -9.3 s, side tokens -5513; prompt differed 20/20; the off arm had 2 empty/thought-only
    replies in 20, the on arm none.
  - scene: reply +0.5 s, settle +25.3 s, side tokens +3050, judge +2 and model calls +1 per run; prompt differed 17/20.
  - Per arm guardrail rates otherwise flat (cross-voice trims 15-20 per 100 in every arm, 3-4 events each).
- Sol blind rating (`openai/gpt-6.2-sol`, 60 pairs, 0 identical, all rated; 9 pairs first hit the subscription's 5-hour usage
  limit and were rated after the window reset):
  - inner: 9 wins, 0 ties, 11 losses (win 0.45, loss 0.55); mean overall on 3.25 vs off 3.30 -> rule: SHOWS A LOSS.
  - living: 8 / 0 / 12 (loss 0.60); 3.20 vs 3.30 -> SHOWS A LOSS.
  - scene: 8 / 0 / 12 (loss 0.60); 3.25 vs 3.40 -> rated SHOWS A LOSS, but scene is a boundary-time feature at lead 0, so the
    rule reports it as COST ONLY (`decision: cost-only`, `ratedDecision` kept).
- Reading (Claude, not part of the rule): every split is within chance at 20 pairs (two-sided sign test p = 0.82 for 11/20,
  0.50 for 12/20); the rule's 0.55 edge sits at 11 of 20, so these "losses" are one or two pairs past it. What the run does
  show is cost: scene adds ~25 s of background work per reply, inner ~24 s of side model time per reply, with no measured
  per-reply quality gain for any of the three. Larger N (or `--lead` runs) is needed before any default changes; defaults
  untouched, owner decides.
- Evidence: `C:\dev\so-lanes\45\debug\ablate\w-g-1` (plan, runs, kpi.json, pack.json, key.sealed.json, judge/, verdict.json),
  archived with `so-evidence.mts archive --label w-g-ablate --lanes 45 --allow-incomplete` to
  `test/sessions/evidence/phase-c/w-g-ablate` (incomplete only because pod 7 is still running for another agent and was not
  released; not committed/pushed to so-sessions yet: `npm run sessions:archive`).
- Harness fixes during the run (scripts only): the pack leak check no longer refuses the plain word "feature" (story text uses
  it; arm/feature labels and "off:" still refused); `rate` shows the opencode exit and stderr; `score` applies the rule's
  cost-only clause.
- Owed: `--lead` runs for scene/curator/pacing judge; curator, polish (shadow: cost only), pacing judge features; more cells for
  inner/living (40+ pairs would separate a 0.55 effect from chance far better); transcript `materialize` live; opencode quota
  errors arrive as a stdout `error` event that `opencodeText` drops (seen as "no JSON object (exit 1)").
### Gate record
- Scripts only, no `src/` change, so no remote `npm run gates`.
- `npx tsc -p scripts/debug/tsconfig.json --noEmit`: clean.
- `node --test scripts/debug/lib/ablation.test.mts` 9 pass 0 fail; `node --test scripts/debug/lib/evidenceArchive.test.mts` 5 pass 0 fail.
- Live: lane 45, 80/80 runs ok, `cleanup.json` ok; Sol 60/60 rated; `score` run against the plan's rule sha 6b524f4d.
