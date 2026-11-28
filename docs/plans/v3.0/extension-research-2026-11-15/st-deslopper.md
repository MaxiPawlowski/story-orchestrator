# ST Deslopper — 2026-11-15 harvest

meta: `C:/dev/st-extensions-research/st-deslopper/source` · head `cc1c5b7` (single commit) · AGPL-3.0: ideas only, no code ·
read: README, `rules/index.js` + every rule header, `core/pipeline.js`, `core/repair.js` (head), `core/seed.js`, `core/speech.js`
`windowLeft`, `st/interceptor.js`, `st/display.js`, `st/rewrite.js` (head), `stats/measures.js` (metric table), settings keys.
Skipped: rule bodies, UI, `lang/*`, `stats/lexicon.js`. Same author as Recast (`docs/plans/v2.8/extension-research-2026-10-14/recast.md`,
rows R3-R8 in `v2.8/61`). SECURITY.md: CLEAR (no network).

## What it is

Deterministic, model-free cleaner for reply prose. 29 rules (contrast frames, negated actions, stock phrases, dash budget,
echo of the user's line, hurry closers, staged questions, three-in-a-row, gesture/stare/worn-image budgets, leaked thinking
and chat-template tokens, chatbot sign-offs, text fixes) plus user regex patterns. Three targets: display (non-enumerable
`extra.display_text`, never saved), outgoing prompt history (generate interceptor rewrites the prompt copies), and an opt-in
"rewrite saved messages" mode. A stats popup scores slop per chat on the original text.

## How it works

- Pipeline (`core/pipeline.js:1-17`): protect code/tags/macros, split dialogue vs narration, run each rule on its scope, then a
  shared repair step; if repair cannot make the result read right, that rule's change is dropped for that message
  (`core/repair.js:1-13`). "A missed tic is better than a broken sentence."
- Every pick between replacements is seeded by message text + rule id (`core/seed.js:1-30`), so the display never flickers and
  the outgoing prompt is byte-stable per message (they cite prompt caching).
- Budgets, not bans (`core/speech.js:187-198` `windowLeft`): first N of a family per window of replies stay; extras are cut only
  in shapes where the sentence stands without them (`rules/gestureBudget.js`, `stares.js`, `wornImages.js`, `loneLines.js`).
- Prompt cleaning (`st/interceptor.js:12-56`): every AI message in the prompt copy is cleaned from the original; on `continue`
  the last reply goes exactly as saved (the continuation is glued onto it).
- Display (`st/display.js:1-40`): `display_text` defined non-enumerable so `JSON.stringify` and `structuredClone` (ST swipe copies)
  skip it; a WeakMap marks ownership so another extension's `display_text` (Translate) is never touched. Handlers registered with
  `makeFirst` on `MESSAGE_RECEIVED`, `MESSAGE_EDITED`, `MESSAGE_SWIPED` (`st/display.js:255-280`).
- Stats (`stats/measures.js:16-50`): ~30 measures on the original text (slop score, contrast frame share, negated actions, dashes
  per reply, echo share, ends on question/hurry, gestures, lone lines, cross-reply overlap, opener variety, voice fingerprint
  distance from baseline), each with a window vs baseline verdict.

## What SO has today (grepped)

- Polish (`src/polish/plan.ts:33-56`): model rewrite of only the sentences holding a finding; findings = authored `avoid`, the
  member's authored tics and mined repeats (`src/runtime/delivery/mine.ts:53-65`); guarded (`src/polish/guards.ts`). Switched off
  by the owner for the C1 playtest; rating floors not run (`docs/plans/v2.9/03-per-character-reply-polish.md` status).
- Repetition miner (`src/stagecraft/repetition.ts:1-80`): hot 3-8 word phrases in 2 of the last 6 replies, plus 4
  `STOCK_CONSTRUCTIONS` (`not-but`, `somewhere`, `mix-of`, `held-breath`, `:27-32`).
- Decode-time phrase bans spike (`src/runtime/spikes/phraseBans.ts:9-13`, 20 phrases, llama.cpp `banned_strings`, with
  `bannedPhraseRate`).
- Deterministic reply repairs, first `MESSAGE_RECEIVED` handler (`src/runtime/replyRepairs.ts:3-5`): `thought-leak`,
  `cross-voice` (`src/talk/crossVoice.ts`), `history-note` echo strip, `keep-last` question. Each rewrites stored `mes` and journals.
- Thought leak repair (`src/runtime/thoughtLeak.ts:6-14`) only when `extra.reasoning` is non-empty and the template suffix is in
  `mes`. Side passes strip reasoning blocks centrally (`src/extraction/parse.ts:29-77`).
- Outward narration clause (v3.0 31 S1, rated pass, on).

Not present (grep `src/` for `—` budgets, `instead of`, `What do you do`, `Deal?`, `I hope this`, `im_end`, second-person retell): no
deterministic detector for contrast frames beyond `not-but`, negated actions, dash density, staged questions, narrator handover
hooks, chatbot sign-offs, retold player lines, stare/gesture families, or chat-template tokens in a visible play reply.

## Patterns for SO

### P1. Slop metrics in every rated arm and in live play — test-idea · measurement · partial · value 4 · effort S
What: a pure scorer over reply texts reporting per-reply rates for: contrast frames ("It wasn't X. It was Y.", "not P X, but P Y"),
negated actions ("She doesn't X; instead…", "Instead of Xing, …"), dashes and ellipses per 100 words, staged questions ("The
worst part? …"), narrator handover as the last sentence ("What do you do?", "Your move."), opening echo of the player's line
(word-triple containment >= 0.6, question-back), three-in-a-row openings, lone one-line paragraphs, stares-at-a-person and
stock gestures, cross-reply overlap and opener variety. Their evidence: `stats/measures.js:16-50`, rule headers above.
Ours: `bannedPhraseRate` counts 20 phrases (`phraseBans.ts`); `STOCK_CONSTRUCTIONS` has 4; nothing reports these per arm.
Fit: offline, no prompt change, no invariant touched. Attach to the blind-rating tooling (prompt-arms cases) and `so-session digest`
so every arm reports numbers beside Sol's preference; a prose arm that "wins" while raising contrast frames is visible.
Sketch: `src/polish/slopMeasures.ts` (pure, narration/dialogue split reuses `quoteSpans`), fixtures of made-up text per measure
incl. the left-alone shapes below. Detection only, so false positives cost a number, not prose.

### P2. Deterministic prose repairs as reply-repair passes — feature · prose · absent · value 3 · effort M · play-prompt change: blind rating first
What: cut only shapes with one safe reading, each its own switch, journaled like `keep-last`, dropped when the post-check fails.
Ranked by safety (lowest false-positive risk first):
1. Chatbot sign-off lines at the reply's end or first line, only when every sentence is wrapper talk about the writing
   (`rules/chatbotResidue.js:30-41`). FP: a first-person narrator; their guard needs a writing word ("scene", "reply", "continue").
2. Narrator handover hook as the very last narration sentence ("What do you do?", "What will you do next?") (`rules/hurryClosers.js:166-186`).
   SO overlap: v2.8 68 "your move" chip already invites the player, so the hook is redundant on our surface. FP: a character's
   question in a quote (rule is narration-only, last sentence only).
3. "Deal?" tag as its own sentence (`rules/tagQuestions.js`). FP: "We made a deal? When?" (kept by the own-sentence rule).
4. Staged questions in narration ("The catch? The bridge was out." → "The bridge was out.") (`rules/stagedQuestions.js`).
   FP: answer not a whole clause ("The best part? Nothing.").
5. Contrast frames in narration, keep the "is" half (`rules/contrastFrame.js:60-78`). FP: clefts ("It wasn't the cold that…"),
   "not just X but Y" (means both; they leave it off), dialogue (character voice). Highest prose value, highest risk.
6. Negated actions ("She didn't pull away but leaned in." → "She leaned in.") (`rules/negationFlip.js:245-262`). FP: thoughts
   ("He doesn't know what to say"), a refusal that is plot (a held-back action can be the beat), and the lone-negation table
   needs hand-checked flips. Interacts with v3.0 31 S1: a refused gesture is sometimes the outward tell.
Our state: none of these; `replyRepairs` is the natural seam (`src/runtime/replyRepairs.ts:5`). Invariants: these rewrite stored
`mes` before any consumer (same order rule as `thought-leak`, v2.9 03 V13/K6), so extraction reads cleaned text; the model sees the
cleaned history next turn, so it is a prompt change: build OFF, blind Sol rating (>= 25 prompts) with P1's measures as floors.
Rollback: rewriting a reply after its boundary is the K8 silent-rewrite path; keep it strictly in the first-handler window.

### P3. Budgets per window instead of bans, for gesture families — pattern · prose/polish · partial · value 3 · effort M
What: count families (stare at a person, head tilt, smirk, "edges softening / mask slipping") across the last N replies of the
same member; past the budget, cut only a trailing participle/"with"-phrase/whole-beat sentence (`core/speech.js:187-198`,
`rules/stares.js:317-332`, `rules/wornImages.js:500-515`).
Ours: the miner finds literal repeated n-grams only; "her gaze stays on him" vs "she holds his gaze" never collide.
Fit: cheapest use is as polish targets (a family hit becomes a `repeat` finding, so the guarded model rewrite handles it) rather
than a code cut; no new writer. Per member via `mineRepetitionBy`. FP: a stare at an object ("her eyes on the door") must not
count (their rule requires a person target). Measure with P1 first; adopt only if the family rate is high on Artemis transcripts.

### P4. Clean only the prompt copy of past replies — pattern · prompt/memory · absent · value 3 · effort M · blind rating
What: interceptor rewrites AI messages in the outgoing prompt copy, stored text untouched, seeded per message so bytes are stable
(`st/interceptor.js:12-56`, `core/seed.js`). On `continue` the last reply goes as saved.
Ours: polish and repairs rewrite stored `mes` (`src/services/stHost/chatMessages.ts`), which drags in revision churn (K6b/V13),
thought-carry questions (v2.9 03 P0) and rollback paths.
Fit: a history-only variant keeps the player's view and every evidence read on the original text (no rollback, no reasoning
divergence) while the model stops copying its own tics. Prefix stability (13): deterministic per message, so only the newest
reply's cleaned copy changes per turn, at the tail; check with `so-payload-golden prefix`. Must skip the dry-run/inspector path and
`continue`. Conflicts: the player sees prose the model is told it did not write; harmless but must be rated. Owner choice vs P2.

### P5. Thought leak with a broken or missing opener — feature · reply repair · partial · value 2 · effort S (measure first)
What: everything from reply start through the last piece of a thinking tag goes, whole or broken (`</think>` without opener,
`think>` without `<`, `<think` without `>`, `[/THINK]`, harmony `<|channel|>final<|message|>`); a leading role header or
chat-template token goes; from the first `<|im_end|>`-style token on, the rest goes; an opener that never closes is kept (cut-off
thinking beats an empty reply) (`rules/leakedText.js:211-230`).
Ours: `repairThoughtLeak` returns null when `reasoning` is empty (`src/runtime/thoughtLeak.ts:8`), i.e. exactly when ST's parser
found no prefix; `emptyReply` catches thought-only replies only (`src/runtime/emptyReply.ts:5`).
Fit: same `thought-leak` slot; move the cut text into `extra.reasoning` (never delete thinking: owner wants it kept). First count,
over recorded Artemis replies, how many have a closing tag in `mes` with empty reasoning; build only if > 0.

### P6. Retold player line ("you ask") — feature · agency · partial · value 3 · effort S-M
What: the reply quotes the player's own words and narrates "you" saying them; detect a quote attributed to "you" + a speech verb whose
words are a run of the player's last message (or >= 80 % of its word triples); cut the quote and the rest of that sentence
(`rules/userRetell.js:485-498`, `rules/echoTrim.js:100-120`).
Ours: `cross-voice` matches the player by name only (`src/runtime/crossVoicePass.ts:34`, `src/talk/crossVoice.ts` `partyNames`), so
second-person retell passes. Agency policy forbids narrated player speech in prompt text only (`src/engine/agency.ts`).
Fit: count first (P1 measure "echo"/"retell"); if common, add a `retell` kind to cross-voice detection, journal only, cut behind a
switch. FP: a character quoting the player back as a callback ("'Never again,' you said." she reminds you) — require the "you"
attribution right after the quote and the quote's words from the player's latest message only.

## Suspected SO defects

- Low, gap not bug: `mineRepetition` can set `loops: true` from `constructions` alone (`src/stagecraft/repetition.ts:73-77`), but
  `repeatedPhrases` passes only `tics` + `hot` to polish (`src/runtime/delivery/mine.ts:65`), so a construction-only loop reaches the
  Author panel (`src/components/drawer/StagecraftPanel.tsx:194-195`) and polish always skips it as `no-finding`
  (`src/polish/plan.ts:43-44`). Either feed construction spans as findings or say "shown only" in the panel.

## Host facts / interop

- Deslopper "Rewrite saved messages" mode (`extension_settings.st_deslopper.rewriteSaved`, default false; `st/rewrite.js:1-40`,
  `core/saved.js` keeps `extra.st_deslopper.original`) rewrites saved `mes` of every AI reply on chat open and after any setting change,
  then `saveChat()` with no message event. For SO that is the K8 silent-rewrite path across many messages: one rollback from the
  earliest rewritten reply at the next boundary. Default display mode is safe (non-enumerable `display_text`, never saved).
  Candidate row for `src/services/stHost/extensionConflicts.ts` (pattern of `recast-autorun`): `deslopper-rewrite-saved`, degrades.
- Both Deslopper and our `replyRepairs` claim first place on `MESSAGE_RECEIVED` (`makeFirst` vs `subscribeToHostEventFirst`);
  whichever registers later wins. In display mode harmless (it re-derives `display_text` on `CHARACTER_MESSAGE_RENDERED`); in rewrite
  mode its cleaned `mes` may be what our repairs read, or our repaired `mes` may be what it records as "original".
- Its interceptor rewrites prompt copies of every AI message; with SO installed, payload goldens and prefix checks would see that
  text. Deterministic per message, so no prefix churn beyond the newest reply.

## Not worth taking

- Tsundere, boss-girl, tsk, stutter budgets: genre taste; SO's per-member authored `avoid`/tics already cover character voice.
- Contractions, mojibake, curly quotes, punctuation squeeze: style or rare; ST and the model rarely produce them here.
- User regex pattern editor: authored avoid lists exist; user regex brings ReDoS (their README warns).
- Stats popup UI: P1 takes the measures; the popup is not a player surface.
- Voice fingerprint distance: interesting, but the v2.9 02 voice sheet and Sol ratings already judge voice.

## Security notes

- No network, no ST secrets/users/backups endpoints, no server plugin (SECURITY.md CLEAR; confirmed for the files read).
- User-imported regex runs on every reply (README warns about catastrophic backtracking). Nothing addressed to AI agents in the files read.
- AGPL-3.0: ideas only.
