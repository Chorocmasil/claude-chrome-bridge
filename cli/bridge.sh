#!/usr/bin/env bash
# Claude Chrome Bridge — CLI 헬퍼
# 사용법:
#   bridge.sh health
#   bridge.sh tabs
#   bridge.sh screenshot                 # → /tmp/claude-chrome-bridge/shot-*.png 경로 반환
#   bridge.sh navigate '{"url":"https://example.com"}'
#   bridge.sh getText '{"selector":"main"}'
#   bridge.sh click '{"selector":"button.login"}'
#   bridge.sh type '{"selector":"#email","value":"a@b.com"}'
#   bridge.sh eval '{"code":"location.href"}'
#   bridge.sh network '{"urlFilter":"/api/","withBody":true,"durationMs":5000}'
set -euo pipefail
PORT="${BRIDGE_HTTP_PORT:-8765}"
# BRIDGE_HOST: 브로커가 다른 호스트에 있을 때만 지정 (예: WSL에서 Windows 브로커 접속).
HOST="${BRIDGE_HOST:-127.0.0.1}"
BASE="http://${HOST}:${PORT}"
ACTION="${1:-}"
PARAMS="${2:-{}}"

if [ -z "$ACTION" ]; then
  echo "usage: bridge.sh <action> [json-params]  (actions: health tabs activeTab navigate screenshot getText getHTML query click type scroll eval network)" >&2
  exit 1
fi

if [ "$ACTION" = "health" ]; then
  curl -s "${BASE}/health"; echo; exit 0
fi

curl -s -X POST "${BASE}/cmd" -H 'content-type: application/json' \
  -d "{\"action\":\"${ACTION}\",\"params\":${PARAMS}}"
echo
