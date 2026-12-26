import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { connect, PAGE_URL, QA_DIR, sleep } from './cdp.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const E = require(path.resolve(here, '../../fuzzy-engine.js'));
const fmt1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const R = { startedAt: new Date().toISOString(), checks: [], notes: [], shots: [] };
let pass = 0, fail = 0;
function check(group, name, ok, detail) { R.checks.push({ group, name, ok: !!ok, detail: detail === undefined ? null : detail }); if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + '[' + group + '] ' + name + (ok ? '' : ' :: ' + JSON.stringify(detail))); }

const c = await connect();
await c.enable(); await c.viewport(1440, 1000);
await c.goto(PAGE_URL);

async function readGeom() {
  return await c.evaluate('(function(){var cv=document.getElementById("surfaceCanvas");var r=cv.getBoundingClientRect();var w=r.width;var pad=w<520?{l:42,r:10,t:10,b:43}:{l:52,r:16,t:14,b:46};return {left:r.left,top:r.top,width:r.width,height:r.height,pad:pad,pw:w-pad.l-pad.r,ph:r.height-pad.t-pad.b,scrollY:window.scrollY,dpr:devicePixelRatio};})()');
}
async function scrollSurface() {
  await c.evaluate('document.getElementById("surfaceCanvas").scrollIntoView({block:"center",behavior:"instant"})');
  await sleep(250);
}
function pt(g, sludge, grease) { return { x: g.left + g.pad.l + (grease / 100) * g.pw, y: g.top + g.pad.t + (1 - sludge / 100) * g.ph }; }
function vals(g, x, y) { return { grease: Math.max(0, Math.min(100, Math.round(((x - g.left - g.pad.l) / g.pw) * 100))), sludge: Math.max(0, Math.min(100, Math.round((1 - (y - g.top - g.pad.t) / g.ph) * 100))) }; }
async function stateSnap() {
  return await c.evaluate('(function(){var st=window.__fuzzyWash.state; return {s:st.sludge,g:st.grease,verdict:document.getElementById("verdictTime").textContent,slRange:document.getElementById("sludgeRange").value,grRange:document.getElementById("greaseRange").value,slOut:document.getElementById("sludgeValue").textContent,grOut:document.getElementById("greaseValue").textContent,activeChips:Array.prototype.map.call(document.querySelectorAll(".chip.is-active"),function(x){return x.textContent.trim();}),status:document.getElementById("statusText").textContent,centroid:st.result.output.centroid,running:st.running,finished:st.finished};})()');
}
async function tipSnap() {
  return await c.evaluate('(function(){var t=document.getElementById("surfaceTip");var r=t.getBoundingClientRect();var w=document.querySelector(".surface-canvas-wrap").getBoundingClientRect();var cv=document.getElementById("surfaceCanvas").getBoundingClientRect();return {hidden:t.hidden,text:t.textContent,left:t.style.left,top:t.style.top,rect:{l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height},wrap:{l:w.left,t:w.top,r:w.right,b:w.bottom},canvas:{l:cv.left,t:cv.top,r:cv.right,b:cv.bottom},innerW:window.innerWidth,innerH:window.innerHeight};})()');
}

await scrollSurface();
let g = await readGeom();
check('surface', 'canvas geometry sane (texture 1440)', g.width > 500 && g.height === 430, g);
let tip0 = await tipSnap();
check('surface', 'tooltip hidden initially', tip0.hidden === true, tip0.hidden);

/* hover */
let p = pt(g, 20, 80);
await c.mouseMove(p.x, p.y);
await sleep(120);
let t1 = await tipSnap();
let expectVal = await c.evaluate('window.__fuzzyWash.surfaceState.values[20 * 101 + 80]');
check('surface', 'hover shows tooltip at point 20/80 with matching value', t1.hidden === false && t1.text === '污泥 20 · 油脂 80 → ' + expectVal.toFixed(1) + ' min', { hidden: t1.hidden, text: t1.text, expect: expectVal });
check('surface', 'tooltip is anchored above cursor point', Math.abs((t1.rect.l + t1.rect.r) / 2 - p.x) <= 2 && Math.abs(t1.rect.b - (p.y - 12)) <= 3, { rect: t1.rect, p });
const inside1 = t1.rect.l >= 0 && t1.rect.r <= 1440 && t1.rect.t >= 0 && t1.rect.b <= 1000;
check('surface', 'interior tooltip fully inside viewport at 1440', inside1, t1.rect);
await c.shot('qa-surface-tooltip-1440.png'); R.shots.push('qa-surface-tooltip-1440.png');

/* hover leaves plot into padding -> hidden */
await c.mouseMove(g.left + 8, g.top + 8);
await sleep(80);
let tPad = await tipSnap();
check('surface', 'moving into canvas padding (outside plot) hides tooltip', tPad.hidden === true, tPad.hidden);

/* hover leave canvas */
await c.mouseMove(p.x, p.y); await sleep(80);
await c.mouseMove(5, 500); await sleep(100);
let tLeave = await tipSnap();
check('surface', 'leaving canvas hides tooltip', tLeave.hidden === true, tLeave.hidden);

/* click at 30/70 */
p = pt(g, 30, 70);
let expected = vals(g, p.x, p.y);
await c.mouseMove(p.x, p.y); await sleep(60);
await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1 });
await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', buttons: 0, clickCount: 1 });
await sleep(150);
let cs = await stateSnap();
check('surface', 'click at plot (' + expected.sludge + '/' + expected.grease + ') sets both inputs', cs.s === expected.sludge && cs.g === expected.grease, { got: [cs.s, cs.g], expected });
check('surface', 'click updates sliders / outputs / verdict', cs.slRange === String(cs.s) && cs.grRange === String(cs.g) && cs.slOut === String(cs.s) && cs.grOut === String(cs.g) && cs.verdict === fmt1(E.evaluate(cs.s, cs.g).output.centroid) && Math.abs(cs.centroid - E.evaluate(cs.s, cs.g).output.centroid) < 1e-12, cs);
check('surface', 'click clears preset chip active state; status stays idle', cs.activeChips.length === 0 && cs.status === '待机', [cs.activeChips, cs.status]);
let tClick = await tipSnap();
check('surface', 'tooltip after click displays new rounded point and value', tClick.hidden === false && tClick.text === '污泥 ' + cs.s + ' · 油脂 ' + cs.g + ' → ' + E.evaluateFast(cs.s, cs.g).centroid.toFixed(1) + ' min', tClick.text);

/* drag 20/80 -> 70/20 */
let a = pt(g, 20, 80), b = pt(g, 70, 20);
let ea = vals(g, a.x, a.y), eb = vals(g, b.x, b.y);
await c.mouseMove(a.x, a.y); await sleep(50);
await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', buttons: 1, clickCount: 1 });
await sleep(60);
let dragStates = [];
for (let i = 1; i <= 5; i++) {
  const x = a.x + (b.x - a.x) * i / 5, y = a.y + (b.y - a.y) * i / 5;
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 });
  await sleep(60);
  const ss = await stateSnap(); const tt = await tipSnap(); dragStates.push({ i, s: ss.s, g: ss.g, tip: tt.text, hidden: tt.hidden });
}
await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', buttons: 0, clickCount: 1 });
await sleep(150);
let ds = await stateSnap();
check('surface', 'dragging changes inputs continuously to target (' + eb.sludge + '/' + eb.grease + ')', ds.s === eb.sludge && ds.g === eb.grease && dragStates.length === 5, { got: [ds.s, ds.g], expected: eb, dragStates });
check('surface', 'during drag each intermediate state & tooltip agree', dragStates.every(d => d.hidden === false && d.tip.indexOf('污泥 ' + d.s + ' · 油脂 ' + d.g + ' → ') === 0), dragStates);
check('surface', 'drag end verdict = engine', ds.verdict === fmt1(E.evaluate(ds.s, ds.g).output.centroid), ds.verdict);

/* after release: hover should not change inputs */
let afterDrag = [ds.s, ds.g];
let h = pt(g, 50, 50);
await c.mouseMove(h.x, h.y); await sleep(120);
let hs = await stateSnap(); let ht = await tipSnap();
check('surface', 'after pointerup, hovering does not drag inputs (values stay)', hs.s === afterDrag[0] && hs.g === afterDrag[1], { before: afterDrag, now: [hs.s, hs.g] });
check('surface', 'hover tooltip follows freely after drag (hover point 50/50, state unchanged)', ht.hidden === false && ht.text === '污泥 50 · 油脂 50 → ' + fmt1(E.evaluate(50, 50).output.centroid) + ' min' && hs.s === afterDrag[0] && hs.g === afterDrag[1], { text: ht.text, state: [hs.s, hs.g], afterDrag });
await c.mouseMove(5, 500); await sleep(100);
let hl = await tipSnap();
check('surface', 'tooltip hides again after drag hover leaves', hl.hidden === true, hl.hidden);

/* clicking in padding does not change inputs */
let beforePad = await stateSnap();
await c.mouseMove(g.left + 15, g.top + g.height / 2); await sleep(60);
await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: g.left + 15, y: g.top + g.height / 2, button: 'left', buttons: 1, clickCount: 1 });
await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: g.left + 15, y: g.top + g.height / 2, button: 'left', buttons: 0, clickCount: 1 });
await sleep(100);
let afterPad = await stateSnap();
check('surface', 'clicking outside plot area (left padding) is ignored', afterPad.s === beforePad.s && afterPad.g === beforePad.g, { before: [beforePad.s, beforePad.g], after: [afterPad.s, afterPad.g] });

/* surface grid samples vs engine */
const gridCheck = await c.evaluate('(function(){var v=window.__fuzzyWash.surfaceState.values; var E=window.FuzzyEngine; var bad=[], n=0, mn=1e9, mx=-1e9, mnpt=null, mxpt=null; for(var s=0;s<=100;s+=7){for(var g=0;g<=100;g+=9){var c=E.evaluateFast(s,g).centroid; var sv=v[s*101+g]; n++; if(Math.abs(sv-c)>1e-12) bad.push([s,g,sv,c]);}} for(var s2=0;s2<=100;s2++){for(var g2=0;g2<=100;g2++){var val=v[s2*101+g2]; if(val<mn){mn=val;mnpt=[s2,g2];} if(val>mx){mx=val;mxpt=[s2,g2];}}} return {n:n,bad:bad,mn:mn,mx:mx,mnpt:mnpt,mxpt:mxpt,minTxt:document.getElementById("surfaceMin").textContent,maxTxt:document.getElementById("surfaceMax").textContent,hint:document.getElementById("surfaceHint").textContent};})()');
check('surface', 'surface grid sample (' + gridCheck.n + ' pts) equals evaluateFast', gridCheck.bad.length === 0, gridCheck.bad.slice(0, 5));
check('surface', 'surface min/max = 3.3000 at (0,0), 53.3664 at (100,100)', Math.abs(gridCheck.mn - 3.3000006675720215) < 1e-9 && Math.abs(gridCheck.mx - 53.366424560546875) < 1e-9 && gridCheck.minTxt === '3.3' && gridCheck.maxTxt === '53.4' && gridCheck.mnpt.join() === '0,0' && gridCheck.mxpt.join() === '100,100', gridCheck);

/* corner clicks to verify edges mapping */
let tl = pt(g, 100, 0); await c.mouseMove(tl.x, tl.y); await sleep(80);
await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: tl.x, y: tl.y, button: 'left', buttons: 1, clickCount: 1 });
await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: tl.x, y: tl.y, button: 'left', buttons: 0, clickCount: 1 });
await sleep(120);
let corner = await stateSnap();
check('surface', 'top-left plot corner maps to sludge=100 grease=0', corner.s === 100 && corner.g === 0 && corner.verdict === fmt1(E.evaluate(100, 0).output.centroid), corner);

R.diag = { console: c.diagnostics.console, exceptions: c.diagnostics.exceptions, log: c.diagnostics.logEntries, loadingFailed: c.diagnostics.loadingFailed };
R.summary = { pass, fail, total: pass + fail };
R.finishedAt = new Date().toISOString();
fs.writeFileSync(path.join(QA_DIR, 'qa-surface-results.json'), JSON.stringify(R, null, 2));
console.log('SUMMARY', JSON.stringify(R.summary));
console.log('DIAG', c.diagnostics.console.length, c.diagnostics.exceptions.length, c.diagnostics.logEntries.length, c.diagnostics.loadingFailed.length);
if (c.diagnostics.console.length) console.log(JSON.stringify(c.diagnostics.console));
if (c.diagnostics.exceptions.length) console.log(JSON.stringify(c.diagnostics.exceptions));
await c.close();
process.exit(fail ? 1 : 0);