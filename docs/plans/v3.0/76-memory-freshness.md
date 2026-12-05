# v3.0 plan 76: memory freshness (from plan 75 review, 2026-12-05)

Split out of plan 75 (owner 2026-12-05: "dividilas y ponelas en planes a medida que encontrás issues, así vas mergeando"). Source: `75-playtest-review/A-continuity.md`, `E-player-surfaces.md`.

Rows:
- 76.1 Frozen rolling summary (75 A1): retry copies the old summary and the 300-token block clips back to it; 173/329 fresh prompts carried a ~130-msg-old summary. BUILT on `v3.0-75a-shortterm-fit` 89c3d3e42, gates owed.
- 76.2 False ledger conflicts hide true facts (75 A3): ~22/40 queued pairs per chat matched a fact against a row for an entity it never names. BUILT on `v3.0-75a-conflict-topic` 40e009fb7, gates owed.
- 76.3 Duplicate meanwhile/agenda lines (75 A4a). BUILT on `v3.0-75a-meanwhile-dup` 4a8793980, gates owed. Treated as a bug fix (exact duplicates only); owner may object.
- 76.4 Scene summaries stop after ~msg 82 in the fresh chat; "Recently" showed a 380-msg-old summary (75 E3). Display fix BUILT on `v3.0-75e-surfaces` b6ccc44a4; root cause NOT BUILT (investigation running, Claude 2026-12-05).
- 76.5 On-stage companions get "off stage" lines (75 A4b). NOT BUILT.
- 76.6 Stale scene detail kept 3 places later (75 A5); "no party yet" kept as established fact in 436 prompts (75 A6). NOT BUILT.
- 76.7 A secret already told aloud still treated as concealed; members present when it was said marked unaware (75 A7). NOT BUILT.
- 76.8 No state for marching order / who carries whom (75 A8). NOT BUILT, design needed.

Merge rule: each branch merges after the full `npm run gates` (Vast) on the merged tree.
