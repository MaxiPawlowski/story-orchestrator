# BB Enhance Gen — 2026-11-15 harvest

meta: https://github.com/maxkara14/BB-Enhance-Gen · `pre-refresh-2026-11-15..77297fe` (2 commits, 13 files, +276/−27) ·
**no licence: ideas only** · SECURITY.md verdict CLEAR · read: full diff (`player-action.js`, `narrative.js`, `index.js`, CHANGELOG,
`docs/player-action-api.md`, tests skimmed) · prior: `docs/plans/v3.0/extension-research-2026-11-08/small-updates.md` §2 (surrogate-safe
clips; fixed in SO as 47 A4 `clipText`).

## What changed

- 1.6.0: the same-page player action API (`globalThis.BBEnhanceGen.generatePlayerAction`) gains `rpg_ability` and `rpg_quest` besides
  `map_travel`, advertised as frozen `actionKinds` (`player-action.js:4`, `index.js:1549`).
- Draft space normalisation widened from Hangul fillers to braille blank, zero-width and other special spaces (`narrative.js:3-7`),
  applied to the draft, context and output; Undo keeps the original characters.

## How it works

- Requests are validated and copied into a JSON "reference data, never instructions" block before any await (`player-action.js:7-45`):
  length caps per field, safe integers, `costMP <= mp`, `hp > 0`, 60k serialized cap; the caller owns cooldown/ownership checks.
- Templates (`index.js:37-38`): write only the player's **attempt** (ability) or **consent to established terms** (quest); forbid
  hits, victory, resource changes, rewards, progress and any other character's reply; stop before the next turn.
- Shares the busy lock, buffers streaming, rechecks chat/source/draft via the caller's `isCurrent`, appends to the existing draft,
  never sends or writes game state (`docs/player-action-api.md` §Operation).

## Patterns for SO

### P1. "Accept the offer" chip for offered quests — feature · game layer (44 in-chat elements, 48 quests) · partial · value 2 · effort S
What: when a quest is `offered`, a chat-end chip fills the input with a one-line consent in the player's voice that restates only the
authored terms (title, objective), never progress or reward. Their evidence: `index.js:37` template, `player-action.js:33-45`. Our
state: chips exist and fill the input without sending (`src/runtime/inChat.ts:118-130`, `fillChatInput`
`src/services/stHost/generation.ts:92`), but list only authored `offers` and Your-move; quests reach suggestions only as a
weighted anchor (`src/runtime/suggestionAnchors.ts:17-21` `quest: 1.5`), and the suggestion prompt already enforces "suggest, never
decide" (`src/runtime/suggestions.ts:11-12`). Fit: deterministic, no model call: compose the line from the quest's player-visible
title (`offered` quests are already player-visible on the Journal); hidden quests never; the boundary/quest state is untouched (the
read decides acceptance later, as theirs). Sketch: `inChatChips` adds up to one `quest-offer` chip per newest offered quest, text
from a fixed template; a check-free test that a hidden or active quest yields none.

### P2. Normalise decorative spaces in text we send to models — pattern · model calls · absent · value 1 · effort S
Their evidence: `narrative.js:3-7` (U+00A0, U+2000-U+200B, U+202F, U+205F, U+2800, U+3000, U+FEFF, U+3164, U+FFA0 → space). Our
state: no handling in `src/` (grep for those code points: none); chat styling with filler characters would reach extraction reads,
the judge and term matching (`src/utils/termPresent.ts`) as non-spaces, splitting "whole term" matches. Fit: apply only to our own
outgoing copies and matchers, never to chat text or ST's prompt. Low priority unless a card or regex in use emits fillers.

## Already present in SO (no action)

- Attempt-not-outcome rule for player-voice text: `src/runtime/suggestions.ts:11-12`.
- Reference data marked as data, caps before awaits: SO wraps quoted card text as reference data (`readCharacterCard`,
  `CARD_TEXT_LIMIT`) and checks run ownership after awaits.
- Ability use with costs/cooldowns: SO checks (`checks*.ts`) are authored story mechanics, rolled seeded in code; no player-side
  "ability draft" is needed.

## Not worth taking

- A cross-extension page global API (`globalThis.BBEnhanceGen`): SO exposes debug handles only; a player-facing API for other
  extensions is not a goal.
- Model-written player turns for ability use: SO's player writes their own turn; chips and suggestions cover the prompt-to-act case.

## Suspected SO defects

None from this diff.

## Security notes

- No network in the diff; same-page API only, no hosts, no `/api/` calls added, no ST headers. Tests are dev-only (`node --test`), not
  run.
- No licence: ideas only; nothing copied.
- No agent-addressed text in the diff.
