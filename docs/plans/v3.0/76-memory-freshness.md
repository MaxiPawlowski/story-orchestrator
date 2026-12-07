# v3.0 plan 76: memory freshness (from plan 75 review, 2026-12-05)

Split out of plan 75 (owner 2026-12-05: "dividilas y ponelas en planes a medida que encontrás issues, así vas mergeando"). Source: `75-playtest-review/A-continuity.md`, `E-player-surfaces.md`.

Rows:
- 76.1 Frozen rolling summary (75 A1): retry copies the old summary and the 300-token block clips back to it; 173/329 fresh prompts carried a ~130-msg-old summary. BUILT on `v3.0-75a-shortterm-fit` 89c3d3e42, gates owed.
- 76.2 False ledger conflicts hide true facts (75 A3): ~22/40 queued pairs per chat matched a fact against a row for an entity it never names. BUILT on `v3.0-75a-conflict-topic` 40e009fb7, gates owed.
- 76.3 Duplicate meanwhile/agenda lines (75 A4a). BUILT on `v3.0-75a-meanwhile-dup` 4a8793980, gates owed. Treated as a bug fix (exact duplicates only); owner may object.
- 76.4 Scene summaries stop after ~msg 82 in the fresh chat; "Recently" showed a 380-msg-old summary (75 E3). Display fix BUILT on `v3.0-75e-surfaces` b6ccc44a4. Root cause BUILT on `v3.0-76-scenes` 6cdbfda64 (worktree `C:\dev\so-76-scenes`), gates owed. See Root cause 76.4.
- 76.5 On-stage companions get "off stage" lines (75 A4b). BUILT on `v3.0-76-meanwhile` 5f6e07def (worktree `C:\dev\so-76-meanwhile`), trial `memory.meanwhileAway` default off, W-G2 arm `meanwhileAway` prepared, gates owed.
- 76.6 Stale scene detail kept 3 places later (75 A5); "no party yet" kept as established fact in 436 prompts (75 A6). A5 BUILT on `v3.0-76-stale` cb977d9af (worktree `C:\dev\so-76-stale`), `memory.placeExpiry` default on, W-G2 arm `placeExpiry` (off arm) prepared, gates owed. A6 NOT BUILT (watch, see decisions).
- 76.7 A secret already told aloud still treated as concealed; members present when it was said marked unaware (75 A7). BUILT on `v3.0-76-told` edd9b533a (worktree `C:\dev\so-76-told`): trial `memory.toldRetires` default off + W-G2 arm `toldRetires`; malformed ledger value split at parse (on). Present-member `unaware` rows without a later knows line NOT BUILT (needs witness, plan 70 D1). Gates owed.
- 76.8 No state for marching order / who carries whom (75 A8). NOT BUILT: design below, needs owner (new prompt content).

Merge rule: each branch merges after the full `npm run gates` (Vast) on the merged tree.

## Root cause 76.4 (Claude 2026-12-05, offline: fresh chat journal audits and model-call rows; counts and message ids only)

- Two causes. (1) Accepted breaks were dropped: the fresh chat accepted 8 scene breaks (at 23, 33, 37, 67 x3, 80, 83) but ran 3 scene summaries and 6 epistemic/ledger passes. `ExtractionScheduler.schedule` drops every queued P2 job when a new P2 job arrives under pressure (queue >= 3); the epistemic-ledger job placed right after the scene-break job (and each boundary's short-term compaction) discarded it silently. (2) After #83 no read reported a break in 380 messages: cadence windows are 1-3 messages and the model answers SCENE_NONE; the heuristic location reads at #187 and #404 got SCENE_NONE too; one break (at 261) arrived at #320 and was refused as old.
- Location is held until two reads agree, and agreed moves (#186, #402) never ended a scene. Reads also flip-flopped between two adjacent places (5 held reads of one, each reset by a read of the current place).
- Fix (1), bug fix, on: pressure coalescing drops only queued P2 jobs of the same kind (reason prefix), so the newest scene break still covers earlier ones but another kind of job no longer discards it. Test `scheduler.test.ts` "keeps a pending scene break ..." (fails on master).
- Fix (2), trial `memory.placeSceneBreak` default off (adds scene summaries to prompts): when two reads agree on a new place and no read reported a break, the read gets a location break at the first sighting. On the fresh chat this would have closed scenes at #181 and #398. W-G2 arm `placeBreaks` (perReply false, needs lead turns). Tests `placeSceneBreak.test.ts`, `scenePlaceAudit.review.test.ts`.
- Not fixed: the flip-flop between two adjacent places; the read's SCENE_NONE habit on small windows.

## Design 76.8: party order and who carries whom (not built)

- State: two ledger fields the read is asked for by name, `party_position` (front, middle, rear, ahead, a named spot in the line) and `carrying` (a named person or object carried), on `character` entities; the ledger already stores free fields, supersedes by field and rolls back by message.
- Player orders: a player line that assigns a position writes the field from the player's own words (the read's act rule: evidence must be the player's line), so a member's earlier self-description does not outweigh it.
- Prompt: the ledger block already reaches each member; the trial adds the two field names to the ledger contract and one line per member ("Your place in the party: rear") at depth 0. New prompt content: switch `memory.partyOrder` default off, W-G2 arm on the A8 chat points (#234, #265).
- Open: does the narrator need the whole order or only members their own? Does `carrying` duplicate `carried_items`?

## Decisions

- 2026-12-05 Claude: 76.4 fix (1) ships on (a dropped accepted break is a bug); fix (2) is a trial, default off, because it adds summaries the prompt did not carry before.
- 2026-12-05 Claude: 76.5 default off with a W-G2 arm, as A4b proposed: withholding fits a companion who never left, but `isAway` follows only the story schedule, so a member who left without a schedule entry would also lose its lines.
- 2026-12-05 Claude: 76.6 A5 ships on as stale-state removal: a `scene` session detail made before a confirmed move describes a place the party left. Rows are held back at injection (fate `left-place`), not deleted; pinned, decided and permanent rows stay. Arm prepared so the owner can rate it.
- 2026-12-05 Claude: 76.6 A6 not built: no deterministic rule tells an opening-state fact from a lasting one; not seen in the fresh chat (later contract). Recheck on the next long chat, as A6 said.
- 2026-12-05 Claude: 76.7 told-retire is a trial (default off): it releases held secrets on a model line without quoted evidence. Privacy: only the row's own target is released (hiding: `hiddenFrom`; unaware: its subject), pinned rows never, rollback restores; `secret*.review` tests green. Raw signals are used because the common-knowledge drop removes a [knows] given to 3+ members, which is what a secret said aloud produces.
- 2026-12-05 Claude: 76.7 present-member `unaware` rows (old chat #66, #227) are not retired from presence alone: removing a kept-out mark needs a positive audience relation (plan v2.8 42 contract), and the witness record is off (plan 70 D1).
- 2026-12-05 Claude: 76.7 ledger `a=b=c` (missing pipe) is a parse bug: read as field b, never stored under a. On.

## Gate record (partial, 2026-12-05 Claude; no full gates: Vast down, owner rule no gates on the PC)

Per branch, run locally: `npx jest <files>`, `npm run typecheck`, `npm run typecheck:test`, `npx eslint <changed src>`, `node --test scripts/debug/lib/ablation*.test.mts`, `npm run docs:settings`.
- `v3.0-76-scenes` 6cdbfda64: jest scheduler, placeSceneBreak, scenePlace, scenePlaceAudit.review, architecture, src/features, settingsModel, sceneSummary (129 passed); src/runtime/secret, coordinators, settings (909 passed). typecheck, typecheck:test, eslint clean.
- `v3.0-76-meanwhile` 5f6e07def: jest src/engine/life, agendaProposals, innerVoiceInjection, secret, memoryInjector, src/features, settings, architecture, guide (green). typecheck, typecheck:test, eslint clean.
- `v3.0-76-stale` cb977d9af: jest src/memory, secret, memoryInjector, architecture, scenePlace, src/features, drawer, settings, guide (1150 passed); coordinators, runtimeManager, managerWiring, snapshot (853 passed). typecheck, typecheck:test, eslint clean.
- `v3.0-76-told` edd9b533a (from 969c66000): jest src/memory, secret, architecture, coordinators, src/features, settings, guide (1853 passed). typecheck, typecheck:test, eslint clean.
- Owed: `npm run gates` on Vast per branch (Storybook included); real-model check on the next long chat (scene summaries keep coming past a move); W-G2 arms placeBreaks, meanwhileAway, placeExpiry, toldRetires. The four branches touch the same settings lines (types, settingsModel, settingsIndex, SettingsPanel, settings copy, retentionFeatures, ablation arms, generated docs): merge one at a time and rerun `npm run docs:settings`.

## Live check 2026-12-07 (Vast 64420351 GPU1, lane 36)

Trials `memory.placeSceneBreak`, `memory.meanwhileAway`, `memory.toldRetires` switched ON in lane 36 only for this check (`rt.setMemorySettings`), `placeExpiry` at its default (on); extraction `cadence: 1`, `stabilityLag: 0` in the lane.
- Setup: `node scripts/debug/adolion-fresh.mts seed 36` (exit 0, drift 0); `node scripts/debug/st-lanes.mts stop 36`; `node scripts/debug/st-lanes.mts pod 36 7 --pod-id vast-64420351-gpu1 --from-local`; the 9 lane `settings.json` URLs at 18890 moved to 18087 (14 at 18087 after); `node scripts/debug/st-lanes.mts start 36`. Main profile `Artemis RunPod RP` (llamacpp, 127.0.0.1:18087, 2 slots x 32768), PONG, `max_context` 32768, thinking on, images and sprites off, no ComfyUI call. Build master b58a922e (staged dist identical to `dist/`).
- Fixture (lane-local, not committed, `<so-lanes>/36/live76/`): toy story `SO-LIVE-76 Freshness` on `Group: Arin, DM Narrator`: `location` enum of 3 places, a member with a 3-step agenda (last step `repeat`) and a schedule that puts it elsewhere while the party is at the third place, a debt the member hides from the player. Turns written to make the party move twice and the hidden debt get said aloud. 13 real turns in all (`send_generate`, real reads, judge, curator, director; no `debugResponse`).
- Runs: `node scripts/debug/st-lanes.mts run 36 -- scripts/debug/so-scenario.mts run <so-lanes>/36/live76/live76.json --sandbox --keep --group "Group: Arin, DM Narrator"` 21/21 ok, exit 0 (9 turns, 40-170 s a turn); then on the same chat `live76b.json` 13/13 ok (3 turns + page reload) and `live76c.json` 4/4 ok (author `/cp set location docks` + 1 turn); evidence read with `st-lanes.mts run 36 -- scripts/debug/st-eval.mts --file <so-lanes>/36/live76/{analyze,probe3,final}.js` (copies `analyze1.json`, `final.json` there). Page capture: 0 page errors, 0 console errors (35 aborted `/api/ping`). Trials switched back off afterwards.
- 76.1 PASS: the rolling summary was rewritten twice (it ended at message 16, then 31; 115 -> 151 words), stored text 185 tokens (`/tokenize` on the reply server) inside the block room of 298 (300 - 2 overhead); 0 `compaction-refused` journal rows. Short chat (34 messages): the frozen-summary symptom was seen past ~130 messages, so the next long playtest is still the stronger check.
- 76.2 PASS: 1 fact/ledger pair queued in 21 boundaries (122 ledger rows, 7 facts, 52 epistemic rows), and it names the ledger row's own entity; 0 pairs against another entity's row. Observation, outside 76.2's rule: the queued pair's two values say the same thing in other words (a near-match queued as a conflict). Also 1 `scene:location` pair (a member's ledger location vs a judge scene read "elsewhere" while the party was at that place), another path.
- 76.3 PASS for curator lines: 2 meanwhile passes, 2 proposals applied, 0 repeats held. FINDING (not fixed, outside 76.3): the member's private block carried an authored `repeat` agenda step twice (2 of its 5 meanwhile lines are the same text): `engine/life/agendaPlan.ts:52` lists the last step once in the landed slice and once more for its repeat count.
- 76.4 fix (1) PASS: accepted scene breaks at messages 1, 7, 14, 15, 18, 19, 21, 22, 26, 32 -> 9 scene summaries (ranges 0-0, 1-6, 7-14, 15-17, 18-18, 19-20, 21-21, 22-25, 26-31); the break at 14 is covered by the one at 15 (same kind), none lost to another job kind. Trial `placeSceneBreak` NOT EXERCISED: both confirmed moves came with a model-reported break (place rows: first at 7, `break` at 19), so the agree-without-break path never ran. Observation: the move back to the second place (messages 26-27) produced a location scene break but no location value in the next 4 reads; the blackboard kept the third place until the author set it (the read gap listed under 76.4 "not fixed").
- 76.5 PASS (trial on): member away by its schedule (party at the third place): 5 meanwhile lines with the trial on, 5 off; member on stage (after `/cp set location docks` + a real turn, boundary 21): 0 lines on, 5 off.
- 76.6 PASS with seeded rows: the model wrote no `session_details` scene row itself in 21 boundaries, so two were seeded (messages 12 and 22) around the real move at 19 (`break` row). Injector `options().leftPlace` = the row at 12 only; with `recapOutsideWindow` off for the probe: row 12 `left-place`, row 22 `injected`; `placeExpiry` off: both `injected`. With defaults both read `in-window` (the whole 34-message chat is in the reply window; `in-window` is checked before `left-place`), so on a short chat the switch changes nothing visible. A6 not built.
- 76.7 trial NOT FIRED: 0 rows retired, no `secret row(s) retired` journal line, although the debt was said aloud to the player at message 15. FINDING (not fixed): the earlier hiding rows (messages 6, 9) word the secret too vaguely to restate the told line, and the read at 15 wrote both "[knows] player: the debt" and two new hiding rows of the same debt, one `hiddenFrom: everyone` (never matches a name) and one from the player; all stay held. The 75 A7 symptom reproduces live with the trial on.

## Unresolved questions

- 76.4: should a flip-flop between two adjacent places count as one place?
- 76.5: withhold, or relabel the lines ("Earlier, before you joined the party")?
- 76.8: build the party-order trial as designed?
