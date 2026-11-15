# Worldhopper Engine — 2026-11-15 harvest

meta: Coz (`Coz-rp`) · head `175aaf5` (2.0.1) · **Unlicense** (public domain; reuse allowed) · new repo · read: `README.md` (What it
does → Stage mode), `ledger-core.js` exports + `:340-475` (ride/end checks), `:862-1000` (cut-only lint), `:1038-1091` (pronoun check),
`mind-core.js:22-32`, `:143-215` (`needsUpdate`), `:548-600` (`watchLines`, scene-scoped render), `card-core.js:225-235` · skipped:
`codex/*.md` content (adult metaphysics modes; mechanism only), stage CSS, `views.js`, `extras/wh-power` · no prior review ·
SECURITY.md: CLEAR (optional `wh-power` plugin, skip it).

## What it is

An engine for one genre (possession / body swap / hypnosis / mind control), but its machinery is general: per-character **codex modes**
(lorebook entries off everywhere, switched on only in chats of characters that pick the mode), a **Body Ledger** (who drives which body,
powers, aliases, who knows), **World notes** (important objects with owner/holder/place, who-knows-what with how they learned, where
everyone is and wears, story clock + deadlines), a **Mind Book** (per-subject records with stages, triggers, use counters that fade on the
story clock), **moment boxes** (model marks the big moment with `%%tag%%…%%/tag%%`, a display-only regex styles it), and an optional
**Stage mode** restyle of all of ST (narration + faces, a Board of who is where, books as sheets). A side model updates the books after
each reply; the next send waits for it.

## How it works

- **Asymmetric evidence for removing state** (`ledger-core.js:340-475`): adding a ride is a model diff; ending one needs a second yes/no
  check that must answer YES only on shown evidence and quote the deciding words ("When it's unclear, answer NO", `:470-473`). A scene
  moving away or a body not mentioned ends nothing.
- **Cut-only reply lint with named rules** (`:862-1000`): "You may ONLY cut"; each cut is `CUT [RULE]: <exact text>`, rules CONVERSING /
  SYNC / POINTER / SECRET (narration hinting at what the player was not told); the rule tag lets code verify the claim before cutting
  (comment `:868-871`: untagged, 4 of 5 cuts on real replies were fine lines). Original restorable from the message menu.
- **Model-free per-turn lines** (`mind-core.js:548-575` `watchLines`): a trigger phrase in the newest message → "if X heard it, it fires
  now"; a controlled person present → one line; an unperceived person present → how the scene reads from both sides. Presence = named in
  recent messages.
- **Update only when needed** (`mind-core.js:191-215` `needsUpdate`): a book's model pass runs only if its words appear, someone in it is
  named, or a subject is mid-state; the "influence" kind always runs because its uses carry no keywords (their Gym: gating missed 11 of 35
  first uses).
- **Scene-scoped detail** (`mind-core.js:571-575`): people in the scene get their full entry; everyone else one short line; full entry back
  when they re-enter. Host personas (README "Host personas"): a 3-line, ~60-word sheet (Look / Voice & habits / Life) for card-less people,
  written once, in the prompt only while that person is in the scene.
- **Use counters with fade** (`mind-core.js:31-32` `FADE_DAYS`, `FADE_EVERY`; `:143` `influenceNow`): a power changes someone a little per
  use; stage started/growing/holding; optionally fades on the story clock.
- **Quick actions** (README "Quick actions"): a tap writes the move into the input without sending; on send the ledger records the move on
  the player's message before the reply is generated.

## Patterns for SO

### P1. Removing state needs stronger evidence than adding it — pattern · extraction/life · our state: partial · value 3 · effort M
Their END check: separate yes/no pass, YES only on shown words, quote required, default NO. SO's read applies deltas symmetrically through
the evidence rule (`extraction/evidence.ts`, `extraction/commitGuard.ts`); presence/agenda/arc closes and quest fails are as easy to write as
opens. A false "left the scene" / "arc resolved" / "promise released" silently removes context (and for promises, `memory/promises/contract.ts:27`
already demands the promisee's own words). Sketch: classify deltas as additive vs destructive per key family; destructive ones need a
quoted span that resolves on the revision (audience.ts span rules) and, below a judge floor, a second judge check (`judge.uses.*`, never
blocking). Measure first: count destructive deltas later reverted by the author or contradicted in `so-live-suite` goldens.

### P2. Cut-only reply lint with rule-tagged exact quotes — pattern · polish / held secrets · our state: partial · value 2 · effort M
SO polish rewrites flagged windows under guards (`polish/guards.ts:111-139`: added-name, copied-reference, length band, target-rose). Not
present: a cut-only pass whose every cut names its rule and is checked in code before applying. Candidate rule for SO: narration that
states a held secret to the player (SO guarantees inputs per member; the reply of a member who knows can still put it in narration). Reuse
`restingFilter` restates check (`runtime/managerWiring.ts:306`) as the code verifier: cut only spans the resting filter would remove. Must
stay off the inner voice and thinking (owner rule); restore via the polish ledger (`polish/ledger.ts`). Flag: in-fiction disclosure by a
knower is legitimate; only narrator-voice spans qualify, so precision must be measured before default-on.

### P3. Model-free "lines for the moment" from the newest message — pattern · life/memory · our state: partial · value 2 · effort S
Trigger phrase in the newest player message + subject present ⇒ deterministic one-line note to the drafted member. SO has the pieces:
cue phrases (`engine/life/cues.ts`, `cueSelection`), read keys on memory rows, presence (`engine/life/presence.ts`). Check whether a
cue matched in the player's *current* message reaches the drafted member's private block on this turn (not after the next read). If not,
a code-only "said just now" line via `MemoryInjector.addPrivateSource`, held-secret filtered.

### P4. Card-less NPC sheet, in prompt only while on stage — feature · cast/living world · our state: unknown → check · value 2 · effort M
Three short lines (look, voice, life) for people the story invents without a card; only while present. SO: codex entries and living
director stubs (`liv_` checkpoints) can introduce people; `/sendas` NPC replies exist (`effectsApplier.ts`). I found no "incidental
person sheet" (grep `incidental` empty). Fits character distinctness and the image track (the look line seeds portraits, as their Pictures
section does). Would be a codex entry kind with presence-gated injection; curator proposes, never writes (stagecraft rule).

### P5. Use counters that fade on the story clock — pattern · game layer · our state: partial · value 1 · effort S
Ours: mood expires to baseline (`engine/life/presence.ts:35`), story time is one code int (v2.8 50). A generic "grows per use, decays per
N day-parts" quality kind would serve 53 (belief/trust pressures, planned). Add to plan 53 as an option, not a new plan.

### P6. Moment boxes — idea only · in-chat UI · our state: partial (v3.0 44) · value 1
Model-marked passages styled by a display regex; never box what the player was not told. SO forbids writes inside `.mes_text`
(architecture §Layering), and SO knows its moments in code (fired transition, discovery, quest close), already shown as divider /
because-ribbon / discovery card in slots. Nothing to take beyond their rule "a box itself can give a secret away", which SO's discovery
card already follows via latches.

## Host facts

- ST has no pronoun field for personas; they add one per persona (README "Your pronouns"). SO's `player` profile (`engine/player.ts`)
  renders one role line; pronouns there would be authored, not a host field.
- A display-only regex script turns marker text into HTML without changing the stored message; models must be told the markers, so they
  cost prompt tokens on every turn the mode is on.

## Not worth taking

- Body tabs (one draft per body, joined on send): genre-specific.
- Stage mode full ST restyle: SO restyles ST only behind per-rule flags (`src/styles/host.css`); their speaker-from-prose attribution is
  guesswork SO avoids (group members are real ST speakers).
- Waiting on side passes before the next send: SO keeps extraction off-path by design.
- `wh-power` shutdown plugin: unrelated.

## Security notes

- CLEAR per SECURITY.md: same-origin `/api/characters/merge-attributes|import`, `/api/images/upload|delete`, `/api/files/upload|delete`,
  `/api/plugins/wh-power/*`. Optional `extras/wh-power` server plugin runs fixed `powershell`/`taskkill` on ST's parent PID; anyone who
  can reach ST can shut it down. Do not install.
- Image generation goes through the user's own ST Image Generation setup; no third-party hosts.
- Content note: codex modes are adult-themed; the extension refuses host sheets describing minors (README "Host personas").
- No agent-addressed text found in files read. Ideas above need no network, secrets or server plugin.
