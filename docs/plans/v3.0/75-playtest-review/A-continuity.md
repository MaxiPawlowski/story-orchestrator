# v3.0 75 A: continuity (Claude 2026-12-05, offline)

Sources: owner chats `2026-11-29@00h56m28s133ms` ("old", #0-#493) and `2026-11-30@20h02m55s311ms` ("fresh", #0-#465), their
`chat_metadata.story_orchestrator`, and the playtest `journal.jsonl` / `payloads.jsonl` (main prompts: fresh 329, old 648). Counts and
message ids only. Quotes, prompt excerpts and the replay scripts are in the gitignored
`test/sessions/evidence/playtest-review-2026-12-05/A/` (`evidence.md`).

Method: both chats read in full; each suspect reply traced in the drafted member's prompt (history, memory tiers, ledger, private block,
lore) to decide missing / present-and-ignored / wrong / held; state stores replayed offline (short-term compaction answers, conflict
queue, agenda proposals). No model, page, lane or GPU used.

## Summary

The replies themselves slip less than the state that feeds them. The worst continuity damage is in what the prompts said:
- the rolling "recent events" summary froze for 230 messages in the fresh chat;
- every fresh-chat prompt carried another run's story state;
- about half of the conflict queue silenced true rows;
- stale or duplicated lines reached members for 40 to 400 prompts at a time.

Reply-level slips (position, names, contradictions) happen on top of that, mostly where no state holds the fact (party order, who
carries whom, counts) and the model drifts.

Counts by class, fresh / old:
- frozen or stale memory tier: 4 / 3 classes
- position, role and instruction slips: 6 / 4
- name confusions: 3 / 2
- contradictions with earlier chat or lore: 7 / 5
- knowledge slips by a member: 1 / 1
- time drift: 6 / not counted (B overlap)

Fixed on branches (gates owed): A1, A3, A4a.

## Findings

- **A1 frozen rolling summary.** Class: stale memory tier. Count: fresh 173 of 329 prompts (#141-#373) carried the same
  `[Recent events]` text, ending ~#138; old: same append pattern at #41 and #58, then the C42 fixed point.
  - Root cause: the D3 keep-names retry makes the model copy the previous summary and append the new events. 12 of 13 accepted fresh
    retries start with the previous summary verbatim.
  - The answer is accepted against the call budget (256+ tokens). `fitEntryToBlock` then cuts it to the 300-token block from the
    head, so the stored text is the old summary again while `shortTermSummaryEnd` advances: the window is marked covered.
  - Severity: degrades (members act on a summary ~130 messages stale; feeds A8).
  - Fix: branch `v3.0-75a-shortterm-fit` 89c3d3e42. A candidate is judged against `min(call budget, block room)`: over-block is
    refused as `over-budget`, and the shorter retry sizes to the block. Refusal then runs through C42 backoff and aging (a lossy first
    draft is kept after 36 messages) instead of silently freezing. Test `compactionBlockFit.review.test.ts` (fails on master).
    Gates owed.

- **A2 story-book state from another run.** Class: cross-chat contamination. Count: fresh 329 of 329 prompts from #0.
  - The campaign's per-run state book (a story lorebook rewritten by the curator in `auto` mode) held the OLD run's events as the
    current state of the village and the party. Journal: old-chat curator writes at #423 and #475.
  - Curator patches to existing entries go to the shared lorebook file, so every chat that plays the story reads them. Only creates
    are chat-stamped (`so:created`).
  - 0 fresh replies used the leaked events (grep), but members were told a different history than their own in every turn.
  - Severity: degrades (any second playthrough or restart of a story whose curator writes state).
  - Fix: needs owner (design). Options: (a) curator patches as a per-chat overlay on the scan copies (like `scanGatePlan`), never
    written to the file; (b) stamp patched entries with the writing chat and show the authored text in other chats; (c) at minimum a
    Repair row when a story book holds another chat's patch.

- **A3 spurious conflicts silence true rows.** Class: memory state. Count: 23 of 40 (old) and 22 of 40 (fresh) retained conflict pairs
  pair a fact with a ledger row whose entity the fact never names (heuristic replay).
  - `sameTopic` counted the fact as "about" the row if the fact named ANY of its own tagged entities. A fact about two people
    was queued against a third person's row on the same field (e.g. "condition"), and both sides stop steering replies until the
    author resolves them.
  - Severity: degrades (silently drops true facts and ledger rows from prompts).
  - Fix: branch `v3.0-75a-conflict-topic` 40e009fb7. The fact must name the row's entity (or share one of its words), as the code
    comment already stated. Test `conflictsTopic.test.ts` (fails on master); `conflictsAgree.recorded` still green. Gates owed.

- **A4 meanwhile lines.**
  - **A4a duplicates.** Count: in each chat 10 member agendas held the same line 2-6 times (40-row ring). A companion's private block
    carried one line 3x in 95 fresh prompts. Cut-off copies were also stored ("... to sit on every").
    - Root cause: proposal ids include the boundary, so the curator re-proposed the same line every pass and it re-landed.
    - Severity: minor (prompt noise, a model call per pass).
    - Fix: branch `v3.0-75a-meanwhile-dup` 4a8793980. A line already held for that member and agenda (or a cut-off copy) is not
      stored again, and the holder's block shows each line once (the fullest copy). Only exact duplicates leave the prompt. Test
      `agendaProposalsDuplicate.test.ts` (fails on master). Gates owed.
  - **A4b "off stage" lines for on-stage members.** Count: fresh 100 prompts.
    - A companion who has been with the player since #23 is told "Meanwhile, off stage, you: ..." about the guild tavern. An accepted
      proposal describes a night-on-the-wall act before that night happened (#74).
    - `privateLifeLines` emits own meanwhile lines regardless of presence, and the campaign authors tavern steps for travelling
      companions.
    - Severity: minor.
    - Fix: proposed. Withhold or relabel own meanwhile lines while the member is present. This is prompt content: build default off
      plus a W-G2 arm. Campaign: companion agenda steps that assume they are elsewhere.

- **A5 stale scene-type session detail.** Class: stale memory tier. Count: fresh 42 prompts (#14-#82).
  - "The party is at the guild counter ..." (type `scene`, model-rated `session`) rode into the village gate scene until evicted.
  - `scene` entries expire only at a scene summary (`expireScoped(..., "scene")`, fresh `sceneCount` 3 in 465 messages), and only
    when rated `scene`.
  - Severity: degrades.
  - Fix: proposed. Retire `type: scene` session details at a location change (scene read), whatever the rated expiration.
    Scene-summary cadence is B's.

- **A6 stale permanent fact (old chat only).** Count: old 436 of 648 prompts.
  - "... joined the Guild and has no party yet" stayed in established facts next to "... have formed a party" until evicted.
    Opening-state text extracted as a permanent fact, never superseded.
  - Not seen in the fresh chat (later extraction contract).
  - Severity: degrades. Fix: watch; recheck in the next long chat.

- **A7 stale epistemic and ledger rows.** Count: fresh 220 prompts with one companion "concealing" a past she told at #28.
  - Fresh ledger goals frozen from earlier turns: the watch assignment at #44 and #74, "rest" at the gate.
  - Old: present members marked `unaware` of lines said aloud in front of them (#66, #227), so their private blocks withheld what
    they had heard.
  - Old: 10 prompts with a malformed ledger value (`outfit_disguise=carried_items=...`).
  - Fresh: the player's burn (#418) never reached the ledger (history only, 31 prompts).
  - Severity: degrades (epistemic), minor (rest).
  - Fix: proposed.
    - Retire a `hiding` row when its holder tells it (shared read sees the telling).
    - An `unaware` row for a member present in the scene needs the witness contract (plan v2.8 42 B, off by plan 70 D1).
    - A ledger value holding `<field>=` is refused at parse.

- **A8 position, role and instruction slips.** Count: fresh 6 (#44, #153, #217, #234, #265, #272/#280/#283), old 4 (#153, #160,
  #213, #429->#487).
  - Marching order, who carries whom, and who is present are in no state. Player orders live only in history, the history is
    100-138k chars, and the member's own earlier "I hold the rear" lines outweigh one order (#265).
  - A1 removed the summary that could have carried them. Both #265 and #234 prompts lacked any order state.
  - Severity: degrades.
  - Fix: proposed, needs owner. Ledger fields for party order and carried person, or player orders recorded as commitments
    (`commitmentLines` exists). New prompt content: default off plus W-G2.

- **A9 name confusions.** Count: fresh 3 (#17->#83->#177 one invented name reused for three people, #182 correction; #364 name
  splice), old 2 (#253/#261 one character's eye trait given to another; #328 an invented kinship).
  - #17: a member asked who the party reports to had no lore for the village's people at the guild checkpoint, invented a contact,
    and the narrator later reused that name. Model drift otherwise.
  - Severity: minor.
  - Fix: campaign (village contact reachable at the guild scene); no product fix proposed.

- **A10 contradictions with earlier chat or lore.** Count: fresh 7 (#4, #119, #133, #186/#287/#370/#426 counts, #193/#207, #211
  dropped figure, #234), old 5 (#87 vs #95, #122 vs #430, #201, #359/#363, #253).
  - Mostly narrator drift on facts no state holds (counts, ages, where a minor NPC is).
  - #122 contradicted lore present in the prompt.
  - #87: authored entry note vs scene, B's.
  - Campaign: lore gives one companion a shortbow, his card a longbow (fresh #49/#54).
  - Severity: minor.
  - Fix: campaign for the weapon; rest none (model).

- **A11 knowledge slips by a member.** Count: fresh 1 (#98: a companion knows the mayor's people before anyone describes him; the
  village-people lore entry reaches every drafted member), old 1 (#2: the narrator voices a companion reporting a road she had not
  walked).
  - The brief's examples fresh #74 and #381 were checked and are not slips: the fact was said in the history just before (#70,
  #380).
  - Lore is world knowledge given to all members with no in-world audience.
  - Severity: minor.
  - Fix: campaign (mark lore that characters learn on arrival) or design, needs owner.

- **A12 time drift.** Count: fresh 6 (#36 header Day 2 on day 1, #38, #44 summary "after three days" on night 1, #52, gate Day 6
  ~day 4 by play, #85 header "night" in the morning). The story clock advances ahead of play, and summaries take the quoted journey
  length as elapsed. B owns scene/time; listed here for cross-reference.

## Held secrets

No held secret was seen leaking through a shared tier in either chat: no case found where a `hiding` row's content reached a
kept-out member's shared blocks. The epistemic failure is the reverse (A7): rows withheld what members had witnessed.

## Branches (gates owed: `npm run gates` on Vast; only the named jest files and `npm run typecheck` ran here)

- `v3.0-75a-shortterm-fit` 89c3d3e42: worktree `C:\dev\so-75a-shortterm-fit`. jest: `compactionBlockFit`, `compactionRefusal`,
  `compactionStuck`, `budgetWiring`, `compactionReadCoverage` (51 passed). typecheck clean.
- `v3.0-75a-conflict-topic` 40e009fb7: worktree `C:\dev\so-75a-conflict-topic`. jest: `conflictsTopic`, `provenance`,
  `conflictsAgree.recorded`, `relations`, `contradictedSeed` (48 passed). typecheck clean.
- `v3.0-75a-meanwhile-dup` 4a8793980: worktree `C:\dev\so-75a-meanwhile-dup`. jest: `agendaProposalsDuplicate`, `agendaProposals`,
  `agendaEffects` (16 passed). typecheck clean.
- `typecheck:test` not run on any of the three (task scope); the full gates cover it.
- Real-model check owed on the next long chat:
  - A1: `[Recent events]` changes at least every 36 messages, and `compaction-refused` shows `over-budget` where it used to freeze.
  - A3: the conflict queue holds only pairs naming the row's entity.

## Unresolved questions

- A2: per-chat overlay, stamped patches, or a Repair row only? Should the run-state book reset on Restart?
- A4b, A5, A8: owner OK to build default-off arms for W-G2 (present-member meanwhile lines, scene-detail retirement, party-order
  state)?
- A4a removes duplicate private lines from prompts by default. Counted as a bug fix, not a layout change: owner to confirm.
