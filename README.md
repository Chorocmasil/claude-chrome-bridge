# Claude Chrome Bridge

**English** | [한국어](#한국어)

A bridge that lets Claude Code read and control the Chrome you already use, with your logged-in sessions intact.

Tools like the chrome-devtools MCP start a separate browser instance, so they cannot share your logins. This bridge installs an extension in your everyday Chrome instead, so the agent works on sites where you are already signed in.

```
[Claude Code] --HTTP :8765--> [broker (node)] --WS :8766--> [Chrome extension, MV3]
```

- `extension/`: Chrome extension. Takes commands and uses `chrome.tabs`, `scripting` and `debugger` to capture the screen, act on the DOM and record network traffic.
- `broker/`: local gateway (Node). Relays between Claude (HTTP) and the extension (WebSocket). Screenshots are saved to `/tmp/claude-chrome-bridge/`.
- `cli/bridge.sh`: one-line helper for sending commands from a terminal or from Claude.
- `skill/chrome-bridge/`: a Claude Code skill (`/chrome-bridge`) that starts the broker and wraps the commands.

## Quick start

Requirements: Node.js 18 or later, Chrome, and Claude Code if you want the skill.

```bash
git clone https://github.com/Chorocmasil/claude-chrome-bridge.git ~/claude-chrome-bridge
cd ~/claude-chrome-bridge && ./install.sh
```

Then open `chrome://extensions`, turn on Developer mode, choose "Load unpacked", and select `~/claude-chrome-bridge/extension`. The badge shows ON when the broker is connected.

In Claude Code:

```
/chrome-bridge                # status check (starts the broker)
/chrome-bridge screenshot     # capture the current tab
```

From a terminal:

```bash
B=~/claude-chrome-bridge/cli/bridge.sh
$B health                                   # broker and extension status
$B tabs                                     # list open tabs
$B screenshot                               # capture the current tab to a PNG
$B navigate '{"url":"https://example.com"}'
$B getText '{"selector":"main"}'
$B click   '{"selector":"button.signin"}'
$B type    '{"selector":"#email","value":"a@b.com"}'
$B network '{"urlFilter":"/api/","withBody":true,"durationMs":5000}'
```

## Commands

`health`, `tabs`, `activeTab`, `navigate`, `screenshot`, `getText`, `getHTML`, `query`, `click`, `type`, `scroll`, `eval`, `network`. Parameters are listed in the table in the Korean section below.

## Security

- The extension has `<all_urls>` host permissions and the `debugger` permission, so it can read and control every site in that Chrome profile. Use it only on a machine you trust.
- The broker binds to `127.0.0.1` by default, so other computers cannot reach it. Other programs on the same computer can still send commands to port 8765, so do not use it on a shared PC.
- While `debugger` is in use, Chrome shows a "this extension is debugging" banner. That is expected.
- The agent acts inside your logged-in sessions. Check the scope of what you ask it to do.

## License

MIT

---

## 한국어

Claude Code가 **당신이 평소 쓰는 크롬**(로그인 세션 그대로)의 화면·DOM·네트워크를 읽고 직접 컨트롤할 수 있게 하는 브리지입니다.

`chrome-devtools MCP` 같은 도구는 별도 브라우저 인스턴스를 띄워서 로그인 세션을 공유하지 못합니다. 이 브리지는 **실사용 크롬에 익스텐션을 설치**해, 이미 로그인된 사이트를 그대로 제어합니다.

## 구조

```
[Claude Code] ──HTTP :8765──> [broker(node)] ──WS :8766──> [Chrome Extension MV3]
   bridge.sh/curl               게이트웨이                  background.js (현재 크롬 제어)
```

- **extension/** — 크롬 익스텐션. 명령을 받아 `chrome.tabs/scripting/debugger`로 화면 캡처·DOM 조작·네트워크 캡처 수행
- **broker/** — 로컬 게이트웨이(node). Claude(HTTP) ↔ 익스텐션(WebSocket) 중계. 스크린샷은 `/tmp/claude-chrome-bridge/shot-*.png`로 저장
- **cli/bridge.sh** — 터미널/Claude에서 한 줄로 명령 보내는 헬퍼
- **skill/chrome-bridge/** — Claude Code용 스킬(`/chrome-bridge`). 브로커 자동 기동 + 명령 wrapper

## 설치 (5분)

### 0) 준비물
- Node.js (v18+)
- Chrome
- Claude Code (스킬을 쓸 경우)

### 1) 자동 설치

```bash
git clone https://github.com/Chorocmasil/claude-chrome-bridge.git ~/claude-chrome-bridge
cd ~/claude-chrome-bridge && ./install.sh
```

`install.sh`가 하는 일:
1. `broker/`에 npm 의존성 설치
2. 스킬을 `~/.claude/skills/chrome-bridge/`로 복사 (Claude Code에서 `/chrome-bridge` 사용 가능)

### 2) 크롬에 익스텐션 로드 (1회, 수동)

1. 크롬 주소창에 `chrome://extensions` 입력
2. 우측 상단 **개발자 모드** ON
3. **압축해제된 확장 프로그램을 로드합니다** 클릭
4. `~/claude-chrome-bridge/extension` 폴더 선택
5. 아이콘 배지가 **ON**(초록)이면 브로커 연결 성공 (브로커가 꺼져 있으면 'off' — 정상, 아래 3번 후 자동 연결됨)

### 3) 사용

Claude Code에서:
```
/chrome-bridge                # 상태 점검 (브로커 자동 기동)
/chrome-bridge screenshot     # 현재 탭 캡처
```

터미널에서 직접:
```bash
B=~/claude-chrome-bridge/cli/bridge.sh
$B health                                   # 브로커/익스텐션 연결 상태
$B tabs                                     # 열린 탭 목록
$B screenshot                               # 현재 탭 캡처 → png 경로
$B navigate '{"url":"https://example.com"}'
$B getText '{"selector":"main"}'            # 텍스트 추출
$B query   '{"selector":"button"}'          # 요소 목록(텍스트/위치)
$B click   '{"selector":"button.signin"}'
$B type    '{"selector":"#email","value":"a@b.com"}'
$B eval    '{"code":"document.title"}'
$B network '{"urlFilter":"/api/","withBody":true,"durationMs":5000}'  # API 요청/응답 캡처
```

> 브로커를 수동으로 띄우려면: `cd ~/claude-chrome-bridge/broker && node broker.js`
> (스킬을 쓰면 `ensure-broker.sh`가 자동으로 백그라운드 기동해 줍니다.)

## 지원 명령

| action | 설명 | 주요 params |
|---|---|---|
| `health` | 브로커/익스텐션 연결 | — |
| `tabs` / `activeTab` | 탭 목록 / 활성 탭 | — |
| `navigate` | URL 이동 | `url`, `tabId?` |
| `screenshot` | 화면 PNG 캡처 | `tabId?` |
| `getText` / `getHTML` | 텍스트/HTML 추출 | `selector?` |
| `query` | 셀렉터 매칭 요소 요약 | `selector`, `limit?` |
| `click` | 클릭 | `selector`, `index?` |
| `type` | 입력 | `selector`, `value` |
| `scroll` | 스크롤 | `selector?` 또는 `dy?` |
| `eval` | 페이지 JS 실행 | `code`, `world?` |
| `network` | 네트워크 요청/응답 캡처 | `urlFilter?`, `withBody?`, `durationMs?`, `reload?` |

## 트러블슈팅

| 증상 | 원인 / 해결 |
|---|---|
| 배지가 계속 'off' | 브로커 미기동. `/chrome-bridge` 실행하거나 `node broker/broker.js` |
| `extension not connected` | `chrome://extensions`에서 익스텐션 ON 확인 |
| 스크린샷이 안 옴 | `tail /tmp/claude-chrome-bridge/broker.log` |
| 포트 충돌 | `BRIDGE_HTTP_PORT` / `BRIDGE_WS_PORT` env로 재정의 후 재기동 |

## 환경변수

| 변수 | 기본값 | 용도 |
|---|---|---|
| `BRIDGE_HTTP_PORT` / `BRIDGE_WS_PORT` | 8765 / 8766 | 포트 변경 |
| `BRIDGE_HOST` | `127.0.0.1` | **CLI가 접속할** 브로커 주소. 브로커가 다른 호스트에 있을 때만 지정 (예: WSL에서 Windows 브로커) |
| `BRIDGE_BIND` | `127.0.0.1` | **브로커가 바인딩할** 주소. `0.0.0.0`으로 열면 같은 네트워크의 다른 기기도 접근 가능 — 필요할 때만 |
| `BRIDGE_OUT_DIR` | `/tmp/claude-chrome-bridge` | 스크린샷·로그 저장 위치 |

### Windows(WSL2)에서 쓰기

WSL 안에서 브로커를 띄우고 Windows 크롬 익스텐션을 붙이는 구성은 **검증되지 않았습니다.** 안 되면 ① Windows 11의 WSL 미러 네트워킹(`.wslconfig`에 `networkingMode=mirrored`)을 켜거나, ② 브로커를 Windows 네이티브 node로 `BRIDGE_BIND=0.0.0.0` 실행하고 WSL 쪽에서 `BRIDGE_HOST=$(ip route show default | awk '{print $3}')`로 접속하세요.

## 보안 — 꼭 읽으세요

- 익스텐션은 `host_permissions: <all_urls>` + `debugger` 권한을 가집니다. **모든 사이트의 화면/네트워크/입력을 제어**할 수 있으니, 본인이 신뢰하는 로컬 환경에서만 쓰세요.
- 브로커는 `127.0.0.1`에만 바인딩되어 외부(다른 컴퓨터)에서는 접근할 수 없습니다. 단, 같은 컴퓨터의 다른 프로그램은 `:8765`로 명령을 보낼 수 있습니다 — 공용 PC에서는 쓰지 마세요.
- `debugger` 사용 중에는 크롬 상단에 "이 확장 프로그램이 디버깅 중" 배너가 뜹니다(정상 동작).
- 로그인된 세션 그대로 제어되므로, Claude에게 시키는 작업 범위를 항상 확인하세요.

## 라이선스

MIT
