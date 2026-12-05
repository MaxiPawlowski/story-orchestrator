# v3.0 plan 75 E: player surfaces (offline, no model)

Claude, 2026-12-05. Brief: `../75-playtest-review.md` area E.

## Method

- Lane 85 (`SO_LANE_OFFLINE=1 st-lanes.mts seed 85 --fresh --slim`, `no-model 85`, `start 85`), seeded from the owner's data; staged
  bundle `0866368c` (build of `91e0ff0`, the build the owner played). Opened the group through `st-navigation open-group` on the fresh
  chat (466 messages, boundary 321). Images and sprites off, no ComfyUI, no model. Player view (Author view off).
- Read at 1920x1080 and 390x844: away recap ("Welcome back"), HUD, story card, Play page and every tab, story sheet, inline timeline,
  attention banner / Repair, notices. axe (wcag2a/aa) on `#so-hud`, `#so-hud-card`, `#so-workspace-modal`.
- Mined `test/sessions/evidence/owner-playtest-2026-11-29/journal.jsonl` (34,056 rows) for player-facing states and notices; owner
  notes in the same folder.
- Screenshots: gitignored `test/sessions/evidence/playtest-review-2026-12-05/E/` (`d*` desktop, `m*` phone). They show campaign text:
  owner must not open them (spoilers).
- Lane stopped and `restore-model 85` run afterwards. Lane 0 and the owner's ST untouched.

## Findings

- E1. HUD chip / story card / Play status: "catching up… / Catching up — re-checking recent scenes. Retrying." is routine, not a fault.
  - Severity: medium (alarm fatigue, the most frequent player-visible state).
  - Evidence: journal, 185 stall re-checks paired queued->resolved over the playtest; median 20 s, 69 open more than 60 s, 11 more than
    5 min (max 508 s). Each one puts "catching up…" in the HUD and "Retrying." on the card while the story is simply waiting for a gate.
    Owner note (round 18): Play page reads "Catching up" after a round. `d01-chat-hud.png`, `d03-story-card.png`.
  - Fix status: partly fixed (E2). Owner question below on whether a routine re-check should show a HUD chip at all.
- E2. Stale "Catching up … Retrying." after a reload: an unresolved re-check event persists in the chat, the queued re-read does not,
  so nothing retries and the line stays until a later re-check with the same keys happens to resolve it. On the lane the event from the
  last turn before the Vast outage (scheduled 2026-12-01) still showed "Retrying." with queue 0 and nothing in flight, and the card offers
  no Try again button, so "Retrying." is false.
  - Severity: medium.
  - Evidence: `d02-chat-after-welcome.png`, `d04-play-page.png`; snapshot `extraction.reconciliationEvents` (1 open of 50), scheduler
    `{queueDepth: 0, inFlight: false}`.
  - Fix: `v3.0-75e-surfaces` b6ccc44a4, `runtime/pipeline.ts`: an open re-check counts only while the scheduler has a queued or in-flight
    read. Tests `pipeline.test.ts` ("playtest 75 E …"), `t0PlayerSurfaces.review.test.ts` control updated. Gates owed.
- E3. "Recently" (Play Now tab, story card status, away recap) shows a scene summary 383 messages old under "You left X and moved into Y".
  The newest scene summary in the chat is from message 82; the chat is at 465 and several checkpoints later. It reads as what just
  happened and contradicts the HUD and the chat.
  - Severity: high (contradictory recap on the main player surface). Root cause (scene summaries stop after ~message 82) is area A/D.
  - Evidence: `d01-chat-hud.png`, `d04-play-page.png`; `memory.entries` scene_history messageIds 22, 79, 82.
  - Fix: b6ccc44a4, `runtime/recapCurrent.ts` `latestScene`: a summary made before the current checkpoint began and more than 40 messages
    (`RECENT_SCENE_MESSAGES`) behind the chat is not shown; "Where you are" then keeps the checkpoint's arrival text. Tests in
    `recapCurrent.recorded.test.ts`. Gates owed.
- E4. "What changed" shows raw check degrees: "<check label>: miss" (also `weak`, `strong`, `success`, `failure`).
  - Severity: low (machine vocabulary). Evidence: `d01-chat-hud.png`, `d04-play-page.png`.
  - Fix: b6ccc44a4, `narrative.ts` `recapCheckText` maps to succeeded / failed / barely made it / made it. Test `consequences.test.ts`.
- E5. HUD chip "Still working · Ns" after every round while side passes run (owner note, round 3). Every `modelCallCore` call opens a
  `model` busy job; none of them is the reply, but the chip reads as if the reply were still coming and it outranks the pipeline chip.
  - Severity: medium. Evidence: owner notes 2026-11-29 round 3; `runtime/modelCallCore.ts` `busyWork.begin("model")`.
  - Fix: b6ccc44a4, copy "Updating the story · Ns" (`pipeline.ts` `busyText`). Not fixed: whether side passes should show a chip at all
    (owner question).
- E6. Stat sheet: 10 of 13 rows show "—", including stats for arcs the player has not reached (their labels foreshadow later content).
  Also a group header that repeats the widget title.
  - Severity: medium (clutter, mild foreshadowing). Evidence: `d05-tab-so-story-tab-stats.png`.
  - Fix status: not fixed here. Campaign-side: set `display.hide_when_empty: true` on arc-specific stats (route to another model, the owner
    plays fresh). Product option: hide an empty public stat until it is first written (behaviour change, owner call).
- E7. Stat sheet trend arrow "→" (flat) beside a word stat reads like a link and carries no meaning.
  - Severity: low. Fix: b6ccc44a4, `WidgetCard.tsx` renders only ↑/↓; story `Panels/WidgetCard` `SheetTrendFlat`.
- E8. "The story so far" and the Memory tab speak of "The player …" in the third person ("The player joined …"). The canon and facts
  are written in the extractor's voice and shown verbatim.
  - Severity: medium (breaks second person everywhere else on the page). Evidence: `d04-play-page.png`, `d05-tab-so-open-memory.png`.
  - Fix status: not fixed (a text rewrite on display risks grammar; better at the extraction/canon contract: area A/C).
- E9. "You" card shows an authoring instruction as a trait chip (a `player.assumes` line telling the author what to keep out of the
  persona description); "About this story" also carries persona-setup instructions.
  - Severity: low-medium (author voice on a player surface, and it hints that something is being kept secret).
  - Evidence: `d04-play-page.png`. Fix status: campaign-side (route to another model). Product option: none needed.
- E10. HUD headline / Play header name a checkpoint the chat has visibly left (the last messages are a later scene), and the Journal keeps
  a quest step open that the timeline shows as passed.
  - Severity: medium. Cause is graph lag (area B), surfaced here. Evidence: `d02-chat-after-welcome.png`,
    `d05-tab-so-story-tab-journal.png`, `d05-tab-so-story-tab-widget-timeline.png`. Fix status: cross-ref B.
- E11. Story sheet docked at desktop overlaps ST's right panel when that panel is open (owner's layout: VN mode, right panel pinned); only
  3 of 9 sheet tabs are visible in the 380 px dock, the rest scroll with no affordance.
  - Severity: medium. Evidence: `d06-sheet.png`. Fix status: not fixed (layout; needs the right-panel width in the dock maths).
- E12. Phone (390x844, VN mode): the sheet's half snap is 111 px tall (one line of content) because VN mode leaves the chat in the lower
  third; the story card is clipped to 214 px and scrolls.
  - Severity: medium on phone. Evidence: `m03-sheet.png`, `m02-card.png`. Fix status: not fixed (snap heights should use the viewport,
    not the chat box, in VN mode).
- E13. Inline timeline appears 4.6-9.3 s after opening the 466-message chat (`storyOrchestratorInline.attachTimes()` 9332/6657/5620/4624 ms).
  - Severity: low-medium (notes pop in late). Fix status: not fixed; profile the first `sync` after `CHAT_CHANGED` on a long chat.
- E14. Journal Log is mostly the player's own lines, truncated mid-word, newest first, with "Reached …" rows mixed in; on a long chat it
  adds little the chat does not show. Severity: low. Fix status: not fixed (design).
- E15. Speed is fine: Play page opens in 0.7-0.9 s (desktop and phone), tab switches 0.5-1.0 s (incl. a 300 ms settle), sheet 0.5 s
  desktop / 0.08 s phone. axe wcag2a/aa: 0 violations on HUD, story card and the Play page. No setup banner or Repair row fired on this
  chat; no raw ids, checkpoint ids or keys on any player surface; no unreached checkpoint names (the timeline lists visited ones only).
- E16. Journal notices that never reach the player but flood the author journal: "save not confirmed" 1,095 rows, "save waited behind
  another save" 355, "host change … reverted when this chat reloaded" 168, inner-beat status rows ~3,000. Severity: low (author
  readability; area D owns the save cause).

## Branches and commits

- `v3.0-75e-surfaces` (worktree `C:\dev\so-75e-surfaces`), b6ccc44a4: E2, E3, E4, E5, E7. Local checks: `npx jest` on pipeline, busy,
  consequences, recapCurrent, narrative, t0PlayerSurfaces, awayRecap, snapshot and 10 neighbouring suites (all green),
  `npm run typecheck` and `npm run typecheck:test` clean, eslint clean on changed src (tests are outside lint). Storybook story added,
  not run. **Gates owed** (`npm run gates` on Vast) before merge.

## Unresolved questions (owner)

- Should a routine stall re-check show a HUD chip at all, or only the card/Play line (E1)?
- Should side-pass work show a HUD chip after the reply has arrived (E5)?
- Hide empty public stats until first written, product-wide (E6)?
