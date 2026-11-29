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

### Gate record
- Local (light, owner rule): `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.test.json`, eslint on the changed src files:
  clean. Ownership census (`test/findings/ownershipCensus.ts`, run as a script) unchanged for the touched files; jest not run.
- Vast: OWED. 2026-11-29 08:3xZ `node scripts/remote/vast-gates.mjs --target root@ssh5.vast.ai:27628 --worktree C:/dev/so-pt-empty
  --remote-only -- --skip=test:debug,test:plugin` -> "could not reach the box ... Connection refused" (down since 07:12Z). No full
  `npm run gates` has run on this branch; merge waits for one green run without `--resume`.
- Live real-model gate: NOT run (no lane or model use while the owner plays). Owed: a thought-only second reply in a lane
  (rare; next owner playtest shows it, journal line counts it) and a cast-muted read on the saga after a transition.
