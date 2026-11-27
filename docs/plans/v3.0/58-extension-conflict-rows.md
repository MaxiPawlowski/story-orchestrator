# v3.0 58 — Extension conflict rows (WorldsApart, Deslopper rewrite, Deep Swipe) + editor link

Status 2026-11-15: PLANNED, docs only, not scheduled. Source: `56-harvest-2026-11-15.md` §G and §H3. CPU only.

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

- G2, G1 → G3 (fixture first) → H3.
- All S; G3 is S-M with the scenario.

## Unresolved questions

- None.
