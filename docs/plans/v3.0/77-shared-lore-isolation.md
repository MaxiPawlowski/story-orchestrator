# v3.0 plan 77: curator patches leak between playthroughs (from plan 75, 2026-12-05)

Source: `75-playtest-review/A-continuity.md` A2. The old chat's curator patched entries of the campaign's per-run state lorebook in place; all 329 fresh-chat member prompts then carried the old playthrough's events as current state (no reply used them yet). Only curator-created entries are chat-stamped (`stagecraft/createdStamp.ts`); patches to existing entries are shared by every chat that plays the story.

Options (owner decides):
- (a) per-chat overlay: curator patches stored in the chat's own state and applied to the scan copies of that chat only (like the created-stamp filter in `storyLore.ts`); the book file stays as authored. Claude's recommendation.
- (b) stamp patched entries with the writing chat and hide them elsewhere.
- (c) Repair row only.
Then restore the affected book from the campaign build (backup of the owner's copy first to `C:\dev\backups\story-orchestrator\`).

Status: MERGED 2026-12-05 (branch `v3.0-77-overlay`, merged by fast-forward push to master). Commits: 61761b042 (overlay + tool), 02ad7c4dd (compact guide topic), 6256070e6 (ownership census rows, legacy-free tool names), 831d970e0 (curator create scenarios on the overlay), 32f51364b (arrival golden), master merges e7ce78870, 25284e2e5, 16b79bfc9, 98443303e. Owed: the owner's migrate run, real-model curator check, `live-v28-11-create` on a model lane. Option (a), owner decision 2026-12-05 (plan 75 §Owner decisions item 1).

## Decisions (2026-12-05, Claude)

- D1. The overlay lives in `extras.stagecraft.overlay` (rows: book, uid, title, content, on/off, keys and `created` for new entries), persisted with the chat blob; Restart clears it with the rest of the extras. A row equal to the book file's text is dropped, so an author edit to an entry this chat no longer overrides shows through.
- D2. Seam: the curator writer, the curator scope read and the lore creator use `overlayHost` (`runtime/loreOverlay.ts`) over the book host, selected in the lazy `stagecraftKit` when `StagecraftCoordinatorDeps.overlay` is given (production wiring always gives it, `managerWiring.ts`). The writer contract (write-ahead, compare-and-set revert, protected spans, `isCuratorWritable`, secret refusal at apply time, journal, review cards, near-duplicate warnings) is unchanged and runs against that host; existing coordinator tests keep exercising it against a plain host.
- D3. Scan: `storyLore.ts` applies the owned chat's rows after the story books are appended, on the same first `WORLDINFO_ENTRIES_LOADED` observer (lazy `loreOverlayHost.ts`): patches by world + uid in every array (also a book selected globally or bound to the chat), creates as new entries of a scanned book from ST's entry template. A chat that does not own the story gets nothing.
- D4. Creates become overlay entries too (uids from 1,000,000), no longer stamped: one mechanism, no curator file writes at all. The `so:created` scan filter, `foreignStamped` refusal and the created-entry reaper stay only for entries an older build wrote into a book; remove them once the owner's books are migrated (row below).
- D5. No migration in the product (no-compat rule). One-time tool `scripts/debug/so-lore-overlay.mts migrate --chat <id> --book <name> --build <file>`: dry run by default; `--write` refuses while ST answers (`--st-url`, default :8000), refuses unstamped entries only in the installed book unless `--adopt-unstamped`, backs up the book and the chat file to `C:\dev\backups\story-orchestrator\lore-overlay-<time>\`, writes the differing entries (text/switch) as the chat's overlay rows and this chat's stamped created entries as overlay entries (stamp dropped), then writes the build over the book. Entries stamped for other chats are reported and dropped (kept in the backup). Other changed fields (keys, order, ...) are reported, not carried. Output names uids only (`--verbose` adds titles). NOT run against the owner's ST: the owner runs it after review.
- D6. Main bundle: +174 B over master at the time; 1,226,157 / 1,300,000 B after the bundle-trim merge; all overlay code is lazy.

## Open

- ~~Remove the stamp filter, `foreignStamped` and `createdReaper` after the owner's migration~~ DONE 2026-12-07 (record below).
- `live-v28-11-create.json` (model lane) updated to the overlay view but not re-run: needs a model lane.
- Real-model curator check (the live checks used scripted curator replies).
- Owner runs `so-lore-overlay.mts migrate` against the owner's ST after review.

## Gate record

- 2026-12-05, worktree `C:\dev\so-77-overlay`, owner's CPU (local gates allowed by the owner).
- `npm run gates:quick` on 16b79bfc9 (master 37626072c merged): green in 219 s (typecheck, typecheck:test, lint, jest related, defect replay 32 of 32 killed).
- `npm run gates` on 16b79bfc9: RED at `test`, one failure, `studio/arrivalEquivalence.test.ts` (the arrival golden lacked `v28-35-curator-create.json#1`, the second `import_story` the rewritten scenario adds). Fixed in 32f51364b (one golden line).
- `npm run gates` (no `--resume`, Storybook included) on 32f51364b: green. build, typecheck, typecheck:test, debug:typecheck, lint, test (13,012 passed, 6 skipped), test:debug, test:replay, test:plugin (1,228 passed), test:release, test-storybook:ci all ok. Main bundle 1,226,157 B. Then master 25809e9b6 (INVENTORY only) merged as 98443303e and pushed.
- Earlier full run on the pre-merge tree was RED from a full C: (ENOSPC); its non-disk findings (ownership census rows, legacy-free scan on the tool names, stale story index copy) were fixed in 6256070e6.
- Live, no-model lane 77, frozen branch bundle, scripted curator replies (plumbing, not a real-model gate): manual check (chat A's applied rewrite in its overlay, book file authored, A's scan patched, chat B's scan authored, A's patch kept after reload and reopen); `so-scenario run test/scenarios/v28-61b-created-scope.json --sandbox` ok (30 steps); `v28-35-curator-create.json` ok (33 steps). `live-v28-11-create.json` needs a model lane: not run.
- Tool: dry run and `--write` on a scratch copy of lane 30's chat and curator book: 3 rows moved, rest of the chat file byte-identical, book equal to the build, second run empty, refused while that lane's ST answered. Dry run (read only) against the owner's playtest chat `2026-11-30@20h02m55s311ms` and its curator book: 13 installed / 13 build entries, 3 overlay rows (uids 1, 2, 4), 0 created, 0 foreign, 0 unstamped, 0 restored, 0 other fields. Not written: the owner runs `--write` after review.
- Real-model curator gate: NOT green (not run).

## Gate record: stamp removal (2026-12-07, Claude)

- Precondition: owner's migrate ran 2026-12-06 (backup `C:\dev\backups\story-orchestrator\lore-overlay-2026-12-06T13-15-48-077Z`); 0 owner ST lorebooks and 0 campaign build books contain `so:created` (checked by the caller).
- Branch `v3.0-77-unstamp`, worktree `C:\dev\so-77-unstamp`, commits 8240ec1d5 (removal) and c2166c6dc (lorebook-writers census evidence).
- Removed: `stagecraft/createdStamp.ts` (+test), `runtime/createdReaper.ts` (+test), `runtime/curatorForeignStamp.review.test.ts`, `storyLore.ts` `withoutForeignCreated`, `scope.ts` stamp filter (`entriesForScope` lost its chat arg), `CuratorWriter` `foreignStamped` refusal + `keepStamps` + `owner` dep, `chatOwner` coordinator dep, the created-entry reap popup in `mirrorReaperUnit.ts`/`mirrorReaperHost.ts`. The mirror-book reaper and its popup stay, so `settleReapPrompts` stays. `so-lore-overlay.mts` kept: it carries its own stamp regex and builds without the module.
- Main bundle 1,226,643 -> 1,225,155 B (-1,488).
- `npm run gates:quick` on 8240ec1d5's tree: green in 341 s.
- `npm run gates` (local CPU, owner allowed while Vast is down): run 1 on 8240ec1d5 RED at `test` (`lorebookWriters.guard` cited `keepStamps(`; fixed in c2166c6dc). Runs 2 and 3 on c2166c6dc (default jobs) RED only on load flakes: Storybook play timeouts (15 s) in unrelated stories, `childTree.test.mts` wrapper-kill test. Run 4 on c2166c6dc, `npm run gates -- --jobs 2` (no `--resume`, Storybook included): all green in 870 s; test 13,009 passed / 6 skipped, Storybook 1,232 passed, test:debug, test:plugin, test:replay, test:release, typecheck, typecheck:test, debug:typecheck, lint, build ok.

### Real-model re-check after the stamp removal, 2026-12-07 (Vast 64420351 GPU0, lane 38)

Claude. The 2026-12-06 greens (plan 84, lane 36) predate the stamp/reaper removal (c2166c6dc); re-run on master's staged bundle
9b8fdd78 (built after c2166c6dc), Artemis 31B v1.1 at 18088 for every role, judge on:
- `node scripts/debug/st-lanes.mts run 38 -- scripts/debug/so-scenario.mts run test/scenarios/live-v28-11-create.json --sandbox`:
  **GREEN**, 29/29 steps, ~7.5 min. Guards held (unmeasured name dropped, kept-out entries refused); real lore pass proposed 2
  create cards, both waited; the accepted card was written at the boundary and reached 1 of 1 later prompts. The fixture's own note:
  real reads left the names in too few facts rows, so its scripted read adds facts to make the pass eligible (the pass itself is real).
  Cleanup ok, residue swept (the fixture's own book), nothing leaked.
- `... so-scenario.mts run test/scenarios/live-curator-write.json --sandbox`: **GREEN**, 15/15 steps, ~2 min. The model chose
  `rewrite`; overlay row written, book file unchanged, the overlaid entry in 1 of 1 later prompts.
- Evidence: `C:\dev\so-lanes\38\debug\l38\77cur\run.log`.
