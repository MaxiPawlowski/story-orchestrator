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
- W-H: built on branch v3.0-73-h, see its section; first live sample owed.
- W-E: built on branch v3.0-73-e, see its section; real-model rows and a recorded fixture replay owed.
- W-J: built on branch v3.0-73-j (scripts, schedule, tray), see its section; first scheduled night 2026-11-30 03:30.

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
## W-D transition audit (G6, branch `v3.0-73-d`, Claude 2026-11-29)
### Design (decided by Claude 2026-11-29)
- Evidence lives on the fired boundary's own log entry: `BoundaryLogEntry.audit` (`engine/transitionAudit.ts`, pure, computed in
  `commitBoundary` right after `selectFiring`). Rollback drops it with the entry; replay recomputes the same record (no clock in it);
  it persists with the engine history. No new slice, no new rollback detector, no compiled key.
- Per contributing gate leaf (a leaf whose comparison holds, sign flipped under `not`): value, `boundary` (latest write), `since`
  (boundary it took the current value), `source` = `read` | `reconciliation` | `author` (`/cp set`, writer `manual`) | `code`
  (derive, latch, counters, entry) | `roll` (a `roll` quality changed without a queue write) | `start` (unchanged inside the retained
  history), the read's `origin` (audit id), its input `range`, `evidenceAt` (message of the quoted line), `reads` (distinct reads,
  applied or superseded, that wrote the same value since `since`) and `player` (the commit guard's `playerSpan`, or the new
  `BlackboardDelta.evidenceFromPlayer`, set in `extractorIntake` when the quoted message is the player's). The quote itself stays in the
  read's audit ring; the Author view looks it up by `origin`.
- Detector `engine/earlyFire.ts` (pure, type-only imports so the offline script runs it unchanged), reasons:
  - `early-in-checkpoint`: fired within its checkpoint's first 2 boundaries (`EARLY_FIRE_BOUNDARIES`) and the edge has no authored
    pace (an `urgent` edge or a source with `min_turns` is the author's own pace, not flagged).
  - `single-read`: two or more evidence leaves (read, re-check, author) and one read, applied in the firing boundary, supplied every
    one of them for the first time, uncorroborated. A single-leaf gate met by one read is the gate as written and is not flagged:
    taken literally (b) flagged 5 of 5 playtest fires (every gate fires on the boundary its last read lands), so it was narrowed to
    the collapsed conjunction, which is C13's shape.
  - `no-player-evidence`: the gate is about a player act (source `agency.objective_kind: player_action`, or a leaf value under
    `commit_evidence`/`player_action`) and no leaf rests on a player line or an author set.
  - `roll-decided`: a roll leaf held, beside no settled evidence leaf (settled = held from an earlier boundary, read by two reads,
    the player's line, or the author).
- Surfaces (Author only): Record tab block "Why the story moved" (`TransitionAuditPanel`, lazy with `RecordSection`; leaves with
  source, read, messages, turn, agreeing reads and the quoted line; one warning line per reason) plus the session early-fire rate
  (`snapshot.consoleAuthor.transitions.rate` = fired, early, per reason; built only in Author view through the lazy author console);
  journal row `transition-audit` after each `transition` row (summary + the audit as detail). Shown whatever the Story record switch
  says. Player surfaces unchanged (`consoleAuthor` is null outside Author view; nothing on Play, HUD, sheet or inline).
- Checks registry: not used. A check is a setup/repair state the player or author can fix now; an early fire is a past event of the
  story graph, so its home is the Record tab and the journal. Recorded, not built.
- Judge "was this transition earned?": NOT BUILT, candidate. No calibration row exists for such a use, so a switch would only answer
  `uncalibrated`; build it with W-H (G8) sampling, Sol-labelled fires as its calibration set (the two playtest fires are a start, far
  from a floor).
- Guide: `transitions` topic, bullet "Why it fired" (`npm run docs:guide`). No field or setting added (`docs:settings` not needed).
### Offline validation (owner playtest 2026-11-29, private journal; counts and message numbers only)
- Tool: `node scripts/debug/so-transition-audit.mts <journal.jsonl> --story <story.json>` (dedupes repeated tail lines, rebuilds each
  fire's leaves from boundary rows, read rows and delta rows, player lines from the read prompts' `(player)` speaker tags, then runs the
  same `earlyFireReasons`). Story: the campaign build pinned at the playtest (`150c15d`, the Saga story).
- 5 fired gate transitions (9 transition lines before dedupe). Flagged: 2.
  - C13 (boundary 8, message 10): `single-read`; both evidence leaves from one cue read in the firing boundary (one of them a player
    line), checkpoint boundary 8, no pace.
  - C36 (boundary 56, message 86): `roll-decided`; the roll leaf beside one read leaf written that boundary by one read (the boundary
    before, another read had it false).
  - Not flagged: boundary 17 (message 26), 41 (62), 49 (75): single-leaf gates met by one read (49 also held by its `min_turns` counter).
  - False positives 0 of 3; misses 0 of 2. Five fires is a small sample; the in-page record decides on real play.
- Unit: `engine/earlyFire.test.ts` (each reason + controls, the single-leaf control, the rate), `engine/transitionAudit.test.ts` (leaf
  provenance, corroboration across boundaries, pace exemptions, player act, roll beside fresh vs held read, author set, rollback drops it,
  replay and reload give the same record), `runtime/transitionAuditView.test.ts` (quotes, clip, rate, journal row order, Author-only
  slice); `TransitionAuditPanel.stories.tsx` (play); `scripts/debug/so-transition-audit.test.mts` (node:test, 4/4 locally).
### Files
- `src/engine/earlyFire.ts`, `src/engine/transitionAudit.ts`, `src/engine/engine.ts` (`audit` on the entry, `auditSteps`),
  `src/engine/blackboard.ts` (`evidenceFromPlayer`), `src/engine/index.ts`; `src/runtime/extractorIntake.ts`, `src/runtime/journal.ts`
  (`transition-audit`), `src/runtime/transitionAuditView.ts`, `src/runtime/authorConsole.ts` (`transitions`);
  `src/components/drawer/tabs/TransitionAuditPanel.tsx` (+ stories), `RecordSection.tsx`, `DrawerTabs.tsx`;
  `scripts/debug/so-transition-audit.mts` (+ test); guide `transitions`.
- Local (PC, no jest by owner rule): `tsc --noEmit`, `tsc -p tsconfig.test.json`, `tsc -p scripts/debug/tsconfig.json` clean;
  eslint on changed src files clean; `node --test scripts/debug/so-transition-audit.test.mts` 4/4.
- Vast remote-only `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-73-d --remote-only --
  --skip=test:debug,test:plugin`:
  - run `20261129T160045-9zq422` on `88c323a2d`: RED. `transitionAuditView.test.ts` (a label fixture) and codeHealth S3 (`engine/engine.ts`
    604 effective lines over the 600 file budget); Storybook `StudioModal` GuideOpensAboveTheStudioFromEveryTab timed out (both slots
    busy, not touched by this branch). Fixed in `129a81db0`: audit steps built in `transitionAudit.ts`, engine.ts back to 597.
  - run `20261129T161301-blv17k` on `129a81db0`: GREEN, no `--resume` (build, test:replay, typecheck, typecheck:test, debug:typecheck,
    test:release, lint, test 1129 suites, test-storybook:ci 210 suites). test:debug and test:plugin SKIPPED on the box (this branch's
    only debug test was run locally, above).
  - Note: the wrapper's local stream showed the other slot's run while this one waited for a slot; read the box run log by id.
- Live gate: not run (no lane while the owner plays). Owed: a lane session where a gate fires, then the Record tab shows "Why the story
  moved" with leaves and quotes, `so-journal export` has the `transition-audit` row, and `so-ui assert-player-clean` passes.

## W-A live measurement (2026-11-29, Claude, owner playtest after install)
- First turns on master with `sidePass.judgeLanes` on: plugin `/status` lanes path served 13, background 23, wait p50 0 ms,
  p95 1 ms for both lanes; adaptive factor 1, no busy answers. Yet the turn's director call took 12.8 s and scene 9.3 s
  (journal `latencyMs`, measured from the page's send, so plugin wait + upstream).
- So the afternoon's slow judge is upstream (TypeSafe answer time), not our queueing: plan 72 G2's queueing hypothesis does not
  explain it at this load (W-B baseline: director p50 1.1 s, p95 10.2 s over the whole day; slow calls cluster in the afternoon).
  The lanes still bound the path wait to one call when background bursts; their gain shows only under load.
- Follow-ups (candidates): log upstream ms separately from plugin wait in the plugin (`X-SO-Judge-Upstream-Ms`) and in journal
  rows; for the director, the LLM-director race already exists (`talkDecide`) — check why it did not win in 12 s (side calls
  share GPU 0 with replies: director side model-call p50 14.9 s per W-B) and consider a path deadline (fall back to rules after
  ~2 s) like lore's 1.5 s budget.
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
## W-H judge drift sampling
Branch `v3.0-73-h` (worktree `C:\dev\so-73-h`), 2026-11-29, Claude. Finding 72 G8: calibration rows exist per provider x model x
use, but nothing compared live calls with a reference after calibration.
### Design (decided 2026-11-29, Claude)
- Sample: after an answered, uncached, non-fallback judge call is recorded (`JudgeRuntime.askOnce`, owned by the asking chat),
  the runtime hands an offer to `deps.drift`. The sink (`runtime/judgeDriftHost.ts`) returns at once and defers the work with
  `setTimeout(0)`: nothing runs on the player path and the call's result is already returned. The sampler (`judge/driftSample.ts`,
  lazy chunk) picks by FNV-1a hash of chat + use + boundary + messageId + hash(request): seeded, so the same call is always
  picked or always skipped. Defaults (`judge/drift.ts`): rate 3%, at most 24 a page session and 4 per use (expressions alone
  was 22% of playtest calls), request (state + questions, model field dropped) at most 32,000 chars (scene states run ~22-24k;
  a picked bigger call only counts `tooLarge`), queue ring 24 per chat. `probe` and calls with no chat are never sampled.
- Store: `extras.judge.drift {samples[], tooLarge}` of the chat that asked, written only after a token check (mint before the
  lazy import, `ownership.check` before the store; census row `judgeDriftHost.ts#sampleJudgeDrift` checked). Each sample:
  use, families, provider, model, latency, boundary, messageId, the exact request and the answers. Rollback drops samples at or
  after the message, like the call ring (`dropJudgeCallsAfter`), so a deleted or swiped message's text does not stay behind.
  Author-side data: no snapshot, prompt, shared tier, journal or player surface reads it. The text in it was already sent to the
  judge; the queue adds no new audience.
- Switch `judge.driftSample` (Judge page, Author view, on by default; `npm run docs:settings`). Off = no offer is deferred.
- Offline: `scripts/debug/so-judge-drift.mts`
  - `export <chat.jsonl|blob.json> --out q.jsonl` or `export --live` (open chat's blob from the page); a session journal is read
    for counts only (journal judge rows carry use, latency and summarized answers, never the request).
  - `export --goldens <use> --limit n`: rater items from a use's recorded golden calls (fixture inputs + jev answers).
  - `relabel q.jsonl [--sol] --out report.json`: reference per item = the recorded golden answer when a golden call has the
    identical request (pure model drift), else Sol (`openai/gpt-6.2-sol` via opencode, `lib/solCall.mts`; `-fast` and DeepSeek
    refused; prompt says "do not spawn sub-agents", blind to the judge's answer). Agreement per question: noul at 0.5, choice by
    key, score within one level; an unreadable reference answer is not counted. Per use: agreement vs the floor of its
    calibration golden (`summary.min`, with the calibrated rate beside it); verdicts ok / below-floor / too-few (< 10 questions) /
    no-floor / no-reference; below-floor uses are listed for the owner. Routing is never changed: `uncalibrated` stays the only
    automatic gate.
- Caveat: agreement with a reference rater is not accuracy against gold labels; the floor comparison is a tripwire, and the
  golden-item baseline below says how much of the gap is the rater.
### First numbers
- Owner playtest journal (2026-11-29, private, counts only; deduped through `journalLoad`): 1804 judge rows, 1187 with summarized
  answers, 0 with the request. Nothing to re-label: the first real sample needs a play stretch with `judge.driftSample` on
  (owed row in INVENTORY). At 3% that stretch would have picked about 54 calls, capped to 24; with the 32k limit every use fits
  except 6 typed, 7 memoryVerify and some stall states (max 35-36k).
- Reference rater baseline (Sol 6.2 vs the recorded jev-1.13.0 golden answers, 4 seeded items per use, synthetic fixtures):
  lore 192/196 = 0.980 (floor 0.85, calibrated 0.897) ok; memoryVerify 15/16 = 0.938 ok; scene 40/40 = 1.000 ok; memoryPairs 8/8
  and warden (continuity) 7/8 too few questions for a verdict. No use below floor. The director golden holds rows, not calls, so
  it has no golden items.
### Gate record
- local: `npx tsc --noEmit` (main + `tsconfig.test.json` + `scripts/debug/tsconfig.json`) clean; eslint on changed src files clean;
  `node --test scripts/debug/lib/judgeDrift.test.mts` 6 pass, 0 fail; `npm run docs:settings` regenerated. No jest on the PC.
- Vast run 20261129T163128-38hjp2 (e0621d327): red, `test` only: `codeHealth.guard` S8 (a second FNV copy in `judge/drift.ts`; now
  `utils/fnv`) and `errorCopy.guard` (the sink's `.catch(() => undefined)` needed an inventory row; added, silentCatch probe).
- Vast run 20261129T164223-dqvbb4 (e7412e63f): GREEN, no --resume (build, test:replay, typecheck, typecheck:test, debug:typecheck,
  test:release incl. main entry budget, lint, test, test-storybook:ci); test:debug and test:plugin skipped per owner rule
  (the new script test run locally above).
- Not run live: a play stretch with the switch on (no ST or GPU touched); the sampler, sink and store are covered by
  `src/judge/drift.test.ts` and `src/runtime/judgeDrift.test.ts`.
## W-E feedback ledger and flag-to-fixture
Branch `v3.0-73-e` (worktree `C:\dev\so-73-e`), 2026-11-29, Claude. Finding 72 G3: swipes, edits, regenerates, deletes and
flags triggered rollback but were never counted against the features that produced the turn, and playtest findings were
turned into fixes by hand.
### Design (decided 2026-11-29, Claude)
- Ledger: own extras slice `extras.feedback {rows, settings, cases}` (`runtime/feedback/ledger.ts`), persisted with the chat,
  carried across Restart, sanitized on hydrate. Author-side only: no snapshot, prompt, shared tier or player surface reads it;
  the session journal (debug/harness only) renders each row as a `feedback` event with the row and its off-list as detail.
  Rows are never rolled back: a row for a message that is later deleted or swiped stays (that is the signal) and feeds nothing.
- Row kinds, each keyed by the W-C `turnId` (the turn of the reply it is about; kept/edit rows reuse the stamp remembered when
  the reply rendered): `reply` (every rendered reply, the denominator), `swipe` (new reply or browse, swipe index and count),
  `kept` (at the next player send, the swipe kept for each reply with more than one), `edit` (player = `MESSAGE_EDITED`,
  host = `MESSAGE_UPDATED`; reply or player line; changed share = word edit distance / longer text, null when the text before
  is unknown), `regenerate`, `delete` (count from the delete decode), `empty-send`, `flag` (note, by player or author, case id).
  Each row carries boundary, checkpoint, reply route (`mainApi/onlineStatus`) and a settings hash; `settings[hash]` holds the
  switches that were off (false leaves of the effective settings, `help.*` excluded). Caps: 600 rows, 24 settings hashes, 8 cases.
- Hooks, no new listeners for the player path: TurnBridge gets a `FeedbackSeam` (MESSAGE_SENT, the deduped rendered reply,
  onMutation after its unchanged-edit check); W-C's trace wiring reports the outer `GENERATION_STARTED` (no drafted member, no
  force_chid/automatic/quiet) as `regenerate` (type regenerate) or `empty-send` (normal with nothing to add, `willAddUserMessage`).
  The port (`runtime/feedbackPort.ts`, main) only snapshots the event synchronously; the row is built in a lazy chunk
  (`feedback/recorder.ts`, edit share in `feedback/editShare.ts`) after `setTimeout(0)`. Token minted at the event, checked after
  the lazy import; a revision/window mismatch is accepted (the rows record exactly those mutations), a chat/story/epoch change drops it.
- Flag to case: `RuntimeManager.flagMoment(note, by)` (Flag button `#so-flag-moment`, `/story flag`, and the new author command
  `/cp case [note]`) freezes the turn: W-C trace export of that turnId (spans capped 400), the journal's story-block payload
  captures from the turn's player line on (3 max), story, checkpoint, boundary, settings hash and off-list. Debug handle
  `storyOrchestratorFeedback.ledger()`.
- Switch `diagnostics.feedback` (Diagnostics page, Author view, on by default, feature "Play feedback ledger", settings copy +
  `npm run docs:settings`). Off = no row and no case (the journal flag record stays as before).
- Offline: `so-kpi.mts` gains "Play feedback" (also in `so-session digest`): per 100 replies swipes (new replies only), reply
  edits (+ mean changed share), regenerates, deletes, flags (Flag only, not /cp case) and empty sends, overall, per checkpoint,
  per reply route; `--by-feature` splits each off switch (off vs on) and each judge use / model pass that ran on the turn
  (journal judge and model-call rows joined by turnId), listed when both sides have at least 20 replies.
- `node scripts/debug/so-flag-fixture.mts <chatId|current|session dir|chat file> [--turn <turnId>] [--out <dir>] [--turns n] [--list]`
  writes `case.json` (case, the turn's feedback rows, chat window, live snapshot and trace), `payloads.jsonl` (the turn's
  requests from the st-payload ring or a session's payloads.jsonl[.gz]) and `scenario.json`, a `model: any` so-scenario skeleton
  that replays the player's lines up to the flagged turn in the same group (record once with `st-lanes batch --record <store>`,
  rerun with `--replay <store>`, class R). Default output `test/sessions/flags/<chat>/<case>/` (gitignored here, archived to
  so-sessions); anything else inside the public repo is refused (`refusePrivateOutput`).
- Main bundle: 1,274,101 B (budget 1,300,000 unchanged); recorder, edit share and trace export ride lazy chunks.
- Also fixed on the way (gate red on master's merged state): `JudgeRuntime.askOnce` was over the S4 branch budget after the
  W-C + W-H merge (each branch was green alone); its trace span and usage spread moved into two module helpers.
### Live check (lane 91, no-model, frozen bundle of this branch, 2026-11-29 17:20-17:40Z)
- `st-lanes bundle 91 freeze --from C:/dev/so-73-e` (bundle 1fa02553, also ba36de3d before the last commit), a fresh chat in
  "Group: Arin, DM Narrator" with the fixture story `so-an-role-probe`, payload ring armed.
- Turn 1: player line, `/sendas` reply, `st-actions edit` (3 of 12 words) -> rows reply, edit (player, reply, share 0.25), then
  `/story flag <note>` and `/cp case <note>` -> two flag rows and two cases (27 trace spans each, 28 switches off, 0 story blocks:
  no generation ran). The ledger survived a page reload.
- Turn 2: player line, two `/sendas` replies, `st-actions delete 5` (count 1), an empty send button click, `/story flag` ->
  rows reply, reply, delete, empty-send, flag (by player), all under the turn's turnId.
- `so-flag-fixture.mts current --list` listed 3 cases; `current` and `current --turn <turn 2>` wrote
  `test/sessions/flags/<chat>/<case>/` (case.json with 51 trace spans and 5 feedback rows, payloads.jsonl 5 requests,
  scenario.json valid against `validateSteps`: select_story, two send_generate, wait, expect). The same case from the lane's
  chat file (`group chats/<chat>.jsonl`, file mode) wrote the case with the frozen trace; `--out docs/...` was refused.
- `so-journal export` of the chat -> `so-kpi.mts --by-feature`: 4 feedback rows, replies 1, edits 100, flags 200 per 100
  replies (turn 1), by-feature lists none (fewer than 20 replies a side).
- Cleanup: story removed from the lane library, chat deleted (`/delchat`), no mirror book was made, lane stopped.
- Not covered live: swipe, kept and regenerate rows (no model on the lane; covered by `feedbackPort.test.ts`), the Flag button
  click itself (same `flagMoment` as `/story flag`), a real-model turn with story blocks in the case, and recording/replaying a
  fixture scenario on a model lane.
### Gate record
- Local (owner rule, no jest or gates on the PC): `tsc --noEmit` on `tsconfig.json`, `tsconfig.test.json` and
  `scripts/debug/tsconfig.json` clean; eslint on the changed src files clean; `node --test` on the new and touched script tests
  (`lib/feedbackKpi.test.mts`, `lib/flagFixture.test.mts`, `lib/guardrailKpi.test.mts`, `lib/sessionDigest.test.mts`,
  `so-journal.test.mts`, `scenarioSchema.test.mts`, `lib/sessionBaseline.test.mts`, `lib/sessionSetting.test.mts`): all pass, 0 fail.
  `npm run docs:settings`, `npm run docs:guide` regenerated. Local `npm run build` only to freeze the lane bundle.
- Vast run 20261129T171727-omvedr (26463983e): red, `test` only: S4 branch budget (`TurnBridge.onMutation` over with the seam
  call; `JudgeRuntime.askOnce` over on master's merged state), ownership census (the token check sat inside a helper the census
  cannot see), showMeRenders (new Help target `#so-diagnostics-feedback` not listed).
- Vast run 20261129T172714-eh6ro0: red, `test` only: askOnce still one branch over; the show-me arms table lacked the new target.
- Vast run 20261129T173446-4g689l (3ead85055): `test` green (12634 passed); red only on the known
  `Studio/StudioModal › GuideOpensAboveTheStudioFromEveryTab` storybook flake (same as the v3.0-pt-yield branch gate).
- Vast run 20261129T173951-93ryiv (d139a7fed): GREEN, no --resume (build, test:replay, typecheck, typecheck:test, lint,
  test:release incl. main entry budget, debug:typecheck, test, test-storybook:ci); test:debug and test:plugin skipped per owner
  rule (the new script tests ran locally above).

## W-I side passes on the second GPU (G2-B, Claude 2026-11-29)
- Owner: "seguí con G2-B y el lote nocturno". Side passes of the owner ST use profile `Story Orchestrator Memory RunPod`
  (`extraction.profileId` and the memory model) and `Image Director` (image prompts); both pointed at the box controller on
  GPU 0 (127.0.0.1:18890), the same GPU as the replies. First real trace (turn #147): wall 292 s, replies 86% of the critical
  path, side model calls 3%; W-B baseline: read p50 19.6 s / p95 78 s, inner 11.2 s, synthesis 15.0 s on GPU 0.
- Built: `scripts/debug/so-side-route.mts status|gpu0|gpu1` moves those two profiles between GPU 0 (18890) and the GPU-1 lane
  server (pod 7 tunnel 127.0.0.1:18087; plain llama-server, ctx 32768, 2 slots, MTP drafter, no member cache), in page, with a
  backup of the previous URLs in `C:/dev/backups/story-orchestrator/side-route/`; replies keep their profiles. Test
  `so-side-route.test.mts`.
- Not switched yet (Claude): GPU 1 is busy with dev lanes (W-F needles, W-G ablations measuring latency, C6 v2); owner rule:
  dev work first. Measurement plan once those finish: 6 turns on gpu0, 6 on gpu1, same chat stretch; compare from the trace
  export first-reply ms, wall ms, side model-call p50/p95 and reply span ms; keep gpu1 if first reply and wall drop without a
  side-pass p95 regression.

### G2-B measurement (owner playtest, Claude 2026-11-29 21:30-23:00Z)
- Same chat stretch, owner ST, replies on box GPU 0 throughout; side profiles (memory + Image Director) on GPU 0 for turns #242-#263 (6 player turns), then moved with `so-side-route.mts gpu1` to the GPU-1 lane server (pod 7, 18087) for #264-#282 (6 player turns). Numbers from `storyOrchestratorTrace.export()` (W-C), per player turn, median:
  - GPU 0: total 440 s, first reply 46 s, reply spans 285 s, side model calls 231 s (9.5 calls); outcomes: 9 timeouts (inner 4, synthesis 2, curator 3), director always lapsed.
  - GPU 1: total 514 s, first reply 52 s, reply spans 265 s, side model calls 381 s (14.5 calls); outcomes: 1 timeout (director), 2 read transport errors; director answered 5 times; synthesis 27 -> 14 s ok-mean, inner 13.5 -> 18.8 s, reads ~41 s both.
- Decision by the predeclared rule (first reply and wall must both drop): NOT KEPT. Both rose (46 -> 52 s, 440 -> 514 s); side profiles moved back to GPU 0 (`so-side-route.mts gpu0`, backups in `C:\devackups\story-orchestrator\side-route`). The rule is not retuned.
- Recorded, not decided on: on GPU 1 side-pass timeouts fell from 9 to 1 and more passes completed (that is also why total side time rose); reply speed did not change, so the reply queue on GPU 0 was not what side passes slowed. 6 turns a side is small; first reply depends on who speaks first (narrator ~10 s, a member ~100 s).
- Open (owner): a reliability rule (side timeouts, completed passes) instead of latency would keep GPU 1; and GPU 1 is also the dev lane server, which side passes would then share during play.

## W-J nightly batch (G10, branch `v3.0-73-j`, Claude 2026-11-29)
Owner (2026-11-29): "seguí con G2-B y el lote nocturno". Built by Claude; scripts only (no `src/` change, no remote gate needed).

### Design (decided by Claude 2026-11-29)
- `scripts/debug/so-nightly.mts run [--dry-run] [--list <file>[:list]] [--lane 96] [--pod 7] [--repeat 2] [--worktree C:/dev/so-nightly]
  [--allow-load] [--skip-owner-check] [--wait-load-min 60] [--no-archive]`; `latest [--open]`; `owner-check`. Pure parts in
  `scripts/debug/lib/nightly.mts` (row fold, night comparison, trend, owner rule, digest), test `lib/nightly.test.mts` (13).
- Preflight, each failure = a "not run" digest + trend entry, exit 0 (never red because the box is gone): owner not playing
  locally; box reachable over ssh (`pods/7/target.json`: ssh5.vast.ai:27628, key `id_ed25519_vast`) and its GPU-1 llama-server
  (`127.0.0.1:18086`) healthy; the pod tunnel 127.0.0.1:18087 healthy, else `so-pod.mts up 7` started detached (left running);
  pod 7 model lanes under `SO_MAX_LLM_LANES` (waits up to 60 min, `--allow-load` overrides); >= 8 GiB free on the lanes drive.
- Owner-playing rule (cheap, two reads): the local controller `127.0.0.1:18888/health` has `text.pid` set or `activeText`/`waitingText`
  > 0, or any owner ST chat file (`data/default-user/chats`, `group chats`, `*.jsonl`, two levels) was written in the last 10 min.
  The chat-file rule also catches play on the box's GPU 0 through ST :8000 (the owner's ST saves every reply). Owner ST is only read.
- Build: detached worktree `C:/dev/so-nightly` at master (`git worktree add --detach`, `checkout --detach master`, `worktree:setup`,
  `SO_BUILD_TYPECHECK=0 npm run build`: webpack only, install-free, not a gate). A build failure is a regression row in the digest.
- Lane 96 (ST 8196, CDP 9396) re-seeded every night: `st-lanes stop`, `seed --fresh`, `pod 96 7 --from-local`, then the
  owner's Vast controller URL (127.0.0.1:18890, plus 18888/18889) moved to 18087 with the same `retargetProfiles`/`retargetPodUrls`;
  refused (not run) if any of those ports is still named; `adolion-fresh seed 96 --resume` (images/sprites off, campaign at its
  pin); ports re-checked after. Remote authoring features stay as the owner has them (on), so authoring calls go to Sol as in play.
- Tails: `so-journal follow` + `st-payload arm --persist` with acks into the night dir; `st-lanes batch --lanes 96 --repeat 2
  --bundle C:/dev/so-nightly <scenarios>` (frozen bundle, reload); script rows once through `st-lanes run 96 --`; tails drained.
- After: `so-kpi` over the night dir (kpi.json), `kpiJumps` against the previous night's kpi.json; payloads gzipped. Regression =
  a row GREEN last night now RED or MIXED (any red run), a live-suite tier now below its floor, a so-kpi jump, or master not
  building. Fixed and new rows are listed apart. Previous night = newest results.json that ran (not-run nights and dry runs skipped).
- Output (private, outside the repo): `<so-lanes>/nightly/<id>/` (`digest.md`, `results.json`, `kpi.json`, `journal.jsonl`,
  `payloads.jsonl.gz`, `nightly.log`), `<so-lanes>/nightly/trend.json` (per night: commit, green/red, per-row verdict, KPI rates,
  live-suite shares; cap 120), `latest.json`, `latest-digest.md`. `<id>` = local date (time suffix when taken), dry runs `-dry`.
- Archive: `so-evidence.mts archive --label nightly-<id> --lanes 96 --since <start> --records-only --allow-incomplete --with <night dir>`.
  New flags: `--records-only` copies only row runner logs, record/failure/evidence/batch/bundle/replay json and run headers (no page.jsonl,
  server.log, tunnel/pod samples, journals, debug-root duplicates; pods only when `--pods` names them); `--with <dir>` adds its .json/.md under `with/`;
  `--since` now also limits the evidence check to batches written since. Commit stays manual (`npm run sessions:archive`).
- Cleanup: lane 96 stopped (re-seeded next night); GPU-1 server and pod 7 tunnel left running; owner ST settings.json hashed before
  and after (a change is noted, the nightly never writes it).
- Batch list `test/batches/nightly.json` (valid under `batchListProblems`): list `nightly` = the four v30-71 live scenarios, turn
  types real, a02 stopped reply, v30-38 ttft, 60 C1 check turn, 64 F1 lore while, hf regen (x2 each), live suite `--set time
  --no-stop` (once); estimated ~1.5 h on the box plus ~10 min build/seed. List `proof` = talk retry, c37 lead owed, live suite.
- Schedule: Windows task **"SO nightly batch"**, daily 03:30, current user, interactive, limited, 5 h limit, no new instance while
  one runs, no wake. Action `wscript.exe C:\dev\tools\so-nightly\run-hidden.vbs` -> `nightly.ps1` (checks out master in
  `C:\dev\so-nightly`, runs its `so-nightly.mts run`; until this branch merges it drives from `C:\dev\so-73-j`), log
  `C:\dev\tools\so-nightly\nightly.log` (rotated at 5 MB). Remove: `Unregister-ScheduledTask -TaskName 'SO nightly batch'`.
- Tray: Story Orchestrator > Development > "Nightly batch: last digest" opens `C:\dev\so-lanes\nightly\latest-digest.md` (read-only).

### Proof runs (2026-11-29, Claude)
- Dry run (`run --dry-run`) 18:00Z: not run, owner rule fired (an owner ST chat saved 252 s before; the owner was playing on the
  box's GPU 0). `--dry-run --skip-owner-check`: box ok (GPU 0 21.4 GB, GPU 1 22.3 GB used), tunnel 18087 ok, pod 7 had lanes 45,
  72, 78 up (3 > SO_MAX_LLM_LANES 2) -> "would wait 60 min". With `--allow-load`: preflight ok, 10 scenario rows x2 + 1 script row
  planned, 60 GiB free.
- Real run, reduced list: `run --list nightly:proof --skip-owner-check --allow-load` 18:01:48-18:38:25Z (owner playing on GPU 0,
  so the owner rule was skipped by hand; pod 7 also served lanes 45, 72, 78, so `--allow-load`). Build master fa73edebd (webpack
  only, 73 s), bundle 0f6d87d5 frozen on lane 96; seed ~13 min (fresh copy, pod 7, 13 URLs on 18087, none on 18888/18889/18890,
  adolion-fresh --resume: installer + 201 sprite folders, 9 stories). Rows: talk retry GREEN x2 (156 s, 178 s); c37 lead owed
  GREEN then RED (530 s, 302 s; RED = "the lead did not speak after the addressee and the chain did not end on a yield", the
  shape 71 §C37 already names); live suite time set RED (deltas 4/5, rejected 4/5 below its 0.9 floor: timewindow05 read night
  for flashback). so-kpi: 13 replies, 23 loud generations, cross-voice trims 7.69 per 100, every other guardrail 0. No previous
  night, so no regressions. Archive `nightly-2026-11-29`: 30 files (row runner logs, records, evidence, batch json, digest, kpi,
  results), sha-verified. Lane 96 stopped after; pod 7 and the GPU-1 server left up; owner settings.json unchanged.
- Found and fixed by the proof (re-derived for this night from the row runner.log, no rerun): `st-lanes run` prefixes every line
  with a timestamp, so the live-suite JSON and FAIL lines were missed (`withoutStamps`); batch rows' `failures` come back empty for
  the same reason, so so-nightly reads FAIL lines from each red row's runner.log; results/digest are written before the archive
  so `with/` holds them; debug-root scenario result/failure duplicates (12.5 MB) and row pod samples left out of `--records-only`.

### Fix: seed reload against a stale frozen bundle (Claude 2026-11-30, branch `v3.0-73-nightly-bundle`)

- Symptom: manual nightly 2026-11-30-0357 "Not run": `adolion-fresh seed 96 --resume` exit 1, `the row started on bundle 14ecc6cb, the batch froze 0f6d87d5`.
- Cause: lane 96 kept `bundle.json` from the 2026-11-29 run (0f6d87d5, route pid 32300, route stopped 18:38 when that browser went away). adolion-fresh restarts the lane (new browser, no route), so the page loaded the owner's staged slot (14ecc6cb); its `st-lanes run <n> -- st-session reload` read the dead record as "frozen" and failed the row. The seed also never used the nightly build (9baa9e10): only the batch passed `--bundle <worktree>`.
- Fix: `st-lanes run` counts a lane record as frozen only while its route is live (`liveLaneBundle`: pid alive, `bundle-route.ready.json` same pid + sha), and says so when it ignores one; `adolion-fresh seed --bundle <dir>` freezes that build right after the lane starts (preflight checks that dir); the nightly passes `--bundle <worktree>` (`adolionSeedArgs`), so seed and batch run the same worktree build. Test: `scripts/debug/lib/nightly.test.mts`.

### Gate record
- Scripts only, no `src/` change: no remote gate (task rule). `npx tsc -p scripts/debug/tsconfig.json --noEmit` clean.
  `node --test scripts/debug/lib/nightly.test.mts scripts/debug/lib/evidenceArchive.test.mts scripts/lib/laneWriters.guard.test.mjs
  scripts/debug/servedDebugDir.test.mts`: all pass (nightly 13, evidenceArchive, lane-writer guard, served debug dir).
- Owed: the first scheduled night (2026-11-30 03:30) and its comparison with this proof night (different row ids, so all rows
  "new"); the second night is the first real regression check.

### Unresolved questions
- Owner: should the owner rule also skip when you play on the box's GPU 0 (today it does: any owner ST chat save in 10 min)?
- Owner: once W-I moves side passes to GPU 1, nightly and play share that GPU only if you play at 03:30; keep as is?
- Owner: commit the nightly archives to so-sessions automatically (`npm run sessions:archive` pushes), or keep that manual?

### Owner decisions (2026-11-29)
- The skip rule stays as built: nightly skips when the owner ST saved a chat in the last 10 min, box GPU 0 play included ("dejalo así").
- Nightly archives are committed to so-sessions by hand, never automatically ("archivá manual").
- The GPU-1 sharing question closes with the first: playing at 03:30 skips the nightly.
## W-F retrieval metrics (G4)
Branch `v3.0-73-f` (worktree `C:\dev\so-73-f`), 2026-11-29, Claude. Scripts only, nothing under `src/`.
### Design
- **Prompt composition telemetry** (live): `st-payload.mts arm` (every `--persist` tail, so `so-session` payloads too) now listens to
  `GENERATION_STARTED`, `WORLD_INFO_ACTIVATED`, `GENERATE_AFTER_DATA` (non-dry) and `MESSAGE_RECEIVED`. At `GENERATE_AFTER_DATA` it
  snapshots ST's `extensionPrompts` (every `INJECTION_REGISTRY` key, ST Summarize, Vector Storage, Author's Note, depth prompts,
  `/inject`), the World Info activated since the generation started (content per entry) and the playing story's lorebooks + memory
  mirror book, and attaches it as `composition` to the generation request whose prompt starts with that data (a `so_pass` side
  request never takes it). The reply that follows is a `kind: "reply"` row (`forIndex`). Token counts are made at drain time in the
  page with ST's `getTokenCountAsync` (on llama.cpp best-match this is the served `/tokenize`); a failed tokenizer (ST's
  `tokenizationWarningShown`) or a missing count marks the row `estimate`, and the offline side then uses chars/4.
  `lib/promptComposition.mts` (pure) turns a row into blocks: one per non-empty extension prompt (labels parsed from
  `src/constants/injectionRegistry.ts`, ST keys named; `customDepthWI*`/`customWIOutlet*` skipped because their entries are counted
  from the WI activation), `wi:story` / `wi:mirror` / `wi:other`, and `rest` = total minus the blocks found in the prompt (history,
  cards, system, instruct). A block whose text is not in the prompt (withheld, macro-expanded differently) is `inPrompt: false` and
  not counted in the prompt. `so-kpi.mts` adds a "Prompt composition" section: per block present-in, mean tokens, share of all
  prompt tokens, mean tokens over the first vs last third of generations (growth), and precision.
- **Context precision** (estimate, v1, deterministic): for every loud generation with a joined reply, per block the "exclusive terms"
  are its content words (>= 4 letters, stopwords out) that appear nowhere else in the prompt; the block is `used` when the reply
  names >= 2 of them (>= 1 when it has <= 3), `unused` otherwise, `unattributable` when it has none, `absent` when not in the prompt.
  precision = used / (used + unused). Whole-term matching through `src/utils/termPresent.ts`. Judge attribution is a candidate, not
  built.
- **Context recall suite** `so-needles.mts` (`lib/needles.mts`, suite `so-needles/1`, scorer v1): reads a needle corpus where it
  lives (the campaign lab dir: `needles.json` + `corpus.json` + `*.story.json`, or a `suite.json`), never copies it; all chat text goes
  to the private run dir (`test/sessions/evidence/needles/<label>`, archived to so-sessions). `run` imports the story into a fresh
  group chat, replays every player turn (`--replies canned`: the narrator line is posted with `/sendas`, a boundary, no generation;
  `real`: the narrator generates), then per arm and needle posts a cloze probe (the needle's fact with every keyword/accept form
  masked; `check` refuses a probe that still names its needle), generates the narrator's answer (`--answers stub`: canned, no model;
  `real`), keeps the prompt ST sent (`GENERATE_AFTER_DATA`) with the extension prompts and WI entries of that generation, and deletes
  the pair. Arm `window`: nothing hidden (control). Arm `memory`: `/hide` on every message but the last `--keep` (16) while probing,
  so the planted lines are out of the prompt and the fact can come back only through an injected block.
  - retrieval recall (deterministic, no model): needle term (keyword or accept form, whole term) in an injected block; window arm
    also credits the visible planted line. Over all needles. `where` = blocks | plant | history (term only in other visible history) | none.
  - answer recall (model): the reply names the needle term. Over all needles.
  - Distractors (superseded needles) are not run in v1.
### Floors (predeclared 2026-11-29 before the first run, informational, never retuned)
- NF1 window retrieval recall = 1.0, any lane (control: a miss is a harness fault).
- NF2 memory retrieval recall >= 0.67, model lane only (reads run on the model).
- NF3 memory answer recall >= 0.5, model lane only.
- NF4 window answer recall >= 0.75, model lane only.
- A no-model run records the memory arm as a baseline (no read can run), no floor.
### Results (counts; chat text only in the private run dirs `test/sessions/evidence/needles/<label>`)
- Corpus: campaign lab needle set (12 needles on player turns 1-12, 60 player turns), digest `7db873214851`, `check` 0 problems;
  every probe masks its needle (12/12).
- **nomodel-1** (lane 77, offline no-model seed of the owner install, group "Group: Arin, DM Narrator", `--replies canned --answers stub`,
  bundle moved 94fbc26f -> 6bb56ad7 during the row: a master stage by another agent; scripts only, so no effect on what is measured):
  - window arm: retrieval 12/12 (1.0), all through the visible planted line. NF1 pass.
  - memory arm: retrieval 0/12 (0.0), where = none 12. Expected baseline: no read can run without a model. NF2-NF4 n/a.
  - composition, 24 probe generations (tokens `st-getTokenCountAsync`, local tokenizer on that lane): rest 98% of prompt tokens,
    checkpoint guidance 314 tokens (8.3%), depth prompt 30, epistemic 19, Author's Note 17, short term 11.
- **Void (plan 71 C40, 2026-11-29): the "short-term memory keeps a deleted reply" reading was a harness artifact.** While a probe
  ran, the `--answers stub` fetch stub answered every `/api/backends/*/generate` request, the memory model's short-term summary call
  included, so the canned answer was stored as the summary of messages 1-118. That summary's range ends before the deleted probe
  pair, so rollback correctly kept it. No product bug; the follow-up chip was withdrawn. Fix (scripts only): the stub now answers
  only the probe's own reply: the probe captures its prompt at the non-dry `GENERATE_AFTER_DATA`, and the stub answers once, only
  the request whose body prompt starts with that capture (first 300 chars); every other generation request (side passes) goes to
  the network (`so-needles.test.mts`). nomodel-1's short-term block (11 tokens, 'used' 12/23) is that artifact; its retrieval
  numbers stand (memory arm 0/12 either way: no read can run without a model). model-1 uses real answers, so it never had the stub.
  The `stale` guard in the scorer stays as a defence.
- **model-1** (lane 78 = owner-install seed, profiles -> pod 7 tunnel 18087, images/sprites off, `--replies real --answers real`):
  IN PROGRESS at handover (replay past turn 40 of 60 after 2 h; ~2.5-3.8 min a turn with real reads). Interim composition over the
  first 41 loud generations (served llama.cpp tokenizer, 0 estimates): mean prompt 8,958 tokens, first third 3,546 -> last third
  14,194; rest (history, cards, system) 89.9% of tokens and +10,236 tokens first->last third; checkpoint guidance 280 (3.1%), ledger
  164 (1.7%, +45), facts 194 (1.6%, 18 -> 238), scene history 108 (1.1%), story so far 112 (1.1%, 34 -> 131), short term 102 (0.5%),
  epistemic 46. Precision estimate v1 (used / used+unused): guidance 6/41 (0.146), facts 2/31 (0.065), every other story block 0
  (ledger 0/39, scene history 0/39, story so far 0/37, short term 0/18, epistemic 0/26). Reading: while the planted lines are still
  in the visible history, almost nothing a memory block adds is named by the reply in terms the history does not already hold; the
  memory arm of the suite is the test of the blocks' value. Retrieval/answer recall for the model lane: OWED.
  replay 60/60 turns 16:38-19:55 UTC (real narrator replies, real reads; ~2.5-3.8 min a turn on the shared GPU-1 server); the
  first `run` hit its 3.9 h timeout after 7 window probes, `so-needles.mts probe` resumed 20:32-21:54 (skipped the 7 recorded).
  - window arm: retrieval 12/12 (1.0; 9 through the visible planted line, 3 also in a memory block), answer 12/12 (1.0).
  - memory arm (all but the last 16 messages hidden): retrieval 5/12 (0.417), answer 6/12 (0.5); where = blocks 5, none 7;
    stale blocks 0. Needle-holding blocks: scene history 3, session details 3, story so far 1 (a needle can sit in two).
    **Memory - established facts held none of the 12 needles** in either arm. One memory-arm answer named its needle with
    no block holding it (a guess or a paraphrase outside the term list; counted as answer, not retrieval).
  - floors: NF1 pass (1.0), **NF2 MISS (0.417 < 0.67)**, NF3 pass (0.5 >= 0.5, at the floor), NF4 pass (1.0). Recorded, not retuned.
  - composition over all 84 loud generations (served llama.cpp tokenizer, 0 estimates): mean prompt 13,091 tokens, first third
    6,527 -> last third 15,817; rest (history, cards, system, instruct) 90.8% of tokens (+8,488 first -> last third); guidance 280
    (2.1%), facts 295 (2.0%, 104 -> 392), scene history 175 (1.3%, 96 -> 261), story so far 177 (1.3%, 87 -> 277), ledger 147
    (1.1%), short term 136 (0.7%), session details 156 (in 18), epistemic 46. Precision estimate v1: guidance 7/84 (0.083), facts
    2/74 (0.027), every other story block 0 (scene history 0/82, story so far 0/80, ledger 0/81, short term 0/57).
  - Reading: the story's memory blocks together are ~8% of the prompt and grow ~3x over 60 turns, but with the planted lines
    hidden they bring back 5 of 12 planted facts, and the facts tier none; the replies name block-only terms almost never.
    The retrieval gap (NF2) is the lead for G4 follow-up: why the read did not file these needles as facts (the needle
    facts are player-stated details: a sum, a password, a sign, a name).
  - One run, n = 12 needles (steps of 0.083), one route; a second run is owed before treating NF2 as settled.

### Gate record
- Scripts only, no `src/` change, so no remote `npm run gates` (`test:debug` is skipped on the box anyway).
- `npx tsc -p scripts/debug/tsconfig.json --noEmit` (the `debug:typecheck` step): clean.
- `node --test`: `lib/promptComposition.test.mts` 6 pass, `lib/needles.test.mts` 6 pass, `st-payload.test.mts` 22 pass (new
  composition/reply/token test), `lib/guardrailKpi.test.mts` + `lib/sessionDigest.test.mts` 32 pass; 0 fail.
- Live: nomodel-1 complete (above); model-1 running; resume or re-probe with
  `st-lanes.mts run 78 -- scripts/debug/so-needles.mts probe --run <dir> --corpus <lab dir>` (skips probes already recorded),
  then `so-needles.mts score`, then `so-evidence.mts archive --label w-f-needles`.
## W-G ablation harness
Branch `v3.0-73-g` (worktree `C:\dev\so-73-g`), 2026-11-29, Claude. Scripts only, nothing under `src/`.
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
  images/sprites off), its recorded group chat (30 player lines, 42 replies). Plan `w-g-1`: features inner, living, scene;
  10 points x seeds 1,2 = 20 cells, 80 runs (one shared `on` per cell), lead 0. ~3.3 min per run (settle dominates).
  Evidence `C:\dev\so-lanes\45\debug\ablate\w-g-1` (private).
- Interim kpi at 50/80 runs, 0 failed (counts only; paired median on - off over 12-13 cells; not a verdict):
  - inner: reply -2.9 s, settle +2.5 s, side prompt tokens +1801, judge calls +1; final prompt differed in 11/13 pairs.
  - living: reply -11.0 s, settle -9.3 s, side tokens -5513; prompt differed 12/12 (reply latency here is noise from the
    shared server, lane 72 ran beside it).
  - scene: reply ~0, settle +29.7 s, side tokens +5271, judge +2, model calls +1; prompt differed 9/12.
- Owed: the remaining 30 runs (resume: `st-lanes.mts run 45 -- <worktree>/scripts/debug/so-ablate.mts run --out <dir>
  --tokenize-url http://127.0.0.1:18087`; cleanup restores chat + settings at the end, `cleanup.json`), then `kpi`, `pack`,
  `rate` (Sol), `score`; results and decisions go here. Rating pipeline verified on a 1-pair scratch pack (Sol answered, parsed).
  Then `so-evidence.mts archive --label w-g-ablate --lanes 45 --pods 7`. Scene/curator value needs `--lead` runs.
- Scripts only, no `src/` change, so no remote `npm run gates`.
- `npx tsc -p scripts/debug/tsconfig.json --noEmit`: clean.
- `node --test scripts/debug/lib/ablation.test.mts` 9 pass 0 fail; `node --test scripts/debug/lib/evidenceArchive.test.mts` 5 pass 0 fail.
- Live: 1-run smoke on lane 45 green (reply, journal, payload tokens, chat + settings restore verified `cleanup.json ok`);
  full run 50/80 ok so far.

## Participation per member (owner 2026-11-29: "medí la participación por personaje")
- Asked after the owner's question on speaker choice (dominant or silent members). Measurement only; the talkativeness / quiet-turn bias stays a proposal, not built (feature freeze, plan 70 D2).
- `scripts/debug/lib/participation.mts` + test, in `so-kpi` (`--chat <group chat.jsonl>`, or `chat.jsonl` beside the journal): per member replies, reply share, player rounds spoken in, longest/current silence since first reply, talk-control picks by source (journal talk rows), silence picks; flags quiet (< 0.1 of 20+ rounds) and dominant (> 0.5 of replies, 3+ voices). Names only.
- First read, owner playtest chat (59 rounds, 125 replies, 2.12 voices a round): the three party voices split 0.36 / 0.32 / 0.30 of replies, each in 0.64-0.74 of rounds, longest silence 3-6 rounds. Two quiet flags are members who left the scene: presence is not recorded, so a member off stage reads as silent.
- Presence (2026-11-30, Claude; branch `v3.0-73-presence`, not merged): each talk decision row now carries `eligible` (card names the decision chose among, after the enabled/present filter and lead cap; chain decisions before the no-repeat filter) in `TalkDecisionAudit` and the journal row's `detail.eligible`; decisions unchanged (`src/runtime/talkControl.ts`, `talkStagecraftTypes.ts`, `journal.ts`). The yield row (`talkChainReads.ts`) carries none.
  - `participation.mts`: talk rows map to player rounds by `messageId`; a round's presence = union of its rows' `eligible`. A silence counts only in rounds where the member was eligible (or spoke), from its first reply or first recorded presence; rounds with no recorded presence count everyone (old rule). New `roundsAway` per member, `roundsWithPresence` per report; members eligible but never speaking are listed; quiet flag uses present rounds.
  - Tests: `talkControl.test.ts` (first decision with a disabled member, chain rows), `journal.test.ts` (detail with/without), `participation.test.mts` (left the scene, silent present member, mixed rounds).
  - Gate record: Vast `vast-gates --remote-only -- --skip=test:debug,test:plugin` run 20261130T124146-9b0fyg on 36b6ab724 green (build, test:replay, typecheck, typecheck:test, lint, test:release, debug:typecheck, test, test-storybook:ci; test:debug and test:plugin skipped); locally `node --test scripts/debug/lib/participation.test.mts` 8 pass 0 fail, `npx jest src/runtime/talk src/runtime/journal` 181 pass. No live check (no behaviour change; field only). Re-run `so-kpi --chat` on the next playtest for real presence.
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
- Live: lane 45, 80/80 runs ok, `cleanup.json` ok; Sol 60/60 rated; `score` run against the plan's rule sha 6b524f4d.
- Live: nomodel-1 and model-1 complete (above). Evidence: run dirs in so-sessions `evidence/needles/{nomodel-1,model-1}`,
  lane evidence `so-evidence.mts archive --label w-f-needles --lanes 77,78` -> `evidence/phase-c/w-f-needles` (140 files, 0
  problems; `npm run sessions:archive` not run here). Lanes 77 and 78 stopped.

### W-I owner decision 2026-11-30: side passes on GPU1

- Owner (2026-11-30): "pasá las pasadas laterales a la GPU 1 si lo recomendas". Claude recommended it: the predeclared speed rule did not keep G2-B, but GPU1 cut side timeouts 9 -> 1, and with the living director back on (authoring route fixed, plan 71) turn walls on GPU0 rose to 500-620 s with replies queued behind side jobs.
- Done: `so-side-route.mts gpu1` (side profiles -> 127.0.0.1:18087). GPU1 is shared with the nightly lane; the nightly runs at 03:30 when the owner is not playing.
- Follow-up: compare per-turn wall, first reply and side timeouts on the next 6 turns against #313-#319.

### W-I result 2026-11-30: GPU1 side passes reverted (Claude)

- After the owner's move to GPU1, the box stopped (credit) and restarted cold; the first 6 GPU1 turns (#370-#390) had first reply median 174 s, wall 921 s. Two warm GPU1 turns (#402, #406): first reply 113-123 s. Claude's stated rule (revert unless first reply drops under ~100 s) -> reverted to GPU0 (`so-side-route.mts gpu0`).
- Back on GPU0, 4 turns (#410-#422): first reply median 126 s, wall 1300 s, side timeouts 0-4. Same as GPU1: placement is not what slows replies. The GPU0 server itself is healthy (MTP on, decode 48-57 tok/s, prompt ~1000 tok/s).
- What the time is: per turn ~14-17 side calls totalling 500-900 s (reads, epistemic, ledger, meanwhile, curator, living) plus TypeSafe judge calls that time out at 11-50 s today; replies wait behind the boundary work of the previous turn. Kept on GPU0 (no gain from GPU1, and GPU1 stays free for the nightly and W-F).
- Next lever is not placement but side work volume (W-G cells for inner/living/scene, the owner decides what to switch off) and judge latency.
