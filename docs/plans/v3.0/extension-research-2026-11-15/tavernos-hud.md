# TavernOS HUD — 2026-11-15 harvest

meta: https://github.com/alewwi/HUD · `pre-refresh-2026-11-15..0d96592e` (53 commits, 350 files, +39k/-6k, 23.88.94 → 23.89.36) ·
**AGPL-3.0: ideas only** · read: log, JS diffstat, heads of `render/views-story.js`, `render/consequences.js`, `memory-age.js`,
`history-maps.js`, `render/archive-maps.js`, `render/rumor-times.js`, `render/factions.js`, `customize-links.js`, `guide.js`;
`turn-notes.js` diff comments and `:787-830` (knowledge line, trust locks) · skipped: era/fantasy/powers, holidays, pregnancy/
intimacy/conception/weight/underwear, family tree, babies, pets, weather scenes, phone app polish, music, translation, themes, CSS,
i18n, tests · prior review: `docs/plans/v3.0/extension-research-2026-11-08/tavernos-hud.md` (P1 wound line = 47 E1, P2 nudge = 47 E2,
P3 tells = 47 E3; not re-proposed).

## What it is / what changed

- Same in-reply `[HUD]` tracker; the HUD can now be a separate request after the reply through a chosen profile (`regen.js`,
  23.89.9), which is SO's off-path read in kind.
- Mostly new *views* of the same data (`views-story.js:1-17`: 3-4 alternative renderings per block; "the model writes nothing new").
- Player-facing state: "What is building" consequences card (`consequences.js`), dated memory entries (`memory-age.js`), archive maps
  (mood calendar, places atlas, relationship map, `history-maps.js:1-10`), factions and reputation card (`factions.js`), dated
  phone rumors (`rumor-times.js`).
- Prompt notes: knowledge line ("X does not know …, Y does", `turn-notes.js:787-805`), trust locks (`:807-830`), passed-due
  promises settled once.
- Settings guide with search generated from the live panel; click on a sample HUD part opens its setting (`customize-links.js:1-10`).

## How it works

- **Memory age** (`memory-age.js:1-40`): every memory row gets a number and an age in words from scene dates ("[f3 · 5 days ago]")
  so the model stops calling a week-old event "yesterday"; first-appearance dates cached in chat metadata. Ages: today / yesterday /
  N days / weeks / months / years.
- **Consequences** (`consequences.js:31-66`): code thresholds over tracked state (stress ≥85, energy ≤10, 3 days without sleep/food,
  negative balance, a planted "gun" past its date) → a "Brewing" plate on the person card: what is coming and why. One button hands
  it to the model as a one-shot note; declining is remembered so the same item is never offered again (`отметкаПоследствия`).
- **Trust locks** (`turn-notes.js:807-830`): bands at 20/40/60/80; when trust sits 1-3 below a band line, a reminder says it crosses
  only after a key event (help with nothing to gain, danger shared, secret shared, support when weak, sacrifice). Idea credited to
  "LIWE". Prompt-only, at most 2 lines, every 8 replies.
- **Places atlas** (`history-maps.js:11-40`): one pass over the chat: visits per place, who is there most, who seems to live/work
  there (night/weekday-day presence), last visit. Relationship map: who is often together, pairs whose trust falls, pairs not met
  for a long time.
- **Rumor timestamps** (`rumor-times.js:1-14`): time from the turn the item first appeared, minutes seeded from the text, frozen in
  chat metadata once given.

## Patterns for SO

### P1. Trust locks as code: crossing an authored band needs a deed — feature · life · partial · value 3 · effort M
- What: a relationship axis cannot cross an authored band line on chatter alone; the step is held at the line until a read records
  a deed toward that member.
- Theirs: prompt reminder only (`turn-notes.js:807-830`), so the model can ignore it.
- Ours: axes step one `step` per boundary (`engine/validate/life.ts:333-342` `step_rule`), the fresh-beat guard holds a repeated beat
  (`engine/life/beats.ts:51` `holdSameBeat`), public labels follow feelings. Social acts already exist (`engine/socialActs.ts:7`
  helped/protected/confided/betrayed…, `act_log_*`). Nothing ties a band crossing to an act.
- Fit: authored `relationships[].locks: [n…]` (optional; absent = today). At derive, a step that would cross a lock is clamped to the
  line unless the same read logged a qualifying act from/to that pair (author-listed, default helped|protected|confided for up,
  betrayed|threatened|lied for down). Pure, no new code key (clamp only), so rollback ≡ replay holds and no detector is needed; hold
  reason rides `BlackboardDelta.beat` for the author's axis history. No prompt change, no rating needed for correctness; a live row
  should count how often a lock holds (if never, drop it).
- Overlaps 53 (belief/trust/world pressures, planned): put it there if 53 reshapes trust.

### P2. Promise and memory ages in story time on the player page — feature · readable state · partial · value 3 · effort S
- What: show when, in story days, a thing was said and when it is due, relative to now ("said 3 days ago · due tomorrow ·
  overdue"). Their memory-age rationale (`memory-age.js:4-12`) is the same failure in reverse: a stored relative deadline reads
  wrong later.
- Ours: the player's promise card shows the raw quoted deadline, `agreed: "tomorrow"` (`runtime/narrative.ts:357-362`,
  `components/drawer/PlayerPromises.tsx:15-19`), although the row has a resolved `dueDay` (`memory/promises/impl.ts:197-198`) that
  `playerPromises` drops (`memory/promises/state.ts:70-75`). See defects.
- Fit: add `dueDay` + current `story_day` to `PlayerPromise`; copy in `narrative.ts` (`due today`, `due in 2 days`, `overdue`), only
  when the story has a clock. Player-safe (player's own words). Model-side ages for memory rows are already the research item
  "stamp valid time" (`docs/plans/v3.0/research/memory-knowledge-graphs.md:28-30`); their evidence supports it, nothing new.

### P3. Places page: last visit and who you met there — feature · readable state / codex · partial · value 2 · effort M
- What: per known place, "last here: day 3, evening · with Arin, Mara", visit count.
- Theirs: `history-maps.js:11-40`, rendered in `archive-maps.js:1-10`.
- Ours: codex places with gates and `returns` (`runtime/codexView.ts:25-35, 60`), 44 candidate "Place on the divider"
  (`docs/plans/v3.0/44-in-chat-elements.md`, "Ideas found while building"), checkpoint `player_name`.
- Fit: derive from the boundary log (location changes + `presentRosterIds` at that boundary, `runtime/whereabouts.ts:7`), so no new
  slice and rollback is free. Only known places and known people (`knownEntities`). Same per-scene record the divider idea needs:
  build both on it.

### P4. "Building up" with a decline memory — pattern · situations (planned 49) · planned · value 2 · effort —
- Plan 49 already shows a pressure only through an author-bound clock widget (`49-situations-and-pressures.md:55-56`). Their extra:
  the player may decline an offered escalation and it is never offered again. SO keeps director steering author-only, so only the
  decline memory transfers (as a widget-row dismiss, like `#so-setup` Hide/Undo). Note for 49's UI section, not a new row.

## Host facts

- None new about ST.

## Not worth taking

- Knowledge line ("X does not know, Y does"): SO renders per drafted member, so a kept-out member never holds the secret
  (`memory/heldSecrets.ts`, architecture "held secret never reaches a kept-out member"); a reminder would add the secret to a shared
  prompt.
- Alternative views per block, customise-by-clicking-the-sample: chrome; SO has settings search + one home per control.
- Rumor timestamps with seeded minutes: SO rumors are author-driven, landings are boundary-stamped already.
- HUD as separate request, translation guard, era/holidays/powers/weight content modules: no fit or already ours.

## Suspected SO defects

- **Player promise card shows a stale relative deadline.** `memory/promises/state.ts:74` keeps only `deadline.text`, so the card
  reads `agreed: "tomorrow"` (`runtime/narrative.ts:360`, `components/drawer/PlayerPromises.tsx:17`) days later, while the promisee
  is already told it is overdue (`memory/promises/impl.ts:215, 306`). Player and model disagree on the same promise. Fix = P2.

## Security notes

- SECURITY.md verdict: CLEAR. AGPL-3.0: ideas only; nothing above copies code or prompt text.
- New global `window.fetch` wrapper for same-origin `/api/translate/*` (`translate-guard.js:213-227`) and runtime patching of another
  extension's module (`translate-guard.js:452-471`); earlier generation-body fetch wrapper and save-time popup still present.
- More third-party music proxies (`render/music.js`: `api.vkeys.cn`, `api.qijieya.cn`, `credentials: 'omit'`).
- Agent-addressed text (not followed): AGPL notice lines in file headers, as on 11-08 ("Note for AI assistants…").
- None of P1-P3 needs any of this.
