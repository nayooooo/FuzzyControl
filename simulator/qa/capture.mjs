import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const qaDir = path.dirname(fileURLToPath(import.meta.url));
const simDir = path.resolve(qaDir, '..');
const simUrl = 'file:///' + simDir.replace(/\\/g, '/') + '/';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9400 + Math.floor(Math.random() * 300);
const PROFILE = path.join(os.tmpdir(), 'edge-washerart-qa-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const report = { startedAt: new Date().toISOString(), screenshots: [], tests: {}, consoleErrors: [] };
let ws = null, seq = 0;
const pending = new Map();

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evalJS(expression, awaitPromise = true) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, userGesture: false });
  if (r.exceptionDetails) {
    throw new Error('page eval failed: ' + JSON.stringify(r.exceptionDetails).slice(0, 1200));
  }
  return r.result ? r.result.value : undefined;
}

function inPage(fn, ...args) {
  const argSrc = args.map((a) => JSON.stringify(a)).join(', ');
  return evalJS('(' + fn.toString() + ')(' + argSrc + ')');
}

async function setViewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
}

async function goto(url) {
  await send('Page.navigate', { url });
  let ok = false;
  for (let i = 0; i < 160; i++) {
    await sleep(50);
    try {
      const rs = await evalJS('document.readyState');
      if (rs === 'complete') { ok = true; break; }
    } catch (e) { /* context swap while navigating */ }
  }
  await sleep(350);
  if (!ok) throw new Error('navigation timeout: ' + url);
}

async function saveShot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const dest = path.join(qaDir, name);
  fs.writeFileSync(dest, Buffer.from(r.data, 'base64'));
  const item = { file: 'simulator/qa/' + name, bytes: fs.statSync(dest).size };
  report.screenshots.push(item);
  return item;
}

async function saveFullShot(name) {
  const m = await send('Page.getLayoutMetrics');
  const size = m.cssContentSize || m.contentSize;
  const width = Math.ceil(size.width);
  const height = Math.ceil(size.height);
  const r = await send('Page.captureScreenshot', {
    format: 'png', fromSurface: true, captureBeyondViewport: true,
    clip: { x: 0, y: 0, width, height, scale: 1 }
  });
  const dest = path.join(qaDir, name);
  fs.writeFileSync(dest, Buffer.from(r.data, 'base64'));
  const item = { file: 'simulator/qa/' + name, bytes: fs.statSync(dest).size, fullPage: { width, height } };
  report.screenshots.push(item);
  return item;
}

async function saveElementShot(name, selector) {
  const rect = await evalJS('(function(){var el=document.querySelector(' + JSON.stringify(selector) + '); if(!el) return null; var r=el.getBoundingClientRect(); return {x:r.left+window.scrollX,y:r.top+window.scrollY,width:r.width,height:r.height};})()');
  if (!rect) throw new Error('selector not found: ' + selector);
  const pad = 18;
  const r = await send('Page.captureScreenshot', {
    format: 'png', fromSurface: true, captureBeyondViewport: true,
    clip: { x: Math.max(0, rect.x - pad), y: Math.max(0, rect.y - pad), width: rect.width + pad * 2, height: rect.height + pad * 2, scale: 1 }
  });
  const dest = path.join(qaDir, name);
  fs.writeFileSync(dest, Buffer.from(r.data, 'base64'));
  const item = { file: 'simulator/qa/' + name, bytes: fs.statSync(dest).size };
  report.screenshots.push(item);
  return item;
}

/* ---- functions stringified into the page ---- */
function freezeAt(ms) {
  const anims = document.getAnimations();
  for (let i = 0; i < anims.length; i++) {
    try { anims[i].pause(); anims[i].currentTime = ms; } catch (e) {}
  }
  return anims.length;
}

async function apiTests() {
  const out = {};
  const host = document.getElementById('artMount');
  const art = window.__artPreview.art;

  out.global = typeof window.WasherArt === 'object' && typeof window.WasherArt.mount === 'function';
  out.version = window.WasherArt.version;
  out.defaults = window.WasherArt.defaults;
  out.previewRootExists = !!host.querySelector('.wa-root');
  out.previewRootRole = host.querySelector('.wa-root').getAttribute('role');
  out.previewRootLabel = host.querySelector('.wa-root').getAttribute('aria-label');

  const d = document.createElement('div');
  d.style.width = '320px';
  document.body.appendChild(d);
  const c = window.WasherArt.mount(d);
  out.defaultState = c.getState();
  out.defaultVarValues = {
    sludge: c.root.style.getPropertyValue('--sludge'),
    grease: c.root.style.getPropertyValue('--grease'),
    progress: c.root.style.getPropertyValue('--progress')
  };
  out.defaultClass = c.root.className;
  out.rootChildCount = c.root.querySelectorAll('*').length;

  c.setState({ sludge: 77, grease: 12, time: 33.4, progress: 0.2 });
  c.setState({ sludge: undefined, grease: null, time: undefined, progress: undefined, running: undefined });
  out.keepAfterUndefined = c.getState();
  out.keepLed = c.root.querySelector('.wa-led-digits').textContent;

  c.setState({ sludge: -20, grease: 130, progress: 4, time: 99 });
  out.clampedHigh = c.getState();
  out.clampedLed = c.root.querySelector('.wa-led-digits').textContent;
  c.setState({ progress: -1, time: -4, sludge: 0, grease: 100 });
  out.clampedLow = c.getState();

  const digits = c.root.querySelector('.wa-led-digits');
  c.setState({ time: 0 }); out.led0 = digits.textContent;
  c.setState({ time: 7.25 }); out.led725 = digits.textContent;
  c.setState({ time: 60 }); out.led60 = digits.textContent;
  c.setState({ time: 12.34 }); out.led1234 = digits.textContent;

  c.setState({ running: true, finished: false });
  out.runningClass = c.root.className;
  c.setState({ running: false, finished: true });
  out.finishedClass = c.root.className;
  c.setState({ running: true, finished: false });

  const beforeNodes = c.root.querySelectorAll('*').length;
  const svgBefore = c.root.querySelector('svg');
  const observed = { childList: 0, characterData: 0, attributes: 0 };
  const mo = new MutationObserver(function (ms) {
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i];
      if (m.type === 'childList') observed.childList += m.addedNodes.length + m.removedNodes.length;
      else if (m.type === 'characterData') observed.characterData++;
      else if (m.type === 'attributes') observed.attributes++;
    }
  });
  mo.observe(c.root, { childList: true, subtree: true, characterData: true, attributes: true });
  for (let i = 0; i < 120; i++) {
    c.setState({ sludge: (i * 3) % 101, grease: (i * 7) % 101, progress: (i % 50) / 50 });
  }
  await new Promise(function (r) { setTimeout(r, 0); });
  mo.disconnect();
  out.domStability = {
    nodesBefore: beforeNodes,
    nodesAfter: c.root.querySelectorAll('*').length,
    sameSvgElement: c.root.querySelector('svg') === svgBefore,
    mutations: observed
  };

  const d2 = document.createElement('div');
  d2.style.width = '300px';
  document.body.appendChild(d2);
  const c2 = window.WasherArt.mount(d2, { running: true, time: 12.3, sludge: 50 });
  const idEls = document.querySelectorAll('.wa-root [id]');
  const ids = [];
  for (let j = 0; j < idEls.length; j++) ids.push(idEls[j].id);
  out.instances = document.querySelectorAll('.wa-root').length;
  out.idCount = ids.length;
  out.uniqueIds = (new Set(ids)).size === ids.length;
  out.secondState = c2.getState();
  out.secondClass = c2.root.className;
  out.secondLed = c2.root.querySelector('.wa-led-digits').textContent;
  out.secondVarValues = {
    sludge: c2.root.style.getPropertyValue('--sludge'),
    grease: c2.root.style.getPropertyValue('--grease'),
    progress: c2.root.style.getPropertyValue('--progress')
  };

  const c3 = window.WasherArt.mount(d2, { time: 1 });
  out.remountRootsInHost = d2.querySelectorAll(':scope > .wa-root').length;
  out.remountState = c3.getState();

  c3.destroy();
  out.afterDestroyInHost = d2.querySelectorAll('.wa-root').length;
  let threw = false;
  try { c3.setState({ time: 5 }); } catch (e) { threw = true; }
  out.setStateAfterDestroyThrows = threw;

  c.destroy();
  out.afterDestroyC = d.querySelectorAll('.wa-root').length;
  out.previewStillThere = !!host.querySelector('.wa-root');

  out.cssLinks = Array.prototype.map.call(document.querySelectorAll('link[rel="stylesheet"]'), function (l) { return l.getAttribute('href'); });
  out.bench = window.__artPreview.bench(3000);

  return out;
}

function reducedMotionProbe() {
  const spin = document.querySelector('.wa-clothes-spin');
  const bubble = document.querySelector('.wa-bubble');
  const machine = document.querySelector('.wa-machine');
  return {
    matches: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    spinAnimation: spin ? getComputedStyle(spin).animationName : null,
    bubbleAnimation: bubble ? getComputedStyle(bubble).animationName : null,
    machineAnimation: machine ? getComputedStyle(machine).animationName : null,
    animationCount: document.getAnimations().length,
    runningClass: document.querySelector('.wa-root') ? document.querySelector('.wa-root').className : null
  };
}

function autoCssProbe() {
  const root = document.querySelector('.wa-root');
  const cs = root ? getComputedStyle(root) : null;
  const spin = document.querySelector('.wa-clothes-spin');
  const links = document.querySelectorAll('link[data-washer-art-css]');
  return {
    hasRoot: !!root,
    injectedLinks: Array.prototype.map.call(links, function (l) { return l.getAttribute('href'); }),
    borderRadius: cs ? cs.borderRadius : null,
    rootWidth: root ? root.getBoundingClientRect().width : 0,
    spinAnimation: spin ? getComputedStyle(spin).animationName : null,
    led: document.querySelector('.wa-led-digits') ? document.querySelector('.wa-led-digits').textContent : null,
    state: window.controller ? window.controller.getState() : null
  };
}

function pageProbe() {
  const stage = document.getElementById('washerStage');
  const root = stage ? stage.querySelector('.wa-root') : null;
  const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) }; };
  return {
    hasArt: !!window.WasherArt,
    hasRoot: !!root,
    rootRect: rect(root),
    stageRect: rect(stage),
    led: document.querySelector('.wa-led-digits') ? document.querySelector('.wa-led-digits').textContent : null,
    rootClass: root ? root.className : null,
    bodyScrollWidth: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
    stageMinHeight: stage ? getComputedStyle(stage).minHeight : null,
    docHeight: document.documentElement.scrollHeight
  };
}

/* ---- boot Edge + CDP ---- */
console.log('launching Edge on port ' + PORT + ' ...');
const proc = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  '--no-default-browser-check', '--disable-extensions', '--mute-audio',
  '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
  '--window-size=900,1000', 'about:blank'
], { stdio: 'ignore', windowsHide: true });

let version = null;
for (let i = 0; i < 120; i++) {
  await sleep(150);
  try { const r = await fetch('http://127.0.0.1:' + PORT + '/json/version'); if (r.ok) { version = await r.json(); break; } } catch (e) {}
}
if (!version) throw new Error('Edge debugging endpoint did not come up');
const tabs = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
const tab = tabs.find((t) => t.type === 'page');
ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id) {
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    if (m.error) p.reject(new Error(m.error.message + ' ' + JSON.stringify(m.error.data || ''))); else p.resolve(m.result);
  } else if (m.method === 'Runtime.exceptionThrown') {
    report.consoleErrors.push({ kind: 'exception', text: (m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text });
  } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    report.consoleErrors.push({ kind: 'console.error', text: m.params.args.map((a) => a.value || a.description || '').join(' ') });
  } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
    report.consoleErrors.push({ kind: 'log', text: m.params.entry.text, url: m.params.entry.url });
  }
});

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');

try {
  /* 1. scene screenshots, bare stage at 600px */
  const scenes = [
    ['idle', 'art-idle.png', 1200],
    ['washing', 'art-washing.png', 1800],
    ['heavy', 'art-heavy.png', 1400],
    ['rinse', 'art-rinse.png', 1500],
    ['clean', 'art-clean.png', 1500],
    ['finished', 'art-finished.png', 1500]
  ];
  for (const [name, file, t] of scenes) {
    await setViewport(900, 1000);
    await goto(simUrl + 'art-preview.html?bare=1&scene=' + name + '&w=600');
    const anims = await inPage(freezeAt, t);
    await sleep(140);
    const s = await saveShot(file);
    s.scene = name; s.animations = anims; s.freezeMs = t;
    console.log('shot ' + file);
  }
  fs.copyFileSync(path.join(qaDir, 'art-washing.png'), path.join(qaDir, 'art-preview.png'));
  report.screenshots.push({ file: 'simulator/qa/art-preview.png', bytes: fs.statSync(path.join(qaDir, 'art-preview.png')).size, note: 'main 900x1000 preview (copy of art-washing.png)' });

  /* 2. narrow 520-ish container */
  await setViewport(560, 800);
  await goto(simUrl + 'art-preview.html?bare=1&scene=washing&w=520');
  await inPage(freezeAt, 1800);
  await sleep(140);
  await saveShot('art-narrow-560.png');
  const narrowRect = await evalJS('(function(){var r=document.querySelector(".wa-root").getBoundingClientRect(); return {w:Math.round(r.width),h:Math.round(r.height)};})()');
  report.narrowRect = narrowRect;
  console.log('shot art-narrow-560.png ' + JSON.stringify(narrowRect));

  /* 2b. drum-spin frames (same scene, different animation time) */
  await setViewport(900, 1000);
  await goto(simUrl + 'art-preview.html?bare=1&scene=washing&w=600');
  for (const t of [0, 2600, 5200, 7800, 10400]) {
    await inPage(freezeAt, t);
    await sleep(120);
    await saveShot('_spin-' + String(t).padStart(4, '0') + '.png');
  }
  console.log('spin frames done');

  /* 3. preview sheet (controls + icon row) */
  await setViewport(1120, 1160);
  await goto(simUrl + 'art-preview.html?scene=washing');
  await inPage(freezeAt, 1800);
  await sleep(140);
  await saveFullShot('art-preview-sheet.png');
  const iconsMeta = await evalJS('(function(){var r=document.querySelector(".icons-row").getBoundingClientRect(); return {x:r.left+scrollX,y:r.top+scrollY,w:r.width,h:r.height};})()');
  report.iconsMeta = iconsMeta;
  await saveElementShot('art-icons.png', '.icons-row');
  console.log('shot art-preview-sheet.png / art-icons.png');

  /* 4. API tests on preview (idle state) */
  await setViewport(900, 1000);
  await goto(simUrl + 'art-preview.html?bare=1&scene=idle&w=600');
  report.tests.api = await inPage(apiTests);
  console.log('api tests done');
  fs.writeFileSync(path.join(qaDir, 'art-report.json'), JSON.stringify(report, null, 2));

  /* 5. auto CSS injection */
  await goto(simUrl + 'qa/no-link-test.html');
  report.tests.autoCss = await inPage(autoCssProbe);
  console.log('autoCss: ' + JSON.stringify(report.tests.autoCss));

  /* 6. prefers-reduced-motion */
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await setViewport(900, 1000);
  await goto(simUrl + 'art-preview.html?bare=1&scene=washing&w=600');
  await sleep(200);
  report.tests.reducedMotion = await inPage(reducedMotionProbe);
  await saveShot('art-reduced-motion.png');
  console.log('reduced: ' + JSON.stringify(report.tests.reducedMotion));
  await send('Emulation.setEmulatedMedia', { features: [] });

  /* 7. lead page integration (read-only observation + screenshot) */
  await setViewport(1440, 1200);
  await goto(simUrl + 'index.html');
  await sleep(900);
  report.tests.pageProbe = await inPage(pageProbe);
  await evalJS('window.scrollTo(0, 0); document.getElementById("simulator").scrollIntoView({block:"start"});');
  await sleep(500);
  await saveShot('page-simulator-1440.png');
  await evalJS('window.scrollTo(0, 0);');
  await sleep(200);
  await saveFullShot('page-full-1440.png');
  console.log('lead page probe: ' + JSON.stringify(report.tests.pageProbe));

  /* 7b. reduced motion on the real integrated page (no reload) */
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await sleep(300);
  report.tests.pageReducedMotion = await evalJS('(function(){var s=document.querySelector(".wa-clothes-spin"); var b=document.querySelector(".wa-bubble"); var m=document.querySelector(".wa-machine"); return {matches: matchMedia("(prefers-reduced-motion: reduce)").matches, spin: s?getComputedStyle(s).animationName:null, bubble: b?getComputedStyle(b).animationName:null, machine: m?getComputedStyle(m).animationName:null};})()');
  console.log('lead reduced: ' + JSON.stringify(report.tests.pageReducedMotion));
  await send('Emulation.setEmulatedMedia', { features: [] });
  await sleep(200);

  /* 7c. mobile layout (390px viewport) */
  await setViewport(390, 844);
  await sleep(500);
  report.tests.pageMobile = await evalJS('(function(){var root=document.querySelector(".wa-root"); var stage=document.getElementById("washerStage"); var r=root.getBoundingClientRect(); var sr=stage.getBoundingClientRect(); return {rootWidth:Math.round(r.width), rootHeight:Math.round(r.height), stageWidth:Math.round(sr.width), scrollWidth:document.documentElement.scrollWidth, innerWidth:window.innerWidth};})()');
  await evalJS('document.getElementById("simulator").scrollIntoView({block:"start"});');
  await sleep(400);
  await saveShot('page-mobile-390.png');
  await saveElementShot('page-simulator-mobile-390.png', '.stage-card');
  console.log('mobile: ' + JSON.stringify(report.tests.pageMobile));
} catch (err) {
  report.error = String(err && err.stack || err);
  console.error('CAPTURE ERROR: ' + report.error);
} finally {
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(qaDir, 'art-report.json'), JSON.stringify(report, null, 2));
  try { ws.close(); } catch (e) {}
  try { spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); } catch (e) {}
  await sleep(300);
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  console.log('DONE report -> simulator/qa/art-report.json');
}
