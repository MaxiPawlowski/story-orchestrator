#!/usr/bin/env bash
set -uo pipefail

G="${GATES_ROOT:-/root/gates}"
NODE_VERSION="${GATES_NODE:-22.22.0}"
ST_COMMIT="${GATES_ST_COMMIT:-}"
REPO_URL="${GATES_REPO:-https://github.com/MaxiPawlowski/story-orchestrator}"
ST_URL="https://github.com/SillyTavern/SillyTavern"
SLOTS="${GATES_SLOTS:-2}"
CPUS="${GATES_CPUS:-4-15}"
NICE="${GATES_NICE:-10}"
KEEP_DAYS="${GATES_KEEP_DAYS:-3}"
BASE="$G/repo"
ST="$G/SillyTavern"
PRIVATE="$G/private/adolion-stories.json"
export PATH="$G/node/bin:$PATH"

usage() {
  cat <<EOF
vast-gates-box.sh <phase> (runs on the box; the Windows side is scripts/remote/vast-gates.mjs)
  setup                 node $NODE_VERSION, base clone, SillyTavern at GATES_ST_COMMIT, Playwright OS deps (idempotent)
  refs                  commit ids the base clone holds at its refs
  receive <id>          stdin = a git bundle for run <id>
  run <id> <sha> [args] detached worker (setsid, survives a dropped ssh) + tail of its log; last line SO_VAST_GATES_EXIT=<n>
  attach <id>           tail a run again
  status                slots, locks, runs
Env: GATES_SLOTS=$SLOTS checkouts (one flock each), GATES_CPUS=$CPUS (taskset), GATES_NICE=$NICE, GATES_ROOT=$G
EOF
}

setup() {
  set -e
  mkdir -p "$G"/{bin,runs,locks,slots,private}
  chmod 700 "$G/private"
  if [ "$("$G/node/bin/node" -v 2>/dev/null)" != "v$NODE_VERSION" ]; then
    local tarball="node-v$NODE_VERSION-linux-x64.tar.xz"
    curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/$tarball" -o "$G/$tarball"
    (cd "$G" && curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt" | grep " $tarball\$" | sha256sum -c -)
    rm -rf "$G/node" && mkdir -p "$G/node" && tar -xJf "$G/$tarball" -C "$G/node" --strip-components=1 && rm "$G/$tarball"
  fi
  [ -d "$BASE/.git" ] || git clone -q "$REPO_URL" "$BASE"
  git -C "$BASE" config core.autocrlf true
  if [ -n "$ST_COMMIT" ] && [ "$(git -C "$ST" rev-parse HEAD 2>/dev/null)" != "$ST_COMMIT" ]; then
    mkdir -p "$ST" && git -C "$ST" init -q && (git -C "$ST" remote add origin "$ST_URL" 2>/dev/null || true)
    git -C "$ST" fetch -q --depth 1 origin "$ST_COMMIT" && git -C "$ST" checkout -q --force FETCH_HEAD
  fi
  command -v taskset >/dev/null && command -v flock >/dev/null && command -v setsid >/dev/null
  echo "node $(node -v), st $(git -C "$ST" rev-parse --short HEAD 2>/dev/null || echo none), private index $([ -f "$PRIVATE" ] && echo present || echo MISSING)"
}

take_slot() {
  local waited=0
  while :; do
    for n in $(seq 0 $((SLOTS - 1))); do
      exec 9>"$G/locks/slot-$n"
      if flock -n 9; then SLOT=$n; return 0; fi
      exec 9>&-
    done
    [ $((waited % 300)) -eq 0 ] && echo "vast-gates: all $SLOTS slot(s) busy, waiting"
    sleep 15; waited=$((waited + 15))
  done
}

prune() {
  find "$G/runs" -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} + 2>/dev/null
  git -C "$BASE" for-each-ref --sort=-creatordate --format='%(refname)' refs/so-gates/ | tail -n +41 | while read -r ref; do git -C "$BASE" update-ref -d "$ref"; done
}

worker() {
  local id="$1" sha="$2"; shift 2
  local dir="$G/runs/$id"
  take_slot
  local wt="$G/slots/$SLOT"
  echo "vast-gates: run $id on slot $SLOT ($wt), cpus $CPUS, nice $NICE, $(nproc) cpu(s) visible to the run: $(taskset -c "$CPUS" nproc)"
  set -e
  if [ -f "$dir/tree.bundle" ]; then git -C "$BASE" fetch -q "$dir/tree.bundle" "+refs/so-gates/$id:refs/so-gates/$id"; rm -f "$dir/tree.bundle"; fi
  if [ -d "$wt/.git" ] || [ -f "$wt/.git" ]; then git -C "$wt" checkout -q --detach --force "$sha"
  else git -C "$BASE" worktree prune; git -C "$BASE" worktree add -q --detach "$wt" "$sha"; fi
  git -C "$wt" clean -fdxq -e node_modules -e .build
  printf '%s\n' "$ST" > "$wt/.st-root"
  mkdir -p "$wt/test/sessions" && cp "$PRIVATE" "$wt/test/sessions/adolion-stories.json" && chmod 600 "$wt/test/sessions/adolion-stories.json"
  local lock; lock="$(sha256sum "$wt/package-lock.json" | cut -d' ' -f1) $(node -v)"
  if [ "$(cat "$wt/node_modules/.so-vast-lock" 2>/dev/null)" != "$lock" ]; then
    echo "vast-gates: npm ci (package-lock or node changed)"
    (cd "$wt" && nice -n "$NICE" taskset -c "$CPUS" npm ci --no-audit --no-fund --loglevel=error && npx playwright install chromium)
    echo "$lock" > "$wt/node_modules/.so-vast-lock"
  fi
  set +e
  echo "vast-gates: $(git -C "$wt" log -1 --format='%h %s') ; npm run gates -- $*"
  (cd "$wt" && exec nice -n "$NICE" taskset -c "$CPUS" npm run gates -- "$@")
  local code=$?
  prune
  echo "$code" > "$dir/exit"
  return "$code"
}

follow() {
  local dir="$G/runs/$1"
  [ -d "$dir" ] || { echo "vast-gates: no run $1"; echo "SO_VAST_GATES_EXIT=2"; return 2; }
  while [ ! -f "$dir/log" ]; do sleep 1; done
  local pid; pid="$(cat "$dir/pid" 2>/dev/null)"
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then tail -n +1 -f --pid="$pid" "$dir/log"; else cat "$dir/log"; fi
  local code; code="$(cat "$dir/exit" 2>/dev/null || echo 3)"
  echo "SO_VAST_GATES_EXIT=$code"
  return "$code"
}

phase="${1:-help}"; [ $# -gt 0 ] && shift
case "$phase" in
  setup) setup ;;
  refs) git -C "$BASE" for-each-ref --format='%(objectname)' ;;
  receive) mkdir -p "$G/runs/$1" && cat > "$G/runs/$1/tree.bundle" ;;
  run)
    id="$1"; mkdir -p "$G/runs/$id"
    setsid nohup bash "$G/bin/vast-gates-box.sh" worker "$@" > "$G/runs/$id/log" 2>&1 < /dev/null &
    echo $! > "$G/runs/$id/pid"
    follow "$id" ;;
  worker) worker "$@" ;;
  attach) follow "$1" ;;
  status)
    for n in $(seq 0 $((SLOTS - 1))); do
      if flock -n "$G/locks/slot-$n" true 2>/dev/null; then echo "slot $n free"; else echo "slot $n BUSY"; fi
    done
    ls -1t "$G/runs" 2>/dev/null | head -10 | while read -r id; do echo "$id exit=$(cat "$G/runs/$id/exit" 2>/dev/null || echo running) $(grep -m1 -E '^gates: (all green|RED)' "$G/runs/$id/log" 2>/dev/null)"; done ;;
  *) usage ;;
esac
