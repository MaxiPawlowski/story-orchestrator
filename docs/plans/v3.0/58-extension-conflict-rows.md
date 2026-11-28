# v3.0 58 — Extension conflict rows (WorldsApart, Deslopper rewrite, Deep Swipe) + editor link

Status 2026-11-27: G1-G8 BUILT on `v3.0-58-conflicts` (merged `1edf73a82`). 2026-11-28: H3 BUILT on `v3.0-57-58-rest` (unmerged); see Gate record. Planned 2026-11-15. Source: `56-harvest-2026-11-15.md` §G and §H3. CPU only.

## Why

Three extensions in the 11-15 harvest change what SO relies on: the WI scan copies, saved reply text, and the last-message
boundary. A player who installs one sees SO misbehave with no reason given. The existing pattern names it once in Repair.

## What exists

- `services/stHost/extensionConflicts.ts`: `KNOWN_EXTENSIONS` rows `{id, folder, settingsKey?, on}`. Loaded = manifest found
  and folder not disabled.
- `runtime/extensionConflicts.ts` `applies(story, id)` narrows a row to stories it affects.
- Check registry rows carry consequence + player copy (`checksRegistry.test.ts` needs a firing fixture).
- Patterns to copy:
  - `nemo-lorebook-spacing` rewrites scan copies;
  - `recast-autorun` rewrites saved replies.

## Rows

### G1 `worldsapart` (degrades; story has lorebooks)

- At `WORLDINFO_ENTRIES_LOADED` on a scan it owns, WorldsApart:
  - blanks every keyword entry's keys;
  - sets `ignoreBudget`;
  - deletes unselected entries from `activated` at scan-done.
- Source: `extension-research-2026-11-15/worldsapart.md` P1.
- This breaks:
  - scan-mode gating (`scanGatePlan`);
  - story-lore append (`storyLore.ts`);
  - the foreign-created filter;
  - late lore (`lorePlacement.ts`);
  - exclusive lore-select.
- `on`: loaded. The settings key and the "enabled" flag are verified against the clone by reading only, never running it
  (SECURITY.md: CAUTION, server plugin optional).
- `applies`: `hasLorebooks(story)`.
- Copy: "Another extension chooses which lore is sent; this story's lore gating may not apply."
- Also verify `storyLore.ts` and scan-gate counters stay idempotent when ST runs extra scans (WA triggers more than one).
  Fixture: two `WORLDINFO_ENTRIES_LOADED` calls for one generation.

### G2 `deslopper-rewrite-saved` (degrades; opt-in mode only)

- ST Deslopper's rewrite mode edits saved replies. SO reads that as a silent rewrite and rolls back from the earliest edited
  message (v2.8 69 K8).
- Source: `st-deslopper.md` line 141.
- `on`: the extension's rewrite-saved setting is true (read its settings key; default off). Display-only mode stays silent.
- Copy: "Another extension rewrites saved replies; the story rewinds to the earliest one it changes."

### G3 `deep-swipe` (degrades) + fixture

- Source: `deep-swipe.md` P1.
- How Deep Swipe works:
  1. It truncates `chat` in place.
  2. It pushes a temporary `is_user` row (`extra.isDeepSwipeTemp`) and generates.
  3. It splices the old messages back.
  4. With auto-advance on, it sets the old message's `swipe_id`/`mes` with no event.
- `on`: `extension_settings["deep-swipe"].enabled` (default true).
- Copy: "Swiping an older message rewinds the story to it."
- Fixture base: `test/scenarios/v30-64-a2-older-render.json` (64 A2); append the deep-swipe steps after its control.
- No-model scenario reproducing the shape in page JS, expecting:
  - no boundary committed from the temp reply;
  - no persisted state read from the truncated chat;
  - exactly one rollback at the next boundary, only when the shown swipe changed.
- If the fixture shows a commit from the temp reply, add the one-line TurnBridge guard (ignore a render whose message carries
  `extra.isDeepSwipeTemp`).

### G4-G8 from the 2026-11-27 harvest (64 §C)

- G4 `echocore` (degrades): appends call/eavesdrop transcripts to the last reply in place and re-renders it. SO rolls back and
  re-reads that turn, taking the transcript as scene text; a swipe carries the old transcript into the new reply. Its
  `[Name, emotion]` tag injector is on by default.
- G5 `ejs-template` (degrades): ST-Prompt-Template runs our injected memory text (built from model and player lines) as EJS at
  generate time; its default `raw_message_evaluation_enabled` rewrites saved replies with no edit event.
  - While the row is on, emit `<%` as `<%%` in our injected blocks. 65 I4: make this always on while the extension is loaded,
    because model and player text would otherwise run as a template.
- G6 `story-tracker` (info): injects its own time and place at depth 1, which can contradict SO's story clock.
- G7 `ptmt-layout` (info): floating windows (z 10020) cover the story sheet (z 3500); it moves `#bg1` into `#sheld`, so backdrop
  placement depends on load order (64 A1).
- G8 `seeker-persona-stage` (info): Seeker UI draws a persona sprite in a body-level holder over our stage, because SO hides ST's
  holders (`stHost/sprites.ts:196-207`).
- Each row cites the clone file:line of the setting it reads (65 G13). Sources: `extension-research-2026-11-27/`.
- G3's scenario is 64 A2's scenario plus an "inject event" row (a chat row added with no turn event) (direct-ask P3, 65 O8).

### H3 Open a lorebook entry in ST's editor from Author view (1/S)

- Source: zTracker (MIT; pattern only).
- Author console rows that name an entry get an "Open in editor" link:
  - the curator/proposals card;
  - memory mirror;
  - the scan-gate drift row.
- The link opens ST's World Info drawer at that book and entry. Host access goes through a new `stHost/` function, closing our
  dialogs first (UI rule).
- Author view only.
- The ST host path (`world-info.js` editor selection) must be verified before building.

## Gates

- `npm run gates:quick` per row; `npm run gates` to close.
- G1-G3: each row's check-registry firing fixture plus a unit row in `extensionConflicts` tests.
- G3: its scenario on a no-model lane.
- H3: a live click on a lane (Author view).
- Never install these extensions to test. Hosts are stubbed by folder and settings key.

## Order, size

- G2, G1, G4-G8 → G3 (fixture first, on 64 A2's scenario) → H3.
- All S; G3 is S-M with the scenario.

## Unresolved questions

- None.

## Gate record

### G1-G8 rows, G5 guard, G3 fixture, 2026-11-27 (branch `v3.0-58-conflicts`, code commits 52adf8148, 40f5cdb52, f87ee262c, f0b5eb9c4)

Built: G1 `worldsapart`, G2 `deslopper-rewrite-saved`, G3 `deep-swipe`, G4 `echocore`, G5 `ejs-template`, G6 `story-tracker`,
G7 `ptmt-layout`, G8 `seeker-persona-stage`; the G5 template guard; the G3 TurnBridge guard; G3 scenario steps and the
inject-event row on 64 A2's scenario. Not built: H3 (editor link).

- Detection (`stHost/extensionConflicts.ts`): one `KNOWN_EXTENSIONS` row each, `folders` (a list now: EchoCore installs under
  three names), `settingsKey` (+ `formerSettingsKey` for Deslopper's earlier key spelling). Each row's comment cites the clone file:line
  for folder, key and default (65 G13); read only, nothing run or imported. Folder = repo name
  (ST `src/endpoints/extensions.js:122`).
  - G1 WorldsApart ddf262a: `worldsApart.enabled` default true (`extension/state.mjs:5,8`). Applies: story has lorebooks.
  - G2 ST Deslopper cc1c5b7: `st_deslopper.enabled && rewriteSaved` (`settings/settingsManager.js:8,11`, `st/cleaner.js:34-37`).
  - G3 Deep Swipe 806521a: `deep-swipe.enabled` default true (`config.js:16,41`).
  - G4 EchoCore 03fcd90: loaded = on (no master switch); folders `SillyTavern-EchoCore`, `SillyTavern-GPT-SoVITS` (README.md:107),
    `st-direct-tts` (theme CSS paths).
  - G5 ST-Prompt-Template 49bc7ed: `EjsTemplate.enabled` default true (`src/modules/ui.ts:6,58-62`); folder fixed by `ui.ts:128`.
  - G6 Story Tracker a5584b5: `story-tracker.enabled && injectToContext` (`index.js:47,118,125,864-865`). Applies: story has
    `life.clock`.
  - G7 PTMT f550d5f: loaded = on (`style.css:5157-5161` z 10020, `misc-helpers.ts:109-116` `#bg1` into `#sheld`).
  - G8 seeker 172667d: `personaSprites.enabled && showInGroups` (`persona-sprites.js:18,33,36,275-279`); the check also needs the
    story's sprites on.
- Checks (`runtime/checksExtensions.ts`): `worldsapart-lore`, `deslopper-rewrites-saved`, `deep-swipe-rewinds`,
  `echocore-appends`, `ejs-template-runs` (degrades, player); `story-tracker-clock`, `ptmt-layout`, `seeker-persona-stage` (info,
  player). Firing fixture rows in `checksExtensions.test.ts` and the complete fixture in `checksRegistry.test.ts` (Repair order,
  HUD count 18 -> 23 degrades); every player line passes `jargonIn`.
- G1 idempotency (`storyLore.test.ts`): two `WORLDINFO_ENTRIES_LOADED` passes over one scan, and a fresh clone (WorldsApart's own
  `getSortedEntries`), append and gate once each; `ScanGateProvider.apply` returns the same stats. Green before any change: no
  fix needed.
- G5 protection, verified by reading the clone:
  - PT evaluates every prompt message, extension prompts included: TC at `GENERATE_AFTER_DATA` (`handler.ts:174-198`), CC at
    `CHAT_COMPLETION_SETTINGS_READY` (`:200-209`), `evalTemplateHandler` per message (`:264`, `:298`); its chat filter regex does
    not cover extension prompts. Lore entries whose content starts with `@@` are decorators (`src/function/worldinfo.ts:901-904`);
    `@@if <js>` runs JS at `WORLDINFO_ENTRIES_LOADED` (`worldinfo.ts:846-858`, `handler.ts:75-131`).
  - `evalTemplate` returns the text untouched unless it contains `<%` (`src/function/ejs.ts:115-119`); the prompt pass sets no
    delimiter options. The vendored tokenizer is `(<%%|%%>|<%=|<%-|<%_|<%#|<%|%>|-%>|_%>)` (`src/3rdparty/ejs.js:61`): every token
    holds `<%` or `%>`, and code modes start only on `<%`-prefixed tokens (`ejs.js:860-880`).
  - `<%%` alone is not enough: it prints `<%` only when PT actually evaluates; with PT loaded but `enabled`/`generate_enabled` off
    (`handler.ts:180,206,220`) the model would read `<%%`. And a `%>` in our text outside literal mode is dropped
    (`ejs.js:881-889`) and can close a tag opened earlier in the same message (nesting pass `ejs.js:745-783`).
  - Chosen: `utils/templateText.ts` puts a zero-width space inside every `<%` and `%>`, before a leading `%` and after a trailing
    `<` (so no opening tag forms across the block edge); lore text also loses a leading `@@` (`@`+ZWSP+`@`). Our text then holds
    no EJS token whether or not PT evaluates; text with no delimiter is the same string (no prefix churn); idempotent.
  - Applied while the folder is loaded (65 I4), not on PT's own switch (`stHost/templateGuard.ts`): every story block
    (`setStoryExtensionPrompt`, held-text comparison on the written text), every host macro value and argument-macro handler
    (`registerHostMacro`), and memory mirror entries (`MemoryMirrorHost.loreText`, hash of the written text, so loading PT later
    rewrites them).
  - Unit rows: `templateText.test.ts` (6, the token regex copied from `ejs.js:61`), `templateGuard.test.ts` (3),
    `extensionPrompts.test.ts` (4), `memoryMirror.test.ts` (2); red before the code.
  - Not covered, recorded: curator-written lore (an author's entries may carry intended EJS; open), ST Summarize/Vector blocks
    (ST's text, rewritten per member by the copier filter), chat rows (PT's render pass on replies is PT's own behaviour; the row
    names the saved-reply rewrite).
- G3 TurnBridge guard (`turnBridge.ts`): a render while the chat holds a row with `extra.isDeepSwipeTemp` commits nothing and
  refreshes no identity. Jest `turnBridgeOlderRender.test.ts` (3 rows, 2 red before; the control without the temp row commits the
  stale id). The plan's "render whose message carries the flag" was wrong: the flag is on the temp user row, not the reply.
- Scenario `test/scenarios/v30-64-a2-older-render.json` (35 steps; A2's 13 unchanged): Deep Swipe of an older reply (cut, temp
  row, render, splice back, swipe added, shown swipe kept) -> no boundary, no rollback, stateEquals; next reply commits one
  boundary, still no rollback; silent auto-advance (swipe_id/mes, no event) -> no rollback until the next reply, then exactly one
  rollback from that message; inject-event row (direct-ask's `addOneMessage` narrator row) -> no boundary, the next reply's
  boundary window holds it, no rollback; deleting it -> exactly one rollback from it. Rollbacks read `noop` (SCENE_NONE stories
  hold no values to restore), counted by `notices.lastOutcome.seq` captured inside the step (a fixture may not read the
  runner's recordings: `scenarioSchema.test.mts`).
- `npm run gates:quick`: first run RED (lint max-len x3; codeHealth S4/T3 ratchets), fixed; then green in 196.1 s (typecheck,
  typecheck:test, lint, jest related 3334 passed, replay --cached 32/32 killed).
- `npm run gates -- --jobs=2` (no `--resume`, Storybook included, through `heavy.mjs p58`), on f0b5eb9c4: all green in 476.1 s.
  test 11901 passed (3 skipped); test-storybook:ci 1187 passed; test:debug, test:replay, build, typecheck, typecheck:test, lint,
  debug:typecheck, test:plugin, test:release ok. Earlier full runs, all fixed or environment: run 1 RED (typedResults read row,
  legacyFree word in a new key name; fixed in f87ee262c); run 2 RED (scenarioSchema "reads a global it never sets": the fixture
  read the runner's `__soRecordedStates`, fixed in f0b5eb9c4; one HelpPanel story timeout); run 3 on f0b5eb9c4 RED on 20 timeouts
  only (15 Storybook plays in Studio/HtmlWidgetFrame, one sprites pose test at 5 s) under machine load; run 4 green unchanged.
- Live (lane 43, seeded fresh with `SO_LANE_OFFLINE=1 --slim` (images, sprites, judge off; lanes 41/42/44 busy), `no-model 43`;
  afterwards bundle off, stopped, `restore-model 43`):
  - red control, staged bundle (`--bundle staged`): step 14 FAIL, boundary 2 -> 3, lastMessageId 5 -> 3
    (`<so-lanes>/43/debug/runs/2026-11-27T17-53-57-011Z-so-scenario-run`).
  - frozen bundle fd4ff21e from this branch (`--bundle C:/dev/so-58-conflicts`, page reloaded first):
    `st-lanes.mts run 43 --bundle <worktree> -- scripts/debug/so-scenario.mts run test/scenarios/v30-64-a2-older-render.json
    --sandbox --group 'Group: Arin, DM Narrator'` x2: exit 0 both, 35/35, cleanup leaked none
    (`...T18-45-18-698Z-so-scenario-run`, `...T18-47-48-319Z-so-scenario-run`; an earlier pair on the same bundle before the last
    fixture edit, `...T18-03-16-686Z`, `...T18-05-34-676Z`, also 35/35).
- Deviations: rows G4-G8 have no live check (detection reads settings only; never installed, per this plan). The guide was not
  changed (Repair rows explain themselves).
- Open: H3; curator text under the G5 guard; G4's optional parse-side tag fold.

### H3 Open in editor, 2026-11-28 (branch `v3.0-57-58-rest`, code commits 38443b06b, 021b1923e, 25177f764, 294c4e166)

Built with 57 B2/B4/H2 (record in 57). Not merged.

- Host path verified in the ST tree before building (read only, recorded as a row in the v2 overview's verified host facts):
  `openWorldInfoEditor(name)` (`world-info.js:5937-5944`) opens the drawer through `#WIDrawerIcon` when hidden and sets
  `#world_editor_select`, whose change handler redraws without awaiting (`:6213-6223`); entries are paged by paginationjs on
  `#world_info_pagination` (`:2391-2448`, `lib/pagination.js:940-972`), each block carries `uid` (`:3367`), a redraw empties
  `#world_popup_entries_list` first; ST's own `updateEditor(uid)` navigation is module-private, so we page ourselves.
- `services/stHost/loreEditor.ts` (lazy, through `STAPI.loadLoreEditor`): `prepareLoreEntry` resolves the book through
  `findLorebook` and the entry by uid, else by a unique comment (two entries with one comment open the book only), and refuses
  on a host without the opener; `showLoreEntry` marks the drawn blocks, opens the book, waits for a fresh draw, pages until the
  uid is drawn, scrolls to it and flashes it (`flashHighlight`). Both answer `WriteResult`. `WorldInfoHostModule.openWorldInfoEditor`
  added to the vendored types.
- `components/OpenInEditor.tsx` (kit ghost `Button`): resolves first (a failure shows inside the window, `ActionStatus`), then closes the workspace
  (`workspaceNavigation.close()`, UI rule) and opens the editor. On curator cards (`StagecraftPanel` op cards, `CreateCard`
  once created; uid from the write target, the read-back or the op), the Memory tab's memory mirror line (`AuthorMemory`,
  new `memory-mirror-book` row) and each entry the lorebook gating row names in Author view (`WorldInfoGatingGroup`). All
  author-only surfaces. Guide: the `stagecraft` topic says it.
- Tests: `loreEditor.test.ts` (5, jsdom: resolve by uid/comment/ambiguous/missing; refuses without the opener; pages to page 3,
  never taking the old book's block with the same uid; empty book; entry gone and editor never drawing). Storybook
  `Author/OpenInEditor` (Entry, MissingBook) with an injected opener; the STAPI mock got `loadLoreEditor`.
- Live, no-model lane 81, frozen bundle `a3a7d981`, Author view, `test/scenarios/v30-58-h3-open-in-editor.json` (makes a
  30-entry book `SO-H3 Editor Lore`, one declined curator card naming entry "Harbour" (uid 27) by comment; drawer tab
  Proposals; pointer click on the card's Open in editor; checks the workspace closed, the drawer shows that book, the uid-27
  block holds comment Harbour and is in view; closes the drawer, deletes the book):
  - first run FAIL at step 5 (`Drawer tab "Proposals" not found` right after the briefing pane closed;
    `<so-lanes>/81/debug/runs/2026-11-28T12-17-58-306Z-so-scenario-run`); the step got `"attempts": 2`.
  - then three passes, each needing no retry: `...T12-19-25-309Z` (before the edit), `...T12-24-11-441Z`, `...T12-25-52-971Z`
    (the pair on the committed scenario), all with the first link version.
  - Final code (kit ghost Button, `294c4e166`; lane re-prepared no-model, bundle re-frozen from the worktree, page reloaded): run 1
    PASS `...T14-24-25-368Z-so-scenario-run`, run 2 PASS `...T14-25-50-181Z-so-scenario-run`, no retry needed.
  - In every run the entry sat on page 1 of ST's sort, so live paging was not exercised; jest covers it.
  - Lane afterwards: bundle off, stopped, `restore-model 81`.
- Deviation: an editor redraw failing after the window closed is only logged (no surface left to show it on).
- Open: none from H3.
- Gates: as in 57's record (same branch, same full run): `npm run gates` all green in 794.6s on `294c4e166`.
