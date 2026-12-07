# v3.0 plan 79: player surfaces (from plan 75 review, 2026-12-05)

Source: `75-playtest-review/E-player-surfaces.md`.

Rows:
- 79.1 Stale "Recently" (75 E3), false "Retrying." after reload (75 E1/E2), "Still working" copy after the reply (75 E5), raw check degrees in What changed (75 E4), flat trend arrow (75 E7). BUILT on `v3.0-75e-surfaces` b6ccc44a4, gates owed (Storybook too).
- 79.2 Empty public stats (10/13 "—") and labels foreshadowing unreached arcs (75 E6). MERGED (Claude 2026-12-05, owner decision 10 of 75): `v3.0-79-stats` 9fde74a67, full `npm run gates` green on 9fde74a67 (local; 11/11 steps, 536 s). A public stat nothing has written yet is hidden on every player surface (stat sheet, meters panels, Stats tab) until its first write; Author view keeps it as —; an explicit `hide_when_empty: false` keeps the — row; a meters panel with buttons stays visible when all its stats are hidden; narrator sheet prompt unchanged (it already dropped — rows). `runtime/gameSheet.ts` `sheetItem(..., keepUnwritten)`, `runtime/widgets.ts`; test `runtime/emptyStatsHidden.test.ts`; guide sentence (game layer).
- 79.3 Docked sheet overlaps ST's pinned right panel, only 3/9 tabs visible; phone VN half snap 111 px (75 E11/E12). BUILT on `v3.0-79-sheet` be0991c57 + 5d868b8a8 (worktree `C:\dev\so-79-sheet`), gates owed (Storybook too).
- 79.4 Inline timeline attaches 4.6-9.3 s after opening a long chat (75 E13). BUILT on `v3.0-79-inline` d68da183f (worktree `C:\dev\so-79-inline`), gates owed (Storybook too).
- 79.5 HUD names a checkpoint the chat has left (75 E10): graph lag, plan 75 B.
- 79.6 Canon/Memory say "The player ..." in third person (75 E8): BUILT on `v3.0-79-canon` 7198a7ccd (worktree `C:\dev\so-79-canon`), gates owed. Authoring instruction shown as a trait chip (75 E9): campaign-side, not built here.
Owner questions: answered 2026-12-05 (75 owner decisions 8, 9, 10): rows 79.9, 79.10, 79.2.

## 79.3, 79.4, 79.6 build record (Claude, 2026-12-05)

Verified on no-model lane 85 (images/sprites off, owner's fresh chat, 466 messages), frozen bundle of a local merge of the three
branches (`C:\dev\so-79-verify`, detached, not pushed). Lane stopped and `restore-model 85` run. Screenshots: gitignored
`test/sessions/evidence/playtest-review-2026-12-05/E2/` (campaign text: owner must not open them).

- 79.3 `runtime/panelGeometry.ts` `sheetDock(..., rightEdge)` returns a `right` offset: the dock sits left of ST's right panel
  (`#right-nav-panel`, measured by its box, watched by class/style/size), `sheetCeiling`: in VN mode (`body.waifuMode`) snaps and the dock
  top measure from the top bar, not the chat box in the lower 40 vh. `styles/sheet.css`: tabs wrap in dock and window modes.
  - Lane, desktop 1898x926, VN + pinned panel: sheet x 1092-1472, panel from 1472 (no overlap), 9 of 9 tabs visible (4 rows).
  - Lane, 390x844 VN: half snap 338 px (was 111). Phone tabs still scroll behind the fade mask (kept: vertical room).
  - Not fixed: the story card clipped in VN on the phone (75 E12, 214 px): it lives inside `#sheld`, which VN mode sizes to 40 vh.
  - Tests: `panelGeometry.test.ts` (E11/E12 cases); stories `DocksLeftOfThePinnedRightPanel`, `DockShowsEveryTab`,
    `PhoneVnModeMeasuresFromTheTopBar`.
- 79.4 Profiled (CPU profile + in-page marks, reload then `open-group`). Cause: the layer was a `React.lazy` chunk whose first mount
  suspends; the retry is a low-priority task queued behind the chat-open work (sprite cast load, backdrop, chat saves, a second story load),
  so the host attached 2-7 s after the snapshot was ready. Fix: `utils/preloaded.ts` loads the inline and in-chat chunks when the inline
  root mounts; `components/inline/InlineMount.tsx` (moved out of `index.tsx`, which hit the S3 file budget) reads them and the snapshot
  with `useSyncExternalStore`, so a ready notify renders the layer at once.
  - Before (master build): first message -> host 8.0 / 2.7 / 6.2 s; ready -> host 7.2 / 2.0 / 4.8 s; `attachTimes()` tail 6.4-8.8 s.
  - After: first message -> host 0.84 / 0.80 / 0.84 s; ready -> host 0.07 / 0.06 / 0.06 s; `attachTimes()` tail 0.8-1.9 s.
  - Main bundle 1,299,435 B (+824 over master; 565 B under the 1,300,000 budget).
  - Found, not fixed (cost before `ready`, owner call or a later plan): 1,006 quality macros registered through ST's deprecated
    `MacrosParser.registerMacro` (a console warning per call, ~0.9 s per story load); the sprite cast loads with sprites off (~0.4 s);
    `memoryInjector.update` ~1.2 s on the second story load; the save watcher `JSON.parse`s every full chat save body.
- 79.6 `narrative.ts` `inPlayerVoice`: on player surfaces "the player" (with "character", possessive kept) reads as the persona's name:
  canon ("The story so far"), chapter lines, `memoryShown` (Memory tab, story card, player memory panel). Author view, prompts and
  stored text unchanged; no persona name = unchanged.
  - Lane: raw canon has 3 and raw memory 4 rows with "the player"; player canon, chapter lines and 337 shown memory rows have 0.

Decisions (Claude, 2026-12-05):
- 79.6 uses the persona's name, not "you": "The player is ..." -> "You is ..." breaks agreement; the name keeps the extractor's grammar.
  Model prompts untouched (brief).
- 79.3 VN mode measures the sheet from the top bar: the sheet may cover the sprite area; the half snap still keeps the last-reply cap.
- 79.4 kept the lazy components as the fallback when a preload fails.
- 79.4 at integration (Claude, 2026-12-05, batch 3): `InlineMount` is itself the lazy chunk (`index.tsx` `lazyRetry`, rendered when
  the inline root mounts, before `ready`) and imports both layers statically; `utils/preloaded.ts` removed. Same effect (no suspend at
  `ready`), main bundle 1,300,708 -> 1,299,763 B with 79.3 and 79.6 merged, budget unchanged. Not re-profiled live (no ST on this run).

Local checks: `npx jest` on panelGeometry, hereNow, preloaded, playerVoice, `--findRelatedTests` narrative + snapshotBuilder (241 suites,
2,925 tests) and the architecture / styleTokens / kitAdoption / lazyHarness / codeHealth / oneBuild / ownership guards: green.
`npm run typecheck`, `npm run typecheck:test`, eslint on changed src: clean. **Gates owed** (`npm run gates` on Vast, Storybook
included) before merge.

## 79.7 build record (Claude, 2026-12-05)

Commits on `v3.0-79-load`: 7b732500d (macros), c446f7d98 (sprites), 9ecd9f76c + 1de38135d + 786051b17 (memory injection), fd55da33d (save
watcher), b19ada9a9 (code health), 5fbce1b90 (error-copy inventory), f70c40a6f (lazy runtime macros, start epoch).

Measured on no-model lane 85 (owner's 466-message chat, group 1792043986971, images/sprites off), frozen bundles, reload then
`open-group`, in-page timing (no profiler) plus CPU profiles for attribution. Lane stopped and `restore-model 85` run.
- Macros: `stHost/macroEngine.ts` `plainMacroSeam` registers through the new engine's `macros.register` / `macros.registry.unregisterMacro`
  while `experimental_macro_engine` is on (MacrosParser kept for the legacy engine and the flip re-arm). Before: 1,153 `[DEPRECATED]
  MacrosParser` warnings per load, `#logDeprecated` 0.4-0.53 s in the profile. After: 0 warnings, registry registration 25 ms; live check:
  `{{story_title}}` resolves, 1,006 `story_quality_*` and 1,154 `story_*` macros in the registry.
- Sprites: `sprites/stage.ts` `reload` loads no cast while sprites are inactive and reloads when the activation changes. Before: cast load
  (content hash, image decode, fingerprints, sprite lists) ~0.4-0.5 s; after: none (ST's own expressions extension still ~0.2 s).
- Memory injection (5 `update` calls per open): evidence prepared once per scoring pass, cached tokens/row words (`boundedMemo` in
  `memory/similarity.ts`), narrator name matcher memoised by roster and text, `nameMatcher` skips a pattern whose first word is absent,
  delivery mines one member, `resolveGroupMemberId` reads the context once. Before (master): 323-435 ms per call, second call 1.07-1.5 s,
  5 calls 1.8-2.6 s. After (pre-merge build, idle machine): 82-155 ms per call, second call 321-744 ms wall (CPU 100-190 ms in its own
  profile; the rest was the first narrator scope), 5 calls 0.6-1.1 s. Post-merge runs ran at 100% CPU from other programs (ready 50-90 s),
  not comparable.
- Save watcher: lazy `stHost/saveHead.ts` reads the chat id and empty-or-not from the body head/tail; a full parse runs only for an empty
  save, an unknown shape, a refusal record, or before the chunk loads. On the 11.5 MB body (9.7 MB is the story blob): full parse 85 ms,
  head read 1.6 ms per save. Defect replay row `save-binds-late-empty-save` points at the new line and is killed.
- Main bundle: 1,296,657 B after the master merge (master + branch was 1,301,051 before `runtime/macros.ts` went lazy).
- Gates: `npm run gates` (no --resume) in the worktree: `gates: all green in 1021.6s`. Earlier full runs were red on a real miss
  (error-copy inventory, fixed 5fbce1b90), an empty lint exit, a GPU-broker test reading this machine's RAM, a stale gitignored campaign
  story index (refreshed from the main checkout) and one git failure at startup.

Decisions (Claude, 2026-12-05):
- Runtime macros (`runtime/macros.ts`, quality macros) load as a lazy chunk at start: master had 201 B of budget left. A start epoch drops a
  late chunk from a stopped start; the same guard now covers the lazy chapter macros, which double-registered on stop+start.
- A story macro value that throws reads as "" through the new engine, as ST's MacrosParser bridge did.
- Save head relies on ST's header ending `"user_name":"unused","character_name":"unused"}`; any other shape takes the full parse.

New rows (Claude 2026-12-05, from the 79 build report):
- 79.7 Story load cost: 1,006 quality macros registered through ST's deprecated macro call (a warning each, ~0.9 s per story load); sprites load while switched off (~0.4 s); memory injection update ~1.2 s on the second story load; save watcher parses the whole chat on every save. BUILT on `v3.0-79-load` (worktree `C:\dev\so-79-load`, head f70c40a6f, master merged in at ebd70931f), full `npm run gates` green; not merged. Record below.
- 79.8 Phone + VN mode: story card cut off (ST limits the chat column to 40% height). BUILT on `v3.0-79-card` (Claude 2026-12-07), record below.
- 79.9 No HUD chip for a routine stall re-check (75 E1, owner decision 8). MERGED (Claude 2026-12-05): `v3.0-79-chips` d23057147, full `npm run gates` green on d23057147 (local, owner rule 2026-12-05; 11/11 steps, 399 s; main bundle 1,226,336 B). `pipeline.ts` gives the re-check status `quietUntil` = oldest open re-check's `scheduledAt` + `RECHECK_CHIP_MS` (60 s); `HudStrip` hides the chip before then (a timer re-renders at the minute) unless a rollback chip applies. Story card and Play keep the sentence. A failed read is the `error` state (`scheduler.lastError`), whose chip shows at once; a read stalled past its 120 s bound keeps its chip. Test `runtime/hudQuietChips.test.ts`; stories `RoutineRecheckHasNoChip`, `RecheckOpenPastAMinuteShowsTheChip`.
- 79.10 No HUD chip for side work after the reply (75 E5, owner decision 9). MERGED (Claude 2026-12-05): same branch and gate as 79.9. Snapshot `replyPending` (= a loud generation open); `busyText(jobs, now, side)` drops "Updating the story" from the HUD when no reply is pending; the story card shows it (`#so-hud-card-busy`). Setup, picture and notice lines unchanged. Story-card copy moved to lazy `runtime/hudCardCopy.ts` (bytes). Stories `SideWorkAfterTheReplyStaysInTheCard`, `SideWorkWhileTheReplyIsPendingShowsTheChip`.
  - Decision (Claude 2026-12-05): "reply pending" is the open outermost loud generation (`setGenerationOpen`), not "last row is the player's": a talk-control silence would otherwise keep the chip up.

## 79.8 build record (Claude, 2026-12-07)

- Cause: `#so-hud-card` is `position: absolute` inside `#so-hud-root` in `#form_sheld` in `#sheld`; `#sheld` has `overflow-x: hidden`
  (so it clips vertically too) and VN mode (`body.waifuMode`) sizes it to 40 vh, so the card was capped at sheld top minus the HUD
  (214 px in 75 E12) and scrolled.
- Fix: `components/drawer/hudCardPlace.ts` `cardPlace(anchor, clipTop, barBottom, splitStage)` (lazy, with the card) reuses 79.3's
  `sheetCeiling`: in VN mode with the top bar above the chat column the card is placed `data-place="stage"` = `position: fixed` at the
  HUD's left/top (`translateY(-100%)`, top rather than bottom because ST's `<html>` is the fixed containing block and has 0 height on the
  phone), room measured from the top bar; otherwise unchanged (`column`, room from `#sheld`). The card may cover the sprite area, like the sheet.
  No main-bundle change (`dist/index.js` 1,226,643 B, the card is a lazy chunk).
- Tests: `hudCardPlace.test.ts` (5); story `Drawer/HudCard PhoneVnModeShowsTheWholeCard` (390x844, fake top bar + 40 vh `#sheld`: placed
  `stage`, top above the column, no inner scroll, hit-testable at its top).
- Live: no-model lane 30 at 390x844, VN on, images/sprites off, frozen bundle of the branch, a test fixture story (`character-life`) in a
  new chat of group SO-Open-Stretch-Curve. Card `stage`, 208 px natural height unclipped; with a 200 px filler injected 413 px tall,
  top 312 vs `#sheld` top 506, max-height 420, every probe point hit-tests the card. Screenshots `C:\dev\so-lanes\30\debug\screenshots\
  79-8-card-phone-vn.png` and `79-8-card-phone-vn-tall.png`. Lane stopped, bundle route off.
- Gates: `npm run gates -- --serial` (no --resume) in `C:\dev\so-79-card`: `gates: all green in 1275.1s` (11/11, Storybook included).
  Three earlier parallel runs were red only on load timeouts while the machine sat at 100% CPU from other programs (test:debug
  childTree 30 s window, test:plugin imageCache 5 ms timeout, jest startupWiring 30 s/5 s timeouts, Storybook TrophyShelf/SnowNight
  15 s smoke timeouts; each passes alone) and once on a real story bug (the story set `waifuMode` in a layout effect that runs after
  the card's measure; fixed with a state initializer).

Decisions (Claude, 2026-12-07):
- Fixed placement only in VN mode with the top bar above the chat column; desktop and normal phone layout keep the absolute card.
- No bottom sheet for the card under 768px: the card is a glance surface, and the room above the HUD already fits it once it can leave
  `#sheld`.
- Merged master ee6010b48 (77 unstamp + 79.8): `npm run gates -- --jobs 2` all green in 624.8 s, Storybook included, no --resume (Claude, 2026-12-07).

## Live check 2026-12-07 (Vast 64420351 GPU0, lane 38)

Claude, 17:31-18:58Z. Real model, real generation, player view, no debugResponse.
- Setup: `node scripts/debug/adolion-fresh.mts seed 38 --stop` (exit 0, `problems: []`, staged master bundle b58a922e, not rebuilt),
  `node scripts/debug/st-lanes.mts pod 38 8 --pod-id vast-64420351-gpu0 --from-local`, the 9 URLs at 18890 moved to 18088 in the lane
  copy (14 of 14 loopback URLs now 18088; Artemis 31B, 2 slots x 32768), images off, sprites off (default), no ComfyUI call. The seed
  strips the owner's chats, so the long chat of 75 E (`2026-11-30@20h02m55s311ms`, 465 messages, from lane 35's copy) was copied into
  the lane's re-created Saga group (same 125 members, its `disabled_members` copied). `st-lanes start 38`; probe PONG 0.7 s.
- Play: 14 player turns through `#send_textarea` + `#send_but` (neutral lines, no campaign names), 20 replies, 1 empty reply (kept
  after the automatic retry, then a manual swipe), chat 466 -> 500 rows, 20 real read audits. Turn 97-363 s (mean 162-210 s; ~31k-token
  prompts). A 2 s page poller (`l38/poll.jsonl`, 1,364 samples) recorded snapshot pipeline/busy/replyPending and the HUD chip.
- Evidence (lane, private, campaign text on screen): `C:\dev\so-lanes\38\debug\l38\` (scripts, poll, turns, payloads, prefix reports),
  screenshots `C:\dev\so-lanes\38\debug\screenshots\l38-*`.

Results:
- 79.1 PASS. Idle after open and after a reload: card, Play status and HUD read "Following along.", no "Retrying." with nothing queued
  (E2), on 3 surface sweeps (`l38/surfaces.mts` t0/t1/t2: HUD, story card, Play + its 9 tabs): "Recently" 0, raw check degrees
  (`: miss|weak|strong|success|failure`) 0, "Still working" 0, flat arrow 0. The busy copy reads "Updating the story · Ns".
- 79.2 PASS. Stats tab shows 2 written rows, 0 "—" rows (75 E6 had 10 of 13 "—"), no trend arrow.
- 79.3 PASS. Desktop 1898x926, VN on, right panel pinned and open: sheet `dock` x 1092-1472, panel from 1472 (overlap 0), 9 of 9 tabs
  visible. Phone 390x844 VN: half snap 338 px. Screenshots `l38-layout\79-3-*.png`. (With the right panel still pinned at 390 px it
  covers the HUD; unpinned for the phone run.)
- 79.4 PASS (live re-profile, the owed row). `l38/prof.mts` (CDP cache off, reload, wait for the runtime, `st-navigation open-group`,
  MutationObserver marks), 9 runs on the 465/500-row chat: first `.mes` -> first `.so-slot` host 488-549 ms (before fix 2.7-8.0 s,
  after-build lane 0.80-0.84 s); open -> first message 3.5-3.8 s; inline line present 4.0-4.4 s after `open-group` starts.
  `attachTimes()`: last three samples 0.47-1.43 s; the first sample is 6.5-6.9 s on every run: it counts from a rebuild queued before
  the chat's messages render (the open itself takes ~3.6 s), not from the first message, so it is not the 75 E13 lag.
- 79.6 PASS. Raw memory text "the player" 57 mentions at open, 72 after the session's real reads; Memory tab / shown memory rows
  (337, later 242) 0, narrative (canon/chapter lines) 0.
- 79.7 PASS (load cost). 0 `[DEPRECATED] MacrosParser` warnings on page load and on opening the chat (9 runs; was 1,153 per load).
  One console error per load: a 503 resource (lane server plugin endpoint, not this extension's code path; not investigated).
- 79.8 PASS. Phone 390x844 VN: story card `data-place="stage"`, top 455 vs `#sheld` top 506, 267 px, no inner scroll, hit-tests at
  its top. Screenshot `l38-layout\79-8-phone-vn-card.png`.
- 79.9 PASS for fresh re-checks, BUG with a stale one (below). Fresh re-checks (scheduled during the session): 119 samples inside the
  60 s window, 0 with the "catching up…" chip; 163 samples past it, chip shown once nothing outranked it.
- 79.10 PASS. HUD chip "Updating the story" while a reply was pending: 407 of 424 samples with side work >= 10 s. After the reply with
  side work >= 10 s: 43 of 46 samples no chip; the other 3 were each the single sample right after the flip (gone by the next, <= 3.4 s).
  Story card opened after a reply with 13 s of side work: HUD chip none, `#so-hud-card-busy` "Updating the story · Ns"
  (`l38/cardbusy.mts`, screenshot `l38-79-10-card-busy.png`).
- 79.5 not in scope (graph lag, plan 75 B).

Bug found (not fixed here):
- B1 stale re-check event resurfaces with an immediate chip (79.1 E2 + 79.9). The chat carried one unresolved reconciliation event
  scheduled 2026-12-01T12:42Z (boundary 321, 2 keys). `pipeline.ts` (lines ~196-202) counts an open event whenever the scheduler has
  any read queued or in flight, and sets `quietUntil = scheduledAt + 60 s`; for a 6-day-old event that is long past, so every ordinary
  per-turn read showed "catching up…" in the HUD and "Catching up — re-checking recent scenes." on the card at once, for 4 turns
  (276 samples, 153 with the chip visible; quietIn -537 s), until a read happened to resolve its keys at turn 4. Fresh events behave.
  Screenshot `l38-bug-stale-recheck-chip.png`. Candidate fix: ignore (or re-stamp) an open event older than the current session /
  the read window when computing the state, or resolve such events on hydrate.
