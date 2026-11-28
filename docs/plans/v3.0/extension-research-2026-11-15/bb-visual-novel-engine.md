# BB Visual Novel Engine — 2026-11-15 harvest

meta: https://github.com/maxkara14/BB-Visual-Novel-Engine · `pre-refresh-2026-11-15..8b715a1` (1 commit, 2 files, +33/-1) ·
licence: none (ideas only) · read: whole diff, `modules/text-normalization.js` · prior reviews:
`docs/plans/v3.0/extension-research-2026-10-30/bb-visual-novel-engine.md`, `v2.8/extension-research-2026-10-21/`, `-10-14/`.

## What it is / what changed

- One fix: `parseModelJson` normalises decorative Unicode spaces before parsing (`modules/utils.js:283-285`), so a model reply
  whose JSON uses U+00A0, U+2009, U+200B, U+202F, U+2800 (braille blank), U+3164 (Hangul filler) between tokens parses without
  a second "repair" model call. Tests: `tests/generation-context.test.mjs:886-915`.
- The normaliser replaces the set `[   -​  ⠀　﻿ᅟᅠㅤﾠ]` with a plain
  space everywhere, strings included (`modules/text-normalization.js:3-5`).

## Patterns for SO

### P1. Decorative-space normalisation before JSON repair — pattern · model output parsing · absent · value 2 · effort S
- What: JSON allows only space/tab/CR/LF as whitespace; one NBSP between tokens makes `JSON.parse` throw.
- Ours: `utils/jsonRepair.ts:25-79` `repairJsonObject` fixes control chars in strings, trailing commas, unclosed brackets, outer
  text; it does not touch Unicode spaces outside strings. `utils/json.ts:1-7` `normalizeJsonText` only unfences. 22 call sites.
- Fit: normalise only OUTSIDE strings (theirs also rewrites inside strings, which would alter quoted player words that promises
  and witness spans match byte-exactly, `memory/audience.ts`). Add as one more step in `repairJsonObject`'s non-string branch with a
  `fixes` entry ("decorative space replaced"), so audits show it. Cheap jest with the same six code points.
- Value is low: Artemis/gpt-6.1-sol rarely emit these; Chinese/Korean RP presets and some "anti-slop" spacing tricks do.

## Host facts

- None new.

## Not worth taking

- Normalising inside string values: breaks byte-exact quote anchoring in SO.

## Suspected SO defects

- None found in this diff's scope.

## Security notes

- SECURITY.md verdict: CLEAR. No network in the diff. No licence: ideas only. No agent-addressed text in the diff.
