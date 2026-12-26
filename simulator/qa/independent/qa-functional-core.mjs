import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { connect, PAGE_URL, QA_DIR, sleep } from './cdp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const E = require(path.resolve(here, '../../fuzzy-engine.js'));
const fmt1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const grid = new Map();
for (const line of fs.readFileSync(path.resolve(here, '../../tests/reference-grid.csv'), 'utf8').trim().split(/\r?\n/)) { const p = line.split(','); grid.set(p[0] + ',' + p[1], Number(p[2])); }

const R = { startedAt: new Date().toISOString(), checks: [], numeric: [], autoSeq: [], notes: [], shots: [] };
let pass = 0, fail = 0;
function check(group, name, ok, detail) {
  R.checks.push({ group, name, ok: !!ok, detail: detail === undefined ? null : detail });
  if (ok) pass++; else fail++;
  console.log((ok ? 'PASS ' : 'FAIL ') + '[' + group + '] ' + name + (ok ? '' : ' :: ' + JSON.stringify(detail)));
}

function snapPage() {
  var st = window.__fuzzyWash.state;
  var $ = function (id) { return document.getElementById(id); };
  var wa = document.querySelector('.wa-root');
  var ring = document.querySelector('.wa-progress-ring');
  var map = function (sel, f) { return Array.prototype.map.call(document.querySelectorAll(sel), f); };
  return {
    sludge: st.sludge, grease: st.grease, speed: st.speed, running: st.running, finished: st.finished, progress: st.progress,
    resultCentroid: st.result ? st.result.output.centroid : null, area: st.result ? st.result.output.area : null,
    verdict: $('verdictTime').textContent, flow: $('flowResult').textContent, cta: $('ctaTime').textContent, defuzz: $('defuzzValue').textContent,
    stats: $('defuzzStats').textContent, insightCount: $('insightCount').textContent,
    insightRows: map('#insightList .insight-item', function (el) { return el.innerText.replace(/\s+/g, ' ').trim(); }),
    insightFoot: $('insightFoot').textContent,
    status: $('statusText').textContent, statusState: $('statusChip').getAttribute('data-state'),
    startDisabled: $('startBtn').disabled, startText: $('startBtnText').textContent, resetText: $('resetBtn').textContent,
    slDisabled: $('sludgeRange').disabled, grDisabled: $('greaseRange').disabled,
    chipDisabled: map('#presetRow .chip', function (b) { return b.disabled; }),
    speedDisabled: map('.segmented button', function (b) { return b.disabled; }),
    speedOn: map('.segmented button.is-on', function (b) { return b.getAttribute('data-speed'); }),
    pct: $('progressPct').textContent, label: $('progressLabel').textContent,
    ariaNow: $('progressTrack').getAttribute('aria-valuenow'), fillWidth: $('progressFill').style.width,
    hint: $('readoutHint').textContent, bodyWash: document.body.classList.contains('is-washing'),
    waClass: wa ? wa.className : null, waStyle: wa ? wa.getAttribute('style') : null,
    waDigits: document.querySelector('.wa-led-digits') ? document.querySelector('.wa-led-digits').textContent : null,
    waLedDone: (function () { var e = document.querySelector('.wa-led-label--done'); return e ? getComputedStyle(e).opacity : null; })(),
    ringDash: ring ? getComputedStyle(ring).strokeDashoffset : null,
    ringOpacity: ring ? getComputedStyle(ring).opacity : null,
    confetti: document.querySelectorAll('#confettiLayer .confetti-piece').length,
    activeChips: map('.chip.is-active', function (b) { return b.textContent.trim(); }),
    demoPressed: $('demoBtn').getAttribute('aria-pressed'), demoText: $('demoBtn').textContent,
    run: st.run ? { total: st.run.total, base: st.run.base, duration: st.run.duration, start: st.run.start, elapsed: performance.now() - st.run.start } : null,
    activeEl: document.activeElement ? (document.activeElement.id || document.activeElement.tagName) : null,
    slVal: $('sludgeRange').value, grVal: $('greaseRange').value,
    slOut: $('sludgeValue').textContent, grOut: $('greaseValue').textContent,
    slFill: $('sludgeRange').style.getPropertyValue('--fill'), grFill: $('greaseRange').style.getPropertyValue('--fill')
  };
}
async function snap(c) { return await c.evaluate('(' + snapPage.toString() + ')()'); }

function numPage() {
  var st = window.__fuzzyWash.state;
  var r = st.result;
  var samp = r.output.samples;
  var sumMu = 0, sumVmu = 0;
  for (var i = 0; i < samp.length; i++) { sumMu += samp[i].mu; sumVmu += samp[i].x * samp[i].mu; }
  var rows = [];
  Array.prototype.forEach.call(document.querySelectorAll('#sludgeMembership .mem-row, #greaseMembership .mem-row'), function (row) {
    rows.push({ code: row.getAttribute('data-code'), text: row.innerText.replace(/\s+/g, ' ').trim(), val: row.querySelector('.mem-val').textContent, width: row.querySelector('.mem-track i').style.width });
  });
  var rules = [];
  Array.prototype.forEach.call(document.querySelectorAll('#ruleMatrix .rule-cell'), function (cell) {
    rules.push({ rule: cell.getAttribute('data-rule'), pct: cell.querySelector('.rc-act').textContent, bar: cell.querySelector('.rc-bar i').style.width, out: cell.querySelector('.rc-out').textContent, cn: cell.querySelector('.rc-cn').textContent, aria: cell.getAttribute('aria-label'), title: cell.title, active: cell.getAttribute('data-active') });
  });
  return {
    s: st.sludge, g: st.grease, verdict: document.getElementById('verdictTime').textContent,
    stats: document.getElementById('defuzzStats').textContent,
    centroid: r.output.centroid, area: r.output.area, sumMu: sumMu, sumVmu: sumVmu, sumRatio: sumMu ? sumVmu / sumMu : 0,
    memberships: rows, rules: rules,
    insightCount: document.getElementById('insightCount').textContent,
    insightRows: document.getElementById('insightList').innerText.replace(/\s+/g, ' ').trim(),
    inputDegrees: r.inputs, activations: r.rules.map(function (q) { return q.activation; }),
    surfaceVal: window.__fuzzyWash.surfaceState.values ? window.__fuzzyWash.surfaceState.values[st.sludge * 101 + st.grease] : null
  };
}

async function setRanges(c, s, g) {
  await c.evaluate('(function(){var a=document.getElementById("sludgeRange"), b=document.getElementById("greaseRange"); a.value=' + s + '; b.value=' + g + '; a.dispatchEvent(new Event("input", {bubbles:true})); return true;})()');
  await sleep(70);
}

const c = await connect();
await c.enable();
await c.viewport(1440, 1000);
await c.goto(PAGE_URL);
await sleep(200);

/* ═══════════ A. initial state ═══════════ */
let s = await snap(c);
check('init', 'defaults: sludge=50 grease=50', s.sludge === 50 && s.grease === 50, [s.sludge, s.grease]);
check('init', 'defaults: speed=1 idle progress=0', s.speed === 1 && s.running === false && s.finished === false && s.progress === 0, [s.speed, s.running, s.finished, s.progress]);
check('init', 'all four displays = 25.0', s.verdict === '25.0' && s.flow === '25.0' && s.cta === '25.0' && s.defuzz === '25.0', [s.verdict, s.flow, s.cta, s.defuzz]);
check('init', 'status idle + button labels', s.status === '待机' && s.statusState === 'idle' && s.startText === '开始洗涤' && s.resetText === '重置' && !s.startDisabled, [s.status, s.statusState, s.startText, s.resetText, s.startDisabled]);
check('init', 'initial stats 150.0 / 3750 / 1 of 9', s.stats === '激活 1 / 9 条规则 · Σμ 150.0 · Σv·μ 3750' && s.insightCount === '1 / 9 条激活', s.stats);
check('init', 'initial progress 0% + aria 0 + fill 0%', s.pct === '0%' && s.ariaNow === '0' && s.fillWidth === '0%' && s.label === '待机中', [s.pct, s.ariaNow, s.fillWidth, s.label]);
check('init', 'initial art class is-idle; digits 25.0; --progress 0', s.waClass === 'wa-root is-idle' && s.waDigits === '25.0' && /--progress:\s*0\.0000/.test(s.waStyle || ''), [s.waClass, s.waDigits, s.waStyle]);
const surf0 = await c.evaluate('(function(){var ss=window.__fuzzyWash.surfaceState; return {ready:ss.ready, elapsed:ss.elapsed, min:ss.min, max:ss.max, hint:document.getElementById("surfaceHint").textContent, minTxt:document.getElementById("surfaceMin").textContent, maxTxt:document.getElementById("surfaceMax").textContent};})()');
check('init', 'surface ready in reasonable time', surf0.ready && surf0.elapsed >= 0 && surf0.elapsed < 2000, surf0);
check('init', 'surface min/max text 3.3 / 53.4 matches engine', surf0.minTxt === '3.3' && surf0.maxTxt === '53.4' && Math.abs(surf0.min - 3.3000006675720215) < 1e-9 && Math.abs(surf0.max - 53.366424560546875) < 1e-9, surf0);
check('init', 'surfaceHint says 10,201 and ms', /10,201/.test(surf0.hint) && /JS 用时/.test(surf0.hint), surf0.hint);
R.notes.push({ surfaceElapsedMs: surf0.elapsed, surfaceHint: surf0.hint });
await c.shot('qa-desktop-1440.png');
R.shots.push('qa-desktop-1440.png');
await c.shot('qa-desktop-1440-full.png', { fullPage: true });
R.shots.push('qa-desktop-1440-full.png');

/* ═══════════ B. numeric consistency at 5+ points ═══════════ */
const points = [[50, 50], [72, 92], [0, 0], [100, 100], [25, 71], [12, 8], [45, 40], [96, 58]];
for (const [ps, pg] of points) {
  await setRanges(c, ps, pg);
  const num = await c.evaluate('(' + numPage.toString() + ')()');
  const exp = E.evaluate(ps, pg);
  const t = exp.output.centroid;
  const area = exp.output.area;
  const gridC = grid.get(ps + ',' + pg);
  const m = /Σμ ([0-9.]+) · Σv·μ ([0-9.]+)/.exec(num.stats) || [];
  const dispArea = m[1], dispSum = m[2];
  const row = { point: ps + '/' + pg, verdict: num.verdict, expectedFmt: fmt1(t), centroid: t, area, sumMu: num.sumMu, sumVmu: num.sumVmu, sumRatio: num.sumRatio, stats: num.stats, gridC, gridDiff: Math.abs(t - gridC) };
  R.numeric.push(row);
  check('numeric', ps + '/' + pg + ' verdictTime = engine centroid (' + fmt1(t) + ')', num.verdict === fmt1(t), row);
  check('numeric', ps + '/' + pg + ' matches C reference-grid within 5e-5', Math.abs(t - gridC) <= 0.00005 + 1e-9, { t, gridC, diff: Math.abs(t - gridC) });
  check('numeric', ps + '/' + pg + ' state.result.centroid equals engine', num.centroid === t, [num.centroid, t]);
  check('numeric', ps + '/' + pg + ' Σμ display = engine area.toFixed(1)', dispArea === area.toFixed(1), { dispArea, area: area.toFixed(1) });
  check('numeric', ps + '/' + pg + ' Σv·μ display = (centroid*area).toFixed(0)', dispSum === (t * area).toFixed(0), { dispSum, expected: (t * area).toFixed(0), trueSum: num.sumVmu });
  check('numeric', ps + '/' + pg + ' displayed Σμ ≈ sum(samples.mu)', Math.abs(num.sumMu - area) < 1e-9, [num.sumMu, area]);
  check('numeric', ps + '/' + pg + ' displayed fraction echoes centroid (<=0.02)', Math.abs(Number(dispSum) / Number(dispArea) - t) <= 0.02, { ratio: Number(dispSum) / Number(dispArea), t });
  check('numeric', ps + '/' + pg + ' surfaceState.values equals evaluateFast', Math.abs(num.surfaceVal - E.evaluateFast(ps, pg).centroid) < 1e-12, [num.surfaceVal, E.evaluateFast(ps, pg).centroid]);
  // membership
  const memBad = [], ruleBad = [];
  for (const code of ['SD', 'MD', 'LD']) { const r = num.memberships.find(x => x.code === code); const want = exp.inputs.sludge[code]; if (!r || r.val !== want.toFixed(2) || Math.abs(parseFloat(r.width) - Math.min(1, Math.max(0, want)) * 100) > 0.051) memBad.push({ code, r, want }); }
  for (const code of ['SG', 'MG', 'LG']) { const r = num.memberships.find(x => x.code === code); const want = exp.inputs.grease[code]; if (!r || r.val !== want.toFixed(2) || Math.abs(parseFloat(r.width) - Math.min(1, Math.max(0, want)) * 100) > 0.051) memBad.push({ code, r, want }); }
  check('numeric', ps + '/' + pg + ' membership values & bars match engine', memBad.length === 0, memBad);
  for (let i = 0; i < 9; i++) {
    const rule = exp.rules[i]; const cell = num.rules.find(x => x.rule === rule.id);
    const expectPct = Math.round(rule.activation * 100) + '%';
    if (!cell || cell.pct !== expectPct || cell.out !== rule.output || Math.abs(parseFloat(cell.bar) - rule.activation * 100) > 0.051) ruleBad.push({ rule, cell, expectPct });
    const sm = exp.inputs.sludge[rule.sludge], gm = exp.inputs.grease[rule.grease];
    if (Math.min(sm, gm) !== rule.activation) ruleBad.push({ minCheck: rule.id, sm, gm, act: rule.activation });
    if (!cell || !cell.aria || cell.aria.indexOf('激活 ' + rule.activation.toFixed(2)) < 0) ruleBad.push({ aria: rule.id, cell });
    const shouldActive = rule.activation > 0.001 ? '1' : '0';
    if (!cell || cell.active !== shouldActive) ruleBad.push({ activeAttr: rule.id, got: cell && cell.active, shouldActive, act: rule.activation });
  }
  check('numeric', ps + '/' + pg + ' 9 rule pcts = round(min(μs,μg)*100); labels/bars match', ruleBad.length === 0, ruleBad);
  const actCount = exp.rules.filter(r => r.activation > 0.0001).length;
  check('numeric', ps + '/' + pg + ' insight count matches engine active count (' + actCount + ')', num.insightCount === actCount + ' / 9 条激活', { got: num.insightCount, want: actCount });
}

/* ═══════════ C. slider keyboard + pointer ═══════════ */
await c.goto(PAGE_URL);
await sleep(100);
await c.evaluate("document.getElementById('sludgeRange').focus()");
let sk = await snap(c);
check('slider', 'sludge range receives programmatic focus', sk.activeEl === 'sludgeRange', sk.activeEl);
await c.key('ArrowRight', { code: 'ArrowRight', vk: 39 });
s = await snap(c);
check('slider', 'ArrowRight: 50 -> 51, verdict recalculated', s.sludge === 51 && s.slVal === '51' && s.verdict === fmt1(E.evaluate(51, 50).output.centroid), [s.sludge, s.slVal, s.verdict]);
await c.key('ArrowLeft', { code: 'ArrowLeft', vk: 37 });
s = await snap(c);
check('slider', 'ArrowLeft: 51 -> 50', s.sludge === 50 && s.slVal === '50', [s.sludge, s.slVal]);
await c.key('End', { code: 'End', vk: 35 });
s = await snap(c);
check('slider', 'End: sludge -> 100, verdict recalculated to ' + fmt1(E.evaluate(100, 50).output.centroid) + ', slider --fill 100%', s.sludge === 100 && s.verdict === fmt1(E.evaluate(100, 50).output.centroid) && s.slFill === '100%', [s.sludge, s.verdict, s.slFill]);
await c.key('Home', { code: 'Home', vk: 36 });
s = await snap(c);
check('slider', 'Home: sludge -> 0, verdict recalculated to ' + fmt1(E.evaluate(0, 50).output.centroid) + ' (50 grease)', s.sludge === 0 && s.verdict === fmt1(E.evaluate(0, 50).output.centroid) && s.slFill === '0%', [s.sludge, s.verdict, s.slFill]);
await c.evaluate("document.getElementById('greaseRange').focus()");
await c.key('End', { code: 'End', vk: 35 });
s = await snap(c);
check('slider', 'grease End: 0/100 verdict=' + fmt1(E.evaluate(0, 100).output.centroid) + ' and outputs synced', s.grease === 100 && s.verdict === fmt1(E.evaluate(0, 100).output.centroid) && s.grVal === '100' && s.grOut === '100' && s.flow === s.verdict && s.cta === s.verdict && s.defuzz === s.verdict, [s.grease, s.verdict, s.flow, s.cta, s.defuzz]);
await c.key('Home', { code: 'Home', vk: 36 });
s = await snap(c);
check('slider', 'grease Home returns to 0/0, verdict 3.3', s.grease === 0 && s.verdict === '3.3', [s.grease, s.verdict]);
// pointer click on range track (~72%)
await c.evaluate('document.getElementById("greaseRange").scrollIntoView({block:"center",behavior:"instant"})');
await sleep(250);
const sr = await c.evaluate('(function(){var r=document.getElementById("greaseRange").getBoundingClientRect(); return {x:r.left,y:r.top,w:r.width,h:r.height};})()');
const gx = sr.x + sr.w * 0.72, gy = sr.y + sr.h / 2;
await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: gx, y: gy });
await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: gx, y: gy, button: 'left', buttons: 1, clickCount: 1 });
await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: gx, y: gy, button: 'left', buttons: 0, clickCount: 1 });
await sleep(150);
s = await snap(c);
check('slider', 'mouse click on grease track changes value & recomputes', s.grease >= 65 && s.grease <= 80 && s.verdict === fmt1(E.evaluate(s.sludge, s.grease).output.centroid), { grease: s.grease, sludge: s.sludge, verdict: s.verdict, expected: fmt1(E.evaluate(s.sludge, s.grease).output.centroid) });
check('slider', 'slider input clears chip is-active state', s.activeChips.length === 0, s.activeChips);

/* ═══════════ D. preset chips (mouse + keyboard) ═══════════ */
await c.goto(PAGE_URL);
await sleep(100);
const chips = [[12, 8, '刚弄脏一点'], [45, 40, '日常换洗'], [72, 92, '火锅溅一身'], [96, 58, '工地搬砖']];
for (const [cs, cg, label] of chips) {
  const sel = '.chip[data-sludge="' + cs + '"][data-grease="' + cg + '"]';
  await c.click(sel);
  await sleep(100);
  s = await snap(c);
  const exp = E.evaluate(cs, cg).output.centroid;
  check('chips', label + ' -> ' + cs + '/' + cg + ' verdict ' + fmt1(exp), s.sludge === cs && s.grease === cg && s.verdict === fmt1(exp) && s.slVal === String(cs) && s.grVal === String(cg), { s: [s.sludge, s.grease], verdict: s.verdict });
  check('chips', label + ' gets is-active only', s.activeChips.length === 1 && s.activeChips[0] === label, s.activeChips);
  check('chips', label + ' stats match engine area', s.stats.indexOf('Σμ ' + E.evaluate(cs, cg).output.area.toFixed(1)) >= 0, s.stats);
}
const chipA11y = await c.evaluate('(function(){return Array.prototype.map.call(document.querySelectorAll(".chip[data-sludge]"), function(b){return {text:b.textContent.trim(), ariaPressed:b.getAttribute("aria-pressed"), ariaCurrent:b.getAttribute("aria-current"), cls:b.className};});})()');
R.notes.push({ presetChipStates: chipA11y });
check('chips', 'FIXED: active chip has aria-pressed=true, other chips false', chipA11y.filter(x => x.ariaPressed === 'true').length === 1 && chipA11y.every(x => x.ariaPressed === (x.cls.indexOf('is-active') >= 0 ? 'true' : 'false')), chipA11y);
// keyboard Enter on a chip
await c.evaluate("document.querySelector('.chip[data-sludge=\"45\"][data-grease=\"40\"]').focus()");
const chipFocus = await c.evaluate('document.activeElement && document.activeElement.textContent.trim()');
await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' });
await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
await sleep(150);
s = await snap(c);
check('chips', 'keyboard Enter on focused 日常换洗 chip applies 45/40', chipFocus === '日常换洗' && s.sludge === 45 && s.grease === 40, { chipFocus, s: [s.sludge, s.grease] });

/* ═══════════ E. auto demo ═══════════ */
await c.goto(PAGE_URL);
await sleep(100);
await c.click('#demoBtn');
await sleep(60);
s = await snap(c);
check('auto', 'clicking auto demo sets aria-pressed=true, is-on, text 停止', s.demoPressed === 'true' && s.demoText.indexOf('停止演示') >= 0, [s.demoPressed, s.demoText]);
const autoStart = Date.now();
const targets = ['12,8', '45,40', '72,92', '96,58'];
const targetOrder = [];
let lastKey = '';
let sawSecondLoop = false;
let midTween = null;
let verdictMismatch = 0;
let autoPolls = 0;
while (Date.now() - autoStart < 12500) {
  const p = await c.evaluate('(function(){var st=window.__fuzzyWash.state; return {s:st.sludge,g:st.grease,v:document.getElementById("verdictTime").textContent, auto:document.getElementById("demoBtn").getAttribute("aria-pressed")};})()');
  const key = p.s + ',' + p.g;
  autoPolls++;
  if (p.v !== fmt1(E.evaluate(p.s, p.g).output.centroid)) verdictMismatch++;
  if (key !== lastKey) {
    lastKey = key;
    if (targets.indexOf(key) >= 0) {
      targetOrder.push({ t: Date.now() - autoStart, key });
      if (key === '12,8' && targetOrder.length > 4) { sawSecondLoop = true; break; }
    } else if (!midTween && key !== '50,50') { midTween = { ...p, t: Date.now() - autoStart }; }
  }
  await sleep(55);
}
midTween = midTween ? { ...midTween, verdictOk: midTween.v === fmt1(E.evaluate(midTween.s, midTween.g).output.centroid) } : null;
R.autoSeq = targetOrder;
const seqKeys = targetOrder.map(x => x.key);
check('auto', 'auto demo visits 4 preset scenes in order and loops (12,8 -> ... -> 96,58 -> 12,8)', seqKeys[0] === '12,8' && seqKeys[1] === '45,40' && seqKeys[2] === '72,92' && seqKeys[3] === '96,58' && sawSecondLoop, seqKeys);
check('auto', 'mid-tween state is a valid in-between input whose verdict updates', !!midTween && midTween.verdictOk === true && verdictMismatch === 0, { midTween, verdictMismatch, autoPolls });
await c.click('#demoBtn');
await sleep(200);
s = await snap(c);
const stopped1 = [s.sludge, s.grease];
await sleep(600);
s = await snap(c);
check('auto', 'second click stops demo (aria false, text ▶ 自动演示, values frozen)', s.demoPressed === 'false' && s.demoText.indexOf('自动演示') >= 0 && s.sludge === stopped1[0] && s.grease === stopped1[1], { pressed: s.demoPressed, text: s.demoText, before: stopped1, after: [s.sludge, s.grease] });

await c.click('#demoBtn');
await sleep(250);
await c.click('#startBtn');
await sleep(120);
s = await snap(c);
check('auto', 'clicking 开始洗涤 while auto is on stops demo and starts wash', s.demoPressed === 'false' && s.running === true && s.demoBtnDisabled === undefined && s.chipDisabled[4] === true, { pressed: s.demoPressed, running: s.running, chipDisabled: s.chipDisabled });
await c.click('#resetBtn');
await sleep(150);
s = await snap(c);
check('auto', 'reset after that returns to idle & re-enables demo', s.running === false && s.status === '待机' && s.chipDisabled[4] === false && s.demoPressed === 'false', [s.running, s.status, s.chipDisabled[4], s.demoPressed]);

R.diag = { console: c.diagnostics.console, exceptions: c.diagnostics.exceptions, log: c.diagnostics.logEntries, loadingFailed: c.diagnostics.loadingFailed };
R.summary = { pass, fail, total: pass + fail };
R.finishedAt = new Date().toISOString();
fs.writeFileSync(path.join(QA_DIR, 'qa-functional-core-results.json'), JSON.stringify(R, null, 2));
console.log('SUMMARY', JSON.stringify(R.summary));
console.log('DIAG console=' + c.diagnostics.console.length + ' exc=' + c.diagnostics.exceptions.length + ' log=' + c.diagnostics.logEntries.length + ' failed=' + c.diagnostics.loadingFailed.length);
if (c.diagnostics.console.length) console.log(JSON.stringify(c.diagnostics.console));
if (c.diagnostics.exceptions.length) console.log(JSON.stringify(c.diagnostics.exceptions));
await c.close();
process.exit(fail ? 1 : 0);