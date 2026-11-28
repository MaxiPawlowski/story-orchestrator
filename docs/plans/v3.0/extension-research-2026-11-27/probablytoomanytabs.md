# ProbablyTooManyTabs (PTMT) — 2026-11-27 harvest

meta: https://github.com/IceFog72/SillyTavern-ProbablyTooManyTabs · `pre-refresh-2026-11-27..f550d5f` (11 commits, 0.13.x → 0.14.1,
197 files incl. `dist/`; src +13.2k/−5.4k) · **GPL-3.0: ideas only** · read: CHANGELOG/GUIDE/README diffs, `src/index.ts` entry
(`:555-612`), `src/integrations/misc-helpers.ts:100-125`, grep of `src/` for `sheld`/`form_sheld` · skipped: `src/dock/*` bodies
(5k lines of docking math), TS port of unchanged modules, CSS · prior: `docs/plans/v2.8/extension-research-2026-10-14/probablytoomanytabs.md`
(P1 settings lost to reload inside ST's debounce, P2 skip unchanged writes; status not re-checked here).

## What changed

- Strict TypeScript port; manifest loads `dist/index.js` (readable `tsc` output).
- New "Unified Dock Engine": any pane, including the one holding `#sheld` (tab "Main", `src/core/settings.ts:126`), can be pulled
  into a **floating window** (z-index 10020; split preview 10030, compass 10040; splitters 9999), moved, resized, maximised over the
  workspace, docked back. Clamped to the viewport on resize.
- Touch long-press context menus, Esc layering, splitter drags coalesced with rAF, duplicate-panel-id fix.
- Unchanged and still relevant: it moves `#bg1` into `#sheld` and back (`misc-helpers.ts:109-125`).

## Patterns for SO

Nothing to adopt. One compatibility finding (below, as a suspected defect) and one conflict-row candidate.

### P1. PTMT layout row for the story sheet and backdrop — conflict-row candidate · `extensionConflicts.ts` · absent · value 2 · effort S
- What: with PTMT, `#sheld` lives in a tab pane or a floating window; SO assumes a stock column.
  - Story sheet docks "right of `#sheld`" from `chatRight` (`src/components/sheet/StorySheet.tsx:53-61`,
    `src/runtime/panelGeometry.ts:84-85`) at `--so-z-panel: 3500` (`src/styles/tokens.css:47`); a PTMT floating window at 10020
    covers it, and a floated/maximised `#sheld` moves without the triggers SO re-measures on (see defect below).
  - Backdrop root is inserted after `#bg1` at mount (`src/services/stHost/backdrop.ts:20-25`); PTMT re-parents `#bg1` into
    `#sheld` (`misc-helpers.ts:109-116`), so where the backdrop lands depends on who ran first.
- Fit: plan 58 pattern. Row `ptmt-layout`, folder `third-party/SillyTavern-ProbablyTooManyTabs`, on = loaded (PTMT has no off
  switch short of disabling), `applies` = story uses backdrops or the sheet is docked; severity `info`; copy "Another extension
  rearranges the chat column; the story sheet may sit behind it. Pop the sheet out if it does." Verify folder name against the
  clone's manifest before building. Lower priority than 58 G1-G3.

## Host facts

- ST's own MovingUI drags `#sheld` too (`public/scripts/RossAscends-mods.js:660` `dragElement($('#sheld'))`): it rewrites
  `style.top/left` and saves `power_user.movingUIState`; no window `resize`, no event. PTMT floats are the same class.
- PTMT publishes `window.ptmtTabs` (API object) and a `LAYOUT_CHANGED` CustomEvent on `window` (`src/index.ts:218, 339, 568`):
  a cheap signal SO could listen to if it ever needs to re-measure after a PTMT layout change (no import needed).

## Not worth taking

- Dock engine, floating windows, tab themes, touch long-press: layout manager scope.
- TS port mechanics: SO already strict TS.

## Suspected SO defects

- **Docked story sheet keeps a stale `chatRight` when `#sheld` moves without resizing.**
  - SO: `src/components/sheet/StorySheet.tsx:65-77` (`useRoom`) re-measures only on window `resize`, a `ResizeObserver` on
    `#form_sheld`, and `#chat` childList; `chatRight` from `#sheld.getBoundingClientRect()` (`:55,60`) feeds `sheetDock`
    (`src/runtime/panelGeometry.ts:84-85`).
  - Host: ST MovingUI moves `#sheld` by style only (`public/scripts/RossAscends-mods.js:477-499, 660`); PTMT floating windows move it
    by drag (`content/CHANGELOG.md` v0.14.0). A move changes neither the window nor `#form_sheld`'s size.
  - Effect (from code read, not reproduced): the docked sheet stays at the old edge, overlapping the moved chat or leaving a gap,
    until the next reply or window resize. Fix sketch: observe `#sheld` with a `ResizeObserver` plus a `MutationObserver` on its
    `style` attribute (one `stHost` helper), or re-measure on sheet open/focus. Live check: MovingUI on, drag the chat, open the sheet.

## Security notes

- SECURITY.md: CLEAR. `dist/` is readable `tsc` output importing only ST modules; host and `/api` sets unchanged. GPL-3.0: ideas only.
- No agent-addressed text found in the diff.
