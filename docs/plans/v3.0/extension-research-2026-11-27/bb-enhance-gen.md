# BB Enhance Gen — 2026-11-27 harvest

meta: https://github.com/maxkara14/BB-Enhance-Gen · `pre-refresh-2026-11-27..8fa7a69` (1 commit, 2026-11-25, 4 files +67/−3) ·
**no licence: ideas only** · SECURITY verdict CLEAR · read: whole diff (`index.js:456-485`, `style.css`, CHANGELOG) · prior:
`docs/plans/v3.0/extension-research-2026-11-15/bb-enhance-gen.md` (P1 → plan 60 C4).

## What changed

A pencil button beside each suggested Fast Travel / Time Skip card selects that option and opens the prefilled editor (destination
or chapter title, time, scene direction) so the player can change it before applying. 44 px target, `aria-label` names the option.

## Patterns for SO

Nothing new. SO's equivalents already leave the final word to the player: chat-end chips and suggestions fill the input and never
send (`src/runtime/inChat.ts:118-130`, `fillChatInput` in `src/services/stHost/generation.ts:92`), so the text is editable before it
goes; plan 60 C4 (accept chip for an offered quest) follows the same rule and is unchanged by this diff.

## Suspected SO defects

None from this diff.

## Security notes

- No network, no hosts, no `/api/` calls added; UI and CSS only. Tests dev-only, not run.
- No licence: ideas only; nothing copied. No agent-addressed text.
