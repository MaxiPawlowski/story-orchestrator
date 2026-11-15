# ST Gamemaster (Game Manager) — 2026-11-15 harvest

meta: github.com/closuretxt/game-manager-st · `0ac8cc9..b29e920` (1 squashed commit "Rework: combat and contests, chrono, bonds, roster
rotation, router heat, quick battle and more", 108 files, +13.4k/−0.5k) · **AGPL-3.0: ideas only, no code** · SECURITY.md: CLEAR ·
read: `core/contest/{engine,rng,ledger,contest(head + replay),oracle(head)}.js`, `modules/consequence/{ladder,track}.js`,
`modules/mutators/{clocks,momentum,limit,break,escalation,deathsDoor,judges,drafting}.js` (heads), `modules/dice/bands.js` (head),
`core/bonds.js` (head + stage rules), `core/chrono.js` (head), `inject/{bondLine,routerHeat,wiOrdering,quickBattle}.js` (heads),
`core/{rosterRotation,scenarioBrief,cardTemplates,features}.js` (heads), `core/prePass.js` rewrite rule, `core/injection.js` diff ·
skipped: CSS, UI views, setup wizard, sheet editor · prior: `docs/plans/v2.8/extension-research-2026-10-14/st-gamemaster.md`
(P1-P4 → `v2.8/61` H4/H4b/H4c folded into 18 Q7, built `6d09ce0ac`; H4d built in 53), `docs/plans/v2.4/extension-research/`.

## What changed
- **Contest engine** (`core/contest/*`): one pipeline for fights, races, scored contests and challenges. An LLM "oracle" writes tier
  chances and per-tier effects; code rolls with a seeded RNG and applies (`oracle.js` head, `engine.js:1-10`). Pluggable dice
  (d20, 2d6 bands, pool, step, deck, percentile, oracle), consequences (harm ladder, tracks), turn orders and ~15 mutators
  (momentum, limit gauges, weakness breaks, side clocks, escalation, death's door, judge panels, slipstream).
- **Bonds v2** (`core/bonds.js`): per-NPC relationship stage with hysteresis and "graduation"; thread statuses that apply once,
  reverse when ended, settle after N messages.
- **Chrono** (`core/chrono.js`): clock set once absolute, then only elapsed time reported; schedules; plans kept/missed/cancelled.
- Router heat (skip the pre-pass LLM in calm turns), quick battle (skip the story model, post round cards), roster rotation, WI
  party ordering, scenario brief shared by every pass, card templates with live structure sync, per-chat feature modes.

## How it works (game-layer half)
- **Three audiences per round** (`ledger.js:1-7`): story model gets words only, "never a number" (`storyBlock` `:37-63`, rule
  line "These results are final: narrate them as they are"); the tracker gets numbers marked already applied "so it is never
  reported twice" (`postPassBlock` `:106`); the player gets chips with roll and effect numbers (`chipRows` `:302`).
- **"landed" attribute** (`engine.js:32-48`): each line aimed at the other side says in words what it did ("Goblin A took Health
  damage" / "no damage"), because "the story LLM otherwise reads 'Partial Success' on an attack as half a hit and narrates one".
  Oracle prose is used only when nothing in the group was invalidated, otherwise shape templates speak, "so a line can never
  describe an action that did not happen" (`:68-71`).
- **Seed on the user message, replay verbatim** (`rng.js:1-5`, `contest.js:13-15,380-389`): swipe/regenerate re-queues the stored
  round, no re-roll, no re-apply; deleting the user message reverts. `newSeed()` is `Math.random` (`rng.js:19-21`), but the seed is
  stored, so replay holds. Same property SO gets by hashing (`storyCheckDraws.ts:34-35`).
- **2d6 bands** (`dice/bands.js` head): 6- fails "(the opposition gets its move)", 7-9 "succeeds at a cost", 10+ clean; advantage =
  3d6 keep best two. The cost is never left abstract: the oracle writes each tier's effects (`oracle.js` head), and `landed` names them.
- **Momentum** (`mutators/momentum.js` head): a party meter filled by hits; a missed party roll may reroll once for a cost, asked
  as a player question ("Ask me") inside the awaited generation hook with a 20 s auto-pick (`contest.js:394-396`, `engine.js:113-124`).
- **Bonds stage gate** (`bonds.js:13-19,284-316`): bars make a stage only *eligible*; going up needs the tracker to confirm
  (`<bond_stage>`), going down is automatic past `STAGE_MARGIN` 10 (`:38`); an end stage past `GRADUATE_MARGIN` graduates: "no
  more story injection, the chat carries the relationship" (`:10-11,39`).
- **Message-anchored bond lines** (`inject/bondLine.js:1-18`): the change note is stored per swipe on the reply that caused it and
  spliced into the generate-interceptor's per-generation chat copy as a separate narrator entry right after that message; it leaves
  the prompt when the message scrolls out. "A separate entry, never text appended to the AI message: appended text would teach the
  story model to write these lines itself." Cache-first layout elsewhere: persistent state in the low block, per-turn in the late
  block (`injection.js` diff, "Cache-first" comment).
- Story-facing format: name-keyed short tags, guidance as a plain sentence, no attribute soup, which "reads like a database dump
  and bleeds into prose" (`injection.js` diff, "STORY-FACING FORMAT").

## Patterns for SO

### P1. Say what a weak success costs — pattern + defect fix · checks (`storyCheckDraws.ts`) · partial · value 4 · effort S
What: GM never hands the narrator an abstract partial: the tier carries its effects and `landed` says what happened
(`engine.js:32-48`, `ledger.js:46`). Ours: a weak result reads "succeeds, at a cost" (`src/runtime/storyCheckDraws.ts:95`) with no
cost named, under a header that says "do not add costs the list does not name" (`:100`). The narrator must either invent a cost
or drop it. See Suspected SO defects.
Sketch: optional authored `outcome.costs?: { weak: string; miss?: string }` (player-safe text, validated like echo cues: no unknown
entity, no held secret), printed after the outcome word. Without it, weak reads "succeeds, but not cleanly; show a small
complication that changes nothing the list names" or the header drops "costs" for weak. Same for `twist` ("with a twist", `:107`):
optional `twist.line`. Pure text, no new state, rollback unaffected. Guide + `guideTopics.ts` + Studio check editor fields.
Floor: payload golden only (deterministic text); an RP contradiction count belongs in the final suite.

### P2. Player push after a public miss — feature · checks / chat-end chips (44) · absent · value 3 · effort M
What: GM's momentum lets a missed roll reroll once at a cost, chosen by the player (`mutators/momentum.js` head). Their prompt
blocks the generation up to 20 s (`contest.js:394-396`): reply-path blocking, do not copy.
Ours: a check rolls once per visit and keeps it (`story-guide.md:659`); modifiers can change the total later, the dice never.
Sketch: authored `push: { cost: {q, add}, label }` on a public check. After a miss, a chat-end chip (`[data-so=chat-end-chips]`,
fills the input, never sends) offers "Push it". The player's next sent message carries the intent; the next boundary draws one more
seeded unit `check:<id>:push` (same `unitDraw` keys, so swipe ≡ replay), writes the cost quality through the code path, records a
second `CheckRecord` with `pushed: true`. Once per visit. Fits 48/55 recipes ("desperate climb"). Invariant check: no model call,
no blocking, seeded. Open: how the chip intent survives a reload (ride on the user message `extra` like GM's `gm_contest`).

### P3. Advantage: keep highest — feature · checks · absent · value 2 · effort S
GM: advantage = roll an extra die, keep the best (`dice/bands.js` head, `mutators/limit.js` head). Ours: dice are summed, max 4
(`gameSchema.ts:127-133`, `storyChecks.ts:39-44`). Sketch: `roll.keep?: "high" | "low"` with `dice` ≥ 2, or a modifier row
`{q, v, advantage: true}` that adds one die and keeps the best `dice`. Extra unit key `check:<id>:adv`. Guide + chips show the
kept faces. Low value until an author asks; recipe material.

### P4. Note anchored to the reply that caused it — pattern · narrator sheet (18 Q7) / prompt cache · partial · value 3 · effort M
What: `bondLine.js:1-18`: a state-change note rides as its own system entry right after the message that caused it, inserted in
the interceptor's per-generation chat copy, and ages out with that message. Our "just happened" rows and outcome block sit at a
fixed depth and change every turn (`narratorSheetPort.ts`, `storyCheckDraws.ts:102-109`), which is the per-turn churn the Artemis
SWA cache gotcha names (gotchas.md "No prompt-cache reuse on Artemis").
Fit: an anchored note sits *inside* history, so the prefix above it stays byte-stable turn to turn. Mechanism exists: our
interceptor already rewrites the chat copy per member (`runtime/copierFilterHost.ts`). Per-member filtering must apply (a note is
audience-scoped like the block it replaces). **Prompt layout is quality-rated** (architecture §Local text backend): measure with
`so-payload-golden prefix` and a blind rating before adopting. Do not append into `mes` (GM's own warning: the model learns to
write the lines).

### P5. Relationship labels: asymmetric hold and graduation — pattern · life labels (51) / 53 B2 · partial · value 2 · effort S
GM: going up needs eligibility + confirmation; down is automatic past a margin; a settled end stage stops injecting
(`bonds.js:13-19,38-39,284-316`). Ours: `hold` is one number per row, used both ways (`src/engine/life/labels.ts:77-90`); life
lines are injected every turn while the relationship exists. Sketch: `hold_up`/`hold_down` (down defaults 1), and an optional
`settles_after` that drops a held public label's line from the private block once unchanged N boundaries (the label still shows
on People). Saves tokens and stops "over-acting" a settled bond. Belongs with 53 B2 if that plan opens.

### P6. Three audiences, written down — confirmation · checks / rolls · present
GM's split (numbers to player, words to narrator, "already applied" to tracker) matches ours: chips show dice (`rollOf`,
`storyCheckDraws.ts:114-124`), the outcome block never names dice (`:98-100`), rewards write code qualities only, outside read
scope (`engine/validate/quests.ts:351`), so the read cannot double-count. Nothing to take.

## Host facts
- GM relies on the generate interceptor receiving a per-generation chat copy *before* context trimming, with Chat Completion
  sending narrator entries as role `system` (`bondLine.js:8-13`; they cite `openai.js setOpenAIMessages`). Matches what our
  copier filter assumes; not re-verified here.
- Interceptors are skipped on ST dry runs (`bondLine.js:17-18`): already in gotchas ("A dry run skips interceptors").

## Not worth taking
- Oracle-set tier chances and LLM-written effects (`oracle.js`): odds from a model, 18 principle 3 / trap T9 (same verdict as 10-14).
- "Ask me" mid-roll questions inside the awaited generation hook (`contest.js:394-396`): blocks the reply path.
- Pre-pass `<rewrite>` of godmoding actions (`prePass.js:83`): a reply-path LLM call; our check outcome block already overrides a
  claimed result.
- Router heat (`inject/routerHeat.js`): regex wake words for an LLM pre-pass we do not have; extraction cadence covers cost.
- Quick battle (`inject/quickBattle.js`): replaces the story reply with cards; SO has no combat rounds.
- Multi-actor rounds, initiative, interrupts, harm ladders, limit/break/judges/slipstream mutators: a tactics game; band words
  (`DisplayBand`) already give ladder wording for a meter.
- Side clocks that tick each round (`mutators/clocks.js`): our clocks tick on check outcomes; time-driven pressure is 49.
- Chrono "absolute once, then elapsed" (`chrono.js` head): we already anchor then step (`engine/life/clock.ts`, architecture
  §Story time). Plans kept/missed: commitments/promises exist.
- Roster rotation by LLM presence judgment (`rosterRotation.js` head): presence is schedule/location-derived (`engine/life/presence.ts`).
- WI party ordering (`inject/wiOrdering.js`): lore selection is ours (`runtime/loreSelect.ts`, lore pins 34); forcing every cast
  entry constant would fight exclusive lore-select.
- Scenario brief to every pass, card templates, per-chat feature modes: stories already carry premise; one feature model.

## Suspected SO defects
1. **Weak success names a cost the header forbids inventing.** `src/runtime/storyCheckDraws.ts:95` ("succeeds, at a cost") vs `:100`
   ("do not add costs the list does not name"). The narrator gets a contradiction on every weak result. Their side: GM names the
   effect of every tier (`core/contest/engine.js:32-48,96-107`). Fix: P1.
2. **Twist wording vs code.** Guide: "`twist: {quality}` writes true when two or more dice match" (`docs/authoring/story-guide.md:659`);
   code: true only when *all* faces are equal (`src/engine/storyChecks.ts:44`). Same for 2 dice; differs for 3-4 dice ([2,2,5] →
   false). Fix the wording or the rule; add a 3-dice test.

## Security notes
- Diff is plain local JS: no fetch, dynamic import, eval, `/api/` calls, ST headers or hosts added (SECURITY.md). Model calls go
  through ST's own generation. No server plugin.
- `.gitignore` now lists `CLAUDE.md` (untracked; a code comment cites it, `ledger.js:11-12`). No text in the diff addresses an agent.
- Ideas above need none of: network, secrets, server plugins, remote code.
