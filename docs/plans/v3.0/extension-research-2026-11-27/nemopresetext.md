# NemoPresetExt — 2026-11-27 harvest

meta: https://github.com/NemoVonNirgend/NemoPresetExt · `pre-refresh-2026-11-27..1c8ced6` (18 commits incl. merges, 6.0.29 betas,
52 files +2950/−162) · **no licence: ideas only** · read: commit bodies; `features/cold-prompts/{macro-setup,ghost-preparation,diagnostics,toggle-journal}.js`,
`features/chat-history/{controller,runtime}.js`, `features/nemo-start/runtime.js`, `docs/COLD_PROMPTS.md` head · skipped: tests,
CSS, tray/search UI, `cold-prompts/controller.js` body · prior: `extension-research-2026-11-08/nemopresetext.md`. Worked by absolute
path; the tracked `.claude/settings.local.json` was not opened or used.

## What changed

- **Macro engine auto-enable**: selecting/importing a Nemo Engine preset ticks ST's Experimental Macro Engine (install-wide, through
  ST's own checkbox `input` event, else `power_user` + `saveSettingsDebounced`) and asks for a reload; it then probes a nested
  conditional and blocks generation with a coded error until it evaluates (`macro-setup.js:7-60`).
- **Ghost presets**: prompt bodies move to checksum-named files in `/user/files/`; enabled bodies are loaded before assembly;
  generation is **blocked** (thrown error) when a body was not prepared (`ghost-preparation.js:68-96`). CC only.
- **Copyable failure report**: ring of 32 trace stages, identifiers redacted unless they match a safe pattern, chained
  `previousFault` (`diagnostics.js`).
- **NemoStart**: a swipe/greeting browser with search and previews; applies a choice through ST's `context.swipe.to(null, dir,
  {message, forceMesId, forceSwipeId})`; redraws a greeting rendered twice with `redisplayChat`.
- **Opt-in infinite chat scroll**: on upward wheel/touch/key intent at the top, calls ST's `showMoreMessages(min(chat_truncation,20))`
  and keeps the anchor row in place (`chat-history/controller.js:28-51`).

## Effect on SO (checked)

- **Macro engine flip: handled.** SO re-registers plain story macros with the engine in use on every `GENERATION_STARTED`
  (`src/runtime/wiring/generation.ts:139-140` → `src/services/stHost/macroEngine.ts:79-90` `rearm`, commit 96906af8d). ST reads
  `power_user.experimental_macro_engine` at call time (`public/scripts/macros.js:82,127,140`) and defaults it on
  (`public/scripts/power-user.js:302`). So Nemo's legacy→new flip only makes `{{story_quality::key}}` start resolving; no conflict
  row. `macroEngineInUse()` reads the live flag (`src/services/stHost/version.ts:36-44`), so `so-run-header host.macroEngine` can
  change mid-session on a page where Nemo flips it: expected drift, not residue.
  - Doc note: `gotchas.md` Macros bullet says a flip leaves `{{story_*}}` "unresolved until reload"; since `rearm` that is true only
    for arg macros on a host that had no `macros.register` at startup. Worth one line in gotchas (docs only).
- **Infinite scroll**: inserts older rows through ST's own `showMoreMessages`, which fires `MORE_MESSAGES_LOADED`; SO's inline mount
  already subscribes (`src/services/stHost/inlineMount.ts:17`) plus the `#chat` childList backstop. No action.
- **NemoStart swipe jump**: a jump to a saved swipe goes through ST's `swipe()` (same path as ST's own `swipe-picker.js:409` and
  `/swipe` `slash-commands.js:4668`), so SO sees an ordinary swipe; revision = swipe id + text hash. No action. Its greeting redraw
  (`redisplayChat`) only on a one-message chat; SO's slots are re-mounted by the observer.
- **Ghost-preset blocking**: CC only; SO play route is TC. A blocked CC generation looks like "no reply" to SO, same class as a
  backend outage (`gotchas.md` Model section). No row.

## Patterns for SO

None worth building.

### P1. Coded, redacted, copyable failure report — pattern · diagnostics · partial · value 1 · effort S
- Theirs: `diagnostics.js` (stage ring 32, `[redacted]` unless `^[a-z\d_.-]{1,96}$`, `previousFault` chain).
- Ours: pipeline status sentence + check registry (`src/runtime/pipeline.ts`, `src/runtime/checks.ts`), Author console Report.
- Only interesting if a player ever needs to send a report; one user, Author view exists. Skip.

## Host facts

- `context.swipe.to(null, 'left'|'right', {message, forceMesId, forceSwipeId})` jumps to a saved swipe without generating
  (`public/scripts/st-context.js:248-256`); ST ships its own swipe picker on it (`public/scripts/swipe-picker.js:409`).
- `showMoreMessages(n)` prepends synchronously before awaiting its paging event (Nemo relies on it for anchor correction).
- An extension can switch `experimental_macro_engine` install-wide at runtime without reload; substitution follows immediately.

## Not worth taking

- Ghost/cold prompt storage, IndexedDB toggle journal: CC preset management.
- Infinite scroll: ST UX; SO has nothing to add.
- Greeting/swipe browser: ST now has a native picker; SO's swipe work is prompt-side (plan 31).

## Suspected SO defects

None. (Gotchas Macros bullet slightly stale, see above; docs only.)

## Security notes

- SECURITY.md: CLEAR. Writes ST power-user setting `experimental_macro_engine` (install-wide) and files under `/user/files/`
  (same origin). No new hosts.
- Agent trap still tracked: `.claude/settings.local.json` in the repo auto-allows shell commands for a session started there. Never
  start an agent with cwd in that checkout. Commit trailers (`Confidence:`, `Tested:`) are maintainer notes, not addressed to us.
