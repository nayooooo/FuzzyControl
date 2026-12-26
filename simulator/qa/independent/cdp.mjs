
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PORT = 9224;
export const QA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SIM_DIR = path.resolve(QA_DIR, '..');
export const PAGE_URL = pathToFileURL(path.join(SIM_DIR, 'index.html')).href;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function connect() {
  const res = await fetch('http://127.0.0.1:' + PORT + '/json/new?about:blank', { method: 'PUT' });
  const target = await res.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let seq = 0;
  const pending = new Map();
  const listeners = new Map();
  const events = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
      else p.resolve(msg.result);
    } else if (msg.method) {
      events.push({ method: msg.method, params: msg.params });
      const arr = listeners.get(msg.method);
      if (arr) for (const fn of arr.slice()) { try { fn(msg.params); } catch (e) { console.error('listener err', e); } }
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const i = ++seq; pending.set(i, { resolve, reject });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const on = (method, fn) => { if (!listeners.has(method)) listeners.set(method, []); listeners.get(method).push(fn); };
  const once = (method, timeoutMs = 15000) => new Promise((resolve, reject) => {
    const arr = listeners.get(method) || []; listeners.set(method, arr);
    const t = setTimeout(() => { const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1); reject(new Error('timeout waiting ' + method)); }, timeoutMs);
    const fn = (p) => { clearTimeout(t); const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1); resolve(p); };
    arr.push(fn);
  });

  const diagnostics = { console: [], exceptions: [], logEntries: [], responses: [], loadingFailed: [], requests: [] };
  on('Runtime.consoleAPICalled', (p) => diagnostics.console.push({ type: p.type, args: (p.args || []).map((a) => a.value !== undefined ? String(a.value) : (a.description || a.type)), ts: Date.now() }));
  on('Runtime.exceptionThrown', (p) => diagnostics.exceptions.push({ text: p.exceptionDetails && (p.exceptionDetails.exception && p.exceptionDetails.exception.description || p.exceptionDetails.text), url: p.exceptionDetails && p.exceptionDetails.url, line: p.exceptionDetails && p.exceptionDetails.lineNumber, ts: Date.now() }));
  on('Log.entryAdded', (p) => diagnostics.logEntries.push({ level: p.entry.level, text: p.entry.text, url: p.entry.url, ts: Date.now() }));
  on('Network.responseReceived', (p) => diagnostics.responses.push({ url: p.response.url, status: p.response.status, mimeType: p.response.mimeType, type: p.type, fromDiskCache: p.response.fromDiskCache, ts: Date.now() }));
  on('Network.loadingFailed', (p) => diagnostics.loadingFailed.push({ errorText: p.errorText, canceled: p.canceled, type: p.type, ts: Date.now() }));
  on('Network.requestWillBeSent', (p) => diagnostics.requests.push({ url: p.request.url, type: p.type, ts: Date.now() }));

  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('PAGE EVAL FAILED: ' + (d.exception && d.exception.description || d.text) + ' :: ' + expression.slice(0, 300));
    }
    return r.result ? r.result.value : undefined;
  };

  const client = {
    targetId: target.id, ws, send, on, once, events, diagnostics, evaluate,

    async enable() {
      await send('Page.enable');
      await send('Runtime.enable');
      await send('Log.enable');
      await send('Network.enable');
      await send('Accessibility.enable');
    },

    async viewport(width, height, { mobile = false, dpr = 1, touch = false } = {}) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile, screenWidth: width, screenHeight: height });
      if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
      else await send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await sleep(200);
    },

    async goto(url, { waitReady = true } = {}) {
      const load = once('Page.loadEventFired', 20000);
      const r = await send('Page.navigate', { url });
      if (r.errorText) throw new Error('navigate error: ' + r.errorText);
      await load.catch(() => {});
      for (let i = 0; i < 200; i++) {
        try { if ((await evaluate('document.readyState')) === 'complete') break; } catch (e) {}
        await sleep(25);
      }
      if (waitReady) await client.waitFor('!!(window.__fuzzyWash && window.__fuzzyWash.surfaceState && window.__fuzzyWash.surfaceState.ready)', 20000);
      await sleep(120);
    },

    async reload(opts = {}) { await client.goto(client.currentUrl || PAGE_URL, opts); },

    async waitFor(expr, timeoutMs = 8000, intervalMs = 40) {
      const t0 = Date.now();
      while (Date.now() - t0 < timeoutMs) {
        try { if (await evaluate(expr)) return true; } catch (e) {}
        await sleep(intervalMs);
      }
      throw new Error('waitFor timeout: ' + expr);
    },

    async shot(fileName, { fullPage = false, clip = null } = {}) {
      let params = { format: 'png', fromSurface: true };
      if (fullPage) {
        const m = await send('Page.getLayoutMetrics');
        const size = m.cssContentSize || m.contentSize;
        params = { format: 'png', fromSurface: true, captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(size.width), height: Math.ceil(size.height), scale: 1 } };
      } else if (clip) {
        params = { format: 'png', fromSurface: true, captureBeyondViewport: true, clip: { ...clip, scale: 1 } };
      }
      const r = await send('Page.captureScreenshot', params);
      const dest = path.join(QA_DIR, fileName);
      fs.writeFileSync(dest, Buffer.from(r.data, 'base64'));
      return { file: 'simulator/qa/' + fileName, bytes: fs.statSync(dest).size };
    },

    async rect(selector) {
      return await evaluate('(function(){var el=document.querySelector(' + JSON.stringify(selector) + '); if(!el) return null; el.scrollIntoView({block:"center",inline:"center"}); var r=el.getBoundingClientRect(); return {x:r.left,y:r.top,w:r.width,h:r.height,text:(el.innerText||"").slice(0,80)};})()');
    },

    async click(selector, { scroll = true } = {}) {
      if (scroll) {
        await evaluate('(function(){var el=document.querySelector(' + JSON.stringify(selector) + '); if(el) el.scrollIntoView({block:"center",inline:"center",behavior:"instant"}); return !!el;})()');
        await sleep(180);
      }
      let r = await evaluate('(function(){var el=document.querySelector(' + JSON.stringify(selector) + '); if(!el) return null; var b=el.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2,w:b.width,h:b.height};})()');
      if (!r) throw new Error('click: no element ' + selector);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
      await sleep(60);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(100);
      return r;
    },

    async key(key, { code, vk, modifiers = 0 } = {}) {
      const base = { key, code: code || key, windowsVirtualKeyCode: vk || 0, nativeVirtualKeyCode: vk || 0, modifiers };
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
      await sleep(40);
    },

    async mouseMove(x, y, buttons = 0) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: buttons ? 'left' : 'none', buttons });
      await sleep(50);
    },

    async close() {
      try { ws.close(); } catch (e) {}
      try { await fetch('http://127.0.0.1:' + PORT + '/json/close/' + target.id); } catch (e) {}
    }
  };
  return client;
}

export function attachDiagnostics(client, sink) {
  sink.console = client.diagnostics.console;
  return sink;
}
