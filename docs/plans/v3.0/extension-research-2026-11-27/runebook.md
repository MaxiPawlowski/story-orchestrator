# Runebook — 2026-11-27 harvest

meta: github.com/AuridianFS/Runebook_SillyTavern_extension · HEAD `a6a2fb6` (one commit in clone) · MIT · new repo, full read:
`engine.js`, `index.js`, `RULEBOOK_SPEC.md`, `README.md`, `CHANGELOG.md`; skimmed `builder.js`, `visuals.js`, `spec.js` (function
list only); skipped `style.css`, `examples/*.json`, `tests/*`. Security: CLEAR (`_refresh-2026-11-27/SECURITY-new.md`).

## What it is

SpicyChat-style "rulebooks": per-chat meters (bar/pips/number) moved by deterministic rules on each new message (whole-word keywords
or regex, AND/OR/NOT conditions over text and other meters, optional `aiCondition` judged by a side model), plus milestones
(threshold crossings), decay (drift after N quiet messages) and "influences" (per-band status label + prompt line). One prompt block
injected every turn at depth 1, user role. Guided form builder, raw JSON editor, "Test a message" dry run, and a spec doc generated
from code with a drift test.

## How it works

- Pure engine, no ST access (`engine.js:1-5`). `applyMessage` (`engine.js:417-464`): per rule check side (`on`), once-per-chat,
  cooldown in messages, text match, conditions, AI match; then `change`/`set` (number or dice), clamp, record event, check milestone
  crossings (`engine.js:389-410`); then decay for untouched meters (`engine.js:448-462`).
- Whole-word matching with Unicode lookarounds (`engine.js:347-353`).
- Dice via `Math.random` (`engine.js:39-49`, `index.js:285`); "Rescan chat" re-rolls them (`index.js:384-396`).
- Influences: first matching band wins status/description/colour, every matching `text` is sent (`engine.js:467-481`); block built
  in `buildPrompt` (`engine.js:484-496`), injected `IN_CHAT` depth 1 user role (`index.js:66-74`).
- AI judge: one JSON-classifier call per message for rules with `aiCondition`, via a Connection Profile without switching it
  (`index.js:138-161`), else `generateRaw` with no card/history (`index.js:189-196`). Unknown ids dropped (`index.js:221-229`).
  Work queued off ST's awaited event (`index.js:317-321`), chat epoch guards stale results (`index.js:257,281`).
- Dedupe key `chatId|id|swipe_id|mes` (`index.js:307`): a swipe or edit re-applies rules on top of the old values; nothing is
  rolled back. Only a manual Reset or Rescan repairs it.
- Import/save review: every model-facing string (names, ids, influence text, AI conditions) that is new vs the saved copy is shown
  with heuristic red-flag warnings (`engine.js:517-561`, `index.js:337-343`).
- Test panel: `dryRun` on cloned state shows changes, the resulting prompt and which AI conditions it could not evaluate
  (`engine.js:502-513`, `index.js:657-669`).

## Patterns for SO

### P1. "Try a line" tester for topics and commit evidence — test-idea · Studio/authoring · partial · value 2 · effort S

- Theirs: type a sample message, pick user/AI side, see which rules fire and the prompt that results, nothing changes
  (`index.js:657-669`, `engine.js:502-513`). Lists what it could not evaluate (AI conditions).
- Ours: member topics are keyword-matched against the player's line (`engine/life/cues.ts:111-117`, keys `engine/cueSchema.ts:40-45`,
  matcher `utils/termPresent.ts:17-23`); `commit_evidence` regexes guard extractor deltas (`engine/schema.ts:84-90`). Studio has gate
  replay over recorded boundaries (`studio/components/GateReplayPanel.tsx`) but no free-text tester: grep finds no `raisedTopics` or
  `termPresent` caller in `src/studio` or `src/components`.
- Sketch: a field on the cue/topic editor and the quality editor. Input one line, run the pure `raisedTopics`-style key match for
  each member (plus the direct-address rule, `cues.ts:114`) and the quality's `commit_evidence` pattern. Show "would raise topic X
  tier N for member Y" / "evidence accepted / refused", and say plainly that gates on live values and the extractor itself are not
  run. Pure, no model call, author-only.

### P2. Quiet drift toward start — feature · life/relationships · deferred (owner decision) · value 2 · effort M

- Theirs: `decay: {after, amount}`: after N messages with no change to a meter, add `amount`; counter resets on any change
  (`engine.js:448-462`, spec `RULEBOOK_SPEC.md:38`).
- Ours: mood already expires to a baseline (`engine/lifeSchema.ts:48-53`, `life/derive.ts:38-46`); relationship axes do not drift
  (`lifeSchema.ts:36-45`). Automatic relationship decay is triaged as G05, "V3.0 pending a separate owner decision"
  (`docs/plans/v2.9/01-triage-sol.md:103,431`; `docs/plans/v3.0/05-deferred-items.md:145`).
- What this adds to G05: the simplest workable rule is per-axis, authored, opt-in, counted in boundaries, reset by any write, one
  `step` toward `start` (never past it). A code writer with a `ROLLBACK_DETECTORS` entry, like faction moves. Not proposed again
  as a row; evidence for the owner decision only.

### P3. Band tone on the meter — pattern · game sheet · absent · value 1 · effort S

- Theirs: `fill: "stepped"`: the meter takes the colour of the band the value is in (`RULEBOOK_SPEC.md:39`, `visuals.js:40-62`);
  influence bands can carry a colour (`engine.js:246-248`).
- Ours: `DisplayBand {max, label, warn}` (`engine/gameSchema.ts:11-15`), `warn` already reaches the sheet and the narrator
  (`runtime/narratorSheet.ts:22-26`). No per-band tone.
- Sketch: optional `tone: ok|warn|error` on a band, drawn with the kit's status tokens (tone + icon + word, never colour alone).
  Cosmetic; only if the sheet work reopens.

## Host facts

- `ConnectionManagerRequestService.sendRequest(profileId, messages, max, {extractData, includePreset:false, stream:false, signal})`
  runs a profile without switching the global connection (`index.js:151-157`). Matches what SO already uses.
- The author notes that `generateQuietPrompt` runs inside the chat context, so a classifier answered in character; they moved to
  `generateRaw` (`index.js:189-191`, `CHANGELOG.md` 2.3.1). Consistent with SO routing side passes through Connection Manager.
- ST awaits event handlers: returning the judge promise from `MESSAGE_SENT`/`MESSAGE_RECEIVED` stalled sends (`index.js:317-318`).
  Same trap as `gotchas.md` "Never await model/network work in a `MESSAGE_SENT` handler".

## Not worth taking

- Keyword/regex rules that add to a meter (`engine.js:423-446`): crude and gameable ("thank you" = +5). SO's qualities move by an
  evidenced extractor read (`QUALITY_SOURCES` `engine/schema.ts:8`) or authored code; topics already cover "the player said X"
  as a reaction cue.
- Per-band behaviour lines ("influences"): SO member cues gated on qualities do this, with lanes and cooldowns
  (`engine/cueSchema.ts:22-33`).
- Milestone direction/repeat (`engine.js:389-410`): SO milestones are once-ever gates by design (`gameSchema.ts:162-169`); band
  moves both ways already reach the narrator (`narratorSheet.ts:31-36`).
- Dice by `Math.random` and no swipe rollback: anti-patterns; SO chance is seeded and rollback ≡ replay.
- Import review with injection red flags (`engine.js:517-556`): SO has one user writing his own stories; low value.
- Generated spec with drift test (`tools/build-spec.mjs`, README): SO already does this (`copilot/guideTopics.ts`, drift-tested).

## Suspected SO defects

None found in the areas compared.

## Security notes

- CLEAR. Fetches: its own `examples/*.json` (`index.js:416-417`); optional user-set OpenAI-compatible endpoint, key in memory only
  (`index.js:163-186`, `:96`). No ST secret/user endpoints, no server plugin.
- Rulebook text goes into the prompt every turn (`index.js:73`): untrusted rulebooks are a prompt-injection surface, which the author
  states (`SECURITY-REVIEW.md`).
- Agent-addressed text: `RULEBOOK_SPEC.md:1` is titled "spec for AI agents" and says "Reply with ONLY one JSON object" (`:7`). It
  is meant for an assistant the user pastes it into ("Copy AI instructions", `index.js:652-655`). Not acted on.
- Nothing here needs any of the above to copy.
