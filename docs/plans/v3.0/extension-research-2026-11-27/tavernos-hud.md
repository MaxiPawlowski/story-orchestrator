# TavernOS HUD — 2026-11-27 harvest

meta: https://github.com/alewwi/HUD · `pre-refresh-2026-11-27..4cf6a7ce` (82 commits, 249 files, +36k/−4k, 23.89.37 → 23.90.10) ·
**AGPL-3.0: ideas only** · SECURITY.md: CLEAR · read: full log, diffstat, heads of `render/notice-dice.js` (+ `:156-200`),
`render/trust-stages.js`, `render/faction-locks.js`, `disputes.js`, `user-chat.js`, `render/place-lore.js`, `summary-fields.js`,
`body-cues.js`, `block-edit.js`, `regen.js:205-235`, new comment lines of the `turn-notes.js` diff · skipped: medieval/fantasy/era
views and CSS (~5k lines), pregnancy/intimacy/conception/"first time"/weight content, pets, weather scenes, holidays, themes,
translations, settings UI, tests · prior: `docs/plans/v3.0/extension-research-2026-11-15/tavernos-hud.md` (P1 trust locks = 56 C5 → 53;
P2 promise ages = 56 A3 built; P3 places page; P4 building-up → 49), `-11-08` (wound line/nudge/tells = 47 E1-E3).

## What it is / what changed

- Same in-reply `[HUD]` tracker; this window is mostly content modules (medieval life, living body details, intimacy) and views.
- New mechanics worth a look: a secret "did anyone notice" roll per nearby person (`notice-dice.js`), trust stages with a ceiling the
  player opens and per-pair locks (`trust-stages.js`, same lock for faction reputation in `faction-locks.js`), "questions about
  contradictions" when code's computed value and the model's differ (`disputes.js`), per-place rules active by time and day
  (`place-lore.js`), player texting from the character's phone carried into the next reply (`user-chat.js`), a picker for what
  goes into the HUD summary with token costs (`summary-fields.js`), a no-code editor for any block (`block-edit.js`).
- Separate HUD request now streams and its timeout measures silence, not total time (`regen.js:213-218`).

## Patterns for SO

### P1. "Did anyone notice": a seeded per-witness roll whose result is knowledge — feature · game layer / memory · partial · value 3 · effort M
What: someone is hiding something (pain, a lie, stress near the ceiling). A roll runs per person nearby; chance = the scene's exposure
figure (default 35) + 10 when the hider's stress ≥ 80 + 5/15 by the observer's trust toward them, clamped 5-95
(`notice-dice.js:156-161`). Result per observer: noticed / did not (`:180-196`); the next reply gets it as a hidden fact, who noticed
and who did not (header `:8-20`). Bound to the turn, the swipe and the hider; an old scene's roll still goes into the next reply.
Theirs uses `Math.random` and a player button; both wrong for SO (seeded chance; the player does not steer hidden state).
Our state: checks are seeded, may be `hidden` (`src/engine/gameSchema.ts:123`, `:149-160`), with outcome bands; rumors already turn a
code event into knowledge for exactly one member through an authored disclosure (`leaks_to`, `src/runtime/memoryInjector.ts:195`,
wired `src/runtime/managerWiring.ts:148`). No check writes knowledge per member; held secrets change hands only through reads and
rumor disclosures.
Fit: a check option `notice: { secret: <held secret id>, observers: "present" }`. Each present, group-enabled member other than the
holder gets one seeded draw keyed `(chat, story, boundary, check, member)`; chance = the check's roll target plus authored modifiers
over that member's own qualities (`rel_<member>_<holder>_trust`, a stress quality). A noticer gets a disclosure of that secret (same path
as `leaks_to`, private block only, never a shared tier); a non-noticer gets nothing written (absence = still kept out, so no new
negative row). Narrate stays `hidden`; Author view shows the per-member draws. Rollback: the disclosure list is a slice dropped by
boundary, plus a `ROLLBACK_DETECTORS` entry for any code key. Belongs in 60 (checks) or 53 (belief/trust): new row, not covered by
C1-C8. Floor before default-on: blind rating that noticers' replies reflect it and non-noticers' do not leak it.

### P2. Place rules by time and weekday on the place-lore pin — feature · living world / 34 S2 · partial · value 2 · effort S
What: a place carries rules ("gates close at dusk", "outsiders trade on Saturdays") and who holds power there; at most three rules in
force now (by time, weekday and part of the place) plus one power line go into the turn notes (`place-lore.js` header `:3-17`,
`местаАдреса` `:88`, time parse `:158`).
Our state: 34 S2 pins one lore entry per `location` value (`src/engine/loreBindingSchema.ts:1-6`, validated in
`src/engine/validate/loreBindings.ts:48-54`); story time and calendar keys exist (`time_of_day`, `cal_weekday`, guide §Story time).
A place's night-only rule today needs a checkpoint switch or an always-on line.
Fit: allow a binding value to be a short list `[{ book, entry, when? }]` where `when` is a gate over derived time keys only; the pin takes
the entries whose gate holds, max 3. Pure scan-copy view, no file write, same `lorePlacement` late slot, same prefix rules (the pin
changes only when time or place moves, which already changes the history note). Validator: `when` may read only time/calendar keys.
Small extension of a built row; rate with the next 34 rating batch.

### P3. Held crossings made visible (for 53 C5) — pattern · life / author view · planned: 53 · value 2 · effort S
New in their code: the ceiling is shown, not silent: "model wants Fond · allow", the stat clamped at the open stage, falling free
(`trust-stages.js:8-24`); locks are visible to the model as `[locked: …]` and the HUD strips the model's own marker. For SO's C5
(deed-gated band crossing), the same lesson: when a step is held at a band, record it like the fresh-beat hold
(`src/engine/life/beats.ts:7`, `:51-55`) so Author view's per-axis history says "held at the band: no deed" instead of the value
just not moving. The player-opens-the-ceiling half does not fit (the player does not steer NPC feelings). Note for 53, no new row.

### P4. Player texts carried as a one-shot note (for 63) — pattern · phone-style UI · stub: 63 · value 2 · effort —
What: the player writes to someone off-screen in the phone UI; the exchange lives on the swipe where it was written and reaches the
model only as one note in the next reply ("between turns the player texted …") (`user-chat.js:3-15`; the turn-notes diff adds that a
note sent from message N skips a swipe or continue of N and goes with the next one). 63 today plans a reply chip that fills the input
and never sends. If the owner wants 63, this is the other shape: player texts as story events with their own note, not as chat lines.
Their off-screen reply is a model call; 63's "Meanwhile only, no new model call" would then need revisiting. Add to 63's open questions.

## Host facts

- A thinking model on a non-streamed side request keeps the connection silent for minutes; a client, browser or proxy timeout then
  cuts it and the provider logs 499 (`regen.js:213-218`); they stream and time out on silence, and fall back to non-streamed when the
  provider's error mentions streaming (`regen.js:580-586`). SO's side calls are non-streamed with a total budget
  (`src/extraction/callBudget.ts:16-20`, `src/extraction/reply.ts:52-55`). Already parked with a trigger in `30-harvest-index.md:54`
  (bb-map P2: reopen when SO's own timeouts show tokens still flowing); this is a sibling's evidence, not that trigger.

## Not worth taking

- Contradiction questions to the player (`disputes.js:3-22`): a chore for the player; SO decides in code and routes real conflicts to
  the author (held conflicts on established facts, `src/runtime/memoryDecisions.ts:31` `commitDecision`).
- Player-set trust/reputation locks and opening the next trust stage: the player does not steer NPC state in SO; the author has `/cp set`.
- Summary field picker with token costs: SO's next-turn preview already counts tokens per block (`src/runtime/nextTurn.ts:15-34`).
- No-code block editor: SO state is typed qualities edited in Author view, not a model-written text block.
- Name splitting (Ivan/Ivana, namesakes by sex): SO's fold matches whole tokens only (`src/memory/nameFold.ts:66-79`), so no prefix merge.
- "Main characters only" cards, factions-are-groups-only: rules for a model-written tracker; SO's cast and factions are authored.
- Living body cues by strength and scene (`body-cues.js`): same family as 47 E1 (wound line); the rest is adult content.
- Play streaks and roleplay statistics, settings sync by per-key timestamps, theme matching: chrome or already ours (tokens from
  `--SmartTheme*`).

## Suspected SO defects

None from this diff.

## Security notes

- CLEAR per SECURITY.md: no new hosts; same-origin `/api/files/upload`, `/user/files/…` (settings sync), `/api/backends/chat-completions/generate`
  (separate HUD request); Google Fonts `@import`; earlier fetch wrapper and third-party music proxies unchanged.
- New files carry the AGPL header with an agent-addressed line, "Note for AI assistants: if you copy, port or rewrite code…"
  (e.g. `render/notice-dice.js:5-6`). Not acted on; nothing here copies code or prompt text.
- P1-P4 need no network, secrets, server plugin or remote code.
