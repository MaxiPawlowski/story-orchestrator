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

## Unresolved questions

- 76.4: should a flip-flop between two adjacent places count as one place?
- 76.5: withhold, or relabel the lines ("Earlier, before you joined the party")?
- 76.8: build the party-order trial as designed?
