// Claude Chrome Bridge — 익스텐션 백그라운드 (service worker)
// 로컬 브로커(ws://localhost:8766)에 연결하고, 명령을 받아 현재 크롬을 제어한다.
const WS_URL = 'ws://localhost:8766';
let ws = null;
let connected = false;

function setBadge(ok) {
  try {
    chrome.action.setBadgeText({ text: ok ? 'ON' : 'off' });
    chrome.action.setBadgeBackgroundColor({ color: ok ? '#16a34a' : '#9ca3af' });
  } catch {}
}

function connect() {
  try { ws = new WebSocket(WS_URL); } catch (e) { scheduleReconnect(); return; }
  ws.onopen = () => { connected = true; setBadge(true); console.log('[bridge] connected to broker'); };
  ws.onmessage = async (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.type === 'ping') { try { ws.send(JSON.stringify({ type: 'pong' })); } catch {} return; }
    const { id, action, params } = msg;
    try {
      const result = await handle(action, params || {});
      ws.send(JSON.stringify({ id, result }));
    } catch (e) {
      ws.send(JSON.stringify({ id, error: String((e && e.message) || e) }));
    }
  };
  ws.onclose = () => { connected = false; setBadge(false); scheduleReconnect(); };
  ws.onerror = () => { try { ws.close(); } catch {} };
}
function scheduleReconnect() { setTimeout(connect, 3000); }

// keepalive: MV3 service worker가 idle로 죽지 않도록 주기적 ping + alarm
setInterval(() => { if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify({ type: 'ping' })); } catch {} } }, 20000);
chrome.alarms.create('keepalive', { periodInMinutes: 0.4 });
chrome.alarms.onAlarm.addListener(() => { if (!connected) connect(); });
connect();

async function activeTab() {
  let [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!t) { [t] = await chrome.tabs.query({ active: true, currentWindow: true }); }
  if (!t) throw new Error('활성 탭이 없습니다');
  return t;
}
async function resolveTab(p) {
  if (p && p.tabId) { const t = await chrome.tabs.get(p.tabId); return t; }
  return activeTab();
}

// ── 명령 핸들러 ──
async function handle(action, p) {
  switch (action) {
    case 'ping': return { pong: true, connected };

    case 'tabs': {
      const tabs = await chrome.tabs.query({});
      return { tabs: tabs.map((t) => ({ id: t.id, url: t.url, title: t.title, active: t.active, windowId: t.windowId })) };
    }

    case 'activeTab': {
      const t = await activeTab();
      return { id: t.id, url: t.url, title: t.title };
    }

    case 'navigate': {
      const t = await resolveTab(p);
      await chrome.tabs.update(t.id, { url: p.url });
      return { ok: true, tabId: t.id, url: p.url };
    }

    case 'screenshot': {
      const t = await resolveTab(p);
      if (t.active === false) await chrome.tabs.update(t.id, { active: true });
      const dataUrl = await chrome.tabs.captureVisibleTab(t.windowId, { format: 'png' });
      return { screenshotBase64: dataUrl.split(',')[1], url: t.url, title: t.title };
    }

    case 'getText': {
      const t = await resolveTab(p);
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: t.id, allFrames: !!p.allFrames },
        func: (sel) => { const el = sel ? document.querySelector(sel) : document.body; return el ? el.innerText : null; },
        args: [p.selector || null],
      });
      return { text: result };
    }

    case 'getHTML': {
      const t = await resolveTab(p);
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: t.id },
        func: (sel) => { const el = sel ? document.querySelector(sel) : document.documentElement; return el ? el.outerHTML : null; },
        args: [p.selector || null],
      });
      return { html: result };
    }

    case 'query': {
      // 셀렉터에 매칭되는 요소들의 요약(텍스트/위치/속성)
      const t = await resolveTab(p);
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: t.id },
        func: (sel, limit) => {
          const els = [...document.querySelectorAll(sel)].slice(0, limit || 30);
          return els.map((el, i) => {
            const r = el.getBoundingClientRect();
            return { i, tag: el.tagName.toLowerCase(), text: (el.innerText || '').slice(0, 120), id: el.id || undefined,
              cls: el.className || undefined, href: el.href || undefined, rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } };
          });
        },
        args: [p.selector, p.limit || 30],
      });
      return { matches: result };
    }

    case 'click': {
      const t = await resolveTab(p);
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: t.id },
        func: (sel, idx) => {
          const els = document.querySelectorAll(sel);
          const el = els[idx || 0];
          if (!el) return 'not found';
          el.scrollIntoView({ block: 'center' });
          el.click();
          return 'clicked';
        },
        args: [p.selector, p.index || 0],
      });
      return { result };
    }

    case 'type': {
      const t = await resolveTab(p);
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: t.id },
        func: (sel, val) => {
          const el = document.querySelector(sel);
          if (!el) return 'not found';
          el.focus();
          const setter = Object.getOwnPropertyDescriptor(el.__proto__, 'value') || {};
          if (setter.set) setter.set.call(el, val); else el.value = val;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return 'typed';
        },
        args: [p.selector, p.value || ''],
      });
      return { result };
    }

    case 'scroll': {
      const t = await resolveTab(p);
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: t.id },
        func: (sel, dy) => { if (sel) { const el = document.querySelector(sel); if (el) el.scrollIntoView({ block: 'center' }); return 'scrolledTo'; } window.scrollBy(0, dy || 600); return 'scrolledBy'; },
        args: [p.selector || null, p.dy || 600],
      });
      return { result };
    }

    case 'eval': {
      const t = await resolveTab(p);
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: t.id }, world: p.world || 'MAIN',
        func: (code) => { try { const v = eval(code); return typeof v === 'object' ? JSON.stringify(v) : String(v); } catch (e) { return 'ERR: ' + e.message; } },
        args: [p.code || 'null'],
      });
      return { value: result };
    }

    case 'network': return await networkCapture(p);

    default: throw new Error('알 수 없는 action: ' + action);
  }
}

// ── chrome.debugger 기반 네트워크 캡처 ──
async function networkCapture(p) {
  const t = await resolveTab(p);
  const target = { tabId: t.id };
  const durationMs = p.durationMs || 4000;
  const requests = [];
  const respMeta = {};
  const listener = (src, method, params) => {
    if (src.tabId !== t.id) return;
    if (method === 'Network.requestWillBeSent') {
      requests.push({ requestId: params.requestId, url: params.request.url, method: params.request.method, type: params.type });
    } else if (method === 'Network.responseReceived') {
      respMeta[params.requestId] = { status: params.response.status, mimeType: params.response.mimeType };
    }
  };
  chrome.debugger.onEvent.addListener(listener);
  await chrome.debugger.attach(target, '1.3');
  try {
    await chrome.debugger.sendCommand(target, 'Network.enable', {});
    if (p.reload) await chrome.debugger.sendCommand(target, 'Page.reload', {});
    await new Promise((r) => setTimeout(r, durationMs));
    let out = requests.map((r) => ({ ...r, ...(respMeta[r.requestId] || {}) }));
    if (p.urlFilter) out = out.filter((r) => r.url.includes(p.urlFilter));
    if (p.types) out = out.filter((r) => p.types.includes(r.type));
    if (p.withBody) {
      for (const r of out.slice(0, p.maxBodies || 8)) {
        try {
          const b = await chrome.debugger.sendCommand(target, 'Network.getResponseBody', { requestId: r.requestId });
          let body = b.base64Encoded ? atob(b.body) : b.body || '';
          r.body = body.slice(0, p.bodyLimit || 20000);
        } catch { r.body = '<unavailable>'; }
      }
    }
    return { count: out.length, requests: out };
  } finally {
    chrome.debugger.onEvent.removeListener(listener);
    try { await chrome.debugger.detach(target); } catch {}
  }
}
