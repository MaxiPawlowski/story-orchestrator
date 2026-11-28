# Yuzuki Phone — 2026-11-27 harvest

meta: https://github.com/gaigai315/yuzuki-phone · `pre-refresh-2026-11-27..14e3a5d` (20 commits, v1.6.10 → 1.7.1, 50 files
+6752/−1592, ~2.8k of it tests, 3.2k a `chat-view.js` rewrite) · **no licence ("all rights reserved"): ideas only, no code, prompt
text or UI** · read: commit list; new modules `apps/wechat/{offline-call-decision,group-invitation,avatar-change,payment-action}.js`,
`apps/mofo/mofo-tag-parser.js`, `docs/wechat-avatar-worldbook.md`; diffs of `config/prompt-manager.js`, `apps/wechat/wechat-data.js`,
`index.js` (added lines) · skipped: `chat-view.js` rewrite, CSS, music/diary/emoji UI, tests, images · prior:
`docs/plans/v3.0/extension-research-2026-11-15/yuzuki-phone.md` (P1 → plan 63 stub, P2 folded into it). Read by absolute path only;
`AGENTS.md` unchanged and not followed.

## What changed

- Offline (in-reply tag) protocol grows: group invitations (`<群聊邀请>` block, accepted from a popup), call answer/reject/end markers
  paired into a call record with duration from story timestamps, payment-receipt markers (`[领取转账]` etc.) that change the wallet,
  debt repayment from wallet or savings, red packets that expire after 24 h of **story** time.
- Online mode: a character may change its own avatar by choosing an id from an avatar library (two-pass: "look at the group" →
  images + ids → `[更换头像：<id>]`), or adopt an image the player sent; the policy ships as optional lorebook entries, not code.
- Tag parser now ignores tags inside reasoning blocks (`<think>`, `<draft_notes>` …, also `&lt;`-escaped, nested, orphan closers).

## How it works (mechanisms worth knowing)

- **Reply-born offers are bound to their source reply**: an invitation is valid only while chat row `tavernMessageIndex` is not the
  user's, its `swipe_id` equals the recorded one, its batch id matches and its text still parses to the identical block
  (`group-invitation.js:54-65`); a new batch on the same row supersedes queued/open popups (`index.js` `processWechatGroupInvitationTags`);
  an accepted offer whose result was removed by a rollback may be offered again (fingerprint reset).
- **Closed-list choice by id**: the model may only pick an id the request listed; exactly one candidate must match, else nothing
  happens (`avatar-change.js:18-29`); "may refuse the player's request", "at most once per turn per friend", "if an image failed to
  load, do not pretend you saw it" are prompt rules (`docs/wechat-avatar-worldbook.md`).
- **Story-time expiry with no wall-clock fallback**: expiry is computed only when both stamps parse as story time in the same era;
  invalid input keeps the old status instead of falling back to real time (`wechat-data.js` `getRedPacketStatus`).
- **Regenerate replaces, never double-charges**: a story payment keyed by message index + batch rolls back the previous batch's
  spending on the same row before charging (`wechat-data.js` `addStoryOutgoingPayment`); deleted receipts restore the before-state
  (`_restoreDeletedPaymentActions`).

## Patterns for SO

Mostly confirmations; one small idea.

### P1. Closed-list look change chosen by id — feature · image track (living cards, poses) · absent · value 2 · effort M
- What: a character changes its own visible look (outfit, hair, accessory) by naming one id from a list the request offered;
  anything else is ignored; once per turn; it may decline a player's request.
- Theirs: `avatar-change.js:18-29` (exact single match), policy as optional lore (`docs/wechat-avatar-worldbook.md`).
- Ours: look layers come from living-card fields read off-path (`src/sprites/poses/layers.ts:11-22`, `lookLayers`), poses picked
  by `src/sprites/poses/stageChoice.ts` `poseRead`/`replayPose`. No closed id list for looks; a look is whatever the read wrote.
- Fit: only if 62 (image identity) wants stable, pre-rendered looks: author declares `looks[]` per roster member, the off-path read
  may only set `look_<member>` to a declared id (validated in code, like enum qualities that drop out-of-enum values), cache keyed by
  look id (fewer re-renders, consistent character). No reply tag, no extra model call. Images/sprites are on hold for the campaign;
  park under 62 as a note, not a row.

### Confirmations (no row)
- Offer bound to source reply revision: SO's chips and quest offers derive from the snapshot, and a swipe/edit of the offering reply
  rolls the boundary back (`architecture.md` Talk control: revision = swipe id + text hash), so plan 60 C2/C4 chips are withdrawn by
  the same path. Nothing to add; C2's "within the next turn" stays keyed by boundary.
- Story-time expiry without wall clock: SO `story_time` is one code int, no wall clock (`src/engine/life/clock.ts`, T4 guard);
  quest deadlines are expressible today as `failed_when` over story-time keys (`src/engine/gameSchema.ts:97`), time pressures in
  plan 49.
- Regenerate replaces spending: SO rollback ≡ replay covers it.

## Host facts

- Reasoning can arrive inline as `&lt;think&gt;` (escaped) in rendered text, and a stripped opener can leave an orphan `</think>`;
  their parser drops everything before an orphan closer (`mofo-tag-parser.js:20-24`). SO's `stripReasoningBlocks` already handles
  the orphan rule on our own pass outputs (`gotchas.md` Model section); no change.
- More in-reply tag blocks now ride main replies when this extension is on (`<群聊邀请>`, call markers, payment markers); display
  hiding is left to an ST regex the user imports (`03da739`). SO's window hygiene drops tags/comments
  (`src/extraction/windowHygiene.ts`), but a user who did not import the regex sees raw markers in chat; not ours.

## Not worth taking

- Wallet, debts, savings, red packets: an economy kept by in-reply markers; SO keeps state off the reply and has no currency.
- Group invitations / friend requests: phone social graph; plan 63 already decides whether off-stage messages are wanted.
- Call pairing and duration: phone-only.
- "Clean assistant-written user lines" filter: SO's agency policy prevents narrated player compliance at the prompt
  (`src/engine/agency.ts`), and SO never rewrites replies for it.

## Plan 63

Unchanged by this diff. The new invitation code reinforces the "only known contacts may write" rule already in the stub.

## Suspected SO defects

None from this repo.

## Security notes

- SECURITY.md: CLEAR (unchanged verdict); no new hosts. No licence: ideas only.
- `AGENTS.md` (unchanged) addresses agents and asks them to read a file outside the repo by absolute path; not read, not followed.
  Nothing new addressed to agents in this diff.
- Still a global `window.fetch` wrapper and whole-settings read-merge-write fallback (prior report). P1 needs none of it.
