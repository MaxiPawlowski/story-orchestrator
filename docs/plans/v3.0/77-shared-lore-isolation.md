# v3.0 plan 77: curator patches leak between playthroughs (from plan 75, 2026-12-05)

Source: `75-playtest-review/A-continuity.md` A2. The old chat's curator patched entries of the campaign's per-run state lorebook in place; all 329 fresh-chat member prompts then carried the old playthrough's events as current state (no reply used them yet). Only curator-created entries are chat-stamped (`stagecraft/createdStamp.ts`); patches to existing entries are shared by every chat that plays the story.

Options (owner decides):
- (a) per-chat overlay: curator patches stored in the chat's own state and applied to the scan copies of that chat only (like the created-stamp filter in `storyLore.ts`); the book file stays as authored. Claude's recommendation.
- (b) stamp patched entries with the writing chat and hide them elsewhere.
- (c) Repair row only.
Then restore the affected book from the campaign build (backup of the owner's copy first to `C:\dev\backups\story-orchestrator\`).

Status: NOT BUILT, waiting on the owner.
