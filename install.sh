#!/usr/bin/env bash
# Claude Chrome Bridge 설치 스크립트
# 1) broker npm 의존성 설치  2) Claude Code 스킬 복사
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")" && pwd)"
SKILL_DST="$HOME/.claude/skills/chrome-bridge"

echo "== Claude Chrome Bridge 설치 =="

# 0) node 확인
if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: node가 없습니다. https://nodejs.org 에서 설치 후 다시 실행하세요." >&2
  exit 1
fi

# 1) broker 의존성
echo "[1/2] broker 의존성 설치..."
(cd "$REPO_DIR/broker" && npm install --silent)

# 2) Claude Code 스킬 복사
echo "[2/2] Claude Code 스킬 복사 → $SKILL_DST"
mkdir -p "$SKILL_DST"
cp "$REPO_DIR/skill/chrome-bridge/SKILL.md" "$REPO_DIR/skill/chrome-bridge/ensure-broker.sh" "$SKILL_DST/"
chmod +x "$SKILL_DST/ensure-broker.sh" "$REPO_DIR/cli/bridge.sh"

cat <<EOF

✅ 설치 완료!

남은 수동 단계 (1회):
  1. 크롬 주소창에 chrome://extensions 입력
  2. 우측 상단 "개발자 모드" ON
  3. "압축해제된 확장 프로그램을 로드합니다" 클릭
  4. $REPO_DIR/extension 폴더 선택

사용:
  - Claude Code에서: /chrome-bridge  (상태 점검·브로커 자동 기동)
  - 터미널에서:      $REPO_DIR/cli/bridge.sh health

주의: 이 레포를 ~/claude-chrome-bridge 가 아닌 곳에 클론했다면,
스킬 실행 전에  export BRIDGE_DIR="$REPO_DIR"  를 셸 프로필에 추가하세요.
EOF
