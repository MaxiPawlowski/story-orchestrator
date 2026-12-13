# v3.0 93 — Before the owner playtest (2026-12-13)

Owner 2026-12-12: "plan what we have to do before my playtest, include every low-hanging fruit; tomorrow I playtest." This session is
the main one from now on; two other sessions are live on this repo (images: "Model list for SillyTavern/ComfyUI"; older: "Versions 2.7
and 2.8 review and planning", writing plans 89/92).

Goal: one scored owner session tomorrow on a known, frozen build. Not a goal: building plan 88 first. The playtest is its baseline (88's
arms compare against exactly this build), and an overnight 88 build would land untested in the session it is meant to fix.

## State checked 2026-12-12 ~21:00 -03

- Master `509936b1d`. Staged bundle built 22:36Z, after the last `src/` merge (91 batch 2): current.
- ST and the controller are down. 3090 idle (1.5 GB desktop).
- Campaign: owner ST install ledger written 2026-12-05 20:26, after pin `70d7304` (20:20); no campaign commits since. Owner ST matches the pin.
- Built, unmerged: `v3.0-91-3` (gate record written, 8 behind), `v3.0-80-backoff` (80.3, 214 behind), `v3.0-86-g1` (save shrink, 68 behind).
  `v3.0-80-roster` (80.4 cast focus) stays out: off and unmeasured.
- Judge: TypeSafe 402 since 12-08; 86 E1 (merged) treats 402 as final with a cool-down, so play runs on fallbacks without stalls.
- Disk C: 93 GB free.
- Unknown: whether Artemis loads locally since the pagefile change of 11-29 (no local load recorded since).

## Rows

### A. Tonight, CPU, this session
- A1 Commit plans 87, 88, this doc, `docs/onboarding/` (home-server mention removed first), the `.claude/CLAUDE.md` status row.
- A2 Integration branch `v3.0-93-int` from master: merge `v3.0-91-3`, `v3.0-80-backoff`, `v3.0-86-g1`. One `npm run gates -- --full`
  (G1 touches the stored blob: `rollbackReplay.property` must be green). Merge to master, push, `npm run build && npm run stage &&
  npm run plugins:install`. Why: G1 stops ST dropping saves (809 dropped of 93 boundaries at 7 MB); 80.3 cuts stall re-checks.
- A3 Playtest scoreboard (`scripts/debug/so-playtest-score.mts`), reusing `so-journal` export, `so-voicing-score`, the boundary log:
  - deterministic, per session: round time (p50/p90, first reply), transitions with lag in replies, empty/thought-only replies,
    cross-voice trims, flags, judge fallback count, save losses;
  - a labelling pack for another model (Opus via opencode; Sol if not rate-limited) with plan 87's five categories (invented names,
    lore contradictions, out of character, continuity, place/beat mismatch) plus plan 70's (transition right/wrong, guidance ignored,
    acted for me); output to so-sessions, counts only to the owner.
  - Test: `scripts/debug/*.test.mts` on a recorded 11-29 chat export.
- A4 Rename profile "Artemis RunPod RP" to "Artemis Local RP" in the owner's ST (it points at 18888). Owner OK needed (install-wide).

### B. Tonight, GPU (owner's 3090: needs the owner's OK)
- B1 Smoke on a lane (never lane 0): controller start, Artemis load, one real turn. Proves the local load after the pagefile change.
- B2 Round time, 10 turns each on an adolion-fresh lane: defaults vs the lean profile (C2). Feeds C2 with a number, not a guess.

### C. Owner decisions before playing
- C1 Judge: top up TypeSafe, or play on fallbacks. Claude: top up if it is cheap; otherwise fallbacks are fine for this session and the
  scoreboard says so.
- C2 Profile for session 1:
  - (a) defaults minus images (Claude's pick: what 88 builds on is what gets measured; images cost a model swap and +25-35 s a turn and
    the image track is on hold);
  - (b) lean: also off living director, branching, road-ahead, rumors, meanwhile, character life/agendas, polish shadow.
  Thinking and inner voice stay on in both.
- C3 Story: the first hub, new chat, Start pane.

### D. Tomorrow
- D1 Freeze: no `stage`, `plugins:install`, ST restart or GPU use by any session from the owner's start until they say done. Message
  both other sessions (owner OK).
- D2 Owner plays per `docs/onboarding/playtest.html` (30-50 turns, swipe, Flag, session card).
- D3 After: journal export, A3 scoreboard, labels by another model, triage as INVENTORY rows (keep / fix / remove). No new plan docs.

### Low-hanging fruit seen, not for tonight
- Campaign character names sit in tracked files of this public repo (`scripts/debug/saga-review.py` and harness fixtures): move to
  so-sessions or the campaign repo. Own task.
- INVENTORY header recount (stale since 11-28).
- Prune 214 merged branches (owner decision).
- Move home-server notes out of `C:\dev\CLAUDE.md` (65 KB loaded in every session here).
- 84 finding: no chapter seal in 51 turns. Watch for it in the playtest instead of fixing blind.

## Owner decisions 2026-12-12 (~21:30 -03)
- C2: **defaults with images** (not Claude's pick (a)). The images session prepares the image path tonight; the playtest measures it.
- C1: wait for plan 92 (in progress in the older session); the owner prefers the **local** judge option. If no calibrated local judge
  lands tonight, the session runs on fallbacks and the scoreboard says so.
- B: GPU tonight OK (3090). Shared with the images session tonight: coordinate before loading Artemis.
- D1: message both other sessions (done 2026-12-12).

## Unresolved questions (owner)
- A4 rename OK (not answered; not done).

## Gate record
