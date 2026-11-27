#!/usr/bin/env bash
# Runs ON the rented box: ComfyUI for the product's image workflows, pinned to one GPU, bound to 127.0.0.1.
#   ssh ... 'bash -s -- install' < scripts/remote/vast-comfy.sh      (phases: install|models|serve|stop|status, default all)
# Same ComfyUI commit as the owner's PC (0.37.4) and only the custom nodes the product calls (RMBG cutouts, DWPose/depth).
# Models from Hugging Face Comfy-Org repos (public, no token), sizes checked:
#   Qwen Image 2.1 INT8 trio (product default, src/sprites/defaultRecipe.ts), Qwen Image 2512 FP8 trio, Wan 2.2 TI2V 5B (loops).
# Env: COMFY_GPU=1 COMFY_PORT=8188 COMFY_ROOT=/root/ComfyUI COMFY_REF=8ff6dc38... MODEL_SETS="qwen21 qwen2512 wan22"
# Windows side: LOCAL_PORT=18891 REMOTE_PORT=8188 bash scripts/remote/ctl-tunnel.sh <host> <port>. Runbook: docs/plans/v3.0/vast-runbook.md
set -euo pipefail

PHASE="${1:-all}"
COMFY_ROOT="${COMFY_ROOT:-/root/ComfyUI}"
COMFY_REF="${COMFY_REF:-8ff6dc384ba5c410266b40e137799e049459d4f2}"
COMFY_GPU="${COMFY_GPU:-1}"
COMFY_PORT="${COMFY_PORT:-8188}"
COMFY_LOG="${COMFY_LOG:-/tmp/comfyui.log}"
TORCH_INDEX="${TORCH_INDEX:-https://download.pytorch.org/whl/cu128}"
MODEL_SETS="${MODEL_SETS:-qwen21 qwen2512 wan22}"
SESSION="comfy"
VENV="$COMFY_ROOT/.venv"
PY="$VENV/bin/python"

NODES=(
  "ComfyUI-RMBG https://github.com/1038lab/ComfyUI-RMBG a7826e67ef3bf7e9dff490b0ac8b60eeb392e8c9"
  "comfyui_controlnet_aux https://github.com/Fannovel16/comfyui_controlnet_aux a587a4c1594524c1d2de5cd1a86cd868ff448e1c"
)

QWEN21="Comfy-Org/Qwen-Image-2.1@aacf31a6d48e707f352ecba714cee0680da3479b"
QWEN="Comfy-Org/Qwen-Image@1f12b17be14c89b026c51a91d67c32f84bb047bc"
WAN="Comfy-Org/Wan-2.2@5df3a4a3ed0628002308022198249dbbbd045d09"
model_list() {
  case "$1" in
    qwen21) printf '%s\n' \
      "$QWEN21 diffusion_models/qwen_image_2.1_int8_convrot.safetensors diffusion_models 7256783064" \
      "$QWEN21 text_encoders/qwen3vl_8b_int8_convrot.safetensors text_encoders 9350798360" \
      "$QWEN21 vae/qwen_image_2.1_vae_bf16.safetensors vae 675509688" ;;
    qwen2512) printf '%s\n' \
      "$QWEN split_files/diffusion_models/qwen_image_2512_fp8_e4m3fn.safetensors diffusion_models 20430679144" \
      "$QWEN split_files/text_encoders/qwen_2.5_vl_7b_fp8_scaled.safetensors text_encoders 9384670680" \
      "$QWEN split_files/vae/qwen_image_vae.safetensors vae 253806246" ;;
    wan22) printf '%s\n' \
      "$WAN split_files/diffusion_models/wan2.2_ti2v_5B_fp16.safetensors diffusion_models 9999658848" \
      "$WAN split_files/text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors text_encoders 6735906897" \
      "$WAN split_files/vae/wan2.2_vae.safetensors vae 1409400960" ;;
    *) die "unknown model set '$1' (qwen21|qwen2512|wan22)" ;;
  esac
}

say() { printf '[vast-comfy %s] %s\n' "$(date -u +%H:%M:%SZ)" "$*"; }
die() { say "FAIL: $*"; exit 1; }

phase_install() {
  export DEBIAN_FRONTEND=noninteractive
  local need=""
  for tool in git aria2c tmux curl; do command -v "$tool" >/dev/null 2>&1 || need="$need $tool"; done
  dpkg -s python3-venv >/dev/null 2>&1 || need="$need python3-venv"
  if [ -n "$need" ]; then
    say "apt:$need"
    apt-get update -qq
    apt-get install -y -qq --no-install-recommends git aria2 tmux curl ca-certificates python3-venv python3-dev libgl1 libglib2.0-0 >/dev/null
  fi
  if [ ! -d "$COMFY_ROOT/.git" ]; then
    say "fetch ComfyUI ${COMFY_REF:0:8} (models/ may already hold downloads)"
    mkdir -p "$COMFY_ROOT"
    git -C "$COMFY_ROOT" init --quiet
    git -C "$COMFY_ROOT" remote add origin https://github.com/comfyanonymous/ComfyUI 2>/dev/null || true
  fi
  git -C "$COMFY_ROOT" fetch --quiet --depth 1 origin "$COMFY_REF"
  git -C "$COMFY_ROOT" checkout --quiet -f "$COMFY_REF"
  [ -x "$PY" ] || python3 -m venv "$VENV"
  "$PY" -m pip install -q --upgrade pip
  if ! "$PY" -c 'import torch,sys; sys.exit(0 if torch.cuda.is_available() else 1)' 2>/dev/null; then
    say "torch from $TORCH_INDEX"
    "$PY" -m pip install -q torch torchvision torchaudio --index-url "$TORCH_INDEX"
  fi
  say "ComfyUI requirements"
  "$PY" -m pip install -q -r "$COMFY_ROOT/requirements.txt"
  local line name url ref dir
  for line in "${NODES[@]}"; do
    read -r name url ref <<<"$line"
    dir="$COMFY_ROOT/custom_nodes/$name"
    [ -d "$dir/.git" ] || git clone --quiet "$url" "$dir"
    git -C "$dir" fetch --quiet origin "$ref" 2>/dev/null || true
    git -C "$dir" checkout --quiet "$ref"
    say "custom node $name @ ${ref:0:8}: requirements"
    [ ! -f "$dir/requirements.txt" ] || "$PY" -m pip install -q -r "$dir/requirements.txt"
  done
  "$PY" -c 'import torch; print("torch", torch.__version__, "cuda", torch.version.cuda, "devices", torch.cuda.device_count())'
}

fetch_model() {
  local spec="$1" file="$2" sub="$3" bytes="$4"
  local repo="${spec%@*}" rev="${spec#*@}" dest="$COMFY_ROOT/models/$sub/$(basename "$file")"
  mkdir -p "$(dirname "$dest")"
  if [ -f "$dest" ] && [ ! -f "$dest.aria2" ] && [ "$(stat -c %s "$dest")" = "$bytes" ]; then say "model: $(basename "$dest") present"; return; fi
  say "download $repo $file ($((bytes / 1048576)) MiB)"
  aria2c -x16 -s16 -k8M -c --file-allocation=none --console-log-level=warn --summary-interval=0 \
    -d "$(dirname "$dest")" -o "$(basename "$dest")" "https://huggingface.co/$repo/resolve/$rev/$file" || die "download of $file failed (re-run to resume)"
  [ "$(stat -c %s "$dest")" = "$bytes" ] || die "$file: size $(stat -c %s "$dest") != $bytes"
}

phase_models() {
  local set spec file sub bytes
  for set in $MODEL_SETS; do
    while read -r spec file sub bytes; do fetch_model "$spec" "$file" "$sub" "$bytes"; done < <(model_list "$set")
  done
  df -h "$COMFY_ROOT"
}

phase_serve() {
  [ -x "$PY" ] || die "no venv: run the install phase"
  if tmux has-session -t "$SESSION" 2>/dev/null; then say "serve: tmux '$SESSION' already running"; phase_health; return; fi
  printf '#!/usr/bin/env bash\ncd %s\nexport CUDA_VISIBLE_DEVICES=%s\necho "=== start $(date -u +%%FT%%TZ) GPU %s ===" >> %s\nexec %s main.py --listen 127.0.0.1 --port %s --disable-auto-launch >> %s 2>&1\n' \
    "$COMFY_ROOT" "$COMFY_GPU" "$COMFY_GPU" "$COMFY_LOG" "$PY" "$COMFY_PORT" "$COMFY_LOG" > "$COMFY_ROOT/run-comfy.sh"
  chmod +x "$COMFY_ROOT/run-comfy.sh"
  say "serve: tmux '$SESSION', GPU $COMFY_GPU, 127.0.0.1:$COMFY_PORT (log $COMFY_LOG)"
  tmux new-session -d -s "$SESSION" "$COMFY_ROOT/run-comfy.sh"
  phase_health
}

phase_health() {
  local deadline=$(( $(date +%s) + 300 ))
  until curl -s --max-time 3 "http://127.0.0.1:$COMFY_PORT/system_stats" | grep -q '"devices"'; do
    [ "$(date +%s)" -lt "$deadline" ] || { tail -30 "$COMFY_LOG"; die "ComfyUI did not answer"; }
    tmux has-session -t "$SESSION" 2>/dev/null || { tail -30 "$COMFY_LOG"; die "ComfyUI exited"; }
    sleep 3
  done
  curl -s "http://127.0.0.1:$COMFY_PORT/system_stats" | "$PY" -c 'import json,sys; d=json.load(sys.stdin); s=d["system"]; print("comfyui", s.get("comfyui_version"), "python", s.get("python_version","").split()[0]); [print("device", x["name"], "vram_total", x["vram_total"]//1048576, "MiB") for x in d["devices"]]'
  grep -iE "cannot import|import failed" "$COMFY_LOG" | tail -5 || true
}

phase_stop() {
  if tmux has-session -t "$SESSION" 2>/dev/null; then tmux send-keys -t "$SESSION" C-c; sleep 3; tmux kill-session -t "$SESSION" 2>/dev/null || true; say "stop: ComfyUI stopped"; else say "stop: nothing running"; fi
}

case "$PHASE" in
  all) phase_install; phase_models; phase_serve ;;
  install) phase_install ;;
  models) phase_models ;;
  serve) phase_serve ;;
  health|status) phase_health ;;
  stop) phase_stop ;;
  *) die "unknown phase '$PHASE' (all|install|models|serve|status|stop)" ;;
esac
