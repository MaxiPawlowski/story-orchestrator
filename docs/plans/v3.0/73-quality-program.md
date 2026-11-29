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
- Live: nomodel-1 and model-1 complete (above). Evidence: run dirs in so-sessions `evidence/needles/{nomodel-1,model-1}`,
  lane evidence `so-evidence.mts archive --label w-f-needles --lanes 77,78` -> `evidence/phase-c/w-f-needles` (140 files, 0
  problems; `npm run sessions:archive` not run here). Lanes 77 and 78 stopped.
