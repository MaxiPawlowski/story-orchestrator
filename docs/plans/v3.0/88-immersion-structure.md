# v3.0 88 — Immersion by structure: truth, timing, voice, the player's moment, discovery (2026-12-11)

Owner 2026-12-11: "plan 1-5" (items 1-5 of plan 87 §4). This lifts the plan 70 D2 freeze for the rows below.
Claude wrote it from four read-only code maps (memory, transitions/scope, talk/agency/checks, codex/discovery), file:line
cited. Nothing built. Public repo: counts only, no campaign content.

Rule for every part (87 §0): the fix is a structure the code enforces (what the narrator sees, when, and a check after),
not a sentence asking the model to behave. Where a prompt line is still needed it is composed by code, filtered by the same
safety filter the stuck leads use (`runtime/stuckLeads.ts` `leadSafe` -> `pacing/focus.ts` `focusSafe`: unknown entity names,
held secrets), and lives in an existing injection block.

Absorbs plan 85 D-1/D-2 (arrival lag, arrival lore missing) into part B and 85 D-3 (invented content stored as facts) into part
A. 85 D keeps its diagnosis rows on the recorded chat; build rows live here.

Order (Claude): C0 (measure) and B first (deterministic, biggest share of the 12-06 high findings), A next, D, then E (reuses B's
plumbing). Parts touch different files except the guidance block (B3, D1, E2 each add one line through
`pacing/guidance.ts` `composeGuidanceBlock`): build B3 first, D1/E2 rebase on it.

## Part A — Truth authority (87 item 1)

What exists: memory rows carry `Provenance` (`memory/provenance.ts:20-34`, `source` extractor|judge|author|code|curator|blackboard,
`messageId`, `boundary`, validity). Hard conflicts exist for `memory | ledger | scene` (`memory/conflicts.ts:17`); established
rows (`isEstablished` :298) hold contradicting candidates (`heldContradictions` :331, called on every write from
`memoryCoordinator.applyEntries` :181-191). Gap: a row does not know whether the narrator, a member or the player wrote the
line it came from (`MemoryEntry` has no speaker, `types.ts:217-257`); authored lore is no conflict side; nothing flags a new
proper name; the living director is checked for shape and secrets only (`living/plan.ts:177`, `living/guard.ts:53`).

Rows:
- **A1 origin on every read row.** `extractionCoordinator.provenanceFor` (:123) adds `origin: "player" | "member" | "narrator"`
  from the chat row of the line's `messageId` (`extraction/chatRows.ts:9` has `isUser` and speaker; narrator = roster member
  with `view: "omniscient"`). Pure helper + unit tests. No prompt change.
- **A2 truth index.** Per chat + story + book revision (overlay included, `runtime/loreOverlay.ts`), a folded name index
  (`memory/nameFold.ts` `foldName`) over: roster names/aliases, `entityNames` (:47), codex names/aliases, checkpoint
  `player_name`/objective/guidance text, card names, and every entry (keys, comment, text) of the story's
  `requirements.lorebooks` (`runtime/storyLore.ts:38`, `stHost/worldInfo.ts:55` `loadScanLorebook`). Lazy chunk, cached like
  `LoreSelector` caches (key names everything it depends on: chat, story, book list, overlay revision).
- **A3 provisional names.** At `applyAudit`, a facts/ledger row from a `narrator` or `member` line whose proper nouns
  (reuse `memory/chapterRecord.ts:121` `properNouns`) include one the truth index lacks gets `provisional: {names, boundary}`.
  Provisional rows stay in the per-turn facts block (local continuity holds) but are filtered out of every shared or durable
  path: `selectCanonFacts` / `canonFacts` (`entities.ts:41`, `canonView.ts:84`; this also keeps them from the living director,
  which reads canon only, `livingInputs.ts:39-41`), `highImportanceFacts` (:51), `chapterInput.ts:35`, the warden's facts
  (`continuity.ts:38`), the WI mirror sync (`memoryCoordinator.ts:102`). Promotion (row loses `provisional`): a later read
  window with a `player` line naming the folded name, or the author's accept in Review. Rows from `player` lines are never
  provisional. Rollback: the flag is part of the row, dropped with it (`reverseMemoryState`); promotion records a derived
  artifact (`memory/derived.ts`) so rollback past the promoting message restores it.
- **A4 lore as a conflict side.** `ConflictSide.store` gains `"lore"` (standing side). Candidates: facts rows whose subject
  overlaps (`memory/polarity.ts` `subjectOverlap`) an entry that fired for the read's messages (`loreEvidence.firedLore`,
  `worldInfoEvidence.ts:239`, already used by the warden) or is enabled by the active beat. Decider: a new judge use
  `judge.uses.loreConflict` on the existing contradiction request (`judge/contradiction.ts:19`, agrees/contradicts/update/
  distinct). It is refused `uncalibrated` until a calibration row passes, so A4 ships in two stages:
  - A4a (CPU): the side, the queue rendering, `heldContradictions` treating a lore side as established, a deterministic
    pre-filter, the replay test below. Until the judge use is calibrated nothing is held by lore (provisional A3 still works).
  - A4b (judge calibration, SOL/owner-free): public synthetic fact-vs-lore pairs (no campaign text) + a private set labelled by
    another model from the 12-06 chat in `so-sessions`; floor declared before the run (proposal: precision 0.9 on
    `contradicts`). Passed: the use routes like the other judge uses (on by default).
- **A5 director names.** `checkDirectorOps` refuses a draft whose new text names a proper noun outside the truth index and
  outside established/canon rows (`director-names-unknown`), with the ordinary critic retry. Test with a scripted model, like
  `living/branchAlreadyOpen.test.ts`.
- **A6 replay on the recorded chat (CPU, private).** Re-apply the 12-06 chat's recorded audits offline through A1-A3 (A4a
  pre-filter only): count rows marked provisional, how many of the review's invented names are caught, how many authored
  names are wrongly flagged. Result as counts in the gate record; evidence in `so-sessions`.
- Switch: `memory.truthAuthority` (A3/A5; on, 2026-10-09 rule: no per-turn GPU, no prompt cost). Guide: memory topic +
  living stories topic; settings reference; Review page copy for a held-by-lore pair.
- Owed: A4b calibration; live real-model check that a provisional name does not reach canon or a director draft.

## Part B — Beats own their scene ahead of time (87 item 2)

What exists: one transition per boundary; deltas apply at the next boundary (`engine.ts:268-293`); reads run on cadence
(`scheduler.ts:410-429`) or forced cues from `extractor_trigger` regexes (`extraction/cues.ts:18-33`); nothing reads on the
player's line (`turnBridge.ts:114-116` `MESSAGE_SENT` only clears state). Scope already covers every reachable beat's gate keys
(`scope.ts:47`). The unmet-leaf walker is private (`extraction/reconcile.ts:35` `collectUnmetLeaves`). Lore is replayed from
`visitedPath` + earned switches (`worldInfoGates.ts:32-51`), so it follows the path and nothing else. No line tells the narrator
to keep the next beat's opening for the next beat (`pacing/guidance.ts:7-9` covers only the current one).

Rows:
- **B1 `engine/lookahead.ts` (pure).** Move `collectUnmetLeaves` into it (reconcile imports it). `nearExits(story, values,
  pending)`: per outgoing exit of the active beat (`outgoingByCheckpoint`, priority order), leaves via `gateLeaves`, met/unmet
  via `compareLeaf` / three-valued `gateKnown` (`generation/paths.ts:60`), dwell counters (`player_turns_in_checkpoint`) and
  code keys excluded from the count. Near = at least one leaf met and at most one extractor leaf unmet; or the open stretch's
  `stretchDestination`; or the judge's `scene.headingTo` already computed this boundary (p >= `LOOKAHEAD_PREGEN_P`, no new
  call). Includes pending queued writes (`engine.pendingTransition()`). Derived from values each boundary, so rollback replays.
- **B2 snapshot + author view.** `snapshot.lookahead` (near exits, their unmet leaves) for the Author console Steer column;
  no player surface.
- **B3 hold-the-threshold line.** While an exit is near, the guidance block gets one code line naming the target beat's public
  name (`player_name`, never its id or objective): bring {{user}} to it, leave what happens there to play out on screen next.
  Filtered by `focusSafe`; dropped when the target name is an unknown entity. Not on `urgent` exits. Switch
  `pacing.holdThreshold` (on). Prompt change: W-G2 arm `holdThreshold` (rubric pacing + "resolved the next scene early" count).
- **B4 approach lore.** New optional field `checkpoints[].approach_lore`: refs from that beat's own `effects.world_info`
  enables, switched on as earned switches (`earnedWorldInfo`) while the beat is a near target, so the setting is in the prompt
  one step early. Authored opt-in on purpose: the code cannot tell a setting entry from a secret one; the validator refuses a
  ref the beat does not enable and an entry with a character filter. Studio diagnostic `arrival-without-approach-lore` (info):
  an anchor whose entry exit reads a `location` leaf, enables lore and lists none. Guide topic `approach-lore` (guideCoverage).
- **B5 read on the player's line.** On `MESSAGE_SENT` (enqueue only, never await: gotchas "Never await model work in a
  MESSAGE_SENT handler"), when a near exit's unmet leaf is party-evidence (`evidence_from: "party"`, or the `location` key), the
  scheduler queues a priority-0 cue read `arrival:<from>-><to>` over the player's line, scoped to those leaves. `commitGuard`
  already requires a player line for party moves. The delta applies at the boundary of the reply that answers the line, so the
  next reply enters the beat with its opening: lag 0-1 replies instead of 2+. Test with the scheduler's fake host, the way
  forced cues are tested.
- **B6 replay on the recorded chats (CPU).** From the 12-06 and 11-30 boundary logs: at which boundary B1 marks the arrival
  exit near, whether B5 would have queued a read on the player's arrival line, and the lag saved in replies. Counts in the
  gate record.
- Owed: GPU live check on a no-campaign test story (arrival beat with onEnter + check) and the W-G2 `holdThreshold` arm.

## Part C — One voice per character (87 item 3), mostly built

Correction to plan 87 B3: the 11-29 evidence predates the fixes. Merged 2026-11-29/30: the narrator self-voiced directive
(fa73edebd, companion quotes 8/10 -> 1/20 on the real model) and the repair chain's `cross-voice` pass
(`runtime/crossVoicePass.ts:105-128`: header, said, acted, world, retold trims; dd1eb8718). Left:
- **C0 measure first (CPU).** Run `talk/crossVoice.ts` `replyVoicing` over every narrator reply of the 12-06 chat (played after
  the fixes): how many still voice or act for a member after the trim. Under 1 in 20: stop here and drop C1-C2.
- **C1 narrator holdings.** `memory/innerRender.ts:217` gives the narrator `- <member> is about to: <beat>` for self-voiced
  members, which invites it to narrate them. Drop those lines for self-voiced members (keep for members nobody plays). Prompt
  change: rides the C0 recount, W-G2 arm only if C0 says the problem remains.
- **C2 covered member skips.** When a narrator reply still voices a member after the trim (whole-reply voice, or kept under
  `CROSS_VOICE_MIN_KEPT`), `crossVoicePass` reports the ids through a port; `TalkController.advanceChain` (`talkControl.ts:341`)
  excludes them from `fresh` (:402), `repeats`, `leadDue` and the pacing reaction/spotlight pools for that round. Only on beats
  with `talk_control` (without it ST's own group order runs, `talkControl.ts:171`); scripted chains untouched.

## Part D — The player's moment (87 item 4)

What exists: agency policy (`engine/schema.ts:209-216`, `DEFAULT_AGENCY` `agency.ts:7-12`) protects the player's acts, not the
decisive act; companions' inner beats decide "what {member} is trying to do" (`memory/innerBeat.ts:37-50`); checks are fully
built and can trigger on a read quality (`StoryCheck.when`, `engine/storyChecks.ts:98`), with a pending block that stops the
reply before the outcome (`checkPending.ts:23-30`); no fight -> check default. "Spotlight" is already the quiet-member pacing
rule (`talkPacing.ts:146`), so the new field is named differently.
- **D1 `agency.decisive_act: "player" | "any"`.** Default `player` on beats with `tension_target` critical|peak or with a check;
  `any` elsewhere (absent = derived, like the other agency defaults). With `player`, companions' inner-beat aim lines
  (`innerBeat.ts` `aimLines`) and their member line say: help {{user}} set up the act that settles it, leave that act to {{user}}.
  Validator + AGENCY_KEYS (`validate/checkpoints.ts:196`), guide objective-agency topic. Prompt change: W-G2 arm
  `decisiveAct` (rated: "a companion settled it" count, flow).
- **D2 inner-beat repair.** A `beatViolation` kind `settles-it` (`innerBeat.ts:88-94,141-146`) on a companion beat that states
  the outcome at a `player` beat (lexical: outcome verbs on the beat's objective subject; conservative, journaled), repaired by
  the existing re-ask. Built only if D1's arm shows companions still settle it.
- **D3 Studio diagnostic `climax-without-check` (info).** A critical/peak anchor with no `checks`, no transition `check` and
  `objective_kind` not `player_action` (copy `studio/rushDiagnostics.ts`, wired through `hookDiagnostics.ts`,
  `diagnosticCodes.ts`). Wizard guide topic line: a fight or risk at a climax gets a check.
- Campaign (route to another model, no spoilers): adopt checks at the flagged beats; check the 11-29 `pt-combat-checks` branch
  status first.

## Part E — Discovery the engine hands out (87 item 5)

What exists: codex facts latch `codex_p_*` on an authored `known_when` (`engine/codex.ts:72-95`) and show in the journal
("Learned about", `runtime/codexView.ts:64`); no codex text reaches the narrator. Closest dispenser: topic tiers
(`engine/life/cues.ts:58-138`: only the next tier, on a player act, through the one-cue channel, guarded by
`namesUnknownEntity`). Stuck leads step by stuckness (`pacing/stuck.ts`). No "investigates" read exists; the nearest is the
`uncertain` engagement (`?` in the player line, `pacing/engagement.ts:49`). `lore_while` can gate an entry on any quality,
codex latches included (`validate.ts:145,160`).
- **E1 `checkpoints[].discoveries`.** Ordered codex fact refs (`"people:<entry>.<fact>"`, the situations format), 1-6. Each
  fact keeps its own `known_when` as the proof it was shown (no new latch kind).
- **E2 dispenser (pure, derived).** The next fact = first in order not yet known. It is offered when the player's latest turn
  is effort (lexical: a question, or an investigation verb from a small English list, in a non-OOC player line; same counting as
  the stuck ladder, rollback replays), at most one fact per player turn, and kept on offer until its latch lands. Line through
  the guidance block: if {{user}}'s effort earns it, let them find this, and nothing beyond it. `focusSafe` filtered. While a
  dispenser runs, the stuck ladder's lead step waits one window (they would compete).
- **E3 withholding.** Later facts' lore stays out of the prompt by `lore_while` on the earlier fact's latch (author-side). Add the
  missing test for `lore_while` on an unset latch (undefined semantics in `evaluateGate`). Studio warning
  `discovery-in-open-lore`: a discovery fact whose text overlaps an entry the beat enables without a `lore_while` (Jaccard,
  `memory/similarity.ts:23`).
- **E4 Studio + wizard.** Checkpoint editor list (reorder, pick from codex facts), mutation `setDiscoveries` with an agent tool
  (`tools.test.ts`), guide topic `discoveries`, compact guide twin.
- No new player UI: the codex journal and clue walls already show what was learned.
- Owed: W-G2 arm `discoveries` on a test story (rubric: "answer handed over" count, "found by effort" flow).

## Gates and process

- Worktrees `C:\dev\so-88-<part>`; `npm run gates:quick` per change; full `npm run gates` once per part before merge (local CPU
  while the Vast box is down, exception 2026-12-05; serialised by `C:\dev\so-gates.lock`), then push, stage, install.
- Every part updates the guide (`docs/authoring/story-guide.md`, `npm run docs:guide`, `npm run docs:settings`) in its merge.
- Campaign adoption (B4 approach lore, D3 checks, E1 discoveries) is a separate campaign branch reviewed by another model,
  pin bump after the engine merge.
- Model-dependent proof is owed GPU rows; no part is called done on mocks.

## Unresolved questions (owner)

- A3: a provisional name nobody engages — stay local forever (Claude's default), or fade after N boundaries?
- A4b: OK to spend TypeSafe calls on a calibration set labelled by another model from the 12-06 chat?
- B3/D1: new prompt lines on by default (2026-10-09 rule) before their W-G2 arms, or off until rated?
- B4: approach lore as an authored opt-in field (Claude), or automatic for entries without a character filter?
- E2: lexical effort detection (deterministic, English) first, judged read later only if it misses?

Owner answers 2026-12-12 ("defaults on all five, prompt lines on", recorded in plan 91 §Owner decisions):
- A3: a provisional name nobody engages stays local (no fade).
- A4b: calibration waits until the TypeSafe account is topped up.
- B3/D1 (and E2): prompt lines ON by default; the W-G2 arms decide later.
- B4: approach lore is an authored opt-in field.
- E2: lexical effort detection first; a judged read only if it misses.

## Gate record

(per part, appended at merge)

### C0 and part B (plan 91 batch 4, Claude 2026-12-12; branch `v3.0-88-b`, worktree `C:\dev\so-88-b`)

C0 (measure, CPU, offline, counts only). `talk/crossVoice.ts` `replyVoicing` over every narrator reply of the recorded 12-06 chat
(owner ST, read only; stored text = after the repair chain's trim), self = the narrator's names, others = the 4 members who spoke
in the chat: 54 narrator replies, 0 still quote a member, 1 still acts for a member (one `action` line), 0 quoted lines.
= 0.37 per 20 replies, under the 1-in-20 floor. Decision (Claude, by the plan's own gate): **C1 and C2 dropped, not built.**
The capped journal (200 rows) holds 0 said/acted/header trims and 2 world trims, so the pass rarely had to cut.

Built:
- B1 `src/engine/lookahead.ts` (pure): `collectUnmetLeaves` moved here from `extraction/reconcile.ts` (reconcile imports it,
  type `UnmetLeaf`); `nearExits(story, values, {active, pendingTo, heading, minHeadingP})`: per outgoing exit in priority order,
  extractor leaves only (code keys and the dwell counter excluded from the count; leaves under `not` ignored); near = at least
  one leaf met and at most one open, or the open stretch's `arrive_when` exit, or a judge `headingTo` entry at 1 hop with
  p >= `LOOKAHEAD_PREGEN_P` (no new call; a stale scene read is ignored), or the exit a queued write would fire (`pendingTo`).
  An exit whose gate already holds is skipped unless pending. `party` = open leaves on `location` or a party-moving quality.
  `holdTarget` = first non-urgent exit with a public name. Derived from values only, so rollback replays it.
  `runtime/lookaheadView.ts` builds it from story, engine state, pending target and the scene read.
- B2 author view: `consoleAuthor.lookahead` (`authorConsole.ts`; pending target = first exit whose gate holds over values plus
  the queued writes) and a **Near exits** block in the Steer column (`DriverPanel.tsx`, `[data-so=steer-near]`,
  `[data-so=steer-near-exit]`, Author view only; story `NearExitsLookahead`). No player surface.
- B4 `checkpoints[].approach_lore` (authored opt-in, owner 2026-12-12): `[{lorebook, comments}]`, validator
  `engine/validate/approachLore.ts` refuses a non-list, a ref without comments, and any entry the beat's own
  `effects.world_info` does not enable. While the beat is a near target its refs ride the earned switches
  (`worldInfoGates.ts` `setApproachLoreReader`, `EarnedSwitches.approach`, wired in `wiring/lore.ts`); the scan gate marks
  entries only approach lore turns on (`scanGatePlan.ts` `ScanGateBook.approach`) and keeps one with a character filter off
  (deviation: the filter is enforced at the scan, not the validator, because the validator cannot see book entries). Scan mode
  only (the default); file mode switches them when the beat is entered, as before. Studio diagnostic
  `arrival-without-approach-lore` (info, `studio/approachDiagnostics.ts` via `hookDiagnostics.ts`). Guide topic
  `approach-lore` (story-guide, compact twin, Studio checkpoints tab, coverage), `npm run docs:guide`.
- B5 read on the arrival line, **re-timed (deviation)**: `screenDeltas` refuses party-move evidence found only in the player's
  line (`PLAYER_ONLY_EVIDENCE`, the world must answer), so a read over the player's line alone could never land the leaf. Built
  instead: on `MESSAGE_SENT` (sync, nothing awaited) `runtime/arrivalRead.ts` arms when a near exit waits on a party leaf and
  the line is in character; the boundary work item `arrival-read` (order 21) of the first reply after that line queues one
  priority-0 read `arrival:<from>-><to>` over [player line, reply] with an explicit window (no stability lag, ahead of side
  passes), dropped if the story moved on, the chat changed or no reply answered. The delta applies at the next boundary, as any
  read. Scope is the read's usual scope (it already covers every reachable gate key), not narrowed to the leaves. No switch.
- B6 offline replay (`src/engine/lookahead.recorded.test.ts`, skipped unless `SO_LOOKAHEAD_CHATS`; private JSON written to
  `test/sessions/evidence/plan88/b6-lookahead-2026-12-12.json` in the so-sessions tree, not this repo). 12-06 chat: 139
  boundaries, 4 fired transitions; B1 marks 1 near before it fired (near for 20 boundaries / 20 replies first); the arrival exit
  and the 2 after it are single-extractor-leaf gates (the 2 later ones plus a turn count), so the leaves rule never marks them
  and only a judge heading could; B5 arms 0, because no fired exit reads `location` or a party-evidence quality. 11-30 chat
  (200-entry log): 2 fired transitions, both into living-director checkpoints not in the pinned story (ops not folded by the
  replay), so 0 near is no evidence. Lag saved: 0 replies on the recorded data. Campaign side (another model, no spoilers):
  the arrival quality should be `location` or carry `evidence_from: "party"`, and the arrival beat should list approach lore,
  for B4/B5 to reach it.
- B3 hold-the-threshold line: `pacing/guidance.ts` `holdThresholdLine` + `composeGuidanceBlock(..., hold)` (one line in
  the existing guidance block); `PacingCoordinator.holdLine` names `holdTarget` by public name only, filtered by `leadSafe`
  (`focusSafe`: unknown entity names, held secrets), not on urgent exits, not for exits whose only reason is the open stretch
  (its pull line says it). Switch `pacing.holdThreshold` (Authoring › Prompt trials, `#so-authoring-hold-threshold`, on by
  default, owner 2026-12-12), feature `hold-threshold`, settings copy, `npm run docs:settings`. Payload goldens: the jest group
  golden (`groupPayloadInvariance.recorded.test.ts`) is unchanged (its fixture has no near exit) and the empty-label guard stays
  green; the hold line itself is checked for empty labels in its review test. Lane goldens (`so-payload-golden`) not run (no
  lanes in this batch): owed with the declared change "hold line on near exits".

Tests: `engine/lookahead.test.ts` (7), `runtime/coordinators/holdThreshold.review.test.ts` (4), `runtime/approachLore.test.ts`
(4: validator, near-target switch + scan + character filter, path wins, diagnostic), `runtime/arrivalRead.test.ts` (3, fake
scheduler), `studio/diagnostics.test.ts` seeded row, `showMeRenders.test.ts`, `settingsAreas.test.ts`, guide coverage.

Commands: targeted jest on every touched suite green; `npm run gates:quick` run 1 RED (lint max-len in `studio/guideTabs.ts`;
jest: turnBridge mocks without the new manager getters, session baseline missing `pacing.holdThreshold`) -> fixed (optional calls,
`test/sessions/baseline-settings.json`, W-G2 arm `holdThreshold` in `ablation.mts`/`ablationV2.mts`). `npm run gates` (affected,
lock held) run 1 RED only at test:release (`suiteCoverage`: no plan 24 matrix row for `hold-threshold`) -> row added; run 2
(`--resume`, but the tree changed so every step reran) **all green (affected) in 1838.8 s** on 3fe79f95f (11/11 steps, Storybook included).

Owed (GPU / rating): B5 live arrival on a no-campaign test story (arrival beat with `location` exit, onEnter + check) on a model
lane; B3 W-G2 arm `holdThreshold` (rubric pacing + "resolved the next scene early" count); lane payload golden with the declared
hold line; real-model check that approach lore reaches the arrival reply. Nothing here is called done on mocks for model proof.

### Parts A, D, E (plan 91 batch 4, Claude 2026-12-12/13; branch `v3.0-88-ade` from `v3.0-88-b`, worktree `C:\dev\so-88-ade`)

Commits: 09899bcc5 (A + D; one commit, the two parts share settings/guide/Studio files), 06e0492e9 (E), this record.

Part A (truth authority). Built on plan 85 D-3 (`memory/sourcedNames.ts`, `unsourced`), which already stamped rows and kept them out of
canon facts; deviation: the provisional flag is the existing `unsourced` list plus `promotedAt`, not a new `provisional` field.
- A1 `Provenance.origin` (`player` | `member` | `narrator`, `memory/provenance.ts`); `runtime/truthAuthority.ts` `lineOrigin` reads the
  chat row of the row's `messageId` (narrator = roster `view: "omniscient"`, by name, id or alias). Stamped on every read row.
- A2 truth index: `runtime/sourcedNamesHost.ts` `readNameIndex` now adds this chat's curator overlay rows (`stagecraft.overlay`) and
  caches the authored part by the hash of every authored text (story record, cards, persona, lorebooks, overlay), so the key names
  everything it depends on; chat rows are joined per call (`withRows`). `runtime/truthCache.ts` keeps the last index per story for
  the director's synchronous check. Lazy, like before.
- A3 provisional rows: only rows from narrator/member lines are stamped (a player-line row never is). `heldUnsourced` now also keeps
  them out of chapter input (`memory/chapterInput.ts`), the warden's facts (`runtime/continuity.ts` `establishedFacts`) and the WI
  mirror (`memoryCoordinator` mirror input, `isSourced`); canon facts / arc summaries / director canon were already covered by
  `highImportanceFacts`. Promotion: a later in-character player line naming the name adds `promotedAt {name, messageId, boundary}`
  (`promoteNamed`, run through `MemoryQueue.promoteNamed` after `applyEntries`); `stripLinksAfter` drops a promotion at or after a
  rollback cut, so the row is provisional again (deviation: an in-row link like `confirmedAt`, not a `derived` record). Author lock
  or edit settles it (`isEstablished`, unchanged). A name nobody engages stays local (owner A3). Switch `memory.truthAuthority`
  (Models › Knowledge tracking, `#so-truth-authority`, on; no prompt change, no model call), feature `truth-authority`.
- A4a: `ConflictSide.store` gains `lore` (Review renders "Lore:"; keep-lore supersedes the fact through the existing resolution,
  keep-fact leaves the lore untouched); `memory/loreConflict.ts` pre-filter `loreConflictCandidates` (facts-tier live unlocked rows
  whose subject tokens an entry covers >= 0.6; deviation: coverage, not `subjectOverlap` Jaccard, which found 0 pairs on the recorded
  chat because entries are much longer than facts), `heldByLore` (only a `contradicts` verdict holds, lore side standing). No judge
  use is wired (A4b: TypeSafe has no credit, the local judge failed its rows in plan 92): with no decider nothing is held by lore.
  The queue hookup and `judge.uses.loreConflict` land with A4b's calibration row.
- A5 (+ v3.0 47 D5): `generation/living/guard.ts` `guardDraft` refuses `director-names-unknown` when the objective, a new rubric or
  the opens-when rubric names a proper noun that no story source, a name the player used, the canon, a settled memory row or the
  played graph knows (provisional rows are not a source: the D5 "source class by claim kind" rule for names). Checkpoint names and
  chapter titles are titles and are not checked. The ordinary retry gets the issue; the check also runs again at apply. The director
  awaits a fresh truth index first (`LivingCoordinatorDeps.truthReady`). The warden side of D5 is A3 (a provisional row is never a
  fact the warden corrects toward). No `@memory` import in `generation/living` (architecture guard): the check comes in as
  `namesUnknown` through `LivingInputs`.
- A6 offline replay (`src/runtime/truthAuthority.recorded.test.ts`, skipped unless `SO_TRUTH_CHAT` + `SO_TRUTH_DATA`; private JSON in
  so-sessions `test/sessions/evidence/plan88/a6-truth-2026-12-12.json`). 12-06 chat, 209 memory rows: origins 106 narrator / 88 member
  / 15 player. Index parity with 85 D-3: the old rule stamps 28 rows / 7 names (as recorded in 85); A3 stamps 27 rows / 7 names (1
  player-line row exempt), 0 names lost (all 7 review-flagged strings, incl. the 1 sanctioned improvised name, still caught), 0
  authored names flagged. Promotion by later player lines: 12 rows; after it 15 rows stay provisional (12 session details, 2 scene
  history, 1 fact), 6 names. Warden facts removed: 1. A4a pre-filter over all 599 entries of the 16 story books: 1 candidate pair
  (1 fact); with no judge nothing is held. Director: 9 recorded drafts, 0 name an unknown proper noun in objective/rubrics.

Part D (the player's moment).
- D1 `checkpoints[].agency.decisive_act: "player" | "any"` (validator + AGENCY_KEYS, Studio Agency select "Who lands the act that
  settles this beat"); absent = derived by `engine/agency.ts` `decisiveActFor`: player on a critical/peak tension target or a beat
  with a check (own `checks` or an exit `check`), any elsewhere. While player: one guidance line (`DECISIVE_ACT_LINE`, through
  `composeGuidanceBlock`'s new `decisive` slot after B3's `hold`) and each companion's inner-beat task adds `decisiveAimLine` (never
  the narrator's). Switch `pacing.decisiveAct` (Authoring › Prompt trials, on, owner 2026-12-12), feature `decisive-act`, W-G2 arm
  `decisiveAct` (`ablation.mts`, `ablationV2.mts` rubric agency: settled / helps / flow).
- D2 not built (the plan builds it only if D1's arm shows companions still settle it: owed GPU).
- D3 Studio `climax-without-check` (info, `studio/climaxDiagnostics.ts` via `hookDiagnostics.ts`): critical/peak anchor, no checks, no
  exit check, objective not player_action. Guide: objective-agency topic (decisive act + the climax line); compact twin moved to
  `copilot/guideTopicsAgency.ts` (guideTopics.ts was at the 600 effective-line budget).

Part E (discovery).
- E1 `checkpoints[].discoveries` (1-6 `people:<entry>.<fact>` / `places:<entry>.<fact>`, `engine/validate/discoveries.ts`; unknown fact,
  duplicate, malformed and empty refused; each fact keeps its own `known_when`).
- E2 `pacing/discovery.ts`: next = first fact not yet known; offered once the in-character player turns of this visit hold more
  efforts (a `?` or an English investigation verb) than facts of the list already found; stays offered until its latch lands; one
  line `discoveryLine` through `composeGuidanceBlock`'s `discovery` slot, `leadSafe`-filtered (unknown entities, held secrets); while
  one is on offer the stuck ladder's rung-1 lead waits. Derived from chat + values, so rollback replays it. Switch
  `pacing.discoveries` (on, owner 2026-12-12), feature `discoveries`, W-G2 arm `discoveries` (rubric discovery: handed / earned / flow).
- E3 test `runtime/discoveries.test.ts`: an unset latch is false for every comparison (also `!=`), `not` of it true, so a `lore_while`
  on the earlier fact's latch keeps the later entry off until the fact is known. Studio `discovery-in-open-lore` (warning,
  `studio/discoveryDiagnostics.ts` via `loreDiagnostics.ts`): a discovery fact whose words an entry the beat enables without a
  lore_while covers >= 0.6 (deviation: coverage instead of `jaccardSimilarity`, same reason as A4a); the Studio lore source now
  carries entry content (`loreTokenHost.ts`).
- E4 Studio: checkpoint editor section "Discoveries" (`DiscoveriesEditor.tsx`: pick from codex facts, reorder, remove; story
  `Studio/DiscoveriesEditor`), mutation `setDiscoveries`, agent tool `setDiscoveries` (`copilot/agent/discoveryOps.ts`, via gameOps),
  guide topic `discoveries` (story-guide + compact twin + Studio checkpoints tab + guideTopicGroups), `npm run docs:guide`.
- Story diff: discoveries and decisive_act change prompt lines only, so a library update with them is compatible (no `storyDiff`
  identity added).

Tests: `runtime/truthAuthority.test.ts` (4), `unsourcedNames.review.test.ts` (+3: origin, switch off, promotion + rollback),
`generation/living/directorNames.test.ts` (3, scripted director retried), `memory/loreConflict.test.ts` (2),
`runtime/coordinators/decisiveAct.review.test.ts` (4), `runtime/discoveries.test.ts` (9), `studio/diagnostics.test.ts` (D3 block +
both codes seeded once), `showMeRenders`, `settingsAreas`, guide coverage; stories `AgencyEditor` DecisiveActDerivedUntilSet,
`DiscoveriesEditor` (2), `CheckpointEditor` section index (11 sections).
- The public example story (`exampleStory.test.ts`) gets two `climax-without-check` info notes (its critical and peak anchors have no
  check); listed in that test like its exit-on-entry note, example unchanged.

Commands: targeted jest on every touched suite green; `npm run typecheck`, `npm run typecheck:test` green; `npm run gates:quick --
--base v3.0-88-b` run once after A (RED at jest: hosts-less review harnesses, showMe target, coordinator budget; all fixed).
`npm run gates -- --base v3.0-88-b` (affected, lock `C:\dev\so-gates.lock` held) run 1 on 06e0492e9: 10/11 green (build, test:replay,
test:debug, typecheck, typecheck:test, debug:typecheck, test:plugin, lint, test:release, test-storybook:ci), RED at test only:
`engine/exampleStory.test.ts` (the example story's two climaxes now raise `climax-without-check`, a real new note, not a flake) ->
listed in that test; run 2 (no `--resume`) on 3611d4df6: **all green (affected) in 749.1 s**, 11/11 steps, Storybook included; lock released.

Owed (GPU / rating / cloud): A3/A5 live real-model check that a provisional name reaches neither canon nor a director draft; A4b
judge calibration (TypeSafe credit; floor proposal precision 0.9 on `contradicts`) and the queue hookup with it; D1 W-G2
`decisiveAct` arm (Sol + Opus) and D2 if it shows companions still settle it; E2 W-G2 `discoveries` arm on a no-campaign test story;
lane payload goldens with the declared lines (decisive act at a climax beat, discovery offer); campaign adoption (another model, no
spoilers): checks at the climax beats D3 flags, `discoveries` + `lore_while` withholding.
