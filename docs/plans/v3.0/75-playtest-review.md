# v3.0 plan 75: offline review of the owner playtest (2026-12-05)

Owner (2026-12-05): "analizá las partidas jugadas e identificá más cosas; aprovechá el tiempo hasta que vuelva a cargar créditos en arreglar e identificar todos los puntos flojos que puedas". The Vast box is down (credit), so this runs with no GPU and no gates. Fixes go on branches; the full `npm run gates` on Vast runs when the box is back, before any merge.

Sources (read only): owner chats `2026-11-29@00h56m28s133ms` (long) and `2026-11-30@20h02m55s311ms` (fresh, #0-#465) in the owner's ST group chats folder; `test/sessions/evidence/owner-playtest-2026-11-29/{journal.jsonl,payloads.jsonl,notes.md}`; plans 71-74.

Public repo: counts and message ids only, no campaign names or plot. Quoted evidence stays in gitignored `test/sessions/evidence/playtest-review-2026-12-05/`.

Areas (one file each under `75-playtest-review/`, Claude spawned one agent per area, 2026-12-05):
- A continuity: knowledge, memory, contradictions, names, positions.
- B story graph and pacing: transitions vs scene, graph lag, entry notes, living director, scene/time.
- C voice and prose: repetition, cliché, length, turn order, who speaks, stray tokens, out-of-world words.
- D pipeline health: side passes, timeouts, judge, injections, prompt size and layout, latency.
- E player surfaces (no model, lane): HUD, story card, Play page, notices, errors, what the player sees during the playtest states.

## Findings index
All 5 areas reported 2026-12-05. Findings split into plans (owner 2026-12-05: split and merge as found):
- 76 memory freshness (A, E3)
- 77 curator patches leak between playthroughs (A2)
- 78 prose quality (C)
- 79 player surfaces (E)
- 80 turn cost (D)
- 81 graph and pacing (B)

## Owner decisions 2026-12-05 ("Vamos con las recomendadas")

Claude's recommendations, accepted by the owner as a set:
1. 77: curator patches become a per-chat overlay; the shared book stays as authored; then restore the affected book from the campaign build (backup first; the old chat's existing patches migrate into its overlay).
2. 78.4: campaign `avoid` lists (oaths, modern words), reviewed by another model (owner does not read the campaign).
3. 78.2: card appearance words not trimmed yet; wait for the `repetition` W-G2 verdict.
4. 78.5: mixed asterisk formatting accepted as is.
5. 81.7: tension hint steps down after a long stay near the target; default off + W-G2 arm.
6. 76.8: marching order / carrying state postponed.
7. 81.8: campaign dawn jump moves from the checkpoint entry to the authored transition.
8. 79 Q1: no HUD chip for routine re-checks; show only past 60 s or on failure.
9. 79 Q2: no HUD chip for side work after the reply; status only inside the story card.
10. 79.2: hide empty public stats product-wide until first written.
11. 80.3: stall re-checks back off for the same unmet key set (3, 6, 12 boundaries); (b)/(c) only if needed.
12. 80.4: reads carry only present or mentioned roster members; checked with the live suite when the GPU is back.
13. 80.1: delete a chat's recall index with the chat, through the same reap prompt as its memory book.
14. 74 H: chunk trim goes on by default if its W-G2 rating is "no worse" and the prefill saving is confirmed (speed feature; no quality win required).
15. Bundle budget not raised; cleanup pass first (lazy-load code not needed at start); raise only with an explicit owner OK.
16. 3d0ed3d1f (runs.json repointed to the current campaign pin) kept.
