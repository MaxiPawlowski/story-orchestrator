# Vast.ai 3090 runbook (2026-10-31; first run on instance 58587220: smoke green)

One rented RTX 3090 serves Artemis 31B v1.1 (Q4_K_M + MTP drafter) to lanes through an ssh tunnel, like the RunPod
pods did. Nothing here touches ST `:8000`, lane 0 or the local 3090. The owner rents and destroys the instance in the
Vast UI; scripts never call the Vast API.

Two ways to serve: the plain llama-server below (lanes, sections 1-5), or the **controller path** (section 0: the
owner's local setup, patched llama-server behind the controller gateway with the RAM member cache, for playing from
the owner's own SillyTavern).

## 0. Controller path (owner playtest, RTX 5090, 128K)

Same as the owner's PC (`C:\dev\tools\story-orchestrator-local\config.json`): patched b11888 (`so-cache-b11888.patch`)
+ MTP drafter, `scripts/local/controller.mjs` gateway, `memberCache` `store: "ram"`, `serverKeys: true`, `erase`/`park`
off, `chatFirst`, one slot. Text only: the box config sets `images: false`, so the controller never starts, queries or
reclaims ComfyUI (image leases pass through unbrokered; images keep running on the owner's 3090 through the local
controller). No tray, judge or landmarks on the box; Windows process handling (taskkill, orphan reaper queries) is
inert on Linux, and the tmux wrapper kills a leftover llama-server when the controller exits. Everything binds
127.0.0.1; the owner's ST reaches the gateway through an ssh tunnel on **local port 18890** (reserved in
`scripts/debug/lib/laneRange.mts`; 18888/18889 stay the local controller's).

Box config (`scripts/remote/controllerConfig.mjs`, written to `/root/so-ctl-state/config.json`): profile `play` =
`--ctx-size 131072 --n-gpu-layers all --fit off --threads <nproc> --load-mode none`, `maxContext` 131072, member cache
32768 MiB (`--cache-ram`), reserves GPU 1024 / RAM 4096 MiB, gateway 18888, llama-server 18889. Knobs on the
`controller` phase: `CTL_CTX`, `MAX_CONTEXT`, `SLOTS` (2 = `slots {count 2}` over a shared pool, e.g. `CTL_CTX=147456`;
not tested with the member cache), `CACHE_MIB`, `EST_GPU_MIB`, `THREADS`, `GATEWAY_PORT`, `BACKEND_PORT`,
`CTL_CONFIG_PATCH` (JSON merged into the config).

VRAM estimate for 131072 x 1 slot (from `research/context-census-2026-10-31.md`: only the 10 global layers grow,
42.5 KiB/token at q8_0): the 3090's 32K load is ~21.4 GiB with the drafter, +4.0 GiB of global KV for 128K = **~25.5
GiB of 31.8**; 147456 x 2 slots adds ~0.7 GiB global KV and ~0.6 GiB SWA = ~27 GiB. Unmeasured: check on the box.

Commands (Git Bash, repo root; a CUDA 12.8+ or 13.x **devel** image, >= 60 GB disk):

```bash
HOST=<ip>; PORT=<ssh port>; KEY=$HOME/.ssh/id_ed25519_vast; KH=$HOME/.ssh/known_hosts
ssh -i $KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -p $PORT root@$HOST 'nvidia-smi -L; nproc; free -g; df -h /'
VSSH="ssh -i $KEY -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -p $PORT root@$HOST"
B="SO_PATCH=1 CUDA_ARCH=120"                     # same two on build AND controller: they pick the build dir b11888-so-sm120
$VSSH "$B bash -s -- deps" < scripts/remote/vast-bootstrap.sh      # warns if the GPU's compute cap != CUDA_ARCH
scp -i $KEY -P $PORT scripts/local/llama-patches/so-cache-b11888.patch root@$HOST:/root/so-cache-b11888.patch
D=/c/dev/models/hf/hub/models--TheDrummer--Artemis-31B-v1.1-GGUF/snapshots/65d0086759d0d45f728b610f48651d4a98d89ed4/MTP
$VSSH 'mkdir -p /root/so-llama/models'
scp -i $KEY -P $PORT $D/mtp-Artemis-31B-v1m-Q8_0.gguf root@$HOST:/root/so-llama/models/mtp-Artemis-31B-v1m-Q8_0.gguf.upload
$VSSH 'mv /root/so-llama/models/mtp-Artemis-31B-v1m-Q8_0.gguf.upload /root/so-llama/models/mtp-Artemis-31B-v1m-Q8_0.gguf'
$VSSH 'bash -s -- models' < scripts/remote/vast-bootstrap.sh &      # 18.7 GB from Hugging Face, parallel with the build
$VSSH "$B bash -s -- build" < scripts/remote/vast-bootstrap.sh; wait
git archive HEAD scripts/local scripts/remote server-plugin/story-orchestrator-gpu/broker \
  | $VSSH 'rm -rf /root/so-ctl && mkdir -p /root/so-ctl && tar -x -C /root/so-ctl'   # or skip: the phase clones SO_REF from GitHub
$VSSH "$B bash -s -- controller" < scripts/remote/vast-bootstrap.sh # node 22 if missing, config, tmux so-ctl, load, PONG
bash scripts/remote/ctl-tunnel.sh $HOST $PORT $KEY                  # own terminal; reconnects; 127.0.0.1:18890 -> box 18888
curl -s http://127.0.0.1:18890/status | head -c 400                 # phase text, memberCache store ram
node scripts/remote/memberCacheSmoke.mjs http://127.0.0.1:18890     # two members alternating: expects >= 2 cache hits
```

The `controller` phase refuses while the plain llama-server (tmux `llama`) runs; run `stop` first. Phases
`controller-status`, `controller-stop` (POST `/control/stop`, then kills a leftover llama-server on `BACKEND_PORT` only; before 2026-12-06 it killed every llama-server of the build, lane servers on other GPUs included), `controller-health`
(re-run the load + probe). Logs: `/tmp/so-controller.log` (controller) and `/root/so-ctl-state/native-*.log`
(llama-server). Never pipe a binary through PowerShell; `git archive | ssh` runs in Git Bash.

Point SillyTavern at it: in each Artemis connection profile the owner plays with (today `127.0.0.1:18888`, the local
controller), change the server URL to `http://127.0.0.1:18890` (or duplicate the profile as "Artemis Vast"), re-select
the profile, and set the preset's context to 131072 or tick "Derive context size from backend" (the gateway's `/props`
reports the served 131072). Back to local = the old URL. Image generation is unchanged (local ComfyUI).

## What runs where

- **Box**: `scripts/remote/vast-bootstrap.sh` (phases `deps|build|models|serve|health|stop|status|cmd`, default all,
  idempotent; Ubuntu 22.04/24.04, CUDA 12.x/13.x devel). Stock llama.cpp **b11888** (MTP `draft-mtp` is upstream;
  `SO_PATCH=1` applies `scripts/local/llama-patches/so-cache-b11888.patch`, needed only by the local controller's member
  cache: lanes talk to llama-server directly and send no `cache_key`). Server bound to `127.0.0.1:18080` only (the Vast
  template's jupyter holds 8080), in tmux `llama`, log appended to `/tmp/llama-server.log` (the path `so-pod` pulls;
  the RunPod `LLM_DEBUG_LOG=1` equivalent).
- **Server line as run** (`bash scripts/remote/vast-bootstrap.sh cmd`): pod flags (v2.6 15 F8: 4 slots,
  unified q8_0 KV, flash-attn, jinja, metrics, no slots endpoint) plus the controller's MTP args:

  ```
  llama-server --model Artemis-31B-v1m-Q4_K_M.gguf --model-draft mtp-Artemis-31B-v1m-Q8_0.gguf --spec-type draft-mtp
    --spec-draft-n-max 2 --alias TheDrummer/Artemis-31B-v1.1-GGUF --host 127.0.0.1 --port 18080 --ctx-size 49152
    --parallel 4 --kv-unified --flash-attn on --cache-type-k q8_0 --cache-type-v q8_0 --n-gpu-layers all --fit off
    --threads 6 --threads-batch 6 --jinja --metrics --no-slots --no-webui --no-mmproj --offline --log-timestamps --log-prefix
  ```

  Measured on the 3090 (24 GB): 4 slots at 98304 and at 65536 run out of VRAM (the MTP context is the last
  allocation); **49152 x 4 loads with ~950 MiB free**, PONG at 70 tok/s, smoke decode p50 46 / p95 78 tok/s. Lanes ask
  at most 32768 (`max_context`), so 49152 shared by 4 slots is enough. `--fit on` must stay off: it fails to measure
  the MTP draft ("Gemma4Assistant requires ctx_other"), leaves layers on the CPU and decodes at 0.8-1.8 tok/s. Threads
  default to `nproc` (llama.cpp counts the host's 64 cores, not the container's 6).
  Knobs: `CTX` (default 49152, the 3090 value), `PARALLEL`, `NMAX`, `NGL`, `FIT`, `THREADS`, `PORT`,
  `EXTRA_ARGS` (anything with `--host`/`0.0.0.0` is refused).
  Side slot (v3.0 38 R4, `sidePass.sideSlot`, on): with these 4 unified slots the extension sends side passes with
  `id_slot: 3` and replies with `id_slot: 0`, so a side pass never takes the chat slot's KV state; no extra VRAM (one
  49152 pool). A one-slot server needs `PARALLEL=2` with `--kv-unified` at the same `CTX` (~0.5 GiB compute buffer, 06).
  The controller path is untouched (its `/props` carries `so_broker`). To count chat-slot erases, run without `--no-slots`.
- **Windows**: `so-pod.mts` (tunnel `127.0.0.1:18080+k` -> box `127.0.0.1:18080`, samples, log pull, release) and one
  lane retargeted with `st-lanes.mts pod <n> <k> --from-local`. Pick a k > 0 with no `<so-lanes>/pods/<k>` dir (0-5
  hold released RunPod evidence; the first run used **k=6, port 18086**). The lane-load rule counts lanes per pod and
  a lane without `pod.json` counts as pod 0, so k=0 would share a cap with the local lanes.

## Sizes and times (first run)

- Main GGUF 18,687,063,072 B from Hugging Face (`TheDrummer/Artemis-31B-v1.1-GGUF@65d0086…`, public, no token):
  3 min 18 s on the Vast box, sha256 `f763178a…` checked. Resumable (re-run `models`).
- The **MTP drafter is not on Hugging Face** (made locally; the repo has no `MTP/`): `models` stops with the scp
  command. Upload the local 514,687,104 B copy (23 s from this machine), sha256 `5ae8b011…` checked on the box.
- Build (CUDA 13.2, sm_86, CCCL v3.4.3 fetched, 6 cores): under 7 min, run in parallel with the download.
- Disk used ~21 GB of the 80 GB overlay; RAM is not a constraint (host page cache). Rent >= 50 GB disk.
- Bootstrap to green smoke: about 35 min including the VRAM retries; now about 15 min.

## 1. Bootstrap (Git Bash, repo root)

```bash
HOST=<ip>; PORT=<ssh port>          # Vast "Connect", direct; first run: 151.237.25.16 22314
KEY=$HOME/.ssh/id_ed25519_vast; KH=$HOME/.ssh/known_hosts
ssh -i $KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -p $PORT root@$HOST 'nvidia-smi -L; df -h /'
VSSH="ssh -i $KEY -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -p $PORT root@$HOST"
D=/c/dev/models/hf/hub/models--TheDrummer--Artemis-31B-v1.1-GGUF/snapshots/65d0086759d0d45f728b610f48651d4a98d89ed4/MTP
$VSSH 'bash -s -- deps' < scripts/remote/vast-bootstrap.sh
$VSSH 'mkdir -p /root/so-llama/models'
scp -i $KEY -P $PORT $D/mtp-Artemis-31B-v1m-Q8_0.gguf root@$HOST:/root/so-llama/models/mtp-Artemis-31B-v1m-Q8_0.gguf.upload
$VSSH 'mv /root/so-llama/models/mtp-Artemis-31B-v1m-Q8_0.gguf.upload /root/so-llama/models/mtp-Artemis-31B-v1m-Q8_0.gguf'
$VSSH 'bash -s -- models' < scripts/remote/vast-bootstrap.sh &   # parallel with the build
$VSSH 'bash -s -- build' < scripts/remote/vast-bootstrap.sh; wait
$VSSH 'bash -s -- serve' < scripts/remote/vast-bootstrap.sh   # tmux, then health: /health, /props, PONG + tok/s
```

The health probe's tok/s must read tens, not single digits (single digits = layers on the CPU or wrong threads).
Patched build instead: scp the patch to `/root/so-cache-b11888.patch`, then `SO_PATCH=1` on `build` and `serve`
(separate build dir `b11888-so`).

## 2. Tunnel and capture (background, keep running)

```bash
K=6
node scripts/debug/so-pod.mts target $K --host $HOST --ssh-port $PORT --key "$KEY" --known-hosts "$KH" --remote-port 18080 --pod-id vast-<instance id>
SO_DETACHED_RUN=1 node scripts/debug/so-pod.mts up $K > /c/dev/so-lanes/pods/$K/up.log 2>&1 &
curl -s http://127.0.0.1:$((18080+K))/health        # {"status":"ok"}
```

An explicit `--known-hosts` drops the RunPod `runpod-llm` host-key alias (`--known-hosts none` drops checking too).

## 3. Lane (a fresh lane number; the first run used 49)

```bash
N=49
node scripts/debug/adolion-fresh.mts seed $N --stop    # images + sprites off; keeps "Group: Arin, DM Narrator"
node scripts/debug/st-lanes.mts pod $N $K --from-local --pod-id vast-<instance id>
node scripts/debug/st-lanes.mts start $N --headed
MSYS_NO_PATHCONV=1 node scripts/debug/st-lanes.mts run $N -- scripts/debug/st-actions.mts slash "/profile Artemis RunPod RP"
```

`--from-local` is needed because today's install points every Artemis profile (and the textgen server URLs) at the
local controller `127.0.0.1:18888`; plain `pod` moves only `18079-18089` URLs (the RunPod-era seeds). The first run
moved 6 profiles and 6 echo URLs (12 URLs now at 18086). `<lane>/pod.json` records the pod and the lane firewall then
allows the tunnel port and not 18888. The lane is a copy: re-seed it to return it to the local controller.

## 4. Smoke test

```bash
node scripts/debug/st-lanes.mts run $N -- scripts/debug/st-eval.mts "const id=ctx.extensionSettings.connectionManager.profiles.find(p=>p.name==='Artemis RunPod RP').id; return await ctx.ConnectionManagerRequestService.sendRequest(id,[{role:'user',content:'Reply with exactly: PONG'}],16,{extractData:true,includePreset:true,includeInstruct:true,stream:false},{})"
node scripts/debug/st-lanes.mts batch --lanes $N test/scenarios/live-plan02-runtime.json
node scripts/debug/so-pod.mts summary $K
```

First run: PONG content `PONG` (after the empty thought channel); `live-plan02-runtime.json` (no-campaign story, real
main-model generation, `Group: Arin, DM Narrator`) GREEN in 235 s, row evidence complete with `pod.json` +
`tunnel.json`; `summary`: 17 requests on all 4 slots, prompt p95 2,495 tokens, no truncation or context shift, GPU peak
23,674 MiB / 100 %. The capture skipped samples for about a minute right after `up` started and then caught up (row
gap note on the PONG run only).

## 5. Evidence and teardown

```bash
node scripts/debug/so-pod.mts pull $K          # before any llama-server restart, too
$VSSH 'bash -s -- stop' < scripts/remote/vast-bootstrap.sh
node scripts/debug/so-pod.mts release $K       # must exit 0 (stops 'up', teardown check)
node scripts/debug/st-lanes.mts stop $N
node scripts/debug/so-evidence.mts archive --label vast-<date>; npm run sessions:archive
```

Then the owner **destroys** the instance in the Vast UI (a stopped Vast instance still bills its disk).

## Queue rows (gpu-queue-2026-10-30.md)

- **Remote** (lane rows on the text model, at most 2 model lanes per pod): REG-3 J6 x2, 19 hook check, HF-REGEN,
  HF-FOLD (Terra on opencode, play on the box), ARMS-31S1/31S2/34S1 sessions + 32 skip rating (Sol rating is remote
  anyway), REG-5 live suite x2 with H33-LS, A1 read reorder, D4, D1 + H33-F, D2, H33-RP, MW1-B1..B4, M42-F*/G* sessions.
  Timing numbers from the box are not comparable with local runs; compare arms only within the box.
- **Local** (controller, patched endpoints or images): G2 (A2-1, A2-2 J13, 28 G0-G7, 27-W1, 27-W4), 27-W3, 27-R/28-R,
  REG-1 controller base set, A1 idle prefill, REG-2 F1 record + REG-6 A0 (recorded identity and prefix cache are the
  controller's), HF-RECALL (before/after latency on one machine), CTX-BENCH 40K/48K, G4 images (REG-4, B1, 05.7, 20).

## Open

- 4 slots share 49152 tokens: two maximal 32K requests cannot run at once (real prompts were under 2.5K in the smoke).
  `PARALLEL=2 CTX=98304` is the untried alternative if a row needs long context.
- Patched build only if a remote row needs `cache_key`/`checkpoint_at`; none of the remote rows above do. The owner
  playtest (section 0) does.

## Record: controller path tested in WSL (2026-11-08, before renting)

WSL Ubuntu 22.04 on the owner's PC, CPU only (the 3090 was the owner's and stayed untouched; a fake `nvidia-smi` on
PATH stood in for GPU telemetry), ports 18892/18893 so nothing met the local controller's 18888/18889.

- Unit tests under Linux (node 24.14.1): `scripts/local/*.test.mjs`, `scripts/remote/*.test.mjs`, the broker tests,
  `broker.test.mjs`, `gate.test.mjs`, `managed.test.mjs`: 327 tests, 322 pass, 4 skipped, 1 fail:
  `pluginBrokerLiConfig.test.mjs` (its fixture is a Windows config with `C:/` paths, not absolute on Linux; the box
  does not use the ST plugin config).
- Build: `SO_PATCH=1 CUDA_ARCH=cpu bash vast-bootstrap.sh deps` then `build`: b11888 + all 3 patch commits applied on
  Linux (`git am`), CPU build ~2 min on 16 cores; `--load-mode`, `--cache-ram`, `--sleep-idle-seconds`, `draft-mtp`
  present.
- `controller` phase (decider-4b Q4_K_M from `/mnt/c`, `CTL_MTP=none`, `CTL_CTX=16384`, code uploaded as a
  working-tree copy): config written, tmux `so-ctl` up, gateway answered `/health` in 1 s, text loaded through
  `/control/load` (~25-50 s from `/mnt/c`), `/status` phase `text`, member cache `ram`, serverKeys on, `/props`
  total_slots 1 n_ctx 16384, PONG through the gateway `/completion` (6 tok/s on CPU). `controller-stop` stopped the
  controller and its llama-server (no leftover process).
- RAM prompt cache (unkeyed, member plan not applied): a returning prompt restored 1,295 of 1,299 tokens from RAM,
  36.1 s -> 1.7 s.
- Member cache, two members alternating (`memberCacheSmoke.mjs --chars 4000 --rounds 3`, plan thresholds lowered for
  CPU with `CTL_CONFIG_PATCH`): 6 planned, cache entries saved per key (`caching 1 of 3 checkpoint(s)`), and with
  `--verbosity 4` the server **found the member's keyed entry** on its return (`lcp 1034, f_keep 0.854, f_sim 1.000`),
  but then reprocessed the prompt: decider-4b uses recurrent/hybrid memory (`n_swa = 0`), which can only resume from a
  checkpoint before the last prompt token, and the cached copy holds only the cut checkpoint at exactly that token.
  Counted as 0 hits / 6 misses. This is the model's memory type, not Linux: Gemma 4 (SWA) restored these entries on
  the 3090 (plan 09). The hit check therefore runs on the box with Artemis.

Still to verify on the 5090 right after renting:

- The sm_120 build: CUDA >= 12.8 devel image, `CUDA_ARCH=120`, CCCL v3.4.3 (or the bundled fallback), patch on
  b11888 for Blackwell. Not buildable here (WSL has CUDA 12.4, which has no sm_120).
- VRAM at 131072 x 1 slot with the drafter (estimate ~25.5 GiB of 31.8); `withinReserve` needs >= 1024 MiB free after
  load. If it fits easily, `SLOTS=2 CTL_CTX=147456` is the option to try (member cache with slots untested).
- Load time under the backend's 240 s deadline (18.7 GB with `--load-mode none` from the box disk).
- `memberCacheSmoke.mjs http://127.0.0.1:18890` (default 20,000-char prompts): expect >= 2 hits; then
  the owner's real ST profile through the tunnel, PONG, a group turn, `/status` `memberCache.hits` rising.
- tok/s through the gateway in tens, MTP `draft_n_accepted` > 0 (the probe prints both).
- `ctl-tunnel.sh` (written, not run: no box yet).
- Sparse-clone fallback verified in WSL against the local repo (`SO_REPO=/mnt/c/dev/story-orchestrator
  SO_REF=v3.0-linux-controller`): only `scripts/local`, `scripts/remote` and the broker checked out, `.so-ref` a89825e,
  controller up, PONG. On the box it clones GitHub `master` unless `SO_REF` is set.

## Vast 2x3090 text+images 2026-11-27

Instance 62882574: 2x RTX 3090, 32 cores, 125 GB RAM, 120 GB disk, image `nvidia/cuda:12.8.1-cudnn-devel-ubuntu22.04`
(CUDA 12.8, python 3.10), ssh through the Vast proxy `ssh5.vast.ai:27628`. GPU 0 = text (controller path, section 0),
GPU 1 = ComfyUI (`scripts/remote/vast-comfy.sh`). Everything on the box binds 127.0.0.1.

```bash
KEY=$HOME/.ssh/id_ed25519_vast; HOST=ssh5.vast.ai; PORT=27628
VSSH="ssh -i $KEY -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=accept-new -p $PORT root@$HOST"
VSCP="scp -i $KEY -o IdentitiesOnly=yes -P $PORT"
$VSSH 'SO_PATCH=1 CUDA_ARCH=86 bash -s -- deps' < scripts/remote/vast-bootstrap.sh
$VSCP scripts/local/llama-patches/so-cache-b11888.patch root@$HOST:/root/so-cache-b11888.patch
$VSCP $D/mtp-Artemis-31B-v1m-Q8_0.gguf root@$HOST:/root/so-llama/models/mtp-Artemis-31B-v1m-Q8_0.gguf     # D as in section 0; 51 s
$VSCP scripts/remote/vast-bootstrap.sh scripts/remote/vast-comfy.sh root@$HOST:/root/
# main GGUF: plain curl from HF fell to ~2 MB/s after 1 GB; aria2c -x16 ran at 75-95 MiB/s (17.4 GiB in ~4 min), then `models` checks sha256
$VSSH 'apt-get install -y -qq aria2; cd /root/so-llama/models && tmux new -d -s models "aria2c -x16 -s16 -k8M -o Artemis-31B-v1m-Q4_K_M.gguf https://huggingface.co/TheDrummer/Artemis-31B-v1.1-GGUF/resolve/65d0086759d0d45f728b610f48651d4a98d89ed4/Artemis-31B-v1m-Q4_K_M.gguf && bash /root/vast-bootstrap.sh models"'
$VSSH 'tmux new -d -s build "SO_PATCH=1 CUDA_ARCH=86 bash /root/vast-bootstrap.sh build > /root/build.log 2>&1"'   # ~2 min on 32 cores
$VSSH 'tmux new -d -s cinstall "bash /root/vast-comfy.sh install > /root/comfy-install.log 2>&1"'           # ~15 min (torch cu128 wheels ~15 MB/s)
$VSSH 'tmux new -d -s cmodels "bash /root/vast-comfy.sh models > /root/comfy-models.log 2>&1"'             # 65 GB, aria2c, ~20 min
git archive HEAD scripts/local scripts/remote server-plugin/story-orchestrator-gpu/broker | $VSSH 'rm -rf /root/so-ctl && mkdir -p /root/so-ctl && tar -x -C /root/so-ctl'
$VSSH 'SO_PATCH=1 CUDA_ARCH=86 CTL_GPU=0 CTL_CTX=32768 MAX_CONTEXT=32768 CACHE_MIB=8192 EST_GPU_MIB=22000 bash /root/vast-bootstrap.sh controller'
$VSSH 'COMFY_GPU=1 bash /root/vast-comfy.sh serve'
bash scripts/remote/ctl-tunnel.sh $HOST $PORT                                   # own terminal: 127.0.0.1:18890 -> box 18888
LOCAL_PORT=18891 REMOTE_PORT=8188 bash scripts/remote/ctl-tunnel.sh $HOST $PORT  # own terminal: 127.0.0.1:18891 -> box ComfyUI 8188
curl -s http://127.0.0.1:18890/status
node scripts/remote/memberCacheSmoke.mjs http://127.0.0.1:18890
node_modules/.bin/esbuild scripts/remote/comfySmoke.mts --bundle --platform=node --format=esm --outfile=$TMP/comfySmoke.mjs
node $TMP/comfySmoke.mjs http://127.0.0.1:18891 'C:\dev\backups\story-orchestrator\vast-62882574'
```

Fixes made on the way (branch `v3.0-vast-images`):
- b11888's build now fetches its web UI from a Hugging Face bucket; the `b9` version (shallow clone build number) is
  missing and `latest` lacks files the b11888 check wants, so the build failed at `llama-ui-assets`. `build` now
  configures `-DLLAMA_USE_PREBUILT_UI=OFF -DLLAMA_BUILD_UI=OFF` (empty UI table; the server runs `--no-webui` anyway).
- `CTL_GPU=0` exports `CUDA_VISIBLE_DEVICES` in the controller's tmux wrapper. Only 0 is accepted: the controller's
  telemetry reads `nvidia-smi` row 0. `EST_GPU_MIB=22000` (the 27000 default is the 5090 estimate and exceeds a 3090).
- `memberCacheSmoke.mjs` sent a 500-char tail after the last system block, under the planner's `minTailChars` 1200, so
  nothing was planned (llama.cpp's own prompt cache still restored the prefix: 0 hits counted). The tail is now 12
  recent turns (~1.5K chars).
- New `vast-comfy.sh` (phases install|models|serve|status|stop): ComfyUI 0.37.4 `8ff6dc38` (the owner's commit), venv
  + torch cu128 (got 2.11.0+cu128), custom nodes the product calls only: ComfyUI-RMBG `a7826e67` and
  comfyui_controlnet_aux `a587a4c1` (the owner's commits). Models from pinned Comfy-Org revisions, sizes checked:
  Qwen Image 2.1 INT8 trio (product default), Qwen Image 2512 FP8 trio, Wan 2.2 TI2V 5B trio. Disk after: 85 of 120 GB.
- `comfySmoke.mts`: 2512 t2i base still, then the product's `editGraph` (Qwen 2.1) on it, then the product's
  `buildLoopGraph` (lite) on the still cut to 672x384 (the browser does that crop in `loops/host.ts`).

Results:
- Controller: load ~10 s from page cache, `/status` phase text, `memberCache.store` ram, serverKeys on, 8192 MiB cap,
  `/props` 1 slot n_ctx 32768. PONG through the tunnel 73 tok/s, MTP draft 4/4 accepted.
- `memberCacheSmoke`: planned 4, hits 2, misses 2 (round 1 prompts 402 tokens new, 4,435 restored; 3.4 s vs 7.6 s).
- ComfyUI (GPU 1), two full smoke runs: Qwen 2512 still 1344x768 30 steps 81-94 s (no faster warm: the 2512 FP8 set
  and the 2.1 set do not stay resident together on 24 GB), Qwen 2.1 editGraph 1024 20 steps 50-55 s, Wan lite loop
  29 frames 43-51 s (mp4 + animated webp). Outputs in `C:\dev\backups\story-orchestrator\vast-62882574\`.
- nvidia-smi with both loaded: GPU 0 21,439 MiB (llama-server only), GPU 1 18-22 GiB (ComfyUI only); RAM 90 GB
  available. No cross-GPU allocation.

Lane 41 wiring (a copy; re-seed to undo; backup `settings.json.pre-vast-62882574` beside it):
- every `127.0.0.1:18888` URL (6 profiles + textgen server URLs, 10 in all) -> `127.0.0.1:18890`;
- `extension_settings.sd`: `comfy_url` `http://127.0.0.1:18891`, `comfy_workflow` `SO-Vast-Qwen2512.json`
  (`scripts/remote/qwen2512.st-workflow.json` copied into `user/workflows/`), 1344x768, 30 steps, scale 4; and
  `stable-diffusion` removed from `disabledExtensions` (the image check needs `#sd_source`);
- Story Orchestrator `image`: `enabled` true, `backend` `st` (was `comfy`, which needs the media plugin);
- started with `SILLYTAVERN_ENABLESERVERPLUGINS=false`: the install-wide plugin configs pin the media plugin to
  `127.0.0.1:8188` and the GPU broker to `managed` on `18888`, both the owner's. Without plugins the lease answers 404,
  so the picture runs unbrokered (the broker refuses a non-loopback ComfyUI anyway), and nothing of the owner's is
  edited. `/profile Artemis RunPod RP`.
- Real chat turn (`st-actions send`, group of 4): a 1,006-char reply in 11.6 s. `/so-image scene`: rendered through
  ST's ComfyUI path on the box in 108 s ComfyUI time (~112 s in all, director prompt included), attached to the last
  message as `extra.media`.

Gate record 2026-11-28: master `e8358e7a5` merged into the branch (`60593fb81`, no conflicts); `npm run gates:quick` green (289.2 s);
`node C:/dev/backups/story-orchestrator/heavy.mjs vast-images-2 -- npm run gates -- --jobs=1` (no `--resume`, Storybook included) all
green in 952.9 s. The run before it (2026-11-28) went red at test:debug on environment only: the worktree's gitignored campaign story
index was at an older pin (rebuilt with `so-session.mts index`), plus two page-driven harness tests that pass alone under load. The
red run of 2026-11-27 was Storybook timeouts under load. Not merged into master.

## Remote gates (CPU only, 2026-11-28)

`npm run gates` on the rented box's idle CPU instead of the owner's 16 cores. Nothing touches the GPUs, their ports,
tmux sessions or GPU memory; the box only needs ssh.

- **Box layout** (`/root/gates`, `scripts/remote/vast-gates-box.sh`, uploaded by the wrapper on every call): `node/`
  (Node 22.22.0, the PC's version, sha256-checked from nodejs.org), `repo/` (clone of the public GitHub repo, object
  store only, `core.autocrlf=true`), `SillyTavern/` (shallow fetch of the owner's ST commit, `.st-root` of every
  checkout), `private/adolion-stories.json` (0600, copied by scp from the main checkout; never printed, never
  pushed), `slots/<n>/` (detached worktrees, own `node_modules` reinstalled only when `package-lock.json` or node
  changes, own `.build` caches), `locks/slot-<n>` (`flock`), `runs/<id>/` (log, exit, pid; pruned after 3 days,
  refs `refs/so-gates/*` capped at 40). Playwright 1.58.2 OS deps installed once (`npx playwright install-deps chromium`).
  No secrets: no ST `secrets.json`, keys or CLI logins on the box.
- **Limits**: the container's CPU quota is 15.36 CPUs (`/sys/fs/cgroup/cpu.max`) though `nproc` says 32. The run is
  pinned with `taskset -c 4-15` (12 CPUs, so `availableParallelism()` and jest's default workers see 12, gates
  `--jobs` defaults to 4) and `nice -n 10`; the two llama-servers kept ~100% each throughout. `GATES_CPUS`,
  `GATES_NICE`, `GATES_SLOTS` (default 2 checkouts; a third run waits for a free slot) are env knobs of the box script.
- **New box**: write `user@host:port` into `.vast-target` at the main checkout (gitignored), then
  `node scripts/remote/vast-gates.mjs --setup` (node, clone, ST at the commit in `.st-root`), scp the story index to
  `/root/gates/private/adolion-stories.json` (`chmod 600`), and once `npx -y playwright@<lock version> install-deps
  chromium` with `/root/gates/node/bin` on PATH. Disk: ~2.5 GB per slot.

Use (Git Bash or PowerShell, any worktree):

```bash
node scripts/remote/vast-gates.mjs                        # full gates: box + test:debug here
node scripts/remote/vast-gates.mjs --worktree C:/dev/so-x -- --no-storybook
node scripts/remote/vast-gates.mjs --attach <run id>      # after a dropped ssh
node scripts/remote/vast-gates.mjs --status               # slots and the last runs
```

What runs where: every gates step runs on the box except **`test:debug`** and **`test:plugin`**, which the wrapper
runs here one after the other (`build` first, below normal priority, `SO_BUILD_TYPECHECK=0`) while the box runs the
rest with `--skip=test:debug,test:plugin`. Exit code red when either side is. `--remote-only` puts every step on the
box (expect the failures below).

Linux differences found (all in `test:debug`, all hard-coded Windows paths, none a product fault):
- `scripts/debug/b1Runs.test.mts` "B1 runs: --run is 1 or 2, the lab stays outside this repo…": `C:/…` lab path is
  relative on Linux, so it resolves inside the repo.
- `scripts/debug/hookScore.test.mts` "35 M2 runs file: kept out of this repo…": same, `C:/elsewhere/runs.json`.
- `scripts/debug/laneFirewall.test.mts` "firewalledServerEnv preloads the firewall…": expects `C:/x/…` kept absolute.
- `scripts/debug/lib/pageCapture.test.mts` "capture is opt-in…": expects `C:/rows/r1/page.jsonl` kept as is.
- `scripts/lib/stRoot.test.mjs` "ST_ROOT wins over .st-root": `D:/other` resolves against different roots.
- `scripts/local/pluginBrokerLiConfig.test.mjs` "a local config maps to a supervise config…": the broker validator
  wants an absolute binary path; `C:/…` is not absolute on Linux.
Making these platform-neutral (`path.win32` or real temp paths) would let `test:debug` move to the box too.

And one race in `test:plugin`: `server-plugin/story-orchestrator-harness/agent.test.mjs` "the parked queue is bounded:
calls past the bound are refused at once" answers the 4 parked calls as soon as it has seen them; on Linux the burst's
5th/6th calls can still be in flight, land after the answers and get parked instead of refused (`'call' !== 'done'`).
Red in the gates run on the box and in 4 of 5 isolated runs there, green in 3 of 3 whole `test:plugin` runs there and
5 of 5 isolated runs here. A test bug (it should wait until all burst calls reached the bridge), not a product fault;
fix it and `test:plugin` can move to the box.

Parity record: see the gate record below.

Resume point (2026-11-28, paused on quota): box set up under `/root/gates` (node 22.22.0, repo clone, ST `ad29cbd`,
private story index, Playwright deps, slot 0 installed). Remote runs on branch `v3.0-remote-gates`: `2bd83b79e` box
steps all green in 260.9 s (run `20261128T163631-jdrr2a`, `--skip=test:debug,test:plugin`); earlier run
`20261128T162801-4pe0wy` showed the local side (build + test:debug) green here. Next: the local full
`heavy.mjs remote-gates -- npm run gates -- --jobs=1` on the same tree (queued, never started; stopped), compare step by
step, write the gate record, then merge.

## Gate slots: 3 (2026-11-29, owner: "agregá el tercer slot de gates")
- `vast-gates-box.sh` default `GATES_SLOTS` 2 -> 3; slot 2 is created on its first run (worktree + `npm ci`, ~2.3 GB; disk had
  11 GB free). All slots share `taskset -c 4-15` under the container's 15.36-CPU quota: a third concurrent run removes waiting,
  it does not add CPU, so three busy runs each go slower. Branch worktrees still carrying the old script upload it with 2 slots
  for their own runs (the box script is re-uploaded per run); flocks are per slot, so mixed versions do not collide.
