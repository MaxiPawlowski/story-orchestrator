# Small updated repos — 2026-11-15 harvest

Six repos with diffs since `pre-refresh-2026-11-15` (st-gamemaster has its own report, `st-gamemaster.md`). Lens: game layer
(quests, checks, widgets, progression) and plans 48-55. Read-only: `git log/diff/show` and file reads by absolute path; nothing
executed. SECURITY.md: all six CLEAR. Nothing here changes a 48-55 plan or a triaged row; one minor idea, no SO defects.

## 1. Stat-Us Maximus (`stat-us-maximus`)

meta: github.com/leandrojofre/SillyTavern-Stat-us-Maximus · `e9d83a6..694e2a2` (17 commits, 12 files +305/−120) · **AGPL-3.0: ideas
only** · read: full JS diff (`Status.js`, `ChatSettings.js`, `macros.js`, `slashCommands.js`, `eventListeners.js`, `index.js`) ·
prior: `docs/plans/v2.8/extension-research-2026-10-14/` row.

What changed: `Status.getPrompt` builds its own block, with **private entries shown only while that character generates**
(`source/classes/Status.js` diff, `isPrivate = allowPrivate && !charIsGenerating && entry.private`); per-status switch to keep a
status block out of the World Info scan (`scan_entries`, passed as `setExtensionPrompt`'s `scan` arg, `eventListeners.js:173-178`);
a "detached from character" mark; `{{lastStatus}}` macro; `/stum-change-setting` with a key whitelist and a same-type guard
(`slashCommands.js` diff); JSON-first value parsing.

For SO: nothing new. Per-member private blocks are ours already (memory privacy invariants); scan opt-in is per registry key
(`src/services/stHost/extensionPrompts.ts:44-53`, `src/constants/injectionRegistry.ts:62,83-85`). The type-guarded settings command
is a nicety; our settings change in the workspace.

## 2. zTracker (`ztracker`)

meta: github.com/Zaakh/SillyTavern-zTracker · `29745a1..d5c8694` (7 commits, 2.25.0 → 2.26.0, 32 files) · **MIT** · read:
`src/world-info-open-entry.ts`, `world-info-policy.ts` diff, `templates/modules/subject-appearance.json`, CHANGELOG · skipped: dist,
SCSS, tests bodies · prior: `docs/plans/v3.0/extension-research-2026-11-08/ztracker.md`.

What changed: World Info report rows open the entry in ST's lorebook editor (check book in `getWorldInfoNames()` and entry in the
loaded book first, then drawer → `reloadWorldInfoEditor` → page through `#world_info_pagination` → expand → scroll → flash; bounded
waits, `{ok:false,error}` never throws, `src/world-info-open-entry.ts`); activation summary + count badge; a "Subject Appearance"
module that splits permanent traits from current (outfit, hairstyle, expression, pose) plus an image prompt; copy-to-clipboard action.

### P1. "Open in lorebook editor" from Author rows — feature · Author console / Studio World · absent · value 2 · effort S
Ours: no `reloadWorldInfoEditor`/editor deep link in `src/` (grep). Author rows that name an entry (scan-gate evidence, curator
cards, lore pins, Repair rows for gated drift) could offer "Open entry". Host access goes in a new `stHost/` module returning
`WriteResult`; a dialog control closes the workspace first (UI rule 2026-10-18). Their existence check matches our gotcha
(`world_names` before `loadWorldInfo`). Not game layer; low priority.

Appearance module: permanent vs current split is what our card overlay and `appearances` already do (image track, not this lens).

## 3. Castward (`castward`)

meta: github.com/i5031337/ST-Castward · `d7471a4..40d1dfd` (1 commit, 12 files) · **MIT** · read: `src/expressions/npc-expressions.js`,
`scene-sprites.js` diffs · prior: `docs/plans/v3.0/extension-research-2026-11-08/castward.md`.
A finished expression pack now refreshes every display and saved line without reclassifying; while a line's own expression is
pending it shows the NPC's latest earlier portrait from the same sprite folder and reference image instead of none
(`previousPortrait`). Sprite track only; nothing for the game layer. (Fallback-to-previous is worth a glance if our stage blanks a
member while a pose is pending.)

## 4. Doom's Enhancement Suite (`dooms-enhancement-suite`)
`893b1e1..1bb0ebc`, AGPL-3.0. OpenRouter TTS asks for PCM and wraps it as WAV. Nothing for SO.

## 5. NemoPresetExt (`nemopresetext-presetnavigator-world-info-and`)
`6c42fca..02d836c`, no licence. Two Gemini model ids in the picker. Nothing for SO.

## 6. Character Library (`st-characterlibrary`)
`d23213c..e5b763b`, AGPL-3.0. README Discord link. Nothing for SO.

## Suspected SO defects
None from these diffs (st-gamemaster's two are in `st-gamemaster.md`).

## Security notes
- All six CLEAR in SECURITY.md; the diffs add no hosts, no ST secret/user/backup endpoints, no server plugins.
- Dooms keeps direct `openrouter.ai` calls with the user's key, and a dev tool that patches a sandbox copy of ST's `secrets.js`
  (`tools/voices-openrouter-flow-test.mjs`); never run it.
- zTracker adds `.github/workflows/copilot-setup-steps.yml` (installs a package for the Copilot coding agent; repo CI only) next to
  its `.github/instructions/*` (`applyTo: '**'`); nemopresetext still tracks `.claude/settings.local.json`; castward keeps `AGENTS.md`.
  Agent-facing files: not followed. Never start a tool with cwd in those clones.
- Nothing proposed here needs network, secrets or remote code.
