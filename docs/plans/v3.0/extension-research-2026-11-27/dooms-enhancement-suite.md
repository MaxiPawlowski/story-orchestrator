# Doom's Enhancement Suite — 2026-11-27 harvest

meta: https://github.com/DangerDaza/Dooms-Enhancement-Suite · `pre-refresh-2026-11-27..6e92c4a` = 11 commits (3.2.1-beta.1), 22 files,
+1813/−231 (526 of them a node test of the profile store) · **AGPL-3.0-or-later: ideas only** · SECURITY.md: CLEAR · read: CHANGELOG diff,
`lorebook/lorebookAPI.js` diff (`freeCopyName`, `duplicateWorld`), `lorebook/campaignManager.js` diff, head of `campaignProfiles.js` diff ·
skipped: Workshop/Roster UI, avatar migration, voices, CSS, tests · prior: `docs/plans/v3.0/extension-research-2026-10-30/dooms-enhancement-suite.md`
(P1 cut-to-it, P2 trailing system rows vs Regenerate = built as `stHost/groupRegenerate.ts`), `extension-research-2026-11-15/small-updates.md` §4.

## What changed

- The player's own card gets per-campaign versions (portrait, description, voice), swapped with the cast when a campaign goes active;
  the linked ST persona's avatar file follows only when every version has its own portrait (`campaignManager.js` `doSetActiveCampaign`,
  `mirrorPersonasInBackground`). A `campaignUserSwappedFor` marker keeps the cards consistent if an older build switched campaigns.
- Lore Library "Duplicate": copies a book including an edit still in the debounce, refreshes `world_names` from the server first,
  refuses a name that exists ignoring case, files the copy in the original's campaign folder (`lorebookAPI.js` `duplicateWorld`).
- Deleting a campaign now says which character versions and portraits go with it.

## Patterns for SO

Nothing worth building. Checked against SO:

- Book creation already refreshes the server list before creating and matches names ignoring case (`src/services/stHost/worldInfo.ts:32-36`,
  `:233-250`), and flushes ST's pending debounce for that book (`:246`). Their duplicate adds nothing SO lacks.
- Per-story versions of the player's card: SO pins identity per chat instead (start pane keep/pick/create, persona lock per story start,
  wizard `createPersona` card; architecture §Wizard). A story-scoped variant of one persona would add a second identity store for no
  player gain.

## Host facts

- None new. (Their duplicate re-reads `world_names` before writing because `saveWorldInfo` over an existing name overwrites silently; SO
  already guards the same trap for `createNewWorldInfo`, `worldInfo.ts:229-232`.)

## Not worth taking

- Campaign swap markers for older builds: SO has no backward compatibility.
- Persona avatar mirroring from the extension: SO never writes ST persona files except through the confirmed create card.
- Delete-confirmation that lists what goes with it: SO's chat-delete reap prompt already names the owned mirror book (debug-scripts §Cleanup).

## Suspected SO defects

None from this diff.

## Security notes

- CLEAR per SECURITY.md: same-origin `/api/avatars|sprites|worldinfo` only in this diff; persona avatar uploads go through ST's own
  avatar endpoint. Older direct `openrouter.ai` TTS calls with the user's key remain (11-15 note).
- No agent-addressed text in the diff. Nothing above needs network, secrets or a server plugin.
