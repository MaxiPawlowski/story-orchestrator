# Castward — 2026-11-27 harvest

meta: https://github.com/i5031337/ST-Castward · `pre-refresh-2026-11-27..181871e` (7 commits, 2026-11-17..18, 47 files +872/−111) ·
MIT · read: commit log, diff of `src/expressions/*`, `src/chat/dialogue-{template,line,discovery}.js`, `docs/npc-expressions-tts-plan.md`,
`src/core/settings-defaults.js`, VN-centering and portrait-size CSS · skipped: tests, TTS speech units, screenshots, README demo ·
prior: `docs/plans/v3.0/extension-research-2026-11-08/castward.md` (P1 compaction cut, P2/P3 present).

## What changed

- **Player expressions** (opt-in): the NPC expression pipeline (classify line → pick/generate expression via the image-edit workflow)
  now also runs for the player's own messages and for persona dialogue inside replies; the pack belongs to the persona avatar
  (`player:<avatar file>`), line portraits stay chat-owned; messages sent under another persona's avatar are excluded; a persona
  change invalidates pending work; the player joins the scene-sprite row (`src/expressions/expression-actors.js:1-51`).
- Player work completes before the reply's own work, re-checking chat/message identity after each await
  (`expression-events.js` `createExpressionCompletion`/`deferExpressionCompletion`).
- Configurable dialogue recognition template `{name}: "{dialogue}"` (prefix, separator, optional suffix, quotes), tolerant of preset
  markup wrapping speech in spans (`dialogue-template.js`, `dialogue-line.js`); optional speaker colouring.
- Sprites centred in ST's native VN mode (`body.waifuMode` CSS); NPC portrait/expression sizes matched.

## Patterns for SO

### P1. The player on the sprite stage, keyed by persona — feature · sprites (39) / presence · absent · value 2 · effort M
What: show the player's persona as a stage sprite with expressions from their own lines. Their evidence `expression-actors.js:9-46`,
`docs/npc-expressions-tts-plan.md` (+11 lines). Our state: the stage is cast-only; the classifier lists "the player" under narration
(`src/sprites/classify.ts:77`); no persona path in `src/sprites` (grep `persona|is_user`: none). SO already locks a persona per chat
(player setup, `runtime/playerSetup*.ts`), which is the clean key Castward has to approximate from avatars. Fit: a pack with
`subjectId` = the locked persona, built through the existing sprite builder; classify the player's committed message (boundary-time,
like other segments) with the same vocabulary; never a model call on the send path (gotchas: no awaits in `MESSAGE_SENT`). Not
planned anywhere (grep docs/plans: none). Images are on hold, so park with 39/62 until the owner reopens the track; worth one
owner question ("do you want to see yourself on stage?").

### P2. Persona switch and avatar mismatch invalidate player-scoped image work — pattern · sprites · n/a until P1 · value 1
Their rule: a user message posted under another persona's avatar is skipped; a persona change drops queued work
(`expression-actors.js:24-32`). If P1 lands, key jobs by the locked persona and refuse on mismatch, same as SO's run ownership.

## Not worth taking

- Dialogue recognition template / speaker colouring: SO classifies per passage segment against the roster (`classify.ts:60-80`) and
  does not parse `Name: "…"` lines; a template setting would add a knob for a format SO does not ask the model to write.
- VN-mode centring CSS: SO's stage has its own layout and a VN hint (`src/sprites/stage.ts:161`).
- Portrait size matching: cosmetic, Castward-specific DOM.

## Suspected SO defects

None found.

## Security notes

- Diff adds no network code; `spawn`/CDP/fetch stubs only in tests (SECURITY.md). Expression generation uses the user's image-edit
  workflow as before. `AGENTS.md` (pre-existing, unchanged) holds maintainer rules; not acted on.
- MIT: code reuse allowed with notice; nothing here needs copying.
