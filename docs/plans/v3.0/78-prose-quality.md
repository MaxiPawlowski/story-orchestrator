# v3.0 plan 78: prose quality (from plan 75 review, 2026-12-05)

Source: `75-playtest-review/C-voice-prose.md`.

Rows:
- 78.1 Glued capital at word end ("wordT", 15 in 1923 owner swipes) (75 C3). BUILT on `v3.0-75c-glued` af3c269b4 (stray-script repair, same switch), gates owed.
- 78.2 Appearance tics (eye colour ~55% of member replies, rising through the chat) (75 C1); "Lately you keep using" note may prime them. W-G2 arm `repetition` PREPARED on `v3.0-75c-reparm` 0a136e2a5; GPU+Sol run owed. Card wording + campaign `avoid` lists: owner decision.
- 78.3 Narrator scene-motif repetition (75 C2): covered by 78.2's arm.
- 78.4 Out-of-world words (~20: oaths, modern idioms) (75 C6): campaign `avoid` lists, owner decision. BUILT (campaign) 2026-12-05 (owner decision 2026-12-05 item 2; Claude):
  - Campaign commit 10bbcf6: `avoid` on 3 roster cards (narrator 7, companions 6 and 5; Earth oaths, one modern-religious curse, "okay", "adrenaline", physics/vehicle/game words), an in-world plural oath left allowed; narrator gets an avoid-only sheet plus a 2-sentence `notes` line (plain sound words, in-world oaths). Lists live in one campaign file keyed by card name; a key no roster carries fails the build. 9 of 9 stories carry them (narrator in all 9, companions in 8).
  - Review (owner does not read the campaign): opencode `openai/gpt-6.2-sol`. Applied: bare "frequency" dropped (false positive on "with increasing frequency"), a god-phrase moved into the narrator note (would hit an in-world god's name), unused-key check added. Not applied: a matcher test for the in-world oath (the engine's whole-term matcher already separates the two spellings).
  - Gates: campaign `sh scripts/check_all.sh --no-cache` ALL GREEN (3 stale lab copies regenerated first). Engine pin bumped 41a528344 (pin, charters, cards doc, runs.json commit; route blobs unchanged); `node --test` integrationRuns/so-integration/hookScore 36/36 after `so-session.mts index`.
  - Installed 2026-12-05: no lorebook touched (install_st.py not run); 9 stories re-imported into the owner's library with no chat open (ST was down; started with `cli.mjs start-st`, left running); owner's group chat `applyStoryUpdate`: applied, `compatible`, keep, 0 dropped keys; pinned hash = library hash.
  - Prompt text changes (delivery block, polish targets): W-G2 rule applies; effect unmeasured until the next playtest or arm.
- 78.5 Mixed asterisk formatting (42/655) (75 C8): owner decision (normalise or accept).
- 78.6 Narrator length grew (200+ words: 10/127 -> 39/126) (75 C5): watch; any change needs a measured run.
- 78.7 Talk pick that never posted (10 rounds/chat) (75 C10): routed to plan 75 D.
