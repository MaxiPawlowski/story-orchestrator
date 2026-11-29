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
