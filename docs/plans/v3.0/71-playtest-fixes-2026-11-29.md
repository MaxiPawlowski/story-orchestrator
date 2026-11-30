# v3.0 71 — playtest fixes 2026-11-29

Findings from the 2026-11-29 playtest (owner's ST, Artemis 31B v1.1, group chat, Text Completion, thinking on). Evidence:
`test/sessions/evidence/owner-playtest-2026-11-29/` (notes, journal, payloads; campaign content, read only, never quoted here).
Several agents append sections; each section is one branch.

## C10 own name before the action, C6 narrator voices drafted members (branch `v3.0-pt-reply`, Claude 2026-11-29)

### C10 finding
- Symptom: a member's reply starts `Name *does something...*` twice in 3 rounds; ST shows the name as a stray plain word.
- Payloads (requests drafted for that member, 3 loud generations): every prompt ends `<|turn>model\nName:<|channel>thought\n`
  (ST `names_behavior` force adds `Name:`; `generation_prompt` `<|channel>thought\n` is ST's reasoning start). The model
  thinks, closes the channel, then starts the visible reply with the name again, without the colon, so ST's own
  `Name:` strip does not catch it.
- Cause, not ours: the member's card `mes_example` (the first model turn in every request) is plain prose narration that
  opens with the character's own name and has no asterisks; the other cards' examples open with `*Name ...*`. The model
  blends the two styles. Once one reply lands that way it sits in history and repeats (round 3 prompt holds round 2's reply).
  No injection of ours starts a line with the speaker's name; the prompt tail and the `Name:` label are ST's.
- Campaign side (not fixed here, route to another model, no spoilers): that card's example dialogue could open with the
  action in asterisks like the rest of the cast.

### C10 fix (Claude 2026-11-29)
- Deterministic reply repair `own-name` in the reply-repair chain (`runtime/replyRepairs.ts`, order: thought-leak,
  cross-voice, own-name, history-note, keep-last, gaze, dash), same seam and write path as cross-voice
  (`readReplyText`/`rewriteReplyText`: writes the shown swipe only, reasoning untouched; each swipe's `MESSAGE_RECEIVED`
  repairs that swipe).
- Rule (`talk/ownNameLead.ts` `moveOwnNameIntoAction`): only when the reply's very first characters are the speaker's exact
  card name (`message.name`, case-sensitive, literal), then spaces/tabs, then `*` followed by a non-space non-`*`:
  `Name *x...` becomes `*Name x...`. Anything else (colon, other name, prefix of a longer name, bold `**`, leading space,
  later occurrences) is left alone.
- Switch: rides `talk.crossVoiceTrim` (on; speaker-label hygiene of the same pass family; feature freeze, plan 70 D2, so no
  new setting). Settings copy and feature text updated; `npm run docs:settings` regenerated the settings reference.
- Journal line per repair (`A reply began with its speaker's name outside the action; the name was moved inside it`).
- Tests: `talk/ownNameLead.test.ts`, `runtime/ownNamePass.test.ts`, chain order in `runtime/replyRepairs.test.ts`.
- Not done: no history rewrite of rows already in the chat; a live real-model check is owed (the trigger is the model's
  choice, rare; next owner playtest shows it, journal line counts it).

### C6 finding (report only, nothing built)
- Round 1 of the new chat: the talk director's judge picked a party member; the pacing `opening` rule then gave the first voice
  to the checkpoint lead (narrator) because the player's line was an action with no vocative (`runtime/talkPacing.ts`
  `opening`, `lead && acts()`, source `rules`, journal `talk` rows at message 1). The narrator's reply voiced two members'
  spoken lines in prose (`"...," Name said` shape; 0 header lines); the chain then drafted one of them by `mention` and that
  member answered the same beat in its own message.
- Intended rule exists and was applied: the narrator's request carried `NARRATOR_SELF_VOICED`
  ("These characters speak and act for themselves on their own turns; never write their words or choices: ...") listing all
  five enabled members, both voiced members included (`memory/innerRender.ts`, `MemoryInjector.voices` marks every enabled
  member self-voiced). The model ignored it.
- The reply-time guard covers only header lines (`talk.crossVoiceTrim`); prose attribution is readout only by decision
  (plan 42 G1, 1.13 per 100 replies, mostly the narrator). The member-side "others speak for themselves" clause and its
  rating row are NOT BUILT (INVENTORY 42/GPU wave, 43 phase 4). No direction tells the lead who is drafted next.
- Verdict: no intended rule left unapplied, so nothing implemented (feature freeze, plan 70 D2). Candidates for after the
  freeze, owner's call: trim narrator prose attribution of a member drafted later in the same chain, or name the next
  drafted member in the lead's direction; both need a rating row.

### Gate record
- 2026-11-29, tree 3d3cbd55d, remote only on Vast (`node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-pt-reply --remote-only -- --skip=test:debug,test:plugin`); `test:debug`/`test:plugin` skipped per owner rule (no gates on the PC).
- Run 20261129T042346-vw7u0b: build, typecheck, typecheck:test, lint, test (12452 passed, 30 skipped), test:replay, debug:typecheck, test:release green; test-storybook:ci RED, 1 of 1215: `Settings/HelpPanel › AuthorViewAddsTheRestAndTheGuide` play-test 15 s timeout (suite took 163 s on the loaded box; surface untouched by this change).
- Run 20261129T043113-opny8j (`--resume`, same tree, flake rerun): test-storybook:ci green, all green. A merge must cite a run without `--resume`.
- Live real-model gate: NOT run (no lane or model use on the owner's PC while the owner's session runs); owed, see C10 fix.
# v3.0 71 — Playtest fixes (2026-11-29)

Fixes from the live playtest on the owner's PC. Branch `v3.0-pt-crash` (worktree `C:\dev\so-pt-crash`), not merged.
Records are lists (process rule: no `| ID |` tables in plan docs).

## F1 Text server killed while a picture was being drawn (2026-11-29 ~04:02Z)

Asked by: owner/Claude playtest report 2026-11-29. Built by: Claude.

### What happened
- A judge picture cue started a scene illustration. The controller had started ComfyUI on demand at 03:59:25Z
  (`comfy-1795924765800.log`, `--cache-ram 8`, "Enabled pinned memory 13083").
- 04:02:19Z image lease `swap-text`: text slept for the image (RAM available 13,086 MiB), lease released after 0 s with no job
  seen; 04:02:20Z text reclaim asked the idle ComfyUI (pid 4236) to free its models, "ComfyUI keeps running", and text woke
  (model reloaded inside the same llama-server, `native-1795924910078-fast.log` +30.5 s, "prompt cache kept across the sleeping
  state").
- Task 7 (10,161-token prompt) ran. Task 18 (5,234-token prompt) reached 100 % prompt processing and at 04:03:11.9Z logged
  `got exception: bad allocation`, then `server-context.cpp:3587: GGML_ASSERT(batch.slot_batched || batch.size() == 0)` in the
  error path; exit 3221226505 (0xC0000409, abort). The end of prompt processing is where the server copies the prompt state into
  its RAM cache and checkpoints, i.e. a host allocation.
- Afterwards every request got 409 "The local text server exited ... An admin can restart it with Load text." ST streamed each
  failure into an empty member message (no text, no reasoning, 1 swipe) and the round went on; no player-facing line.
- 04:03:31Z after the crash: RAM available 16,429 MiB. Physical RAM was never short.

### Root cause (V = measured, I = inferred)
- V: Windows charges every CUDA allocation to system commit. Read-only measurement 2026-11-29 ~04:15Z on the same layout (fresh
  llama-server, fast profile, ComfyUI idle after one render): llama-server 19,660 MiB private commit for 2,676 MiB working set;
  ComfyUI python 4,200 MiB private; system commit 45.4-45.7 GB of a 50.9 GB limit while 11.7-14.5 GB of RAM was free;
  pagefile 18,230 MiB allocated, 27 MiB used (the commit is backing reservation, not paging).
- V: the commit limit was 48.7 GB at the incident and 50.9 GB after it: Windows grew the system-managed pagefile, which it does
  under commit pressure.
- V (code): commit admission counted RAM only. `backend.start` checked commit for `estimatedRamMiB` (3000) + spill + member
  cache (4096) against a server that charges ~20 GB; `backend.wake` checked GPU and physical RAM, never commit, so the wake beside
  a running ComfyUI re-charged ~20 GB unchecked; `startComfy` had no memory check; image admission compared commit with the
  image's RAM only. The learned `textRamMiB` is a physical-RAM delta.
- I: at 04:03:11 commit = text (~19.7 GB) + idle ComfyUI (~4 GB) + the rest of the desktop (~22 GB) + the member cache's growth
  (two prompt states saved in the minute after the wake) reached the 48.7 GB limit, so the state copy's `new` threw
  `std::bad_alloc`. No commit reading was logged at 04:03, so the exact figure at the crash is inferred from the layout measured
  15 minutes later.
- Not the cause: ComfyUI's render (it ran after the crash, 50.5 s, lease 04:03:31-04:04:23), physical RAM, VRAM.

### Fix 1: commit guard (controller)
- Decision (Claude, 2026-11-29): count GPU memory in commit admission on Windows, keep the owner's max VRAM/RAM settings, and let
  text win over an idle image server; thinking and inner voice untouched.
- `commitGuard` (default on under Windows from `scripts/local/controller.mjs`; off = the old RAM-only commit checks, so every
  existing test and non-Windows host is unchanged). `policy.mjs` `commitNeedMiB`, `admission(..., { commitMiB })`.
- Text load: commit for RAM + GPU + member cache + reserve. Short: free the idle owned ComfyUI's models, then stop it (commit
  reclaim ignores `reclaimImageGraceMs`), then shrink `--cache-ram` in 256 MiB steps (floor 1024, `text.lastCommitFit`), else
  refuse with a plain `commitShort` reason. Wake from a full sleep: commit for the GPU part, same reclaim; a refused wake falls
  back to a fresh start, which sizes the cache.
- Image: commit for RAM + GPU, plus the member cache growth still to come while text stays awake beside it
  (`backend.cacheGrowthMiB()`, the effective cache budget; conservative because so3 has no `GET /cache`). Streams count the
  stream VRAM floor the same way.
- ComfyUI start: `comfyStartCommitMiB` (4096) + cache growth + reserve. Short beside awake text: text sleeps first
  (`scheduler.startComfyFor`), then ComfyUI starts. An image-cache release that would have to start ComfyUI skips it.
- Expected cost: on this box an SDXL image beside awake text no longer fits commit (needs ~20 GB, ~7 GB free), so images swap text
  more often than in Max mode before (I). Owed: measure reply wait around images with the guard on.

### Fix 2: automatic restart after a crash (controller)
- `arbiter.mjs` `recoverCrash`: an unexpected exit (`backend.onCrash`) is restarted after 5 s, doubling to 60 s, at most 3 times
  per 10 minutes (`crashRestarts`, `crashRestartWindowMs`, `crashRestartBackoffMs`, `crashRestartMaxBackoffMs`), logged as
  `text crash:`. Text requests and image leases arriving meanwhile wait for the restart; after the limit or under a manual hold
  they fail with the reason, and Load text / Automatic resets the count. `/status` `crashRecovery`.

### Fix 3: a failed reply is not a turn (extension)
- ST's `onErrorStreaming` leaves the placeholder row and emits `MESSAGE_RECEIVED` + `CHARACTER_MESSAGE_RENDERED`
  (script.js:3820-3831), so a 409 became an empty member message that committed a boundary.
- `runtime/failedReply.ts` (lazy, through `failedReplyHost.ts`): a member reply with no text and no thought, of a recoverable type,
  in the story's chat, is claimed by `TurnBridge` before the thought-only path: no boundary. Once ST is idle the trailing claimed
  blank rows are removed (`stHost/failedReply.ts` `removeLastReply`, only while each is the last message); a blank that another
  reply followed stays, still without a turn. One journal line either way. `isFailedStreamReply` (`stHost/failedReply.ts` `failedStream`:
  the processor stopped without finishing) tells a backend error from an empty generation.
- Player line: the lazy chunk registers a status reader (`failedReplyState.ts`), applied in `derivePipelineStatus` (`withFailedReply`): state `error`, "<Name>'s reply did not arrive:
  the text model stopped answering. Try again asks for it.", HUD chip "a reply did not arrive", retry button. Try again
  (`failedReplyState.ts` `retryPipeline`, HUD card and Play) starts each failed member's voice again (`startGroupVoice`); the
  player's next line also clears it. Read retries keep their old route when no failed reply is shown.

### Fix 4: probes and background images never unload loaded text (controller + page)
- Coordinator finding, same session (controller.log): `04:36:04 lease swap-text [no-model comfy-discovery]` evicted the loaded
  text model mid-round (released after 7 s), and earlier `[no-model backdrop-depth-dav2-vitl 1024x585]: swap-text, held 20 s`.
- Cause: both are no-model leases, so the broker sized them at `defaultImageMiB` (12000) and swapped text. `comfy-discovery`
  (`sprites/builder/comfyWake.ts` `leaseWake`) only wants ComfyUI started after `/discover` failed; it renders nothing.
- `startOnly` lease (decision Claude 2026-11-29): `arbiter.reserve` only starts ComfyUI (commit-guarded) and answers
  `{ lease: null, brokered: false, started: true }`; no residency change, text never unloaded. A refused start keeps text and is
  logged `start-only lease`. The page's discovery wake sends `startOnly: true`.
- `background` lease: the backdrop depth render sends `background: true`. When it would unload text (no retain, no stream) and
  text answered within `backgroundTextIdleMs` (60000) or has work queued, the broker defers it (`lease text-busy`, retryable
  "waits for the text model to go idle"); the page's lease wait retries it on the 20 s step (`utils/leaseWait.ts`
  `LEASE_TEXT_BUSY`). Foreground pictures (scene illustrations) keep their old fairness rules.
- Page-side remainder (reported, not changed): `story-orchestrator-media` `/discover` answering 400 sometimes is what sends the page
  to the wake path; not investigated here.

### Tests
- node:test: `broker/leasePurpose.test.mjs` (4), start-only arbiter test in `broker.test.mjs`; `server-plugin/story-orchestrator-gpu/broker/commitGuard.test.mjs` (7), `broker.test.mjs` crash test rewritten
  (restart twice, then give up, Automatic resets).
- jest: `utils/leaseWait.test.ts` (deferred background retry), `runtime/failedReply.test.ts`, `runtime/turnBridgeFailedReply.review.test.ts`; `typedResults.test.ts` reads list;
  `test/findings/ownership-sites.json` rows for `FailedReplyRecovery.sweep` (checked) and `.retry` (local).

### Gate record
- Local (light, specific files only, owner's PC playing): `node --test` on the gpu broker suite (`broker.test.mjs`,
  `broker/*.test.mjs`, `managed.test.mjs`, `gate.test.mjs`): 280/280 before the new file, `commitGuard.test.mjs` 7/7;
  `scripts/local` controllerStop, lightSleepAdmission, maxFollowups, cacheSpillDrop, modes: 39/39. jest on failedReply,
  turnBridgeFailedReply, turnBridgeEmptyReply, emptyReply, pipeline, typedResults, ownership/architecture/codeHealth/lazyHarness
  guards: green.
- Full gates: Vast remote-only run `20261129T043025-db0oa9` RED: main bundle over 1,300,000 B (the failed-reply class and stHost
  helpers sat in the main entry) and the errorCopy inventory (a `cause` template, a bare catch). Fixed: the class, its copy and
  the host helpers moved to the lazy `failedReplyHost` chunk (`stHost/failedReply.ts`, imported only there); main holds only the
  status reader and retry hook (`failedReplyState.ts`). Rerun `20261129T044146-m7akb8` RED: typecheck (a spike-debug key the handle type does not declare) and six runtime-start suites
  (the lazy host statically imported an unmocked stHost module with top-level await). Fixed: debug handle dropped, the host loads
  `stHost/failedReply` with a caught dynamic import.
- Vast run `20261129T044957-ahegfn` on `d25f24f1e`: all green (build, test:replay, typecheck, typecheck:test, lint, test:release,
  debug:typecheck, test, test-storybook:ci). SKIPPED on the box: test:debug, test:plugin (`--remote-only --skip`, owner rule: no
  gates on the PC); their changed files ran locally instead: gpu broker suite 292/292 after F4, scripts/local 39/39.
- Controller regression list (`research/feature-impact-controller.md`): every row needs a model lane or the GPU; none ran (owner
  and Claude playtesting on the 3090). Owed, listed under Owed runs.

### Owed runs
- GPU: controller restart with this build (owner's call), then a play session with images on: no `bad allocation`, `/status`
  `commitGuard: true`, `comfy.lastCommitRefusal`/`text.lastCommitFit` when they fire, reply wait around images vs before.
- GPU: base set 1-8 plus the 409/ComfyUI reclaim, RAM member cache and max profile sets of the controller regression list.
- GPU: crash recovery on a lane controller (never the owner's): kill llama-server, reply served after the restart; four crashes in
  ten minutes give up with the reason.
- GPU: failed reply live gate on a lane, real generation: make the text server refuse mid-round (manual unload) -> blank rows
  removed, HUD chip and line, no boundary, Try again replies and commits once; our own deletion causes no rollback notice.
- GPU: F4 live, a round with backdrop depth on and ComfyUI stopped: no `swap-text` for `comfy-discovery` or a depth lease while
  text answers; depth runs once text has been idle 60 s.
- GPU: commit before sleep / during a full sleep / after the wake (llama-server private bytes): confirms the sleep returns the GPU
  charge and the wake re-charges it (the wake check assumes both), and rules out a commit leak across sleep/wake.

### Unresolved questions
- Keep `commitGuard` on in Max mode given more image swaps, or add an opt-out per mode? (owner)
- Raise the pagefile (fixed size) so commit stops being the binding limit on this 32 GB box? (owner; changes the PC)

## C20 narrator speaks under a member's header, C19 backdrop loops default off (branch `v3.0-pt-voice`, Claude 2026-11-29)

### C20 finding
- Symptom: in a regenerated round the narrator's reply (message 26) began with a header line `Member: *Member shifts ...*`
  and played a whole turn for that member (enabled in the group, drafted after the narrator).
- Shape (payloads, transcript of the next reads): line 1 = `Member: *action* "speech"` (~335 chars), line 2 = the
  narrator's own narration paragraph (~400 chars). Header at offset 0 of the reply.
- The pass ran and matched: journal row at 05:07:14Z "A reply was written under another character's name; it was kept as
  written", note `message 26: cutting at the other name would leave too little of the reply`. Name match (card name),
  roster and first-line handling all worked; no narrator exemption exists.
- Cause: by design. `trimCrossVoice` cuts from the first foreign header line to the end; at offset 0 that keeps nothing, and
  plan 42 G1's hard rule keeps a reply that would keep fewer than 40 visible characters as written (journaled). The S0
  census already showed every header hit at offset 0 (14/1,768, mostly the narrator speaking as a member), so the trim as
  built never cuts this class. The intended rule did not call for cutting this reply.
- Nothing built (feature freeze, plan 70 D2). Test pinning the real shape with synthetic names:
  `runtime/crossVoicePass.test.ts` "keeps a narrator reply that opens under a member's header ... (playtest C20)".
- Candidate after the freeze (owner's call, needs a rating row): at offset 0, drop only the foreign header's block (through
  the end of its paragraph) and keep the rest when it is the speaker's own text of at least 40 visible characters with no
  other header; else keep as written. Prose attribution stays readout only (plan 42 G1).

### C19 change (decision: owner 2026-11-27, `68-decisions-2026-11-28.md` "backdrops: less motion, still images preferred")
- Playtest evidence: on the one-GPU box each Full loop swapped the text model out (`lease swap-text
  [diffusion:wan2.2_ti2v_5B_fp16 backdrop-loop]`, 138 s).
- `display.backdrop.loops` default `full` -> `off` (`backdrop/settings.ts`); an unreadable stored value falls back to `off`
  too. Player feature `backdrop-loops` status `off-by-default` (GPU per loop; plan 70 D1's GPU-cost exception).
- Copy: settings help says why it is off; `docs/guide/setup/images.md` (default Off, the text-model swap), story guide
  `loop` field (loops only while the player picks Lite or Full); `npm run docs:guide && npm run docs:settings` regenerated
  scene-effects, the settings reference, the README feature table and the guide bundle.
- Session baseline `test/sessions/baseline-settings.json` `loops: "off"`.
- Tests: `backdrop/contract.test.ts` (default and fallback `off`), `backdrop/stage/controller.test.ts` loop cases set
  `loops: "full"` explicitly.
- The owner's install keeps a stored `full` only if it was written away from the old default; with no stored value it now
  reads `off`.

### Gate record
- Local (light): jest on `src/backdrop`, `src/features`, `runtime/crossVoicePass`, deviceSettings/settings, `components/settings`:
  172 passed.
- Vast remote only, run `20261129T052230-nydshu` on `bab1a804d` (`node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628
  --worktree C:/dev/so-pt-voice --remote-only -- --skip=test:debug,test:plugin`): all green in 274 s, no `--resume` (build,
  test:replay, typecheck, typecheck:test, lint, test:release, debug:typecheck, test 12479 passed / 30 skipped, test-storybook:ci
  1215 passed). SKIPPED: test:debug, test:plugin (owner rule: no gates on the PC; no files of theirs changed).
- Live real-model gate: not run (no lane or GPU use while the owner plays). C19 is a default only; C20 changed no code.

## Storybook HelpPanel timeout (branch `v3.0-help-story`, Claude 2026-11-29)

- Symptom: `test-storybook:ci` red on master `b0f39b911` (run `20261129T111035-k8e8i8`): `Settings/HelpPanel ›
  AuthorViewAddsTheRestAndTheGuide` past the 15 s test timeout; other runs also `AskBoxForAnAuthor`, `AskPhone`,
  `EffectiveStateInThisChat`. No src change since the green `f8aa63500` (diff = campaign pin, charters, 14-cards).
- Cause (Claude, measured): the stories rendered the whole registry, `FEATURES` = 203 rows (2,325 elements; player list
  1,079). The test-runner's postVisit runs axe over `#storybook-root` inside the 15 s budget; axe on that DOM is ~1.5 s
  locally (color-contrast ~0.9 s), the story 3.7 s locally against ~0.35 s for small stories. HelpPanel was already the
  slowest file (82-92 s per run); on the loaded box every step ran ~2x slower in the red run (typecheck 117 s vs 58 s,
  test 279 s vs 162 s), so the full-list stories crossed 15 s. Registry growth, not a hang; the panel itself renders fine.
- Fix (Claude): stories render a sampled list, `sampled()` in `HelpPanel.stories.tsx`: the first 3 rows of each audience
  plus every row a play asserts (`memory`, `stories`, `sprites`, `pacing`, `meanwhile-proposals`, `inner-voice`,
  `npc-commitments`, `models-per-task`). Same assertions, timeout unchanged. Local single file, 1 worker:
  AuthorViewAddsTheRestAndTheGuide 3,714 ms -> 501 ms, file 58 s -> 11.6 s, 21/21.
- Gate: Vast remote `20261129T113238-tcdzwo` on `fe56e76d2` (`--remote-only -- --skip=test:debug,test:plugin`, no `--resume`): all green in 253 s (test 12479 passed / 30 skipped, test-storybook:ci 1215 passed; HelpPanel file 26.6 s, was 82-170 s).
  SKIPPED: test:debug, test:plugin (owner rule: no gates on the PC; no files of theirs changed). Live gate: none (story only).
## Bundle room (branch `v3.0-bundle-room`, Claude 2026-11-29)
Decision (Claude 2026-11-29): free main-bundle room for the pending fix branches without raising the 1,300,000 B budget.
Six branches each add a few hundred bytes to a KB on top of master at 1,299,683 B (1,299,702 B in a local build of the same tree).
- Moved: `runtime/wiring/lore.ts` (`startLore`) behind a preloaded kit, the `talkPort` idiom: `runtime/lorePort.ts`
  (`loreKit`/`loadLoreKit`), loaded in `index.tsx` beside the repair/talk kits and awaited before `startRuntime()`.
  Everything only it reaches leaves the entry with it: `loreSelect`, `worldInfoScanHost`, the scan gating, lore evidence host,
  sampler overlay host, story lore host and the extension-conflict/TunnelVision/TavernOS readers it starts.
- `startRuntime` reads `loreKit()`; `wiring/generation.ts` takes `LoreWiring | null`. The kit is always loaded before the
  runtime starts, so nothing changes in play; a failed chunk load logs "lore selection did not load" and the runtime runs
  without lore selection instead of not starting.
- Bytes: `dist/index.js` 1,299,702 -> 1,244,735 B (-54,967 B, room 55,265 B).
- Guard: `lazyHarness.guard.test.ts` `LAZY_LORE_WIRING` (wiring/lore, loreSelect, worldInfoScanHost never statically reachable
  from the entry). Tests driving the real `startRuntime` preload the kit (generationWiring, loreForceWiring, lifecycleDispose,
  startupWiring, stopRuntime, shippedSurface).
### Gate record
- Local: `npm run typecheck` ok, `npm run typecheck:test` ok, `npm run lint` 0 errors (2 old warnings), `npm run build` ok
  (index.js 1,244,735 B), `npx jest --findRelatedTests` on the touched files 9 suites / 83 passed, plus architecture,
  codeHealth, oneBuild, stylesheet, promptCost, wiring suites 67 passed.
- Vast remote only on `18bcb8a44` (`node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree
  C:/dev/so-bundle-room --remote-only -- --skip=test:debug,test:plugin`), two full runs, no `--resume`:
  `20261129T105623-f79w99` and `20261129T111023-6nexce`. Both: build, test:replay, typecheck, typecheck:test, lint,
  test:release, debug:typecheck, test (12480 passed / 30 skipped) green; test-storybook:ci RED, 1213 passed / 2 failed,
  both times the same two stories timing out at 15000 ms: Settings/HelpPanel AskBoxForAnAuthor and
  AuthorViewAddsTheRestAndTheGuide (the HelpPanel load flake seen on every branch 2026-11-29; the stories do not touch the
  runtime start or lore wiring). Gate NOT green until that flake passes. SKIPPED: test:debug, test:plugin (owner rule).
- Live real-model gate: not run (no lane or GPU use while the owner plays).
## C6/C20 offset-0 header trim (branch `v3.0-pt-xvoice`, Claude 2026-11-29; owner authorised despite the freeze)
### Change
- `talk/crossVoice.ts` `trimCrossVoice`: when the first foreign header line is at the start of the reply (nothing visible
  before it), only that block is removed: the header line plus any following lines that are blank or start with a quote
  (the member's spoken lines). The block ends at the first narration line or the speaker's own header. The rest is kept,
  cut again at a later foreign header (the old tail rule); if fewer than 40 visible characters remain, the reply is kept as
  written and journaled, as before. A header after visible text keeps the old tail cut. Result carries `cut: "lead"|"tail"`.
- `runtime/crossVoicePass.ts`: journal summary for a lead cut `A reply opened with another character's lines; only that part
  was removed` (`CROSS_VOICE_LEAD_TRIMMED`). Same switch `talk.crossVoiceTrim`, same write path, thinking untouched.
- Copy: `settingsCopy.ts`, `mechanicsFeatures.ts`; `npm run docs:settings` regenerated the settings reference and guide bundle.
- Tests (synthetic names): `talk/crossVoice.test.ts` (lead block dropped with 1 newline, blank line, bold header plus a quoted
  continuation line; own header kept; later foreign header cut; too little left, all-dialogue rest and a second foreign
  header left alone); `runtime/crossVoicePass.test.ts` C20 shape now trimmed to the narration (was pinned as kept).
- Prose attribution (`"...," Name said`, the C6 round-1 shape) stays readout only (plan 42 G1); not changed.
### Speaker direction finding (report only)
- The narrator is not told who speaks next this round, and cannot be cheaply: talk control decides one voice at a time, after
  each reply (`runtime/talkControl.ts`; in C6 the next member was drafted by `mention` of the narrator's own reply). The only
  forward guess is `talk/nextSpeakers.ts` `likelyNextSpeakers` (used for inner-beat prefetch), not a decision.
- The existing directive is `NARRATOR_SELF_VOICED` (`memory/innerRender.ts`), listing every enabled member as self-voiced; it
  was in the C6 and C20 requests and the model ignored it. A one-line "X speaks next" addition has no decided value to name, so
  nothing added. Candidate after the freeze (owner's call, rating row): name the likely-next members in the lead's block.
- Local (owner-allowed, quick): `npx tsc --noEmit` clean, `npx tsc -p tsconfig.test.json` clean, eslint on the 4 changed src
  files clean. No jest on the PC.
- Vast: NOT RUN. `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-pt-xvoice --remote-only
  -- --skip=test:debug,test:plugin` failed before sending: `ssh: connect to host ssh5.vast.ai port 27628: Connection refused`,
  still refused after ~10 min of retries (2026-11-29). Gates NOT green; rerun the same command when the box is back, before merge.
- Live real-model gate: not run (owner's session; no lane or GPU use).
## C21 picture notice names a memory refusal, discover 400, C13 early road transition (branch `v3.0-pt-notice`, Claude 2026-11-29)
### C21 finding
- The page wakes ComfyUI with a start-only lease (`comfyWake.ts` `leaseWake`). When the controller's commit guard refuses the start
  (`arbiter.mjs` `comfyStartCommit`, log `start-only lease [...]: ComfyUI was not started, text kept loaded: Not enough memory ...`), the
  broker answered `{lease: null, brokered: false, warning}`; `gpuBroker.ts` logged the warning and dropped it, `discoverAwake` threw the
  generic "let the request through" error and `imageServerWait(..., unreachable=true)` mapped it to `IMAGE_UNAVAILABLE` ("the image
  server is not running").
- Discover 400: `story-orchestrator-media` `/discover` let `ComfyUnreachable` reach the shared route catch (400), which the browser logs
  as a console error on every picture attempt while ComfyUI is down or refused.
### C21 fix (Claude 2026-11-29)
- Controller: a start refused with `error.commitShort` answers `refused: 'memory'` beside the warning (start-only lease and the
  no-text start path). The managed plugin passes the body through unchanged.
- Page: `GpuReservation.refusal?: "memory"`; `leaseWake` carries it; `discoverAwake` throws `ImageUnavailable(IMAGE_NO_MEMORY)` when
  ComfyUI still does not answer after a memory refusal. Player line: "Pictures are paused: there is not enough memory to start the image
  server while the story model is loaded." A server that is down without a refusal keeps "the image server is not running".
- Media plugin: `/discover` answers an unreachable ComfyUI with 200 `{unavailable: 'comfy-unreachable', error}`; `comfyDiscover`
  turns it into the same thrown error as before (so the wake and the notice above follow), with no failed request in the console.
  Other `/discover` failures (ComfyUI answering non-OK, bad JSON) stay 400.
- Tests: jest `sprites/builder/comfyWake.test.ts` (memory refusal -> `IMAGE_NO_MEMORY`; plain pass-through -> `IMAGE_UNAVAILABLE`;
  ComfyUI answering after a refusal is used); node:test `broker.test.mjs` (commit-guard refused start-only lease -> `refused:
  'memory'`, text kept loaded, log line), `media.test.mjs` (discover unreachable -> 200 typed body).
### C13 finding (evidence: private `test/sessions/evidence/owner-playtest-2026-11-29/journal.jsonl`, counts only)
- The transition is authored on the decision, not on the departure. Gate of the hub -> road transition: `all [path == <posting>,
  party_name != ""]`. The player's own line at message 8 committed to the posting and named the party; the cue read (`cue:<hub>-><road>`,
  window 1-8) accepted the path, the party name and `location = <hub hall>` from that line; the delta queued and applied at boundary 8
  (message 10, after both replies), where the gate held and the transition fired (background, stage, cast changes).
- The engine did what the story says: one transition per boundary, gate evaluated after the drain, nothing read ahead. Every read from
  boundary 8 to 11 still put `location` at the hall; `location` first read the road at boundary 12 (message 17). So the stage showed
  the road for four boundaries while the scene was still the hall.
- Verdict: authoring issue in the campaign gate, not an engine defect. No engine change.
- Proposed campaign change (not committed; campaign repo is private, `scripts/build_adventurer.py` `TRANSITIONS`, the three rows into
  the road checkpoint from the hub, the tavern and the steward): add a departure leaf to each gate, e.g.
  `{"q": "location", "op": "in", "v": [<road>, <village gate>, <village wall>, <village>]}`, so commitment alone stays in the hub and
  the road scene starts when a read puts the party outside the city. The cue trigger already includes departure phrases ("set out",
  "head north", "leave the city"), so a cue read lands on the departure turn. `tests/routes-*.json` that walk this edge would need a
  seeded location; `tests/trigger-cases.json` is unaffected (cue regex). Alternative: a latching `departed_city` flag with its own
  rubric. Owner/Sol to pick; then rebuild, pin bump, reinstall.
- Vast remote-only (`node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-pt-notice --remote-only
  -- --skip=test:debug,test:plugin`) on `23d68e819`: NOT RUN. The box refused ssh (`ssh5.vast.ai port 27628: Connection refused`,
  exit 2), retried every 30 s for 5 min, still down. Full gates owed before merge; no green claimed.
- Local (light, the plugin files test:plugin would cover, skipped on the box anyway): `node --test` on
  `story-orchestrator-gpu/broker.test.mjs` + `story-orchestrator-media/media.test.mjs`: 44/44. jest not run (owner rule).
- Live real-model gate: not run (no lane or GPU while the owner plays). Owed: a picture attempt with the commit guard refusing
  ComfyUI beside loaded text shows the memory line in the HUD; no `/discover` 400 in the console.
## C28 a cast name's function words count as a mention (branch `v3.0-pt-mention`, Claude 2026-11-29; fix authorised by the owner despite the freeze)
### Finding
- Symptom: the away notice injected "<member> is not here: the player spoke to <member>" for a member the player never
  named. The member's name has the form "The X of the Y".
- Cause: `talk/rules.ts` `narrowByMention` matched a candidate when ANY word of its name appeared in a clause
  (`extractWords(name)` kept "the", "of"). Any line with "the" addressed that member.
- Callers of the same matcher: `addressedAmong` (away notice, `runtime/awayNotice.ts`), `addressedMembers`
  (`runtime/talkControl.ts`, `runtime/talkPacing.ts`: talk-control mention narrowing and pacing), `narrowByMention`
  (`runtime/talkDecide.ts`). `directAddress.ts`, `ownNameLead`, `crossVoice` and `aliases.ts` `nameMatcher` already use
  `isGivenName` (capitalised, not "the"/"and"/titles), so they were not affected.
### Fix (Claude 2026-11-29)
- `nameKeys(name)` in `talk/rules.ts`: the name's words minus a function-word list (articles, prepositions, conjunctions,
  name particles like de/van/von, possessives); a name made only of function words falls back to its full phrase.
  `narrowByMention` matches on those keys. Single-word names, short given names ("Al", "Bo") and aliases (unchanged path,
  `aliasKey` already strips a leading article) keep working; titles ("Captain", "Lady") still count, as before.
- Tests (generic names): `talk/talk.test.ts` "playtest C28: function words in a cast name never mention it ...";
  `runtime/awayNotice.test.ts` "playtest C28: an away member whose name holds articles is not addressed ...".
  Existing narrowByMention/away-notice cases unchanged.
- No local gates or jest (owner rule: no gates on the PC).
- Vast remote run NOT done: `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree
  C:/dev/so-pt-mention --remote-only -- --skip=test:debug,test:plugin` exited 2, "could not reach the box ...
  Connection refused" (3 more ssh attempts refused). Gates NOT green; owed before merge.
- Live real-model gate: not run (owner playing; no lane/GPU use).
## C29 narrator reply thought-only twice, C30 muted-cast banner mid-scene (branch `v3.0-pt-empty`, Claude 2026-11-29; fixes authorised by the owner despite the freeze)
### C29 finding
- Symptom: message 55 (narrator, round 19) came back with an empty visible reply twice: `emptyReply.ts` swiped once
  (journal 07:59:50Z "asked again"), the swipe was empty too (08:00:34Z "left for the player"). Both swipes' thoughts
  (2030 and 2546 chars) end with the whole reply drafted (prose paragraphs after a `Draft:` header in one, bulleted
  narration and dialogue lines in the other). The owner's manual third swipe gave a good reply.
- Payloads 101/103 (`payloads.jsonl`): Text Completion, prompt ends `Narrator:<|channel>thought\n`, `n_predict` 1400, reply
  thinking `medium` = all five budget keys (`reasoning_budget_tokens` 400, start tag `<|channel>thought`, end tag
  `<channel|>`, message `\nTime to write the reply.\n`, `generation_prompt` `<|channel>thought\n`).
- llama-server log (`so-lanes/0/debug/local-residency/native-1795928679259-fast.log`, minute offsets from 05:04:39Z):
  task 11666 = swipe 1, 511 tokens decoded, ended on its own (not `n_predict`); task 11933 = swipe 2, 675 tokens, ended on its
  own. So the model ended the turn (`<turn|>`/EOS) without ever writing `<channel|>`: the reply stayed inside the thought.
- The budget was NOT cut, it never ran (V): no thought in the chat (35 of 35 swipes, up to 3722 chars, ~900 tokens) holds the
  budget message, and both empty swipes ran past 400 tokens. Cause (V, source read): llama.cpp b11888 (the controller binary,
  `tools/server/server-schema.cpp`) has no `generation_prompt` request field; it is only set from the chat-template path. On
  raw `/completion` the opener sits in the prompt, so the budget sampler never sees its start tag and stays idle (exactly the
  b11046 measurement in v2.6 15 §1, row "the same without `generation_prompt`"). The risk was listed in
  `research/feature-impact-controller.md` item 7 ("binary swap b11388 -> b11888: reasoning-budget keys, `generation_prompt`").
  Effect: reply thinking `low`/`medium` are unlimited on the local backend since the b11888 swap; long thoughts that draft
  the reply in full are common (the system line "Do not draft the reply inside your thinking" is ignored), and sometimes the
  model ends the turn there (v2.6 15 §2 measured 3/20 such empties with unlimited thinking and a one-line brief).
- Thinking stays on (owner rule); nothing here switches it off.
### C29 fix (Claude 2026-11-29)
- Recovery, extension side: when the reply asked for again is thought-only too, and the thought ENDS with a drafted reply,
  that draft is shown as the reply (`runtime/thoughtDraft.ts` `draftFromThought`, `EmptyReplyRecovery.promote`).
  Draft = the last run of lines of the thought (blank lines skipped, list markers `*   `/`-`/`1.` removed) that are each at
  least 60 chars or carry a quoted span, stopping at the first short note or a label line (`Draft:`, `*Name:*`, `Final
  check:`, up to 4 words before the colon); the run needs 150+ chars and at least one quoted or `*italic*` span, else
  nothing is shown and the old "left for the player" path runs. The first empty is still swiped once (never promoted).
- Write: `rewriteReplyText` (shown swipe only; the thought is kept as it was), synchronously inside the render event that
  reported the empty swipe (so ST's own save after `MESSAGE_RECEIVED` carries it and the next group voice reads it), then
  `TurnBridge.commitRecovered` commits the boundary the empty reply had skipped. Journal: "A reply came back empty again,
  its drafted reply was shown" with the char count. Unchanged when the thought has no draft or the write is refused.
- Checked against the two playtest thoughts in the page (read only): both give the drafted reply (613 and 754 chars);
  of the 35 thoughts in that chat about a third end with a draft; all but these two came from replies that also closed the channel normally.
- Tests: `runtime/thoughtDraft.test.ts` (header prose, bulleted draft, mid-sentence colon kept, plan only, trailing check
  notes, speaker labels, plan prose without speech), `runtime/emptyReply.test.ts` C29 block (shown once, thought kept,
  journal; shown at once while the round goes on; first empty still swiped; no draft / no writer / refused write -> left).
  Guide: `docs/guide/how/turn.md` TurnBridge line.
- Root fix, NOT done (owner's call: controller binary change, regression list in
  `research/feature-impact-controller.md`): add a `generation_prompt` field to `server-schema.cpp` (`field_str`, handler
  sets `params.sampling.generation_prompt`) as an eleventh commit on `so-cache-b11888.patch`, rebuild, re-run the v2.6 15 §1
  check (budget 64 -> 64 reasoning tokens) and the reply-effort rows. Until then, the budget keys are sent and ignored.
### C30 finding
- Symptom: at boundary ~35, right after the transition guild-hall -> road-to-wendhope, Play showed the blocks row "Domas,
  Dixton, Zariah are muted in this group, so the story cannot give them a turn" ("Stops the story"); Unmute cleared it
  (journal 08:02:13Z). The story kept playing.
- Check: `cast-muted` (`runtime/checksSetup.ts` `castMuted`, `requirementsRead.ts` `mutedMembers`): a member the story requires
  (the saga lists all 125 group members) who is muted in the group and not in `storyMuted`. `storyMuted` = this chat's cast
  mirror (`extras.effects.cast`, members this chat itself flipped) + the ACTIVE checkpoint's `cast_changes`.
- Live state (read only): guild-hall's `cast_changes` disables 119 members, the three included; road-to-wendhope changes none
  of them. The cast mirror holds 119 entries, none of the three: `applyCastChanges` records only members whose flag it
  actually flips, and those three were already muted in the shared group when this chat entered guild-hall (group mutes
  outlive chats). While guild-hall was active its own `cast_changes` covered them; one transition later nothing did, so the
  story's own authored mute read as someone else's.
- Verdict: defect (the mute was the story's), and the severity was wrong: `mutedMembers` never enters `requirements.ready`,
  nothing stops, so "Stops the story" is false.
### C30 fix (Claude 2026-11-29)
- `storyMuted` also replays the `cast_changes` of every checkpoint entered before the active one, in path order
  (`castEffect.ts` `castHistory` + `expectedCastMutes(..., history)`; order: path history, then this chat's own writes, then the
  active checkpoint, so a later enable still makes a lingering mute a repair). `RuntimeManager.refreshRequirements` passes
  `engine.checkpointPath`.
- `cast-muted` severity `blocks` -> `degrades` (Weakens the story; Hide allowed; Repair order moves after the model rows).
- Tests: `runtime/requirements.test.ts` C30 block (history read, playtest shape with control, later enable, own write),
  `repair.test.ts` and `checksRegistry.test.ts` order/severity.
- Local (light, owner rule): `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.test.json`, eslint on the changed src files:
  clean. Ownership census (`test/findings/ownershipCensus.ts`, run as a script) unchanged for the touched files; jest not run.
- Vast: OWED. 2026-11-29 08:26Z `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-pt-empty
  --remote-only -- --skip=test:debug,test:plugin` -> "could not reach the box ... Connection refused" (down since 07:12Z). No full
  `npm run gates` has run on this branch; merge waits for one green run without `--resume`.
- Live real-model gate: NOT run (no lane or model use while the owner plays). Owed: a thought-only second reply in a lane
  (rare; next owner playtest shows it, journal line counts it) and a cast-muted read on the saga after a transition.
## C32 text model lost at a checkpoint transition, C31 repeated depth-map 404s (branch `v3.0-pt-residency`, Claude 2026-11-29)
Asked by: owner playtest 2026-11-29; fixes authorised by the owner despite the freeze (plan 70 D2). Built by: Claude.
Worktree `C:\dev\so-pt-residency`. Evidence read only: `<so-lanes>/0/debug/local-residency/controller.log` lines ~4026-4045,
`native-1795928679259-fast.log` (tail). No controller, ST, lane or GPU was touched.
### C32 what happened (V = read in the logs, I = inferred)
- V: 08:29:18Z and 08:29:42Z two `start-only lease [comfy-discovery]` refusals kept text loaded (3,623-4,766 MiB of commit
  free, 8,448 needed). 08:29:45Z `image start: ... 3840 MiB of commit free, 8448 MiB needed ... The text server sleeps for the
  image first`: `scheduler.startComfyFor` put llama-server to sleep (native log `entering sleeping state` 08:29:46Z, cache kept)
  and started ComfyUI (pid 4120 alive at 08:30:38Z).
- V: 08:30:37Z `lease retain-text [no-model backdrop-depth-dav2-vitl 1024x580]: No text model is loaded`, held 0 s. So the
  request that slept the text was the backdrop depth render (background, no model), not a picture the player asked for (I: no
  other lease line sits between the sleep and this lease).
- V: 08:30:38-08:30:40Z text reclaim: ComfyUI freed, then stopped "because text was 6114 MiB short of its commit memory";
  later loads still refused: the reply got 409 `Not enough memory to load fast: 22004 MiB of commit free, 30544 MiB needed`.
  From 08:31 the depth lease looped `ram-short` (8,192 MiB default RAM; I: the footprint key changed with text gone) and each retry
  restarted ComfyUI, which text reclaim stopped again (08:32:08, 08:32:38).
- Cause 1 (V, code): `startComfyFor` slept text on any commit refusal while text was awake, with no check that the sleep
  frees enough, that the text can come back, or that the request is background work; a second start failure left text asleep.
- Cause 2 (V, arithmetic): the load/wake commit admission uses the profile estimate (`estimatedRamMiB` + `profileGpuMiB`,
  ~26 GB plus cache and reserve = 30.5 GB) while the running text was charged ~18 GB (3,840 MiB free awake, ~22,000 asleep;
  F1 measured 19,660 MiB private commit). Once the text left, the estimate exceeded all commit available, so it could never
  return. Other programs taking commit meanwhile (owner's report) narrowed it further.
- Cause 3 (V, page): ST's Text Completion streaming checks `response.ok` before creating the reply row
  (`textgen-settings.js:1301-1304`), so a 409 leaves no placeholder; F1's failed-reply recovery only claims blank rows, so the
  player saw their line, no reply and the HUD's "catching up…" (stalled read on the same dead server).
### C32 fix: controller (decision Claude 2026-11-29: text residency wins over image starts)
- `broker/backend.mjs` commit reservation: each load, full sleep and wake records its measured commit change
  (`commitCharge` `<profile>:load|sleep|wake`, the largest seen, from commit-free readings before/after; a load that reclaimed
  ComfyUI mid-start is not learned). Load and wake admission use `min(estimate, learned + commitLearnedMarginMiB (1024))`, so a
  model that ran is admitted again at what it really costs. `/status` `text.commitChargeMiB`. `textCommitPlan(snapshot)`:
  what a sleep (or stop) frees (learned, else the text process's GPU memory) and what the way back costs.
- `broker/scheduler.mjs` `startComfyFor(body)`: on a commit refusal with text awake:
  background work (`body.background`, the depth render) never sleeps text and is refused with the reason; otherwise
  `comfySleepPlan` admits the sleep only when commit free + what the sleep frees covers the ComfyUI start AND the text's way back
  (+ reserve), checked BEFORE sleeping; unknown charge = no sleep. Refusal keeps text loaded (`image start: ... Text stays
  loaded: <why>`). If ComfyUI still does not start after text slept, text is woken at once (`wakeTextAfterImage`).
- `broker/arbiter.mjs`: the ComfyUI commit refusal carries `freeMiB`, `needMiB`, `growthMiB`.
- Not changed: the generic image paths after ComfyUI is up (swap-text then refused) still rely on `keepResident`, which now
  succeeds because the wake/load use the learned charge; a reserve-side immediate wake was not added because ram-short retries
  every 20 s would churn the text (I).
- Controller regression list (`research/feature-impact-controller.md`) rows this change affects: the base set 1-8 (every
  change); the 409 fix / ComfyUI reclaim set (p41 image journey ×2, sprite-builder batch with interleaved replies,
  `sagaBatchPriority.mjs` + `retainBatchLi.mjs`, the Image Director/`/sd` during a text reload row, kill ComfyUI mid-job); the
  RAM member cache set (image↔reply cycle bench with the cache on, sleep/wake keeps the cache); the max profile / headroom set
  (commit admission changed). Not affected: MTP/binary swap, median timing, idle prefill, concurrent side passes, request
  checkpoints. None ran (owner playing on the 3090); owed below.
### C32 fix: page (player line when the reply request is refused)
- `stHost/generateRefusals.ts` (lazy, loaded only by `failedReplyHost`): a fetch watch on ST's two generate routes. A loud
  generation is armed at `GENERATE_AFTER_DATA` (not dry, `GENERATION_STARTED` type not quiet) with the drafted member
  (`GROUP_MEMBER_DRAFTED`) and the prompt; the request whose body carries that prompt (Chat Completion: the next one, by order)
  that answers >= 400 reports `{status, message, type}`. Side passes never match; arming expires after 5 s.
- `runtime/failedReply.ts` `FailedReplyRecovery.refused`: the same failed-reply state F1 built (no row needed), cause
  `memory` when the reason says "not enough memory"/commit, else `refused`. Player line: "<Name>'s reply did not arrive: the
  local text model could not load because the computer is short of memory. Try again asks for it." (HUD chip "a reply did not
  arrive", retry starts the member's voice again, which retries the load). It wins over "catching up…" (`withFailedReply`).
  The controller's text goes only to the author-grade `detail`. One journal line per cause.
- errorCopy inventory: 4 rows (3 probe catches, the author-only detail template). `typedResults`: `generateRoute` is a read.
### C31 finding and fix
- Cause (V, code): `backdrop/depth/index.ts` asks `DepthCache.lookup` on every asset lookup and `want` re-asks `request`, and
  `lookup` sent `HEAD user/images/so-backdrop-depth/<key>.png` each time with no memory of a miss; while the depth render
  could not run (C32: refused, ComfyUI stopped) every refresh cost one or two 404s (~40 seen).
- Fix: `DepthCache` remembers a miss per key for `MISS_MS` (= `RETRY_MS`, 10 min) and shares one in-flight existence check; a
  map produced here is a hit at once (the miss is cleared). A map written by someone else is found after the window.
- Should depth be asked for with moving backgrounds off? Depth maps feed parallax and depth fog on still images
  (`display.backdrop.parallax`, default on), not the loops C19 switched off, so loops off does not remove the need. Whether
  parallax should default off under "less motion" (68 decisions) is the owner's call; not changed here (freeze). With C32
  the depth render no longer costs the text its residency either way.
### Tests
- node:test `broker/commitGuard.test.mjs` (14, 8 new/rewritten): sleep only when start and way back fit; no sleep when the
  way back does not fit, the charge is unknown or the start is short; background never sleeps; failed second start wakes text;
  learned load charge readmits a load the estimate refuses (incident numbers shape); full sleep learns the freed commit and
  sizes the wake; `textCommitPlan`.
- jest (written, not run here: owner rule, no jest on the PC): `runtime/failedReply.test.ts` (3 new: refusal line + retry,
  other refusal copy and non-story chat, cause kept when a blank row follows), `services/stHost/generateRefusals.test.ts` (4),
  `backdrop/depth/depth.test.ts` (2 new, 1 adjusted for the miss window).
- Local (light): `node --test` gpu broker suite (`broker/*.test.mjs`, `broker.test.mjs`, `managed.test.mjs`,
  `gate.test.mjs`) 299/299; `scripts/local` controllerStop, lightSleepAdmission, maxFollowups, cacheSpillDrop, modes 39/39;
  eslint on the changed `src` files clean.
- Typecheck of the changed `src` files and their tests (scoped `tsc -p` over them plus `global.d.ts`, not the full gate): 0 errors.
- Vast: `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-pt-residency --remote-only --
  --skip=test:debug,test:plugin` -> "could not reach the box ... Connection refused" (box down since 07:12Z). Full `npm run
  gates` OWED; the branch must not merge before it is green.
- Live real-model gate: not run (owner's session on the 3090; no lane, no GPU).
### Owed runs
- GPU (lane controller, never the owner's): commit-tight layout (ComfyUI idle + desktop load) and a depth render with text
  awake: no sleep, `image start: ... Background work never puts the loaded text to sleep`; a foreground picture: sleep only
  with `admitted` reason, text wakes after release; `text.commitChargeMiB` filled after one load/sleep/wake.
- GPU: reproduce C32 on a lane: unload text, take commit with another process, reload admitted at the learned charge.
- GPU: failed reply live gate with a refused load (manual hold or commit squeeze): player line names memory, Try again
  replies once, no boundary.
- The controller regression rows listed above.
### Unresolved questions
- Parallax default on or off given "less motion" (owner)?
- `commitLearnedMarginMiB` 1024: enough against cache/compute growth after load? (measure on the owed GPU run)
## C23 backdrop stays on the road while the party fights in the forest (branch `v3.0-pt-backdrop`, Claude 2026-11-29)
### Finding
- The chat background is chosen per checkpoint only: `effects.background` is applied by `EffectsApplier.applyCheckpointNow` on
  entry and on hydrate (reopen, rollback reapply). Nothing reads the `location` quality for the background, and no story field maps
  a place to one (schema `Story`/`CheckpointEffects`, `validate/*`, `backdrop/`: the animated backdrop only layers weather/time over
  whatever ST shows; `requirements.place_lore` binds lore, not pictures). A location read inside a checkpoint changed nothing on screen.
- Campaign (private, counts only): all 9 stories declare `location` (enum, `evidence_from: world`, 7-83 values) and set
  `effects.background` on 12/12, 25/27, 16/18, 20/21, 17/18, 13/14, 17/18, 144/157, 21/22 checkpoints with 8-74 distinct files,
  about one file per location value. No story authors anything per place, because nothing could read it.
### Change (decided by Claude 2026-11-29)
- New authored field `place_backgrounds: { "<location value>": <file or {name}> }` (`schema.ts` `Story`, read by
  `validate/placeBackgrounds.ts` with the checkpoint `readBackground`; keys checked against the `location` values, refused without a
  `location` quality). storyDiff `place-backgrounds-changed` (compatible). Studio: `background-missing` also checks place files;
  `diagnosticTarget` routes the field to Presentation.
- Rule (`engine/placeBackground.ts` `sceneBackground`, pure): the checkpoint's own background holds while `location` equals the
  value it had when the checkpoint was entered; once the read moves to a mapped place, that place's background shows; back at the
  entry place the checkpoint's returns; an unmapped place leaves the choice as it is; a checkpoint with no background shows the
  mapped place's from the start; entry unknown (snapshot window passed) = place wins. Entry value = the engine's retained
  snapshot at `checkpointStartedBoundary` (`StoryEngine.checkpointEntryValue`), so it is a function of the engine state and
  history: rollback and reopen give the answer replay gives.
- Runtime: `applyCheckpointNow` asks `EffectsApplier.sceneBackground` (logic in `runtime/sceneBackground.ts`, keeps the applier
  inside the 600-line file budget) instead of reading `effects.background`, so reopen and rollback reapply show the place;
  boundary work `place-background` (order 4, not on a fired boundary, also after the end) calls `RuntimeManager.syncSceneBackground`:
  only for a story with `place_backgrounds`; mints a RunGuard, needs the active checkpoint, and passes the guard down, so a chat that
  moves during the
  write-ahead save gets no background (row `failed`, `SCENE_MOVED`). At a boundary it writes only when the chosen file differs
  from the last background row this chat wrote, so a background switched by hand (or a generated one) stays until the place
  changes; reopen still applies the chosen file. Idempotent (`holdsBackground`); host write through
  `withLedger` (no open chat = nothing; pending row persisted and verified first; the row carries boundary and message, so
  `restoreFor({since})` on rollback puts the earlier background back like any other background row). Defect-replay mutant
  `background-write-unowned` re-anchored to the new call (the check before the background in `applyCheckpointNow` is unchanged).
- On by default: authored data, no switch (like `effects.background`); nothing happens for a story without the map.
- Guide: topic `background` covers `place_backgrounds` (story-guide.md + `guideTopics.ts`, `guideCoverage` STORY row);
  `npm run docs:guide`, `npm run docs:settings` rerun; feature copy `backgrounds` mentions places.
- Tests (synthetic names): `engine/placeBackground.test.ts` (parse, refusals, follow/return, rollback, new beat entry, fallbacks,
  storyDiff), `runtime/placeBackgroundEffect.test.ts` (one ledgered write, return to the beat's file, refusals, hand-switched
  background kept, lapse during the save + control, hydrate).
### What the campaign must author
- Per story, a top-level `place_backgrounds` mapping each `location` enum value whose look differs to an installed ST background
  file (the same names checkpoints already use; files the install lacks raise `background-missing` in the Studio and switch nothing).
  Keys must be exact `location` values. A value whose checkpoints already show the right file can still be mapped: the
  checkpoint's own file keeps priority while the party stays where the checkpoint began.
- Prefer mapping every value that has a fitting file; a value left out keeps whatever background is up when the party arrives there.
- Then bump `scripts/debug/adolion-fresh.pin.json` and reinstall (owner library takes it at reinstall).
### Gate record
- Local: `npx tsc --noEmit`, `npx tsc -p tsconfig.test.json --noEmit`, eslint on changed files: clean. No jest on the PC (owner rule).
- Vast remote only (`node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-pt-backdrop --remote-only
  -- --skip=test:debug,test:plugin`), no `--resume`:
  - `20261129T144611-4qpi46` (a74569c93) RED: codeHealth S3 (schema.ts, effectsApplier.ts over 600 effective lines), S4
    (`parseStory` branches), replay mutant `background-write-unowned` did not apply, Storybook StudioModal guide story timeout.
  - `20261129T150523-a0ba5i` (cb910f950) RED: test only, every case `getCurrentBackground is not a function` (host background read
    before knowing a background applies); fixed by reading only when one applies.
  - `20261129T151300-w3y0m2` (b47a0eec4) ALL GREEN: build, test:replay (32 of 32 killed), typecheck, typecheck:test, lint,
    test:release, debug:typecheck, test (12553 passed / 30 skipped), test-storybook:ci (1215 passed). SKIPPED: test:debug,
    test:plugin (owner rule).
- Live real-model gate: not run (no lane, GPU or owner ST while the owner plays); owed with the campaign map: a turn that moves the
  party to a mapped place switches the background, a swipe of it restores the earlier one.

## Thinking budget patch prototype (2026-11-29, decided by Claude)
Why: the reply-effort overlay sends `TEXTGEN_BUDGET_KEYS` on llama.cpp Text Completion requests, but on b11888 + so-cache the
budget did nothing. Cause (source read, `server-schema.cpp`, `common/sampling.cpp`): `/completion` has no `generation_prompt`
field; only the chat template sets it, so the reasoning budget sampler never got the prompt's opened `<|channel>thought\n` as
prefill, stayed idle, and never counted or forced.
Patch: `scripts/local/llama-patches/so-reasoning-budget-b11888.patch`, one commit on top of `so-cache-b11888.patch`, one file,
+6 lines: a `generation_prompt` string field that sets `params.sampling.generation_prompt`. Everything else is b11888's existing
machinery (prefill accepted by the budget sampler, `reasoning_budget_forced` = message + first end tag). README section added.
Test (Vast box, GPU 1 only, ComfyUI stopped and restarted after; GPU 0 / owner's controller untouched): built from a worktree of
the box's 10-commit so6 source in `/root/so-llama-gp` (`nice -n 15`, `-j 8`), llama-server on 127.0.0.1:18895 with the box
profile's flags (Artemis 31B v1.1 Q4_K_M + MTP drafter `draft-mtp` n-max 2, ctx 32768, q8_0 KV, flash attention, 1 slot).
Control = unpatched `b11888-so6` binary, same flags. Raw `/completion`, Gemma 4 prompt built like ST's (`<|turn>system\n<|think|>\n…`,
3 history turns, ending `<|turn>model\n<|channel>thought\n`), n_predict 1200, temperature 0.8, top_p 0.95, min_p 0.05, seeds
11/22/33, the product's key values (message `\nTime to write the reply.\n`, empty at budget 1). Thought tokens = generated
tokens before `<channel|>` (message included). Probe script not committed (scratch).
Results (thought tokens per seed 11/22/33; every row ended `eos` with a reply after `<channel|>`):
- control, no budget: 477 / 798 / 585 (a first prompt without `<|think|>` gave 0 thought: the model closes the channel at once).
- control, budget 1, 128, 400: 613 / 798 / 585 each, identical to no budget: ignored.
- patched, no budget: 613 / 798 / 585 (same as control).
- patched, budget 1: 0 / 0 / 0, channel closed at token 0, replies 788-1074 chars.
- patched, budget 128: 135 / 135 / 135 (127 thought + 8 forced message tokens), message present, replies 831-1103 chars.
- patched, budget 400: 407 / 407 / 407, message present, replies 977-1112 chars.
- patched, `/v1/chat/completions` with `thinking_budget_tokens` 64: reasoning cut, reply followed (chat path unchanged).
- Wall time (MTP on, accept ~0.45): budget 128 7.0-8.8 s, 400 13.9-14.9 s, none 17-25 s.
Notes:
- The `\n` after `thought` in `generation_prompt` is counted as one budget token, so the model writes budget-1 thought tokens,
  then the message; the cut lands mid-thought (no sentence boundary). Reply quality after a cut is not rated.
- MTP drafting works with the forced tokens (no stalls, draft acceptance in line with uncut runs).
- PC rebuild risk: low in code (one schema field, no change when the key is absent), but it means a full rebuild of the
  controller binary with the CUDA 12.8 conda env and a swap of `llama-b11888-so6-cu128` while nobody plays. Not adopted: the
  owner decides whether to rebuild (feature freeze, plan 70 D2), and a rating row should check reply quality at 128/400.

## Thinking budget patch adopted (2026-11-29, owner: "compilá el parche en el box, y si va bien en mi pc tambien")

- Box (Vast 62882574): controller restarted 11:13Z on `/root/so-llama/build/b11888-so6gp/bin/llama-server` (so6 + `so-reasoning-budget-b11888.patch`). Live playtest turns on the owner ST through the tunnel: the narrator reply at budget 400 ended its thought with the forced "Time to write the reply." at ~1,586 chars; replies coherent over 8 turns (C30 also verified live after the install).
- PC: source `C:/dev/tools/src/llama.cpp-b11888-so6` branch `so-r7` (so6 + the patch), incremental build into `C:/dev/tools/build/b11888-so6` (log `b11888-so7.log`, EXIT 0), binary dir `C:/dev/tools/llama-b11888-so7-cu128` (CUDA DLLs hardlinked from so6). Controller `binary` moved from so3 to so7 (backup `config.before-so7-2026-11-29.json`). Not loaded yet on the PC: commit memory still refuses a local load until the pagefile change (registry, 30-38 GB) applies at the next reboot. so3 -> so7 also brings the so4-so6 changes (all off by default: light sleep, spill, timing switches). First local load = the live check; roll back by restoring the config backup.

## Campaign combat branch merged, pin bumped (2026-11-29, Claude)

- Campaign `pt-combat-checks` (C13 departure leaf on the three edges into the road, C25 public checks on Act I's first two fights and
  yielding scene-break lines) merged to campaign master `883898e` with one gate fix (`scripts/gate/run.py` runs esbuild through `env`
  off Windows). C27/C36 not addressed by it.
- `check_all.sh --no-cache` ALL GREEN on the Vast box (Python 3.12 venv, llama-tokenize built from the box llama tree, Artemis GGUF),
  against plugin `ece0b332d`; not run on the PC. Box copy in `/root/campcheck` (0700).
- Pin `scripts/debug/adolion-fresh.pin.json`, `test/sessions/charters.json`, `14-cards.md` moved 150c15d -> 883898e; story index rebuilt.
- The running playtest chat keeps its pinned copy; the owner library and groups take the new stories at reinstall.

## C6 said lines (branch `v3.0-pt-said`, Claude 2026-11-29; owner: "seguí con todo lo abierto del playtest")

- Finding: after the header cut (C6/C20), the narrator still wrote companions' spoken lines in prose (playtest #117: a quoted
  line plus "<member>'s voice calls from the rooftop"); the member then spoke the same beat on its own turn.
- Change: `talk/crossVoice.ts` `trimSaidLines` drops each paragraph where a quote sits with an attribution to another party
  (`"...," Name said`, `Name says, "..."`, `Name's voice ...`; speech verbs widened: reported, barked, roared, bellowed, yelled,
  cried, hissed, rasped, warned, ordered). `runtime/crossVoicePass.ts` runs it after the header cut, only for roster members
  enabled in the group (`selfVoiced` = `enabledCharacterIds`, wired in `crossVoiceLive.ts`); the player's echoed words and muted
  members are kept; a reply left under 40 visible characters is kept whole. One write, a journal row per cut
  (`CROSS_VOICE_SAID_TRIMMED`). Same switch `talk.crossVoiceTrim`; copy and settings reference updated.
- Tests (synthetic names): `talk/crossVoice.test.ts` said-line trim, `runtime/crossVoicePass.test.ts` C6 block.
- Gates: Vast run 20261129T144005-wtycuk (`node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree
  C:/dev/so-pt-said --remote-only -- --skip=test:debug,test:plugin`), all green 317 s; test:debug, test:plugin skipped (owner
  rule, no gates on the PC; no plugin or debug file touched). Live check: next playtest turns on the owner ST after install.

## C36 wall breach pacing (campaign `pt-c36-wall` 8d808fe, merged as campaign master dcaddb4, Claude 2026-11-29)

- Cause (journal, counts only): a cadence read latched the assault flag on evidence that never reached the wall; the breach
  edge needed only the seeded roll plus that flag and was urgent, so the checkpoint's min_turns did not hold it; breach fired
  two messages later with no fight played. The C25 check on the wall rolls on the same boundary and the breach gate does not
  read it, so C25 alone did not prevent it.
- Campaign change: breach also needs a new latching world read that the fight on the wall was played; edge no longer urgent
  (min_turns 3 applies); the assault rubric needs the attackers at the wall; trigger cases and route walks updated (lull:
  0 of 300 chats breach). Engine unchanged.
- `check_all.sh --no-cache` ALL GREEN, harness 94/94, on the Vast box (`/root/campcheck`), not on the PC.
- Pin 883898e -> dcaddb4; adventurer and Saga re-imported in their groups; the playtest chat took the update (compatible, nothing dropped).
- C27 (scripted scene-break line mid-fight) is covered by the C25 follow-up in 883898e (scene-break lines are Narrator lines
  that yield to a fight under way).
## C35 ComfyUI start/stop loop (branch `v3.0-pt-c35`, Claude 2026-11-29)
- Finding (owner PC `controller.log`, 274 stops today, one every ~80 s): with the PC's text unloaded (commit short, play on Vast),
  `keepResident` retried the text load at most every 60 s; each try ran the commit fit, which first asked the idle owned ComfyUI to
  free its models and then stopped it, though text stayed ~10 GB short of commit either way; the next image or warm-cache start
  brought ComfyUI back. Pictures timed out or found no server (C35, "image server is not running").
- Change: `broker/backend.mjs` `fitCommit` does not stop ComfyUI once its models were freed and the shortfall still exceeds
  `reclaimStopMaxMiB` (4096); `broker/scheduler.mjs` `keepResident` backs off `textCommitRetryMs` (600000) after a commit refusal.
- Tests: `commitGuard.test.mjs` (no stop for a shortfall stopping cannot cover), `scheduler.test.mjs` (commit backoff);
  both files run locally with `node --test` (82/82; the owner allows this light check, full test:plugin not run on the PC).
- Gates: Vast run 20261129T144336-1ke81u, all green 375 s; test:debug and test:plugin skipped on the box per owner rule.
- Operational: local text held unloaded (`cli.mjs unload`, manual hold) while play runs on Vast; ComfyUI started. Tray
  "Automatic" undoes it when playing locally again.
## Talk-decision retry stall, C34 same member twice in a row (branch `v3.0-pt-talk`, Claude 2026-11-29)
### Finding 1: the narrator was chosen, every other draft vetoed, and the narrator never started
- Evidence (private, counts only): journal `talk` rows, `payloads.jsonl`, the chat's `extras.chainEnds`. Player line #65 at
  08:30Z: decision narrator (judge); its reply died with the text server (C32); chain end `refused`, 1 voice. 11:13-11:17Z,
  after the controller fix, 4 empty-input sends on the same line: each drafted 2-4 members, all vetoed (chain ends `player`,
  0 voices, x4), no reply. 11:18Z a manual `/trigger` of the narrator (forced, bypasses talk control) posted #66.
- Cause (`runtime/talkControl.ts`): the decision is cached by `chat:checkpoint:lastMessageId:revision`, and the once-per-decision
  reconcile guard `reconciled = {key, run}` held while the run owned its world. A retry on the same player line has the same key
  and an unchanged world, so the cached pick vetoed every draft and `finishWrapper` skipped the reconcile ("already started").
  The first start had failed, so nothing ever started the chosen member. Nothing else re-arms the guard: no new message lands.
- Not the cause: `voiceStart` busy refusal (the retries reconciled nothing at all), a decision reused across drafts of one round
  (pinned per pass by design, `passKey`).
### Finding 2 (C34): one member answered its own reply (#71, #72)
- Chain on #70 recorded `cap`, 3 voices: member A (#71), member A again (#72, judge pick at #71), narrator (#73). The checkpoint
  authors `talk_control.no_repeat: false`, so `decideChainSpeaker` offered the voice that had just spoken back to the judge, and
  the judge picked it. Not ST's draft and a chained voice both starting one member: #72's draft was our own chain trigger.
### Fix (Claude 2026-11-29)
- Retry: a refused or failed reconcile start clears the guard it set (`trigger(name, chain, mark)`), and a player's own new loud
  round (non-forced `normal` GENERATION_STARTED outside a wrapper, the same signal that ends the old chain as `player`) clears it
  too. A wrapper nobody asked for (ST auto mode) still reconciles once per decision.
- C34: an unscripted chain never offers or accepts the member that just spoke (`fresh` in `decideChainSpeaker`, plus a guard on
  the pick in `advanceChain` for the reaction path). `no_repeat: false` still allows A, B, A; a scripted `sequence` keeps its
  authored order. Guide (`story-guide.md` talk-control "Chain repeats", `guideTopicsTalk.ts`) says so; `npm run docs:guide` run.
- Tests (synthetic names, `runtime/talkControl.test.ts`): "playtest 2026-11-29: a refused trigger leaves the decision open ...",
  "playtest 2026-11-29: the player's own retry on the same line starts the chosen member again ...", "playtest C34: with
  no_repeat off a member may speak again later in the chain, never twice in a row". "stops at max ..." no longer relied on a
  back-to-back repeat (its judge now names the last offered candidate). "reconciles at most once per decision" unchanged.
### Gate record
- Local (owner rule, no jest/gates on the PC): `npx tsc --noEmit -p tsconfig.json` 0, `npx tsc -p tsconfig.test.json --noEmit` 0,
  `npx eslint src/runtime/talkControl.ts` 0.
- Vast `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-pt-talk --remote-only --
  --skip=test:debug,test:plugin`: run `20261129T144334-tagsr4` on `ad104f1e1` RED at `test`: `codeHealth.guard` S4 branches,
  `TalkController.advanceChain` +1 (the repeat check). Moved to `TalkController.repeats` (`742698ac4`), no baseline raised.
- Same command, run `20261129T145207-v57o59` on `742698ac4` (no `--resume`): all green in 317.1 s (build, test:replay,
  typecheck, typecheck:test, lint, test:release, debug:typecheck, test 12542 passed / 30 skipped, test-storybook:ci 1215
  passed). Skipped: test:debug, test:plugin (box rule, not run locally either: owner rule).
- Live real-model gate: not run (owner's ST and GPU in use, no lanes). Owed: a retried send on a line whose chosen voice failed
  to start gets that voice; a `no_repeat: false` checkpoint never drafts the same member twice in a row.

## C37 player action left without the lead (branch `v3.0-pt-lead`, Claude 2026-11-29)

- Finding (playtest #135-#137, journal `talk` rows): the player acted on the world while naming a companion; the companion
  answered (addressee first), then the judge chose silence (`silence speaks (judge)`), so the narrator never resolved the action;
  an empty send drafted the same companion again.
- Change: `TalkPacing.leadOwed` (profiled talk only): when the latest player line acts (`playerActs`) and the lead has not spoken
  since it, a chain step with no addressee pending gives the lead the voice (source `rules`) before the judge can end the chain;
  `spotlight` no longer replaces a lead the rules owed a voice. `talkPacingIdle` stub gains `leadOwed`.
- Tests: `talkPacingRound3.review.test.ts` C37 block (lead after the addressee; control: a question with no action leaves the end
  to the judge).
- Gates: Vast 20261129T151631-kjeh18 RED (new test: spotlight swapped the owed lead for a quieter member; fixed), then
  20261129T152245-jv27cy all green 277 s; test:debug, test:plugin skipped (owner rule). Live check owed.

## Integration and C23 campaign map (2026-11-29, Claude)

- Integrated master 5b897dc6c (C6, talk retry + C34, C35, C23, C37): Vast run 20261129T152810-b5tr5f all green 259 s (test:debug, test:plugin skipped,
  owner rule). Built, staged and installed in the owner ST.
- Campaign `pt-place-bg` merged as campaign master 47575f0: `place_backgrounds` on all 9 stories (111 rows: a place with one rendered
  view, or stock files the review kept; places with several views or no fitting file stay unmapped); `check_backgrounds.py`
  validates keys, files and generator agreement. `check_all --no-cache` ALL GREEN on the Vast box against plugin 26c2bdb79.
- Pin bumped; all 9 stories re-imported in their groups; the playtest chat took the Saga update (compatible, nothing dropped).
## Live real-model checks (GPU 1 lane, Claude 2026-11-29)
### Setup
- Lane 72 on the PC (ST :8172, CDP 9372), seeded fresh, pointed at pod k=7: tunnel 127.0.0.1:18087 -> Vast box 62882574 GPU 1,
  llama-server :18086 serving `Artemis-31B-v1m-Q4_K_M.gguf`, 2 slots, n_ctx 32768. Owner ST, lane 0 and GPU 0 untouched.
- Fixed build: worktree `C:/dev/so-71-live` at master 5b897dc6c, bundle 252510a3 (frozen on the lane). Pre-fix control: detached
  worktree `C:/dev/so-71-prefix` at ce6929d29 (before the talk fix), bundle 5f4d0640.
- Scenarios (no mocks, real replies, TypeSafe judge): `test/scenarios/v30-71-c34-no-repeat.json`, `v30-71-talk-retry.json`,
  `v30-71-c37-lead-owed.json`, `v30-71-c6-said.json`. Each run `st-lanes.mts batch --lanes 72 --repeat 2 <scenario>`; rows under
  `C:/dev/so-lanes/72/debug/batch/<id>/`, archived to so-sessions (label `v30-71-live`).
- From 16:39Z lanes 45 and 78 (another agent) also used pod 7; the later batches ran with `--allow-load` (slower, not redder).
### C34 same member twice in a row
- Fixed build: GREEN x2, batch 2026-11-29T15-40-41-425Z (no adjacent repeat over 3 player lines, chains of 2+ voices).
  An earlier attempt (15-37-23-161Z) was vacuous (every chain one voice); the scenario was strengthened before the counted run.
- Pre-fix control: RED x2, batch 2026-11-29T16-19-24-245Z: one member spoke 4 times in a row (chain `cap`, 4 voices). The check
  separates fixed from unfixed.
### Talk retry stall
- First scenario versions passed on both builds (fixed 15-40-41-425Z, 16-09-44-636Z; pre-fix 16-19-24-245Z, 16-30-26-112Z): ST
  drafted the chosen member on the failed line, so no reconcile ran and the guard was never armed; the retry could not stall.
- Final scenario: on the failed line the group's activation strategy is Manual in memory (ST drafts nobody, the reconcile starts
  the chosen member, which dies at the blocked route: the playtest shape); on the empty-send retry the chosen card's
  talkativeness is 0 and the others 1 (the others are drafted and vetoed). Setup errors if either pass drafts the wrong set.
- Pre-fix control: RED x2, batch 2026-11-29T16-39-28-637Z: "the retry produced no reply (the stall)"; retry pass drafted the
  three other members, all vetoed, nothing posted.
- Fixed build: GREEN x2, batch 2026-11-29T16-46-03-271Z: the retry pass drafted the three others, then the chosen member
  replied first. Live-verified.
### C37 lead owed after a player action
- Fixed build: GREEN 3 of 4 (15-40-41-425Z run 2; 16-09-44-636Z runs 1-2). Run 1 of 15-40-41-425Z RED: the addressee answered,
  then the chain ended `yield` (step 1, rules, nobody chosen) before the lead spoke. In `advanceChain` the yield
  check (end-after, pacing yield, or the voice asking the player a question) runs before `decideChainSpeaker` consults
  `leadOwed`, so a yield still beats an owed lead (which of the three fired is not recorded). Pre-fix control not run.
- Open question for the owner: should an owed lead voice outrank a yield (e.g. the addressee asks the player something while
  the action is still unresolved), or is yielding right?
### C6 said lines
- Fixed build: scenario GREEN x2 (15-40-41-425Z), but a manual read of the replies shows the trim is narrow: companions were
  still voiced in prose in 10 of 10 narrator replies; a cut can leave dangling context around the removed paragraph;
  kept paragraphs are rejoined with single newlines; the journal row names the
  wrong messageId. Not a pass for the owner's complaint. C6 v2 is in build by another agent; this branch changes no C6 code.

## C6 v2 narrator voicing (measured) (branch `v3.0-71-c6b`, Claude 2026-11-29)

Asked by: owner (via Claude lead): make the narrator stop voicing self-voiced companions, measured on a real model. Built by: Claude.
Constraints kept: thinking and inner voice on, no feature switched off.

### Metric
- Per narrator reply: does it put quoted words (quote) or an action (act) in the mouth of a self-voiced, group-enabled member?
  Scored on what the model wrote (streamed text, thinking cut at the last `<channel|>`), before the reply repairs.
- Detector `talk/crossVoice.ts` `replyVoicing` (pure, line based): header line, quote with name attribution (`named`), quote on a
  line led by the member's name (`led`), quote with a pronoun after a line about the member (`pronoun`), bare quote line right
  after the member's line (`carried`), member-led or pronoun-led line with no quote (`action`). The member subject carries through
  pronoun and quote-first lines and resets on a line led by anything else or on a quote attributed to someone else
  (`"...," the woman says`, `you say`). The speaker's own header and own attributed quotes never count.
- Scorer `scripts/debug/so-voicing-score.mts <result.json...> [--show]`; `rate` = Sol blind pairwise (below).
- Hand check (Claude, line by line): 58 flagged quote lines over 20 replies (the two lane 72 runs from earlier today plus the
  baseline here): 58 of 58 are a companion's words; 2 of 58 name the wrong companion (a story continued across another member's
  action line), reply verdict unaffected. One false positive found and fixed before scoring (`"...," the woman says, her voice ...`
  after a member's line read as that member: an NPC attribution now resets the subject). No missed companion quote in the sample.
  Actions: 63 flagged lines, all real member actions (narrated presence counts too, so `act` is the lower-precision secondary number).

- Scenario `test/scenarios/v30-71-c6b-narrator-voicing.json`: story with `DM Narrator` `view: omniscient` as lead (the playtest
  narrator is omniscient; the earlier lane 72 check had no `view`, so its narrator never received `NARRATOR_SELF_VOICED`), Arin,
  Luke, Ponticius enabled; ten player lines that invite the companions to talk or act, each answered by a forced `/trigger` of the
  narrator; records where the narrator's direction sits in each prompt (characters from the end).
- Lane 74 (adolion-fresh seed, images off), profiles at 127.0.0.1:18890 (pod 7 already had 2 model lanes up), Artemis, thinking on.
  Each arm on its own frozen bundle (`st-lanes bundle 74 freeze`, page reloaded). The toy group was repaired on the lane copy: the
  seed's strip had removed Arin and DM Narrator from it; their cards were copied in from the owner's install (read only).

### Results (10 narrator replies per run, counts)
- Baseline, master (bundle 0563647d; directive at depth 4 inside the narrator block, 1.8k-3.9k chars from the prompt end):
  quote 8/10 replies (27 quote lines), any 9/10. The cross-voice pass trimmed 1.
- Arm A (bundle 42e18fa6): the self-voiced directive moved out of the depth-4 narrator block into its own depth-0 injection
  `story_orchestrator_narrator_voices` (last system line, 374 chars from the prompt end), set only while an omniscient member is
  drafted, cleared at rest, withheld for quiet/impersonate; positive phrasing: "<Narrator>, write the world: the place, the people
  nobody else plays, and what happens because of the player's action. <A, B and C> are played separately and answer on their own
  turns right after you, so leave their words, gestures and decisions to them; at most say where they are." + the named-first
  line + "End your reply once the world has answered." Quote 1/10 (3 lines), any 5/10 (actions mostly presence).
- Arm B (stop strings / logit bias on companion headers): not run. Header shapes were 3 of 27 voiced quote lines in the baseline
  and sat at the reply's start (a `\nName:` stop string cannot match offset 0); 24 of 27 were prose shapes no stop string matches.
  A logit bias on member names would also stop the narrator naming them. The preset keeps `names_as_stop_strings: false` (owner's).
- Arm C (bundle 5c65c4a9): narrator-only scope in the lead length line ("near 150 words ... Resolve what the world and the people
  nobody else plays do in answer, then stop: the other members of the group answer on their own turns after you"), depth 4 in the
  guidance block, no layout move. Quote 8/10 (21 lines), any 9/10: no effect on voicing; replies shorter.
- Arm A+C (bundle 7b592c99): quote 0/10, any 5/10.
- Final branch build (A + trim changes, bundle 7e2b5d2c): quote 0/10, any 5/10. Arm A over both runs: quote 1/20.
- Sol blind rating (`so-voicing-score.mts rate`, opencode `openai/gpt-6.2-sol`, pairs by player line, sides shuffled by seed,
  prompt says no sub-agents; preference for the better narrator turn in a group where companions speak for themselves, plus a
  1-5 writing score ignoring who speaks): A vs baseline 9-1-0 (arm, base, tie), writing 3.3 vs 3.9; A+C vs baseline 10-0-0,
  writing 3.2 vs 3.9; final vs baseline 10-0-0, writing 3.4 vs 3.9. Read: the arm's reply is the better narrator turn, but as
  standalone prose it scores ~0.5 lower: with the companions' lines gone and every line addressed to the companions, the forced
  narrator turn is mostly atmosphere. In play talk control drafts the addressed companions; this fixture forces the narrator.

### Decision (Claude 2026-11-29)
- Ship arm A (the moved, positively phrased directive). Drop C: no voicing effect alone, A+C equals A within noise, one change fewer.
- The block move is a prompt layout change (architecture: prompt layout is quality-rated). The depth-0 line is static per narrator
  draft and depth 0 already holds per-turn blocks, so the cacheable prefix does not move. Rated above: arm preferred in 29 of 30
  pairs, writing score ~0.5 lower. Owner's call whether the lower standalone writing score needs a follow-up.

### Backstop trim (same switch `talk.crossVoiceTrim`)
- `trimSaidLines` now runs on the detector: in an omniscient member's reply it drops every quote shape (named, led, pronoun,
  carried) of a self-voiced, group-enabled member, plus that member's adjacent action lines (the lead-in "Luke clears his throat."
  and the follow-up "*He sheathes his blade.*"), so no dangling lead-in or orphan pronoun line is left. Other speakers keep the
  named-only shape (their own pronoun speech would read as the member's). Whole lines only, never part of one; blank lines between
  paragraphs kept; a reply left under 40 visible characters is kept whole, as before.
- Offline on the baseline and arm C raw replies: 8 of 20 trimmed, all coherent on reading; 10 kept whole because removing the
  companions would empty them (replies made only of companion beats; arm A is what fixes those). Arm C's build (before the beat
  rule) left one reply as two orphan "He ..." lines; the beat rule now keeps that reply whole instead.
- "Single newlines after the trim" (earlier finding): ST's own `collapse_newlines: true` in the owner's settings collapses every
  reply's blank lines (untrimmed replies too: 0 blank lines in every final of the lane 72 runs); not the trim.
- Journal rows of the cross-voice and own-name passes now carry the reply's own message id (`noteRecap(..., messageId)`). Live,
  arm C run: journal `messageId` 2, 10, 12, 16, 20 for trims of messages 2, 10, 12, 16, 20 (was the engine's last boundary message).

### Code
- `memory/innerRender.ts` `narratorVoicesLine`, `NARRATOR_WRITES`/`NARRATOR_LEAVES`/`NARRATOR_YIELDS`; `NARRATOR_SELF_VOICED`
  removed from the narrator block. `runtime/memoryInjector.ts` sets and clears the line with the epistemic block's lifecycle.
  `constants/injectionRegistry.ts` `narratorVoices` (depth 0, withheld for quiet/impersonate, in the depth-0 collision set).
- `talk/crossVoice.ts` `replyVoicing`, `QUOTE_SHAPES`/`NAMED_SHAPES`, `trimSaidLines(text, self, others, shapes)`;
  `runtime/crossVoicePass.ts` `voiceParties(...).narrates`; message ids in `crossVoicePass`, `ownNamePass`, `crossVoiceLive`,
  `runtimeManager.noteRecap`.
- Copy: `settingsCopy.ts`, `mechanicsFeatures.ts`; `npm run docs:settings`. Golden `test/goldens/v2.7-03-group-payload.json`
  edited by hand for the moved line (no jest on the PC). `so-context-savings.mts` fixed sentences follow the new text.
- Tests (synthetic names): `talk/crossVoice.test.ts` (detector shapes, stranger reset, measured trim shapes, member beat, own
  quote), `runtime/crossVoicePass.test.ts` (narrator shapes, journal id, a member's reply keeps pronoun shapes),
  `runtime/coordinators/innerVoiceInjection.review.test.ts` T1-2 (line set on the narrator draft, cleared at rest and on withhold).

### Evidence
- Lane 74 debug dir: `2026-11-29T16-57-35-665Z` (baseline), `T17-05-42-306Z` (A), `T17-13-57-010Z` (C), `T17-23-26-923Z` (A+C),
  `T17-40-06-241Z` (final) `_so-scenario-result.json`; Sol labels `runs/c6b-rating-{A,AC,final}/`. Archived with `so-evidence.mts archive --label c6b --lanes 74`
  into the private work tree `test/sessions/evidence/phase-c/c6b/` (127 files); `npm run sessions:archive` not run yet.

### Gate record
- Local (owner rule, no jest/gates on the PC): `npx tsc --noEmit -p tsconfig.json`, `npx tsc --noEmit -p tsconfig.test.json`,
  `npx tsc -p scripts/debug/tsconfig.json` clean; eslint on the changed src files clean.
- Vast `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-71-c6b --remote-only --
  --skip=test:debug,test:plugin`:
  - run 20261129T174208-84clj0 RED at `test`: `injectionRegistry.test` withheld list lacked `narratorVoices`;
    `arrivalEquivalence.test` golden lacked the new scenario (`[]` findings). Both fixed.
  - run 20261129T174827-vuy91v RED at `test-storybook:ci` only: `Studio/StudioModal › GuideOpensAboveTheStudioFromEveryTab`
    (guide dialog not found, 28.6 s on the loaded box; the previous run passed all 1217 stories on the same Storybook inputs). Flake.
  - run 20261129T175510-db6hyg (no `--resume`) ALL GREEN: build, test:replay, typecheck, typecheck:test, lint, test:release,
    debug:typecheck, test (12602 passed, 30 skipped), test-storybook:ci (1217 passed). Skipped: test:debug, test:plugin (owner rule).
    The plan doc's gate record was added after this run (docs only).
- Live real-model gate: the final branch build on lane 74 (bundle 7e2b5d2c, scenario above): 10/10 narrator replies with the
  depth-0 line 374 chars from the prompt end, 0/10 quote-voicing, no reply left under 40 characters. Trim journal ids checked live on
  the arm C build. Not merged, not staged into the owner's ST.

### Unresolved questions
- Standalone writing score of the narrator's forced turns drops ~0.5 (Sol); accept, or follow up with a no-filler narrator line?
- Re-check on the owner's next playtest (talk control drafting, not forced turns) whether the narrator still pads when companions
  are addressed.
- `npm run sessions:archive` for the private evidence copy (not run).

## C6 v2 decision (owner 2026-11-29)
- Owner: "dejalo así": keep arm A as merged (depth-0 narrator directive), no extra "less atmosphere" line, despite Sol's lower
  standalone writing score (3.4 vs 3.9) with the pairwise preference 10/0. Live in the playtest after install (#158-#161):
  companions spoke on their own turns, the narrator wrote only the world.

## C38 chain after empty-reply recovery, C39 automatic swipes in feedback (branch `v3.0-pt-c38`, Claude 2026-11-29)

Owner playtest chat 2026-11-29 (private evidence; counts and message numbers only).

### C38 cause
- Player line #176 addressed two members with an action. The judge picked the first; its reply came back thought-only.
- `TalkController.advanceChain` saw `replyEmpty` and ended the chain `empty` at once (chain end row on #177, revision = FNV of
  the empty string, voices 1). That end was plan 19 C2's way of letting the empty-reply recovery swipe the last message.
- The recovery swiped once and got a 513-character reply (#177 swipe 2), but the chain was already gone: the second addressee
  and the owed lead (C37) never spoke.

### C38 fix
- A thought-only chain voice now parks the chain (`ChainState.recovering = {messageId, lastSpeaker}`) instead of ending it,
  when the recovery is retrying that message (`EmptyReplyRecovery.retrying`, host `retriesEmpty`). The voice is counted once
  at that point (spoke count, speakers), exactly as before.
- The parked chain keeps through the recovery's own swipe wrapper (a `swipe` wrapper while parked does not end it); when that
  wrapper finishes (`finishWrapper` -> `resume`) the chain continues from the recovered reply with the same pending addressees,
  owed lead and caps (`advanceChain(control, parked)` skips the counting). The swipe is never counted as a voice.
- The recovery hands every outcome to the chain (`EmptyReplyDeps.outcome` -> `TalkController.onEmptyReplyOutcome`):
  `left`, `not-asked`, `could-not`, `lapsed` end the chain `empty`; `asked-again` resumes it if the wrapper did not;
  `promoted` resumes at the wrapper end. A second empty at resume ends `empty` (no second park).
- Unchanged: a thought-only reply is not a turn (TurnBridge commits no boundary for it), the recovery's `RunGuard`, a player
  message / STOP / any other quiet wrapper ends a parked chain, chat change at resume ends it `interrupted`, the new launch
  still mints its run. Without a retry (no recovery, or it is not retrying) the old `empty` end stands.
- Code health: chain state types moved to `runtime/talkChainState.ts` (talkControl back under the 600-line file budget);
  `EmptyReplyRecovery.observe` body moved to `outcomeOf` (ownership census row renamed).

### C39 cause and fix
- The W-E ledger recorded the recovery's swipe as a player `swipe` row ("swiped for a new reply"), inflating the player swipe rate.
- `FeedbackPort.expectAutomatic(kind, messageId)` marks a mutation our own repair is about to make (10 s window, taken once):
  the empty-reply recovery before its swipe, the failed-reply recovery before it removes the blank reply. The matching row
  gets `by: "auto"` (`FeedbackBy` = player | author | auto) and reads "an empty reply was asked for again automatically".
- `so-kpi` (`scripts/debug/lib/feedbackKpi.mts`): `by: "auto"` rows are out of every player rate and counted as
  `recoveries` per scope; the report line says "automatic recoveries N (not in the rates)".

### Tests (synthetic names)
- `src/runtime/talkEmptyRecovery.review.test.ts`: the chain waits for the swipe, then the second addressee speaks; the
  recovered voice counts once (voices 2 at the next end); a second empty kept for the player ends `empty` once; a recovery
  that will not ask again ends `empty`; a quiet wrapper or the player writing still ends a waiting chain.
- `src/runtime/feedbackPort.test.ts` C39: automatic swipe/delete tagged once, a later player swipe untagged, expired mark untagged.
- `scripts/debug/lib/feedbackKpi.test.mts` C39: automatic rows out of the rates, counted as recoveries.
- Existing `talkVoiceSettle.review.test.ts` C2 rows (hosts without `retriesEmpty`) keep the old `empty` end.

### Gate record
- Local (PC, no jest per owner rule): `npx tsc --noEmit` 0, `npx tsc -p tsconfig.test.json` 0, `npx tsc -p scripts/debug/tsconfig.json` 0,
  eslint on changed src files clean, `node --test scripts/debug/lib/feedbackKpi.test.mts` 3/3; ownership census and code-health
  S2-S5 measured locally with no unexpected or stale rows.
- Full gates on Vast (`vast-gates.mjs --remote-only -- --skip=test:debug,test:plugin`, no `--resume`): run 20261129T192407-ngz41s all green (build, test:replay, typecheck, typecheck:test, debug:typecheck, test:release, lint, test, test-storybook:ci); test:debug and test:plugin skipped (owner rule: no gates on the PC; the touched script test ran locally with node --test). First run 20261129T191759-lhsxcp RED at `test`: two new C38 rows read the parked chain after the recovery had already finished in microtasks (test timing, product behaviour as designed); fixed by holding the recovery's idle wait until the read (c1ad12693).
- Live real-model check owed (a chain voice coming back thought-only is not reproducible on demand).
## C41 narrator trim cut a stranger's words (playtest #193, Claude 2026-11-29)
- Seen: a narrator reply lost 158 characters (journal "A reply wrote lines for a character who speaks on their own turn"); the visible reply kept "She speaks in a voice like dry parchment…" with the stranger's line gone.
- Cause: C6 v2's narrator trim uses `QUOTE_SHAPES`, which include `pronoun`. `replyVoicing` gave a pronoun-led quote ("she speaks … \"…\"") to the last party named anywhere earlier on the line; a companion was named three sentences before, in unrelated narration ("the crack of X's arrows"), so the stranger's line was attributed to the companion and cut.
- Fix (`src/talk/crossVoice.ts`): a pronoun-led quote goes to a party named in the quote's sentence or the one before it (`nearFrom`, sentence ends before the quote); a mention further back, or a carried subject past two sentences, gives no speaker. Line-led, named, carried and action shapes unchanged.
- Test: `crossVoice.test.ts` "does not give a pronoun-led quote to a member named more than a sentence before it" (fails on master, synthetic names), plus a positive control in the same test.
## C40 short-term memory keeps a deleted reply (branch `v3.0-pt-c40`, Claude 2026-11-29)
- Report: W-F needles run (lane 78, `so-needles`, no-model, `--answers stub`): after each probe pair was removed with `/del 2`,
  23 of 24 later generations carried a short-term block equal, word for word, to the deleted stub answer.
- Root cause: harness, not rollback. The evidence (payload ring, `C:/dev/so-73-f/test/sessions/evidence/needles/nomodel-1`)
  holds exactly one short-term compaction request, sent during the first probe turn (boundary 61). Its NEW MESSAGES end at the
  canned reply of replay turn 59 (message 118); the probe line (121) and its answer (122) are not in it. `so-needles` installs a
  page `fetch` stub that answers EVERY `/api/backends/*/generate` request while a probe is armed, so the memory model's
  compaction call got the stub text "I do not recall." back and stored it as the summary of messages 1-118. The derived
  record is `short_term`, range to 118, messageId 118: `/del` of 121-122 rolls back from 121 and correctly keeps it (it read
  nothing deleted; replay without the probe gives the same window). No later compaction ran (no model on the lane), so the
  block stayed for every later probe. Probe N01 had no block because it ran before that compaction.
- Product: no change. Rollback quarantine calls `memory.rollbackFromMessage` on every path, `rollbackDerived` drops a
  short-term record whose messageId or span start reaches the cut and rewinds the watermark, and the injection is refreshed
  after. Regression test pinning both halves with the run's numbers: `src/memory/derived.test.ts` "keeps a short-term entry
  whose span ends before a deleted trailing pair, so rollback matches replay" (passes before and after: not failing-first,
  because the product was right).
- Harness fix owed on `v3.0-73-f` (not on master, so not in this branch): the stub must answer only the probe's own main
  generation, e.g. capture the prompt at the non-dry `GENERATE_AFTER_DATA` and answer only the one request whose body
  `prompt` equals it (one-shot); side passes then fail like they do during replay on a no-model lane. Until then a
  `--answers stub` run's short-term (and any other side-pass) block can hold the stub text, and W-F's "deleted reply kept"
  reading of it is void.
- Side note, not built: `shortTermVerdict` accepted a 4-word non-summary ("I do not recall.") as a rolling 3-5 sentence
  summary; a real model answering like that would overwrite the live summary the same way.
- 2026-11-29 Claude: `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-pt-c40 --remote-only -- --skip=test:debug,test:plugin`
  - run 20261129T192315-740fmb on 82d1b6ebe: RED at typecheck:test (new test cast to `DerivedInput` without `inputs`); fixed a3662ed55.
  - run 20261129T193022-x6d1fc on a3662ed55: all green in 352.7 s (build, typecheck, typecheck:test, lint, test, test:replay,
    test:release, debug:typecheck, test-storybook:ci). test:debug and test:plugin skipped (owner rule: no gates on the PC).
  - Live check: none (no product change; the evidence run already shows the compaction window ends at message 118).

### C38/C39 live check (owner playtest, build 53a12ea4a193 + 505b40ad3, Claude 2026-11-29 19:58Z)
- A chain voice came back thought-only (message 204, 1359 thought chars); the recovery swiped once, the recovered reply posted, and the chain went on: a talk decision followed at 19:58:50, after the recovery (19:57:51). Before the fix the chain ended `empty` at the thought-only reply with no later decision (#176/#177). The judge chose silence there, a legitimate end.
- C39: the feedback ledger holds that swipe as `{kind: swipe, by: auto}`, read through `storyOrchestratorFeedback.ledger()`; the player rates leave it out.
- C41 deployed in the same session (505b40ad3); no stranger's line cut since (#203 kept a stranger's quoted line).
## C42 short-term compaction stuck on dropped-detail (branch `v3.0-pt-c42`, Claude 2026-11-29)
- Report: owner playtest journal, 103 `compaction-refused` rows in a row from 11:43Z ("messages 72-84") to 19:43Z
  ("messages 72-196"), every one `dropped-detail`. The rolling short-term block stayed the one accepted at message 71 for
  ~125 messages, and each turn still asked the memory model (Artemis 31B, thinking on) for a summary it then threw away.
- Evidence (private, counts only; `test/sessions/evidence/owner-playtest-2026-11-29`): 145 `shortTerm` model calls in the
  journal, 138 of them after 11:40Z, 3,314 s of memory-model time. 146 short-term requests in the payload ring, 56 with a
  recorded answer, replayed offline through `guardSummary` (vocabulary empty, nothing covered):
  - the accepted summary at 71 named 12 names in 1,234 chars; every later answer kept 4-9 of them and dropped 6-8;
  - the window (NEW MESSAGES) grew from 8,130 to 72,248 chars while answers stayed 450-1,070 chars (3-5 sentences);
  - before 71 the same pattern recovered: the first draft dropped 7 names and the D3 retry naming them was accepted (3 times).
    From 72 on the retry failed too, every turn.
- Cause (answers to the two questions):
  1. Not a guard bug, not one bad prompt: a fixed point. The guard compares each candidate with the previous summary, and a
     refusal keeps that previous summary and its anchor (`shortTermSummaryEnd` 71), so the next turn asks the same 12-name
     demand again over a window that only grows. The prompt asks for 3-5 sentences and says "drop what the new messages made
     irrelevant"; the guard refuses any drop no other memory covers. With more new play every turn, keeping all 12 old names
     in 3-5 sentences gets less likely, not more, so the state can never leave refusal.
  2. Design flaw: a refused compaction had no exit and no cost bound. `CompactionAttempts` keyed retries by window + input
     hash, which changes every new message, so every turn was a fresh key (first ask + D3 retry = 2 calls a turn).
- Fix (decided by Claude, smallest change keeping the invariants):
  - Backoff (`CompactionAttempts.waits`, per anchor = previous entry id + `shortTermSummaryEnd`): after an exhausted refusal (a
    retried one, or two refusals on one anchor) the next try waits for `SHORT_TERM_COMPACTION_MESSAGES` (12) new messages.
    One transient refusal still gets its next-turn second chance (K1 behaviour kept). A shrunk chat (rollback) is not held.
  - Aging (`agedWindow`, `SHORT_TERM_AGED_MESSAGES` = 36): once the window reaches 3 compaction steps past the anchor, the
    guard keeps a `dropped-detail` or `collapsed` summary as accepted with a quality note (`verdict.lossy`) and the journal row
    `compaction-aged` ("kept after N messages without an accepted summary; the summary was <reason>, K names left it", counts
    only). A model refusal, an empty, too-short, longer-than-inputs or over-budget answer is never kept. Deterministic from
    state (anchor and window end), so rollback = replay: the accepted entry is an ordinary `replaceShortTerm` derived record.
  - C40 side note: confirmed failing-first that a 4-word non-summary ("I do not recall.") was stored as a first summary (no
    previous, so no name or collapse check). Now `isRefusal` treats a first-person "I do not / cannot recall / remember"
    outside quotes as a refusal (scene summaries too), and `acceptCompaction` refuses a summary under 4 words (`too-short`,
    on with the guard switched off too).
  - The read-window cap is unchanged (`compactableTo`); held secrets unchanged (the D3 retry still names only resting names;
    aging only stops refusing, it adds no text). No switch off; `memory.summaryGuard` copy and the player guide updated.
  - Projected on the playtest numbers (not a live rerun): tries at 84 (2 calls), ~96 (2 calls), ~107 (aged, 1 call, kept): about 5 calls
    instead of 138, and the block refreshed every 12-36 messages instead of never.
- Tests (failing on master, passing here):
  - `src/memory/compactionStuck.test.ts`: backoff per anchor, one transient refusal does not back off, aged window bound,
    aged keeps dropped-detail/collapsed with `lossy` but never a refusal, recall disclaimer is a refusal on a first summary,
    under-4-words is `too-short`.
  - `src/runtime/coordinators/compactionStuck.review.test.ts`: a summary that keeps dropping names is asked at messages
    anchor+12, anchor+24 and kept at anchor+36 (5 model calls over 25 turns; master: 2 calls every turn, never kept), journal
    `compaction-refused` x2 then `compaction-aged` with counts and no names; control (names kept, accepted at the first step);
    C40 recall disclaimer never stored as a first summary (master: stored).
  - Existing K1 / A2 / D1 / D3 / secret retry suites unchanged and green locally (`compactionGate`, `summaryGuard*`,
    `compactionRefusal`, `secretSummaryRetry`, `compactionReadCoverage`).
- Fixture updates (the 4-word floor): `runtimeManager.test.ts` rolling-compaction replies and `budgetWiring.review.test.ts`
  short-term reply lengthened to 4+ words (scene replies unchanged). Journal note text moved to `shortTermVerdict.ts`
  (`refusedNote`, `agedNote`) to keep `extractionCoordinator.ts` at 558 of 560 effective lines.
- Gate record (2026-11-29 Claude): `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-pt-c42 --remote-only -- --skip=test:debug,test:plugin`
  - run 20261129T195301-r3hddj on 5400347f2: RED at lint (max-len 251 on the new journal line) and test (S2 coordinator 561 > 560,
    S5 long line, 3 fixtures with 2-3 word short-term replies now `too-short`); fixed in the next commit.
  - run 20261129T195938-sdozsv on 455e3aa90: RED at test only (`errorCopy.guard`: the moved `refusedNote` template interpolated a
    parameter named `reason`, which the E2 scanner reads as an error name); renamed to `refusal` in the next commit. build,
    typecheck, typecheck:test, lint, test:replay, test:release, debug:typecheck green.
  - run 20261129T200407-e2tcwk on 230f8d0f4: all green (build, typecheck, typecheck:test, lint, test, test:replay, test:release,
    debug:typecheck, test-storybook:ci). test:debug and test:plugin skipped (owner rule: no gates on the PC).
  - Live check: none run (optional; no lane started). Real-model confirmation owed: the next owner playtest journal should show
    `compaction-refused` at most once per 12 messages per anchor and a `compaction-aged` row within 36 messages of a stuck anchor.

## C43 a member spoken of counted as addressed (playtest #208, Claude 2026-11-29)
- Seen: the player line opened "<companion>'s right, we can't stay." and then asked a question of a stranger the narrator voices. The judge picked the narrator; 0.4 s later the chain's addressee rule ("mention") gave the turn to the companion, because any mention of a member counts as address (`narrowByMention`). The narrator never spoke and the question went unanswered.
- Fix (`src/talk/rules.ts`): a mention followed by `'s` (possessive or "is" contraction) or by ` is` / ` was` is a member spoken of, not spoken to, and does not narrow or make an addressee. Vocatives ("X, is the bridge safe?") and action mentions ("I hand X the map", C28's "X knows the way") are unchanged.
- Test: `talk.test.ts` "playtest C43: a member spoken of … is not addressed; the one spoken to still is" (fails on master, synthetic names).

### C42/C43 merge and live (Claude 2026-11-29)
- C42 merged e9a97e057, integrated Vast 20261129T200949-8vo38r green (test:debug/test:plugin skipped, no gates on the PC); installed (bundle 88f1c7d815a1). Live on the owner playtest: first boundary after reload wrote `compaction-aged` "messages 72-212: kept after 141 messages without an accepted summary" (20:20Z); the stuck anchor moved.
- C43 merged 126222dea, branch Vast 20261129T201429-23qwm1 and integrated 20261129T201922-om837w green (same skips). Live owed: a player line that names a member in the third person.
- C43 live (bundle 14ecc6cb1de7, 20:30Z): a player line opening "<companion>'s right about …" and asking the stranger a question. The judge's narrator pick stood (no `mention` decision for the companion); the narrator answered as the stranger, and the companion spoke later on a judge pick. Before the fix the same shape (#208) gave the turn to the companion by mention, and the question went unanswered.
- C38 seen live again (message 216): a thought-only reply was recovered, and the owed narrator then spoke (`rules`).

## C44 an action after a quoted line was not an action (playtest #235, Claude 2026-11-29)
- Seen: the player line opened with speech, then acted ("\"…\" I light a small flame … \"…\""), gave orders and named two members. Both spoke, then the judge picked silence; the narrator never answered the action, though C37 owes it.
- Cause: `playerActs` (`src/talk/playerActs.ts`) blanks quoted speech with a space, and its first-person pattern needs the text start or punctuation before "I/We", so "\" I light" never matched. Every action written after a quote missed the owed lead (C37) and the reaction/address paths that read `playerActs`.
- Fix: quotes are blanked as a sentence end (". "); speech-tag verbs after a quote ("I whisper", "I ask the priest") join `NOT_ACTS`, so a line that only speaks still does not act.
- Test: `playerActs.test.ts` two action cases after a quote (fail on master), two speech-tag cases (stay not actions).
- C44 merged 33d6f5f35 (branch on master tip, Vast 20261129T210408-54dlmp green, test:debug/test:plugin skipped), installed. Live (#242, quote then action): the narrator answered first on a judge pick, so the owed path was not needed; not a discriminating check. The unit tests carry the proof; a discriminating live case is a quote-then-action line whose first pick is a member.
- C44 discriminating live check (#246, 21:19Z): a line of speech addressing a companion, then an action. The companion spoke first (judge), then the narrator was picked by `rules` (owed lead) and answered the action. #235 had the same shape before the fix and ended in silence with no narrator.

## C45 pictures fail silently every turn on stale prepared artwork (branch `v3.0-71-silent-fail`, Claude 2026-11-30)
- Seen (playtest 2026-11-30): every turn's `picture` and `picture cue` trace span ended `error`; the player saw nothing. Each turn spent 40-90 s of side work on the shared GPU (director plan) plus a judge `pictureCue` call before the render hit `verifyVisualSource`: "Prepared artwork changed. Review presentation again."
- Cause: the character card PNG was rewritten after the presentation was accepted, so its full-file sha256 no longer matched `sprites.visualSources[<name>].card.sha256` (bust and base unchanged). The check ran only at render time, after planning, and nothing surfaced it.
- Fix:
  - `image/artworkGate.ts` (+ lazy `artworkGateHost.ts`, called from the director's service-ready step): before the judge (reply cadence) and before `direct` (story cues), the accepted sources of the story's installed non-narrator cast are checked; any stale source skips the picture with no model, judge or GPU call (trace span `picture` outcome `skipped`, `lastError` names the sources). Not checked when the automatic route is `sdxl` (it uses no references).
  - `sprites/visualFreshness.ts`: one answer per source revision per turn (turn = chat + player line count), shared by concurrent callers; stale is remembered per revision, and the Repair row (`runtime/artworkHealth.ts`) clears when the presentation is accepted again (`forgetStaleArtwork` in the accept commit); a fetch error counts as stale, an abort is forgotten.
  - Check `picture-artwork-stale` (`checksSprites.ts`): story scope, player audience, degrades, feature `prepared-presentation`, target `so-sprite-cast` (Settings → Images & stage); player copy "Story pictures are paused …". Snapshot field `staleArtwork`.
- Decision (Claude 2026-11-30, author's choice per the task): the card fingerprint is a sha256 over the decoded pixels (width, height, RGBA; `pixelFingerprint`), not the file bytes. ST re-encodes the card through Jimp on every edit (`writeCharacterData` → `tryReadImage`), so stripping text chunks would not have been enough; the pixels stay equal for a text-only edit. Applied at review, acceptance, render verify and the pre-check. No migration (AGENTS.md): every source accepted before this records a file hash, so each needs one fresh review; the Repair row says which. Caveat: a card whose colour profile chunk Jimp drops could decode differently once; it then asks for one review.
- Skip scope (Claude): any stale source among the story's cast skips the automatic picture, also on route `auto` (no SDXL fallback without references), since the visible subjects are known only after planning. Manual requests keep the render-time verify.
- Tests: `image/artworkGate.test.ts` (once per turn, stale remembered, acceptance clears, new revision fetched, abort forgotten, SDXL control), `image/cleanHost.test.ts` C45 (stale: no judge, no director, no render, no GPU; fresh control draws), `checksRegistry.test.ts` C45 row.
- Live owed: owner install has stale sources now; after install the Play setup banner should show the row and no `picture` error spans.

## C46 authoring route outage invisible in player view (branch `v3.0-71-silent-fail`, Claude 2026-11-30)
- Seen: `extraction.routes.authoring` pinned to opencode `openai/gpt-6.1-sol`, no longer offered; `resolveRoute` refused it, roleRoutes `not-configured`, `model-role` (blocks) fired, but `ROLE_PLAYER_COPY.authoring` was absent, so player view showed nothing while the living director (`job:living:branch/prefetch`) failed every turn.
- Fix: `REPAIR_PLAYER_COPY.authoring` ("The road ahead the story prepares for you is paused until its model is set up in the extension settings. The chat stays playable."), in `ROLE_PLAYER_COPY`; `model-role` keeps the first problem role's consequence/detail for the author and takes the player copy from the first problem role that has one, so an authoring outage behind e.g. a director problem still reaches the player (HUD chip, Play setup, Before you start). No author internals in the copy.
- Tests: `checksRegistry.test.ts` C46 (alone, behind a director row, director-only control stays null).
- Gate record (2026-11-30): Vast run 20261130T074420-5ejk3h on 207b1a705, all green (build, test:replay, typecheck, typecheck:test, lint, test:release, debug:typecheck, test, test-storybook:ci); test:debug/test:plugin skipped (no gates on the PC). First run 20261130T073600-b5usis red on file/line budgets (S3, S5, max-len) and an unlisted silent catch, fixed in 207b1a705.

## Live check and owner-install fix 2026-11-30 (Claude)

- Merged 54e7f7ce2 (C45, C46, plus the nightly bundle fix d64584468); remote gates on the merged tree green (test:debug, test:plugin skipped). Installed; owner page reloaded between turns.
- Dead living director: the owner install pinned `extraction.routes.authoring` to opencode `openai/gpt-6.1-sol`, no longer offered. Claude set it to `openai/gpt-6.2-sol` (owner default since 2026-11-27); old value kept under `C:\dev\backups\story-orchestrator\settings\`. Next turn: `authoring:living` ok, `job:living:prefetch` ok.
- Picture errors: two cast cards were rewritten 2026-10-23, two hours after their presentation was accepted; every picture since failed. After C45 pictures skip before planning and Play lists "Story pictures are paused". Owner action: re-accept the presentation of the 8 prepared cast members (Studio, Sprites, Prepare presentation); the pixel fingerprint needs one fresh review per source.
- Open: 1 reply of 332 carried a stray CJK token inside English prose (model artifact). Candidate: an English-only reply guard for stray CJK runs.
- Open: turn wall 500-620 s on 3 turns with the living director back on; replies waited behind epistemic, ledger and meanwhile jobs on GPU0 (one reply 255 s). G2-B (side passes on GPU1) is the measured alternative; owner decision pending.

## C47 stray CJK run inside an English reply (branch `v3.0-71-c47-cjk`, Claude 2026-11-30)
- Seen: 1 of 332 owner-playtest replies from the play model carried a CJK word plus an English gloss inside English prose, shaped `with a wild,<CJK> (prayer-like) intensity`. Model artifact; the product is English only.
- Rule (decided Claude 2026-11-30, deterministic, no model call): a run of Han, kana, Hangul (plus CJK punctuation and full-width marks, a run needs at least one letter) is removed when the reply is otherwise Latin script: at least 40 Latin letters and Latin letters >= 10 x the run letters. A run followed by a parenthesised gloss (ASCII or full-width parentheses, up to 80 chars, with a Latin letter and no CJK) is replaced by the gloss without the parentheses. Spacing is mended locally (no double space, no space before punctuation, a space between a comma and the next word). A reply mostly in another script is left alone; thinking is never touched. Not tied to a story language field (none exists; product is English only).
- Idiom: the reply-repair chain like `ownNamePass` (MESSAGE_RECEIVED first listener, `readReplyText`/`rewriteReplyText`, journal through `noteRecap(..., "story", messageId)`); repair id `stray-script`, last in `REPLY_REPAIR_ORDER` (so earlier repairs keep their positions). Pure core `src/polish/strayScript.ts`, pass `src/runtime/strayScriptPass.ts`, lazy live `src/runtime/strayScriptLive.ts` (wired in `wiring/talk.ts`).
- Switch `display.strayScriptRepair` (on, Display > In the replies, `#so-stray-script-repair`), feature `stray-script-repair`; settings reference and README regenerated.
- Journal row "A reply carried a stray word in another script inside English prose; it was taken out, its English gloss kept" (note `message N: k run(s), g gloss(es) kept`); counted in `so-kpi` as rate `strayScript` (`scripts/debug/lib/guardrailKpi.mts`).
- Tests (own English sentences): `polish/strayScript.test.ts` (gloss kept, full-width parentheses, Hangul, no gloss, punctuation and edge spacing, several runs, non-English parenthesis kept, mostly-CJK and short replies untouched, idempotent), `runtime/strayScriptPass.test.ts` (order, default on, thinking kept, journal, off/other chat/player/empty/clean, refused write), `guardrailKpi.test.mts` rate.
- Live owed: a planted reply in a lane story chat (no live run in this change).
- Gate record (2026-11-30): Vast run 20261130T124947-lifmfj on 374367352, all green (build, test:replay, typecheck, typecheck:test, lint, test:release, debug:typecheck, test, test-storybook:ci); test:debug/test:plugin skipped (no gates on the PC). First run 20261130T124245-1s0vae red: missing plan 24 matrix row (`stray-script-repair` added to v2.8 24) and a max-len line in `workspaceRoutes.ts` (split), fixed in 374367352.
