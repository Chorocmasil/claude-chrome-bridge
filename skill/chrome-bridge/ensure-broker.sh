#!/usr/bin/env bash
# Claude Chrome Bridge broker 기동 보장 헬퍼.
# - broker가 살아 있으면 그대로 통과
# - 죽어 있으면 nohup으로 백그라운드 기동 후 health 대기
# - 출력: status=alive|started|failed, ext_connected=true|false, pid=<n>, log=<path>
set -euo pipefail

BRIDGE_DIR="${BRIDGE_DIR:-$HOME/claude-chrome-bridge}"
HTTP_PORT="${BRIDGE_HTTP_PORT:-8765}"
RUN_DIR="${BRIDGE_OUT_DIR:-/tmp/claude-chrome-bridge}"
PID_FILE="$RUN_DIR/broker.pid"
LOG_FILE="$RUN_DIR/broker.log"

mkdir -p "$RUN_DIR"

HEALTH_HOST="${BRIDGE_HOST:-127.0.0.1}"

health_json() {
  curl -s --max-time 1 "http://${HEALTH_HOST}:${HTTP_PORT}/health" 2>/dev/null
}

report() {
  local status="$1" pid="${2:-}" health="${3:-}"
  local ext="false"
  if [ -n "$health" ]; then
    case "$health" in *'"extConnected":true'*) ext="true" ;; esac
  fi
  echo "status=$status ext_connected=$ext pid=${pid:-?} log=$LOG_FILE"
}

# 1) 이미 살아 있나?
H=$(health_json || true)
if [ -n "$H" ]; then
  PID=""
  [ -f "$PID_FILE" ] && PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  report "alive" "$PID" "$H"
  exit 0
fi

# 2) 잔여 PID 파일 정리
if [ -f "$PID_FILE" ]; then
  STALE_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [ -n "$STALE_PID" ] && kill -0 "$STALE_PID" 2>/dev/null; then
    kill "$STALE_PID" 2>/dev/null || true
    sleep 0.3
  fi
  rm -f "$PID_FILE"
fi

# 3) 의존성 체크
if [ ! -d "$BRIDGE_DIR/broker" ]; then
  echo "ERROR: broker dir not found at $BRIDGE_DIR/broker" >&2
  report "failed"
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: node not found in PATH" >&2
  report "failed"
  exit 1
fi
if [ ! -d "$BRIDGE_DIR/broker/node_modules" ]; then
  echo "INFO: installing broker deps (one-time)..." >&2
  (cd "$BRIDGE_DIR/broker" && npm install >>"$LOG_FILE" 2>&1)
fi

# 4) 기동
cd "$BRIDGE_DIR/broker"
nohup node broker.js >>"$LOG_FILE" 2>&1 &
NEW_PID=$!
echo "$NEW_PID" > "$PID_FILE"
disown "$NEW_PID" 2>/dev/null || true

# 5) health 대기 (최대 ~3s)
for _ in 1 2 3 4 5 6 7 8 9 10; do
  H=$(health_json || true)
  if [ -n "$H" ]; then
    report "started" "$NEW_PID" "$H"
    exit 0
  fi
  sleep 0.3
done

echo "ERROR: broker failed to become healthy — tail $LOG_FILE" >&2
report "failed" "$NEW_PID"
exit 1
