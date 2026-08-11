# /chrome-bridge — Claude Chrome Bridge 자동 기동 + 명령 wrapper

`~/claude-chrome-bridge` 브로커를 자동 기동하고 `bridge.sh`를 한 줄로 호출하기 위한 스킬.
세션마다 `node broker.js`를 직접 실행하던 번거로움을 제거한다.

## 구조 (참고)
```
[Claude/Skill]  ──  ensure-broker.sh  ──>  broker(node, :8765 HTTP / :8766 WS)  ──>  Chrome Extension
                                              └ /health (extConnected)            └ background.js (자동 재연결)
```

- broker는 `127.0.0.1`에만 바인딩. health endpoint: `GET http://127.0.0.1:8765/health`.
- 익스텐션이 Chrome에 로드되어 있으면 broker 기동 시 자동으로 WS 연결.
- 익스텐션이 꺼져 있으면 `ext_connected=false`로 반환 — 그땐 사용자에게 익스텐션 ON을 안내.

## ARGUMENTS 처리

`ARGUMENTS`는 세 가지 형태:

| 형태 | 의미 | 처리 |
|---|---|---|
| 비어 있음 또는 `status` / `health` | 상태만 점검 | `ensure-broker.sh` 실행 → 결과 한 줄 요약 보고 |
| `stop` | broker 종료 | `/tmp/claude-chrome-bridge/broker.pid`의 PID kill, PID 파일 삭제 |
| 그 외 모든 입력 | bridge.sh 명령 | `ensure-broker.sh` 먼저 실행해 broker 보장 → `~/claude-chrome-bridge/cli/bridge.sh <args>` 호출 |

> bridge.sh의 인자 패턴은 `<action> [<json-params>]`. 사용자가 `screenshot`, `navigate '{"url":"..."}'`, `click '{"selector":"button"}'` 같은 형태로 그대로 넘긴다.

## 실행 단계 (Claude 동작 규약)

1. **broker 보장**
   ```bash
   bash ~/.claude/skills/chrome-bridge/ensure-broker.sh
   ```
   출력 예시:
   ```
   status=alive ext_connected=true pid=12345 log=/tmp/claude-chrome-bridge/broker.log
   ```
   - `ext_connected=false`면 사용자에게 "Chrome에서 Claude Chrome Bridge 익스텐션이 켜져 있는지 확인" 안내. 그래도 broker는 살아 있어 명령은 큐잉됨.

2. **ARGUMENTS 분기**
   - 비어 있거나 `status` / `health`: 1번 결과를 한 줄로 보고하고 종료.
   - `stop`: 아래 종료 절차 실행.
   - 그 외: `~/claude-chrome-bridge/cli/bridge.sh <ARGUMENTS>` 호출하고 그 응답(JSON)을 사용자에게 보여준다. 스크린샷 경로(`screenshotFile`)가 응답에 있으면 `Read`로 열어서 확인.

3. **종료 절차 (`stop`)**
   ```bash
   PID_FILE=/tmp/claude-chrome-bridge/broker.pid
   if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
     kill "$(cat "$PID_FILE")" && rm -f "$PID_FILE" && echo "broker stopped"
   else
     echo "broker not running"
   fi
   ```

## 사용 예

```
/chrome-bridge                                    # 상태 점검
/chrome-bridge screenshot                         # 현재 탭 캡처 → png 경로
/chrome-bridge navigate '{"url":"https://example.com"}'
/chrome-bridge query '{"selector":"button"}'
/chrome-bridge click '{"selector":"button.signin"}'
/chrome-bridge eval '{"code":"document.title"}'
/chrome-bridge network '{"urlFilter":"/api/","withBody":true,"durationMs":5000}'
/chrome-bridge stop                               # broker 종료
```

## 트러블슈팅

| 증상 | 원인 / 해결 |
|---|---|
| `status=failed` | `~/claude-chrome-bridge/broker` 부재 또는 node 없음. README 1회 설치 단계 확인 |
| `ext_connected=false`가 지속 | Chrome에서 익스텐션이 비활성/언로드. `chrome://extensions`에서 ON. 아이콘 배지 'ON' 확인 |
| `extension not connected — 크롬에서 익스텐션이 로드/활성인지 확인` | 위와 동일 |
| 스크린샷이 안 옴 | broker 로그 확인: `tail /tmp/claude-chrome-bridge/broker.log` |
| 포트 충돌 | `BRIDGE_HTTP_PORT` / `BRIDGE_WS_PORT` env로 재정의 후 재기동 |

## 보안 메모

- `extension/manifest.json`은 `<all_urls>` + `debugger` 권한을 가짐. **모든 사이트의 화면/네트워크/입력을 조작 가능**. 신뢰하는 로컬 환경에서만 사용.
- broker는 `127.0.0.1` 바인딩이라 외부 접근은 차단되지만, 같은 머신의 다른 프로세스는 누구나 `:8765`에 명령 보낼 수 있음 — 멀티유저 환경에서는 주의.
- `debugger` 사용 중에는 Chrome 상단에 "이 확장 프로그램이 디버깅 중" 배너가 표시됨(정상).
