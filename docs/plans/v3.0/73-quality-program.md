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
