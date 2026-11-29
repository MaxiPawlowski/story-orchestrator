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

### Gate record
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
