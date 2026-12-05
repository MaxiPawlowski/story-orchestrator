# v3.0 plan 81: story graph and pacing (from plan 75 review, 2026-12-05)

Source: `75-playtest-review/B-graph-pacing.md`. 16 transitions across both chats: 8 matched the scene, 4 known (74, I), 4 new, all on living branch stubs or their bridges.

Rows:
- 81.1 Bridge beats hand over to the anchor after 2 turns wherever the party is (long #476, fresh #442; the "3 checkpoints in 3 turns" catch-up) (75 B1). PARTLY BUILT on `v3.0-75b-pace` 11c6f2136: hand over at 2 turns only when `location` equals the anchor's place, else 6 (placeholder). Structured fields, not word matching (74 C-entry D1 stands). Live check owed.
- 81.2 Supersession bridge read old memory text, latched an exit gate early and wrote location twice (fresh #434) (75 B2). BUILT on `v3.0-75b-bridge` 36d6e023c.
- 81.3 Same narrator posts twice in a row (3 cases) (75 B3). BUILT on `v3.0-75b-npcdup` 7bb2934f4. Live check owed.
- 81.4 Living branch passes refused 70/80: 32 drafted from a generated beat (BUILT `v3.0-75b-branchsrc` 8d1250272), 38 refused for the automatic min-turns exit treated as unreachable (BUILT `v3.0-75b-dwell` b075a1566) (75 B4).
- 81.5 A new branch already satisfied when written (long #475 -> #489); tension stuck at 0.75 for 122/200 boundaries; transition rows twice in the journal; 2 campaign entry time effects that assume on-time entry (75 B5). NOT BUILT.
All branches: full `npm run gates` on Vast owed before merge; guide sentences with the merge.
