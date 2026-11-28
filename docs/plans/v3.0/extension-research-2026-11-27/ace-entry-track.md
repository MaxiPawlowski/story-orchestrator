# ACE Entry Track — 2026-11-27 harvest

meta: github.com/aceeenvw/ace-entry-track · HEAD `fc69fc6` (one commit in clone) · AGPL-3.0-or-later: ideas only, no code · new
repo. Read: `tracker.js`, `core/processor.js`, `core/state.js` (diff part), `core/self-test.js`, `core/entry-tools.js`,
`ui/entry-tools.js`, `core/matching.js` (function list + potential-match part), `core/regex-tools.js` (`diagnoseRegexKey`, function
list). Skipped `ui/panel.js`, `ui/trigger-button.js`, `ui/regex-*.js` bodies, `style.css`, `i18n.js`. Security: CLEAR.

## What it is

A World Info activation inspector. After each generation a floating button opens a panel: active entries grouped by book, new and
dropped since the last generation, a 12-generation activation strip per entry, estimated tokens per entry, whether the WI budget
overflowed, and per entry which key matched in which scan source (chat, persona, card fields, AN, recursion). Also a "scratchpad"
(paste dialogue, test one book's keys, nothing sent) and regex-key tools (lint, variant preview, word list → regex).

## How it works

- ST awaits listeners, so handlers stay synchronous and queue the analysis on a timer; a generation counter drops stale work
  (`tracker.js:15-93`, `:129-136`).
- `WORLDINFO_SCAN_DONE` is accumulated per loop: candidates, successes, `loopCount`, budget and `overflowed`, and a depth-advance
  count when `state.current === 3` (MIN_ACTIVATIONS) so the local re-match widens its depth the same way (`tracker.js:163-189`,
  `core/matching.js:75-81`).
- An empty final set emits no `WORLD_INFO_ACTIVATED`; they read the final scan's activated map at `GENERATION_ENDED` instead
  (`tracker.js:150-161`).
- Explanation is a local re-match of each active entry's keys against rebuilt sources, never a fetch wrapper (`core/matching.js:318-
  357`, `:456`). Recursion: keys re-tested against the concatenated content of the other active entries (`:220-270`). It scores its
  own coverage per turn: match / explained (constant, forced, live sticky) / recursive / unresolved (`core/self-test.js:21-63`).
- "Potential matches": a key present in a source the entry does not scan (a likely scan-flag mistake) (`core/matching.js:414-444`).
- Sticky/cooldown remaining read from `chat_metadata.timedWorldInfo[type]["world.uid"].end - chat.length` (`core/processor.js:230-
  265`).
- Tokens via `getTokenCountAsync`, LRU of 128 (`core/processor.js:14-44`).
- Diff on `world::uid` identity (bare uids collide across books) plus a bounded per-entry history (`core/state.js:39-60`).
- Scratchpad refuses keys holding `{{`: substituting macros in a hypothetical test can run macros that write chat variables
  (`core/entry-tools.js:10-11`).
- Regex lint: unterminated, empty, unknown/duplicate flags, line breaks, syntax (`core/regex-tools.js:795-860`); can-match-empty
  (`mayMatchWithoutConsuming`, `:1060`); catastrophic nested quantifiers (`hasUnsafeNestedQuantifier`, `:364`).

## Patterns for SO

### P1. Lore panel: "new / dropped since last turn", tokens, matched key — feature · author console · partial (triaged M04) · value 2 · effort S-M

- Ours: Prompt section shows what fired last turn with its origin, lost entries and missed constants
  (`components/drawer/tabs/PromptSection.tsx:29-60`), the per-chat gating table (`:71-90`), forced picks (`:9-27`); budget starvation
  is tracked (`runtime/loreBudget.ts`, `services/stHost/worldInfoScanDone.ts:13-16`); fired records per message are kept
  (`runtime/loreFired.ts:6-20`, limit 100).
- Triage: "M04 Explain why lore fired" is V3.0, "reopen on an actual lore-selection debugging failure. Do not wrap global fetch"
  (`docs/plans/v2.9/01-triage-sol.md:69`).
- What ACE shows that fits M04 cheaply, without a fetch wrapper:
  - diff of the last two evidence slots: entries new this turn and entries that stopped firing (the second answers "why did the
    model forget X");
  - estimated tokens per fired entry (we already estimate per entry, `runtime/loreTokenHost.ts:8`);
  - the key that matched, from `matchKey` (`runtime/loreKeyMatch.ts:35-42`) over the same buffer `keywordWillActivate` builds
    (`:81-102`), labelled "probable" exactly like ACE's coverage split, with constants/forced/mirror already known from `via`.
- Keep it author-only, inside the existing block; no new host event. Still M04's call: build only when a lore debugging session
  needs it.

### P2. Regex key lint: empty match and catastrophic patterns — pattern · lore authoring · partial · value 2 · effort S

- Ours: `regexKeyProblem` flags a key that looks like `/…/` but will not parse in ST (`utils/wiKeys.ts:27-32`; parse mirrors ST
  `world-info.js:2901-2926`), used by wizard provisioning (`wizard/provisioning.ts:17`). Preview lint ids are `short-key`,
  `shared-key`, `secondary-repeats-primary`, `sticky-on-constant` (`copilot/lorePreview.ts:25-28`).
- Missing: a regex key that can match the empty string (`/a*/`, `/(x)?/`) fires on every scan; a nested unbounded quantifier
  (`/(a+)+$/`) can hang the page on a long chat (every scan runs it over the whole buffer).
- Sketch: two more `LoreLint` ids, `key-matches-empty` (test `new RegExp(src, flags).exec("")` plus a one-character probe; cheap and
  exact enough) and `key-may-hang` (nested `+`/`*` inside a quantified group). Warnings on the wizard card and the curator op card,
  never refusals. Pure, written fresh (AGPL).

### P3. Sticky/cooldown remaining for story-gated entries — host-fact use · author console · absent · value 1 · effort S

- ST keeps timed effects in `chat_metadata.timedWorldInfo[type]` keyed `"world.uid"` with `end = chat.length + n`
  (`world-info.js:560-608`).
- ST skips a disabled entry before the sticky check (`world-info.js:4801-4804`), so a gate closing hides a sticky entry at once, but
  its timer keeps running: if the gate reopens inside the window, the entry fires without its keys (sticky path, `:4845`, `:4899-4900`).
- Sketch: in the gating table, show "sticky N more" / "cooldown N more" per gated entry, read-only through a new `stHost` reader.
  Explains an entry that fires right after its checkpoint re-enables it.

## Host facts (verified in `C:/dev/SillyTavern-MainBranch`)

- `scan_state` enum: `NONE 0, INITIAL 1, …, MIN_ACTIVATIONS 3` (`world-info.js:43-60`). `WORLDINFO_SCAN_DONE` fires once per loop
  (`:5175`); listeners may change `args.state.next`, `args.activated.text`, `args.budget` and ST reads them back (`:5177-5186`). SO's
  observer is read-only (`services/stHost/worldInfoScanDone.ts:13-15`). Plan 58 G1 (WorldsApart) already covers an extension that
  writes there.
- `WORLD_INFO_ACTIVATED` fires only for a non-dry scan with at least one entry (`world-info.js:900-903`). SO handles this:
  evidence slots open per loud generation (`runtime/worldInfoEvidenceHost.ts:82-102`) and the panel says so
  (`PromptSection.tsx:42`).
- ST substitutes macros in primary and secondary keys before matching (`world-info.js:4915`, `:4947`); substitution can run macros
  with side effects. SO's predictor treats a macro key as uncertain instead of resolving it (`runtime/loreKeyMatch.ts:69`):
  correct, keep it.
- Plaintext matching matches SO's `matchKey` (`world-info.js:337-366` vs `runtime/loreKeyMatch.ts:35-42`), including the
  multi-word-key `includes` path under whole-word matching.
- `WORLDINFO_UPDATED` passes `(name, data)` with the updated book (`world-info.js:4160`; used at `ui/entry-tools.js:96`): a
  reader can refresh without `loadWorldInfo`.

## Not worth taking

- Floating button + badge UI: SO's author console already hosts this; another floating control adds chrome.
- Word list → regex constructor with English plural/verb forms (`core/regex-tools.js:527-641`): authoring nicety; the wizard writes
  plain keys and `lore-select` handles reach.
- 12-generation activation sparkline: `lore_fired` history (100 records) already holds the data; render only if P1 is built.
- "Potential matches" in unscanned sources (`core/matching.js:414-444`): SO stories rarely use card/persona scan flags.

## Suspected SO defects

None found. Checked: macro keys (handled as uncertain), multi-word whole-word matching (matches ST), empty activation set (handled),
gated sticky entry (ST skips disabled first; only the timer note in P3).

## Security notes

- CLEAR: no fetch, XHR or external host. `utils/log.js:5-15` decodes a byte table to the author handle and sets
  `globalThis.__aet` (attribution watermark, harmless, mildly obfuscated).
- Reads `chat_metadata`, `getTokenCountAsync`, `loadWorldInfo`; writes nothing to ST data found in the files read.
- No text addressed to agents.
- AGPL: everything above is restated as ideas; nothing copied.
