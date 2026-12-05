# Plan 75 area C: voice and prose (Claude 2026-12-05)

Offline, read only, no model, no page, no lane. Sources: owner chats `2026-11-29@00h56m28s133ms` (long, 495 rows: 127 narrator,
109 member 1, 101 member 2, 3 others) and `2026-11-30@20h02m55s311ms` (fresh, 467 rows: 126 narrator, 97 member 1, 95 member 2,
3 others); `owner-playtest-2026-11-29/journal.jsonl` (talk decisions, repair lines) and `payloads.jsonl` (1178 delivery lines read).
Member 1 = the heavy-weapon companion, member 2 = the archer companion (same numbering as 74 J would not hold; this file's own).
Message ids are `#N (long|fresh)` = ST mesid. Quotes and per-id lists: gitignored
`test/sessions/evidence/playtest-review-2026-12-05/C/` (`quotes.txt`, `glitches.txt`, `anachronisms.txt`, `skips.txt`, `stats.json`).
Recorded replies are after the live repairs (cross-voice, own-name, gaze, dash, stray-script), so every count below is what the owner saw.
Not re-reported: 74 C-narrator (narrator acting for members, e.g. #19 long), 74 J (stock openers), 74 K (world events), duplicate
narrator post at checkpoint entry (74 F).

## Findings

- **C1 Appearance-descriptor tics (members).** Class: repetition. Count: member 1 eye-colour phrase in 62/109 (long), 52/97 (fresh);
  member 2 eye-colour phrase 50/101, 52/95; member 2 build phrase 1/101 (long), 46/95 (fresh); member 1 weapon-material phrase 22/109,
  33/97; member 1 stance phrases ("plants boots", "shifts weight", "coiled") 12-24 each per chat. It grows within a chat: eye colour,
  first half vs second half, member 1 48 % -> 65 % (long), 44 % -> 63 % (fresh); member 2 34 % -> 65 %, 40 % -> 69 %; member 2 holding-
  position phrase 1 -> 16 (fresh). Ids: `quotes.txt` `descriptor_*` (first 12 per phrase). Root cause: the cards carry these appearance
  words (member 1 card: eye colour 1, weapon material 1; member 2 card: colour 4, build 1), so they sit in every prompt; the model reuses
  them. `characters.deliveryRepetition` (on) named them in its "Lately you keep using" line in almost every draft (member-1 eye phrase
  323 times, member-2 eye phrase 221, build 69 across the 1178 lines) and the rate still rose. The same line does cut verb tics: a
  speech-tag phrase of member 2 fell 20 -> 1 between halves of the long chat, a voice phrase 13 -> 6. So the line works on manner
  words and not on appearance words, and may prime them (74 J unresolved question). Severity: medium (the most visible prose flaw in
  both chats, owner-visible every round). Fix status: W-G2 arm `repetition` prepared, branch `v3.0-75c-reparm` 0a136e2a5 (off =
  `characters.deliveryRepetition` false, rubric `phrasing`: stock / manner / flow); not run (GPU). Proposals, not built: (a) a
  descriptor fold repair (drop a colour/build adjective already used by the same speaker in its last 5 replies: "his <colour> eyes"
  -> "his eyes"), deterministic, needs exact-pair rating N 40 before default; (b) keep appearance words out of the repetition line
  (named words came back); (c) campaign side: trim fixed appearance words from the two cards (route to another model).

- **C2 Narrator scene-motif repetition.** Class: repetition. Count: fresh, a light motif 46/126 narrator replies, a "mechanical"
  movement descriptor 47/126 (long 5/127), a hum motif with "low-frequency" 7; long, a fog motif 16/127 (all in the first half), a
  thrum motif 18/127 (17 in the second half). Motifs follow the location, so part is legitimate scene anchoring; the "mechanical"
  descriptor is a tic. The repetition line named these (56, 50, 44 times). Severity: low-medium. Fix status: covered by the C1
  `repetition` arm (the narrator gets the same line); nothing else built.

- **C3 Capital letter glued to a word.** Class: stray token. Count: 2 in these chats (#143 fresh, inside speech, the one the owner
  flagged; #454 fresh, inside speech); 15 tokens over all 1923 assistant swipes in the owner's ST data. Root cause: model sampling
  artifact; the stray-script repair covered CJK runs only. Severity: low-medium (garbled word in the visible reply). Fix status:
  **built**, branch `v3.0-75c-glued` af3c269b4: `src/polish/gluedCapital.ts` drops one capital stuck to the end of a lowercase word
  (3+ letters) before a space, punctuation or a mark; drops the whole token when the same word follows ("theX the"); runs in the
  existing stray-script pass (same switch `display.strayScriptRepair`, own journal line, rolled into the so-kpi `strayScript` rate).
  Replay over the 1923 owner swipes: 7 replies changed, 7 tokens, 0 false hits; the 8 hyphen-joined glitches ("theX-rank") are left
  (cutting the letter would not mend them). Gates owed (Vast down): only `npx jest src/polish src/runtime/strayScriptPass.test.ts
  src/features src/guide src/copilot` (62 suites green), `npm run typecheck`, `typecheck:test`, `debug:typecheck`, eslint on changed
  sources, `node --test scripts/debug/lib/guardrailKpi.test.mts` ran here.

- **C4 Truncation.** Class: length. Count: 0 of 655 member and narrator replies end mid-sentence or with a stray tail (both chats).
  #143 fresh is a mid-quote token (C3), not truncation. Severity: none. Fix status: none needed.

- **C5 Reply length.** Class: length. Count (words; median, p10-p90): narrator 165 (128-196) long, 177 (128-232) fresh; member 1
  118 (90-151), 122 (85-156); member 2 103 (74-129), 105 (77-137). Narrator median first vs second half 151 -> 173 (long), 158 -> 196
  (fresh); narrator replies of 200+ words 10/127 long, 39/126 fresh (max 281). Members grow ~10 %. Root cause: not isolated offline
  (climax scenes in the fresh chat's second half; the narrator's own thinking plans "2-4 paragraphs"). Severity: low. Fix status:
  propose only: watch the narrator 200+ share on the next playtest; any max-length or sampler change is a measured run (DRY/loop rule).

- **C6 Out-of-world words.** Class: register. Count: Earth oaths 3 in fresh (#134 and #346 member 1, #380 an NPC line in a narrator
  reply), 0 in long apart from a modern-religious curse used 21 times by member 1 (long); in fresh member 1 switched to an in-world
  variant (28) the campaign does not define. Modern or meta words: 1 car word (#26 long, narrator), 1 game term (#5 long, member 1),
  "okay" 1 (#439 fresh), physics register 13 ("frequency"/"low-frequency" 12, 10 of them fresh narrator; "sonic" #404 fresh), "adrenaline" 3. About 20
  clear slips plus the 21 curses in 655 replies. Root cause: no story-level lexicon exists; the per-member `avoid` list (delivery line
  "Say it your own way instead of", polish targets) is supported but the campaign roster sets none (0 such lines in the payloads).
  Severity: low. Fix status: proposed, not built: campaign roster `avoid` lists for the two companions and the narrator (campaign
  repo, another model reviews content; prompt text, so W-G2 rule applies); a deterministic word swap was rejected (needs per-story
  in-world substitutes, a new story field during the feature freeze).

- **C7 Malapropisms and splices.** Class: grammar. Count: a wrong verb for lifting a weapon 23 (long, member 1; 0 in fresh);
  "white-knuckle" with knuckles as subject or as a verb 3 (#200, #346, #351 fresh, member 1) and on non-hands 3 (#134, #146, #243 long,
  narrator); noun-name splice "child-<Name>" 3 (#335, #356, #364 fresh; the coined "child-<creature>" compound, ~20, reads as
  intended); doubled words 0. Root cause: model wording. Severity: low. Fix status: none (no safe deterministic rule; a candidate for
  the polish targets once polish leaves shadow).

- **C8 Action-asterisk formatting.** Class: formatting. Count: replies mixing asterisk-marked and unmarked narration paragraphs:
  narrator 18/127 long, 2/126 fresh; member 2 7/101, 9/95; member 1 2/109, 4/97 (42 of 655). Wholly unmarked narration: narrator
  56/127, 30/126; member 2 0/101, 23/95; member 1 2/109, 14/97. Odd asterisk counts 0. One past-tense member reply (#296 fresh).
  Root cause: card example formats differ (71 own-name finding) and the narrator card's style is unmarked prose half the time.
  Severity: low (italics only). Fix status: proposed, not built (Claude 2026-12-05): "mark the unmarked narration paragraphs of a
  reply that marks narration elsewhere" is deterministic, but plain prose is a valid style and the cross-reply mix would stay; it
  needs a switch home (feature freeze) and the owner's call.

- **C9 The player's character described or voiced.** Class: cross-voice. Count: 0 replies give the player quoted words; 45 replies
  name the player in narration, almost all others reacting to him or the world acting on him; 2 narrate the player's own declared
  action as subject (#160 long member 1, #320 fresh narrator). Severity: low. Fix status: none; the polish `player-echo` / `retold`
  measures already count this family.

- **C10 Turn order.** Class: who speaks. Counts (long 150 rounds / fresh 137): narrator first after the player 49 / 66, last 97 / 75,
  silent 26 / 14 rounds; member 1 silent 42 / 40, member 2 48 / 41. Most common orders: both members then narrator 56 / 39; narrator
  alone 23 / 29. Narrator twice in one round 3 / 3: 5 are the authored checkpoint-entry line after a narration (#45, #60, #481 long;
  #66, #443 fresh; known, 74 F), 1 is a real double (#76 fresh round: #77 and #79). A member named in the player's line but silent
  that round 14 / 11 rounds (`skips.txt`); most are third-person mentions, a few address the member directly (#60, #176, #474
  long). Talk decided a speaker who then never posted: 10 / 10 rounds (`decided_not_posted`, e.g. #60, #474 long, #245, #464 fresh);
  cause not settled offline (owner deletes and regenerates, a chain yielding to the player, 24 empty-reply retries). Severity: low-
  medium. Fix status: routed to area D (talk and pipeline), nothing built here.

- **C11 Thought and reasoning leaks.** Class: leak. Count: 0 of 655 visible replies carry thinking markers, planning lines or meta
  words; thinking present on 85-93 % of replies; 0 thought-leak repairs journaled. Note: the narrator's thinking often holds the full
  draft of the reply (#19 long: 70 s of thinking) - latency, area D. Severity: none for prose. Fix status: none needed.

## What the existing guards did in these chats
- Cross-voice trim (on): 7 journaled cuts over both chats (4 member world, 1 narrator acted, 2 said); own-name 10 moves.
- Delivery repetition line (on): reached nearly every draft; cuts manner tics, not appearance words (C1).
- Gaze and dash repairs (on since 59 D2): recorded replies already repaired; `so-prose-measures repair` on the fresh chat finds 0
  more to change while 63 of 321 replies still hold gaze words (main-clause gaze sentences are out of scope by design).
- Stray-script repair (on): CJK only, nothing to do here; extended for C3.
- Polish: owner had `characters.polish` off; shadow only anyway; no `avoid` targets authored (C6).

## Branches (unmerged, gates owed)
- `v3.0-75c-glued` af3c269b4: C3 fix (code, copy, settings reference, guide bundle, so-kpi rollup).
- `v3.0-75c-reparm` 0a136e2a5: C1 W-G2 arm `repetition` + rubric `phrasing` in `scripts/debug/lib/ablation.mts` / `ablationV2.mts`;
  `node --test` ablation suites green, `debug:typecheck` green. Run shape: a lane copy of either chat, `plan --features repetition
  --points 24 --seeds 1,2 --lead 2`, `run`, `pack2 --planted 6`, `rate2` (Sol + Opus), `score2`, rule v2; beside the verdict, the
  appearance-descriptor rate per arm (C1 metric).
- Both need the full `npm run gates` on Vast before merge (owner rule, box down).

## Unresolved questions
- Descriptor fold repair (C1 a): build behind its own switch for an exact-pair rating, or wait for the `repetition` arm verdict first?
- Campaign `avoid` lists (C6) and card appearance trim (C1 c): campaign repo change, another model; owner OK?
- C8 action marks: worth a switch, or accept mixed formatting?
