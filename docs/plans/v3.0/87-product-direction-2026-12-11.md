# v3.0 87 — Product review: immersion, the player's mission, fun, exploration (2026-12-11)

Owner 2026-12-11: "take a step back and review our engine and how we handle the immersion, and the thrive the user mission,
fun, exploration. What missing pieces you see? whats good, whats not. How our features converge together."

Claude, read-only. Sources: spec v2, plan 70 (deep review 2026-11-28), owner playtest notes 2026-11-29, plan 75 + 76-81
(playtest review), private campaign review of the 2026-12-06 playtest (counts only here), plan 85, story guide.
Nothing built or run. Plan 70 covered cost, process and pipeline; this doc looks at the play experience only.

## 0. Thesis

The engine solved the problem the spec named (plot wanders, setups never pay off) with a deterministic graph, and it guards
**who knows what** very well. It does not yet guard **what is true**, **when things happen** or **whose moment it is**. Those
three are what break immersion in the recorded play, and each is held today by prompt text that a 31B model ignores on a
measurable share of replies (plan 70 W2: ~25-35%).

Rule this review argues for: anything that matters to immersion is enforced by structure (what the narrator sees, when it
sees it, and a check after the reply), never by a sentence asking it to behave.

## 1. What is good (keep and build on)

- **Rollback = replay.** Swipes and edits are safe; no other ST tool can say that. It is the base for everything below.
- **Secrets hold.** 12-06 review: 139 replies, 0 authored secrets leaked, private guidance kept by every member.
- **Character voices.** Same review: backstories reproduced faithfully, tics kept, voices distinct (1 low bleed case).
- **Agency defaults are the right philosophy** (`engine/agency.ts`: never narrate the player's act, words, feelings).
- **The stuck ladder + engagement read** (`pacing/stuck.ts`, `pacing/engagement.ts`): derived, no model call, tells aftermath
  from stall. This is the correct pattern: code decides, the narrator gets one line.
- **Open stretches and encounter menus** are the first real exploration design.
- **The game layer exists** (quests, checks, codex latches, clocks, factions), deterministic and rollback-safe.

## 2. What breaks immersion (evidence, by severity)

### B1 The world's truth is not protected (highest)
- 12-06: 29 findings, 7 high. The authored central mystery was replaced by an invented one (an antagonist group, a villain,
  a resource, a leader that exist nowhere in the campaign). Chain: an early scene ran off its guidance -> an arrival transition
  fired 2 replies late, so the arrival lore was absent at the moment the narrator needed it -> it invented -> the reading
  model stored the inventions as facts -> canon repeated them -> later, with the right lore present, memory won.
- Memory has a hard conflict state (`memory/conflicts.ts`), but its stores are `memory | ledger | scene`. **Authored lorebook
  text is not a side of any conflict.** An invented leader contradicting an active lore entry is stored live.
- The living director drafted 4 branches built on the inventions (`checkDirectorOps` checks shape and secrets, not lore).

### B2 Things happen at the wrong time
- Arrival lag: the arrival beat's scripted opening, refusal, clock and check were all lost (12-06 P2); 11-29 C13 transition
  one boundary early; guild-hall exit note ~5 rows late (P5); wall breached by a seeded roll before anything reached the wall
  (C36). Mechanism: cadence + apply at next boundary + one transition per boundary (plan 70 W2).
- Root design gap: a beat only owns its own scene while active. Nothing stops the *previous* beat's replies from resolving
  what the *next* beat owns (arriving, being admitted, learning the cause).

### B3 Whose moment it is
- The most visible flaw in 11-29: the narrator writes the companions' lines, then each companion replies to the same beat
  (C6/C22/C26, rounds 1, 6, 12, 15, 16, 20, 21). Also a narrator reply wholly in a companion's voice.
- Companions resolve the player's fights (C25: the fight ended in a companion's reply, no roll; 12-06: the outcome of the road
  fight voiced right, but nobody asked the player). Agency defaults stop the narrator writing the player, not companions
  taking the player's spotlight.

- Correction (Claude 2026-12-11, while planning 88): the voice-overlap evidence above is from 11-29, before the narrator
  self-voiced directive and the cross-voice trim merged (fa73edebd, dd1eb8718; companion quotes 8/10 -> 1/20). What remains is
  in 88 part C, starting with a recount (C0).

### B4 Telling instead of discovering
- "Give up roughly one clue per scene of real effort, never hand over the answer" is guidance text; the full (wrong) answer
  was handed over in one reply before its beat even started (P4). "Do not show X yet" failed while lore naming X fired on
  every prompt by keyword (P1, O1). Negative instructions plus present material = the material gets used.

### B5 It is slow
- 11-29 rounds: 49-333 s, typical 90-200 s for 1-3 replies. A 2-minute wait between beats breaks flow more than any missing
  feature. (Plan 70 W3 owns the fixes; restated here because it is an immersion cost, not just a performance number.)

### B6 Chrome around the fiction
- Normal play shows the chat plus a meta line under every reply, up to 6 in-chat element kinds, a HUD, banners
  ("Stops the story: N are muted" mid-road, 11-29 C30), status chips. The VN stage was empty or wrong in 11-29 (C3, stage =
  enabled members). Each is reasonable alone; together they keep reminding the player of the machine.

## 3. How the features converge (and where they do not)

Mapped onto one player loop: **intent -> world answer -> consequence -> remembered -> next pressure**.

| Loop step | Built | Gap |
|---|---|---|
| Intent | agency defaults, OOC, offers, "What could I do?", chips | no notion of the player's spotlight; decision points not required |
| World answer | narrator + guidance, talk control, speaker direction, inner voice, polish | prompt-only; one character can speak twice per beat; no post-reply check of guidance, "do not" lines or voice ownership |
| Consequence | gates, transitions, checks, quests, factions, clocks, recap "Because you…" | arrives 1-3 replies late; few authored checks, so most outcomes are narrated, not decided |
| Remembered | memory tiers, canon, codex, ledger, curator, witness, promises, rumors | stores what was written, true or not; authored lore outside the conflict check |
| Next pressure | pacing/tension, stuck ladder, agendas, life, living director, branching, pressures, echoes | ~10 overlapping "world reacts" systems; campaign uses few (plan 70 W6); director grounded in memory, not lore |

Convergence is strongest in step 5 (many systems) and weakest in steps 2 and 4, which are exactly where B1-B4 live. The
project has invested in *more reactions* while the *truth of the world* and the *player's moment* had no owner.

## 4. Direction (Claude's recommendation)

North star: **the world stays true, the player's choices decide, and it answers fast.** Proposed order, each a plan of its own:

1. **Truth authority (B1).** Every memory row gets a provenance class the code already half has: `authored` (lore, cards,
   story text) > `established` (author-accepted or the player acted on it) > `narrated` (read from a reply). New named
   entities the reply introduced that no lore, card or roster names (a leader, a cause, a faction) are stored `provisional`:
   kept for local continuity, never promoted to canon, the director or other members until a later reply by the player
   engages them or the author accepts. Add lore as a side of `memory/conflicts.ts`: a fact contradicting an *active* entry
   of the story's lorebooks is held, the lore stands. Director ops checked against active lore the same way. Measurable:
   invented-name rate and contradiction count per 100 replies (see 7).
2. **Beats own their scene ahead of time (B2).** When a beat is the likely next one (an exit's gate is partly met, or the
   party heads to its place), its *entry facts* are reserved: the current beat's prompt gets "X has not happened yet" from
   code (not authored prose), and its arrival lore is loaded one beat early as setting, without its secrets. Read arrival
   gates on the player's own line (the player saying "we walk to the gate" opens the read now, not at cadence).
   Deterministic, rollback-safe, no new model call.
3. **One voice per character (B3).** The narrator writes the world and non-roster people only; a check after the reply moves
   or drops lines spoken by a roster member who has a turn this round (the trim exists in part, plan 42 G1 / pt-xvoice).
   When the narrator already covered a member's beat, that member's turn is skipped, not re-run.
4. **The player's spotlight (B3).** Extend the agency policy: at a beat marked climactic (tension `critical`/`peak`, or with an
   authored check), companions set up and assist, the decisive act is offered to the player; an authored check is the default
   for any fight or risk at such a beat (Studio diagnostic: a `peak` beat with no check and no `player_action`).
5. **Engine-dispensed discovery (B4, exploration).** Clues and reveals become authored items the engine hands out: when the
   player investigates (read signal) the narrator gets *the next one* of the beat's clue list, never the rest; the codex
   latches it and the player sees it in the journal. Lore the beat must not reveal yet is kept out of the prompt by gating,
   not by "do not". This turns "never hand over the answer" from a request into a fact, and makes exploration visibly
   rewarding (each discovery is recorded, shown, and counts toward gates).
6. **Speed as a product gate (B5).** A round budget (proposal: 45 s for one reply at local defaults) that a feature must not
   push past; side passes that miss it move off the path or off by default (plan 70 D1 rule, applied to latency).
7. **Immersion scoreboard on every playtest transcript.** The 12-06 review's five categories (invented names, lore
   contradictions, out of character, continuity, place/beat mismatch) plus transition lag, voice-overlap count and round
   time, labelled by another model (no spoilers to the owner). This is the acceptance signal plan 70 found missing, and it
   measures the whole, not parts.
8. **Then presence (B6):** quiet player chrome by default (meta line off, banners only when the story truly stops), and the
   VN stage plan 70 D4 deferred.

**Stop or shrink:** no new "world reacts" system until 1-5 land; consolidate the reaction systems the campaign does not use
behind one switch per pillar (Truth, Pressure, Agency, Presence), each with one player surface.

## 5. Unresolved questions (owner)

- Accept the north star and the order 1-8? (Claude: 1, 2, 3 first; they explain most of the 12-06 high findings.)
- Truth authority: should a provisional invention the player never engages fade after N boundaries, or just stay local?
- Spotlight: OK for companions to be told explicitly not to land the decisive blow at climactic beats?
- Round budget: is 45 s the right target for local play, or should it be per hardware profile?
- Consolidate unused reaction systems behind pillar switches (changes the 2026-10-09 everything-on rule further)?
