# v3.0 71 — playtest fixes 2026-11-29

Findings from the 2026-11-29 playtest (owner's ST, Artemis 31B v1.1, group chat, Text Completion, thinking on). Evidence:
`test/sessions/evidence/owner-playtest-2026-11-29/` (notes, journal, payloads; campaign content, read only, never quoted here).
Several agents append sections; each section is one branch.

## C10 own name before the action, C6 narrator voices drafted members (branch `v3.0-pt-reply`, Claude 2026-11-29)

### C10 finding
- Symptom: a member's reply starts `Name *does something...*` twice in 3 rounds; ST shows the name as a stray plain word.
- Payloads (requests drafted for that member, 3 loud generations): every prompt ends `<|turn>model\nName:<|channel>thought\n`
  (ST `names_behavior` force adds `Name:`; `generation_prompt` `<|channel>thought\n` is ST's reasoning start). The model
  thinks, closes the channel, then starts the visible reply with the name again, without the colon, so ST's own
  `Name:` strip does not catch it.
- Cause, not ours: the member's card `mes_example` (the first model turn in every request) is plain prose narration that
  opens with the character's own name and has no asterisks; the other cards' examples open with `*Name ...*`. The model
  blends the two styles. Once one reply lands that way it sits in history and repeats (round 3 prompt holds round 2's reply).
  No injection of ours starts a line with the speaker's name; the prompt tail and the `Name:` label are ST's.
- Campaign side (not fixed here, route to another model, no spoilers): that card's example dialogue could open with the
  action in asterisks like the rest of the cast.

### C10 fix (Claude 2026-11-29)
- Deterministic reply repair `own-name` in the reply-repair chain (`runtime/replyRepairs.ts`, order: thought-leak,
  cross-voice, own-name, history-note, keep-last, gaze, dash), same seam and write path as cross-voice
  (`readReplyText`/`rewriteReplyText`: writes the shown swipe only, reasoning untouched; each swipe's `MESSAGE_RECEIVED`
  repairs that swipe).
- Rule (`talk/ownNameLead.ts` `moveOwnNameIntoAction`): only when the reply's very first characters are the speaker's exact
  card name (`message.name`, case-sensitive, literal), then spaces/tabs, then `*` followed by a non-space non-`*`:
  `Name *x...` becomes `*Name x...`. Anything else (colon, other name, prefix of a longer name, bold `**`, leading space,
  later occurrences) is left alone.
- Switch: rides `talk.crossVoiceTrim` (on; speaker-label hygiene of the same pass family; feature freeze, plan 70 D2, so no
  new setting). Settings copy and feature text updated; `npm run docs:settings` regenerated the settings reference.
- Journal line per repair (`A reply began with its speaker's name outside the action; the name was moved inside it`).
- Tests: `talk/ownNameLead.test.ts`, `runtime/ownNamePass.test.ts`, chain order in `runtime/replyRepairs.test.ts`.
- Not done: no history rewrite of rows already in the chat; a live real-model check is owed (the trigger is the model's
  choice, rare; next owner playtest shows it, journal line counts it).

### C6 finding (report only, nothing built)
- Round 1 of the new chat: the talk director's judge picked a party member; the pacing `opening` rule then gave the first voice
  to the checkpoint lead (narrator) because the player's line was an action with no vocative (`runtime/talkPacing.ts`
  `opening`, `lead && acts()`, source `rules`, journal `talk` rows at message 1). The narrator's reply voiced two members'
  spoken lines in prose (`"...," Name said` shape; 0 header lines); the chain then drafted one of them by `mention` and that
  member answered the same beat in its own message.
- Intended rule exists and was applied: the narrator's request carried `NARRATOR_SELF_VOICED`
  ("These characters speak and act for themselves on their own turns; never write their words or choices: ...") listing all
  five enabled members, both voiced members included (`memory/innerRender.ts`, `MemoryInjector.voices` marks every enabled
  member self-voiced). The model ignored it.
- The reply-time guard covers only header lines (`talk.crossVoiceTrim`); prose attribution is readout only by decision
  (plan 42 G1, 1.13 per 100 replies, mostly the narrator). The member-side "others speak for themselves" clause and its
  rating row are NOT BUILT (INVENTORY 42/GPU wave, 43 phase 4). No direction tells the lead who is drafted next.
- Verdict: no intended rule left unapplied, so nothing implemented (feature freeze, plan 70 D2). Candidates for after the
  freeze, owner's call: trim narrator prose attribution of a member drafted later in the same chain, or name the next
  drafted member in the lead's direction; both need a rating row.

### Gate record
- 2026-11-29, tree 3d3cbd55d, remote only on Vast (`node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-pt-reply --remote-only -- --skip=test:debug,test:plugin`); `test:debug`/`test:plugin` skipped per owner rule (no gates on the PC).
- Run 20261129T042346-vw7u0b: build, typecheck, typecheck:test, lint, test (12452 passed, 30 skipped), test:replay, debug:typecheck, test:release green; test-storybook:ci RED, 1 of 1215: `Settings/HelpPanel › AuthorViewAddsTheRestAndTheGuide` play-test 15 s timeout (suite took 163 s on the loaded box; surface untouched by this change).
- Run 20261129T043113-opny8j (`--resume`, same tree, flake rerun): test-storybook:ci green, all green. A merge must cite a run without `--resume`.
- Live real-model gate: NOT run (no lane or model use on the owner's PC while the owner's session runs); owed, see C10 fix.
