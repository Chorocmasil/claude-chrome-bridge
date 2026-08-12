// Claude Chrome Bridge — 로컬 브로커
// Claude(Bash/curl) ── HTTP :8765 ──> [broker] ── WS :8766 ──> Chrome Extension
// 익스텐션이 WS로 연결하고, Claude는 HTTP POST /cmd 로 명령을 보낸다.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const HTTP_PORT = Number(process.env.BRIDGE_HTTP_PORT || 8765);
const WS_PORT = Number(process.env.BRIDGE_WS_PORT || 8766);
const OUT_DIR = process.env.BRIDGE_OUT_DIR || '/tmp/claude-chrome-bridge';
// 기본은 127.0.0.1(외부 차단). WSL↔Windows처럼 다른 호스트에서 붙어야 할 때만 0.0.0.0으로 연다.
const BIND = process.env.BRIDGE_BIND || '127.0.0.1';
fs.mkdirSync(OUT_DIR, { recursive: true });

let extSocket = null;
let seq = 0;
const pending = new Map(); // id -> {resolve, timer}

// ── WS 서버 (익스텐션 측) ──
const wss = new WebSocketServer({ port: WS_PORT });
wss.on('connection', (ws) => {
  extSocket = ws;
  log(`extension connected (ws :${WS_PORT})`);
  ws.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(data.toString()); } catch { return; }
    if (msg.type === 'ping' || msg.type === 'pong') return;
    const p = pending.get(msg.id);
    if (p) { clearTimeout(p.timer); pending.delete(msg.id); p.resolve(msg); }
  });
  ws.on('close', () => { if (extSocket === ws) extSocket = null; log('extension disconnected'); });
  ws.on('error', () => {});
});

function sendCmd(action, params, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    if (!extSocket || extSocket.readyState !== 1) return reject(new Error('extension not connected — 크롬에서 익스텐션이 로드/활성인지 확인'));
    const id = ++seq;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('command timeout')); }, timeoutMs);
    pending.set(id, { resolve, timer });
    extSocket.send(JSON.stringify({ id, action, params: params || {} }));
  });
}

// ── HTTP 서버 (Claude 측) ──
const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, extConnected: !!(extSocket && extSocket.readyState === 1) }));
  }
  if (req.method === 'POST' && req.url === '/cmd') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      let cmd;
      try { cmd = JSON.parse(body || '{}'); } catch { res.writeHead(400); return res.end('{"error":"bad json"}'); }
      try {
        const reply = await sendCmd(cmd.action, cmd.params, cmd.timeoutMs);
        if (reply.error) { res.writeHead(502, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: reply.error })); }
        const result = reply.result || {};
        // 스크린샷 base64 → 파일로 저장하고 경로 반환 (Claude가 Read로 이미지 확인)
        if (result.screenshotBase64) {
          const file = path.join(OUT_DIR, `shot-${Date.now()}.png`);
          fs.writeFileSync(file, Buffer.from(result.screenshotBase64, 'base64'));
          result.screenshotFile = file;
          delete result.screenshotBase64;
        }
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(result));
      } catch (e) {
        res.writeHead(502, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: String((e && e.message) || e) }));
      }
    });
    return;
  }
  res.writeHead(404); res.end('not found');
});

server.listen(HTTP_PORT, BIND, () => {
  log(`HTTP ${BIND}:${HTTP_PORT}  |  WS :${WS_PORT}  |  out=${OUT_DIR}`);
  if (BIND !== '127.0.0.1') log(`주의: ${BIND} 로 바인딩 — 같은 네트워크의 다른 기기도 접근할 수 있습니다.`);
  log('대기 중… 크롬에서 Claude Chrome Bridge 익스텐션을 로드하세요.');
});

function log(m) { process.stdout.write(`[broker ${new Date().toISOString()}] ${m}\n`); }
