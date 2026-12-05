# v3.0 plan 80: turn cost (from plan 75 review, 2026-12-05)

Source: `75-playtest-review/D-pipeline.md`. Fresh chat: turn mean 208 s (median 198), first reply median 84 s; model server 51%, lore select + archive recall 17%.

Rows:
- 80.1 Archive recall re-embeds the archive per drafted member on the reply path (16-32 s per reply) (75 D1). BUILT on `v3.0-75d-recall` ee95ae5a2 (one persistent index per chat, embeds only new texts; same match set, on by default), gates + live check owed. Owner question: delete the index when the chat is deleted?
- 80.2 Reply prefix re-prefilled every time (consecutive same-member prompts share 3.8%) (75 D2): plan 74 H chunk trim, W-G2 rerun owed (per-slot context server).
- 80.3 Stall re-checks re-read ~114 messages every 3 turns in the long chat (~2.2 GPU-h) (75 D3). NOT BUILT; 3 default-off options in D; owner picks.
- 80.4 Every story read carries the full roster line (~4k tokens, 38% of a read); side passes never hit cache (controller wipes slots) (75 D4). NOT BUILT; owner: trim roster line (live suite check) or keep the read slot cached.
- 80.5 Judge timeouts (lore 32%, scene 31%, director 20%) (75 D5): tracked in plan 73 W-A.
- 80.6 Inner beats stale 660/788 in the long chat; better after 74 C-inner (watch).
