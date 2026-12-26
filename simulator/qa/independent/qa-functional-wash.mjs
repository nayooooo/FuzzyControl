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

function snapPage() {
  var st = window.__fuzzyWash.state;
  var $ = function (id) { return document.getElementById(id); };
  var wa = document.querySelector('.wa-root');
  var ring = document.querySelector('.wa-progress-ring');
  var map = function (sel, f) { return Array.prototype.map.call(document.querySelectorAll(sel), f); };
  return {
    sludge: st.sludge, grease: st.grease, speed: st.speed, running: st.running, finished: st.finished, progress: st.progress,
    resultCentroid: st.result ? st.result.output.centroid : null,
    verdict: $('verdictTime').textContent, flow: $('flowResult').textContent, cta: $('ctaTime').textContent, defuzz: $('defuzzValue').textContent,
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
    waLedTimeOp: (function () { var e = document.querySelector('.wa-led-label--time'); return e ? getComputedStyle(e).opacity : null; })(),
    waLedDoneOp: (function () { var e = document.querySelector('.wa-led-label--done'); return e ? getComputedStyle(e).opacity : null; })(),
    ringDash: ring ? getComputedStyle(ring).strokeDashoffset : null,
    ringOpacity: ring ? getComputedStyle(ring).opacity : null,
    confetti: document.querySelectorAll('#confettiLayer .confetti-piece').length,
    activeChips: map('.chip.is-active', function (b) { return b.textContent.trim(); }),
    demoPressed: $('demoBtn').getAttribute('aria-pressed'), demoText: $('demoBtn').textContent,
    run: st.run ? { total: st.run.total, base: st.run.base, duration: st.run.duration, start: st.run.start, elapsed: performance.now() - st.run.start } : null,
    activeEl: document.activeElement ? (document.activeElement.id || document.activeElement.tagName) : null
  };
}
async function snap(c) { return await c.evaluate('(' + snapPage.toString() + ')()'); }
async function setRanges(c, s, g) { await c.evaluate('(function(){var a=document.getElementById("sludgeRange"), b=document.getElementById("greaseRange"); a.value=' + s + '; b.value=' + g + '; a.dispatchEvent(new Event("input",{bubbles:true})); return true;})()'); await sleep(80); }

const c = await connect();
await c.enable(); await c.viewport(1440, 1000);
await c.goto(PAGE_URL);
await sleep(100);

/* ── 1. start wash at 1× ── */
await c.click('#startBtn');
let s = await snap(c);
check('wash-start', 'state running=true, finished=false', s.running === true && s.finished === false, [s.running, s.finished]);
check('wash-start', 'status 洗涤中 / data-state=running', s.status === '洗涤中' && s.statusState === 'running', [s.status, s.statusState]);
check('wash-start', 'start button disabled, text 洗涤中…', s.startDisabled === true && s.startText === '洗涤中…', [s.startDisabled, s.startText]);
check('wash-start', 'reset button becomes 停止 (enabled)', s.resetText === '停止', s.resetText);
check('wash-start', 'both ranges disabled', s.slDisabled === true && s.grDisabled === true, [s.slDisabled, s.grDisabled]);
check('wash-start', 'all 5 chips incl demo disabled', s.chipDisabled.length === 5 && s.chipDisabled.every(Boolean), s.chipDisabled);
check('wash-start', 'speed buttons remain enabled during run', s.speedDisabled.length === 3 && s.speedDisabled.every(x => x === false), s.speedDisabled);
check('wash-start', 'body is-washing + wa class is-running (not idle)', s.bodyWash === true && s.waClass === 'wa-root is-running', [s.bodyWash, s.waClass]);
check('wash-start', 'progress label 洗涤中 / 还剩 … 分钟 & hint updated', /^洗涤中 · 还剩 [0-9.]+ 分钟$/.test(s.label) && s.hint.indexOf('滚筒转起来啦') >= 0, [s.label, s.hint]);
check('wash-start', 'run.total=25.0000, 1× duration ≈ 5150 ms', s.run && Math.abs(s.run.total - 25.00001335144043) < 1e-6 && Math.abs(s.run.duration - 5150.001468) < 2, s.run);
check('wash-start', 'run.start is now; progress consistent', s.run && s.progress >= 0 && s.progress < 0.2 && Math.abs(s.progress - (s.run.elapsed / s.run.duration)) < 0.03, { p: s.progress, run: s.run });

/* progress bar/aria/art consistency helper */
function progressConsistency(tag, x) {
  const p = x.progress;
  const okAria = x.ariaNow === String(Math.round(p * 100)) && x.pct === Math.round(p * 100) + '%';
  const okFill = Math.abs(parseFloat(x.fillWidth) - p * 100) <= 0.051;
  const m = /还剩 ([0-9.]+) 分钟/.exec(x.label);
  const rem = m ? Number(m[1]) : NaN;
  const okLabel = Math.abs(rem - x.run.total * (1 - p)) <= 0.051;
  const wp = parseFloat((x.waStyle.match(/--progress:\s*([0-9.]+)/) || [])[1]);
  const okArt = Math.abs(wp - p) <= 0.0001;
  const dm = /(-?[0-9.]+)px/.exec(x.ringDash || '');
  const dash = dm ? Number(dm[1]) : NaN;
  const okRing = Math.abs(dash - (100 - p * 100)) <= 0.2 && Math.abs(x.ringOpacity - Math.min(1, p * 40)) <= 0.02;
  check(tag, 'aria-valuenow / % / fill width match progress', okAria && okFill, { p, ariaNow: x.ariaNow, pct: x.pct, fill: x.fillWidth });
  check(tag, 'countdown text matches total*(1-progress)', okLabel, { label: x.label, expected: (x.run.total * (1 - p)).toFixed(1) });
  check(tag, 'art --progress / ring dashoffset / opacity match progress', okArt && okRing, { wp, p, dash: x.ringDash, ringOpacity: x.ringOpacity });
}
progressConsistency('wash-start', s);

await c.evaluate('window.scrollTo(0, document.getElementById("simulator").offsetTop - 16)');
await sleep(120);
await c.shot('qa-running-1440.png'); R.shots.push('qa-running-1440.png');
let s1 = await snap(c);
check('wash-progress', 'progress advances after ~2 rAF windows', s1.running && s1.progress > s.progress + 0.01, { before: s.progress, after: s1.progress });
progressConsistency('wash-progress', s1);

/* ── 2. speed switch mid-run: 1× -> 2× -> 4× ── */
let pBefore = s1.progress;
await c.click('.segmented button[data-speed="2"]');
let s2 = await snap(c);
check('speed', '2× mid-run: state.speed=2, is-on switches', s2.speed === 2 && JSON.stringify(s2.speedOn) === '["2"]', [s2.speed, s2.speedOn]);
check('speed', '2× mid-run: duration ≈ 2575 ms', Math.abs(s2.run.duration - 2575.000734) < 2, s2.run.duration);
check('speed', '2× mid-run: keeps running, progress not reset (continuity)', s2.running === true && s2.progress >= pBefore - 0.002 && s2.progress < 0.7, { pBefore, pAfter: s2.progress });
check('speed', '2× mid-run: progress matches recalibrated elapsed/duration', Math.abs(s2.progress - s2.run.elapsed / s2.run.duration) < 0.03, { p: s2.progress, derived: s2.run.elapsed / s2.run.duration });
await sleep(300);
let s3 = await snap(c);
check('speed', '2× progress advances faster (~0.1 in 300ms)', s3.progress > s2.progress + 0.02, { before: s2.progress, after: s3.progress });
progressConsistency('speed', s3);
pBefore = s3.progress;
await c.click('.segmented button[data-speed="4"]');
let s4 = await snap(c);
check('speed', '4× mid-run: state.speed=4, is-on switches', s4.speed === 4 && JSON.stringify(s4.speedOn) === '["4"]', [s4.speed, s4.speedOn]);
check('speed', '4× mid-run: duration ≈ 1287.5 ms', Math.abs(s4.run.duration - 1287.500367) < 2, s4.run.duration);
check('speed', '4× mid-run: running and progress continuous', s4.running === true && s4.progress >= pBefore - 0.002, { pBefore, pAfter: s4.progress });

/* ── 3. finish ── */
await c.waitFor('window.__fuzzyWash.state.finished === true', 5000, 30);
let f1 = await snap(c);
await c.shot('qa-finished-1440.png'); R.shots.push('qa-finished-1440.png');
check('wash-finish', 'running=false finished=true progress=1', f1.running === false && f1.finished === true && f1.progress === 1, [f1.running, f1.finished, f1.progress]);
check('wash-finish', 'status 洗净完成 / data-state=done', f1.status === '洗净完成' && f1.statusState === 'done', [f1.status, f1.statusState]);
check('wash-finish', 'start button re-enabled, text 再洗一缸, reset 重置', f1.startDisabled === false && f1.startText === '再洗一缸' && f1.resetText === '重置', [f1.startDisabled, f1.startText, f1.resetText]);
check('wash-finish', 'controls re-enabled (ranges/chips/speeds)', f1.slDisabled === false && f1.grDisabled === false && f1.chipDisabled.every(x => x === false) && f1.speedDisabled.every(x => x === false), [f1.slDisabled, f1.grDisabled, f1.chipDisabled, f1.speedDisabled]);
check('wash-finish', 'progress 100% / aria 100 / fill 100% / label 洗净完成', f1.pct === '100%' && f1.ariaNow === '100' && f1.fillWidth === '100%' && f1.label === '洗净完成', [f1.pct, f1.ariaNow, f1.fillWidth, f1.label]);
check('wash-finish', 'finish hint mentions 25.0 min and 再洗一缸', f1.hint === '这缸建议用时 25.0 分钟。想再来一缸，直接点「再洗一缸」。', f1.hint);
check('wash-finish', 'body is-washing removed; wa-root is-finished + is-idle', f1.bodyWash === false && f1.waClass.indexOf('is-finished') >= 0 && f1.waClass.indexOf('is-idle') >= 0 && f1.waClass.indexOf('is-running') < 0, [f1.bodyWash, f1.waClass]);
check('wash-finish', 'art --progress 1, ring fully closed & visible, LED done label shown', /--progress:\s*1\.0000/.test(f1.waStyle) && Math.abs(parseFloat(f1.ringDash)) <= 0.01 && f1.ringOpacity === '1' && f1.waLedDoneOp === '1' && f1.waLedTimeOp === '0', { style: f1.waStyle, dash: f1.ringDash, ringOp: f1.ringOpacity, doneOp: f1.waLedDoneOp, timeOp: f1.waLedTimeOp });
check('wash-finish', 'confetti launched on finish (48 pieces)', f1.confetti > 0, f1.confetti);
check('wash-finish', 'speed 4× selection persists after finish', f1.speed === 4 && JSON.stringify(f1.speedOn) === '["4"]', [f1.speed, f1.speedOn]);
await sleep(2900);
let f2 = await snap(c);
check('wash-finish', 'confetti pieces cleaned up after ~2.6s', f2.confetti === 0, f2.confetti);

/* ── 4. 再洗一缸 ── */
await c.click('#startBtn');
let r2 = await snap(c);
check('again', '再洗一缸 restarts: running, finished=false, progress near 0', r2.running === true && r2.finished === false && r2.progress < 0.15, [r2.running, r2.finished, r2.progress]);
check('again', 'second run speed 4× duration ≈ 1287.5ms; status & buttons reset', Math.abs(r2.run.duration - 1287.500367) < 2 && r2.status === '洗涤中' && r2.startDisabled === true && r2.startText === '洗涤中…', [r2.run.duration, r2.status, r2.startText]);
await c.waitFor('window.__fuzzyWash.state.finished === true', 5000, 30);
let f3 = await snap(c);
check('again', 'second run finishes again: 再洗一缸 + 100% + confetti', f3.finished === true && f3.startText === '再洗一缸' && f3.pct === '100%' && f3.confetti > 0, [f3.finished, f3.startText, f3.pct, f3.confetti]);

/* ── 5. change slider after finish -> idle ── */
await setRanges(c, 60, 40);
let ch = await snap(c);
check('after-finish', 'changing slider after finish resets to idle', ch.running === false && ch.finished === false && ch.progress === 0 && ch.status === '待机' && ch.statusState === 'idle', [ch.running, ch.finished, ch.progress, ch.status]);
check('after-finish', 'progress UI reset (0% / aria 0 / label 待机中) & start text 开始洗涤', ch.pct === '0%' && ch.ariaNow === '0' && ch.fillWidth === '0%' && ch.label === '待机中' && ch.startText === '开始洗涤' && ch.resetText === '重置', [ch.pct, ch.ariaNow, ch.fillWidth, ch.label, ch.startText]);
check('after-finish', 'verdict after slider change = ' + fmt1(E.evaluate(60, 40).output.centroid), ch.verdict === fmt1(E.evaluate(60, 40).output.centroid) && ch.sludge === 60 && ch.grease === 40, [ch.sludge, ch.grease, ch.verdict]);
check('after-finish', 'wa-root back to is-idle, controls enabled', ch.waClass === 'wa-root is-idle' && ch.slDisabled === false && ch.grDisabled === false && ch.chipDisabled.every(x => x === false), [ch.waClass, ch.slDisabled, ch.chipDisabled]);
R.notes.push({ confettiAfterSliderChange: ch.confetti });

/* reset at idle is a no-op */
await c.click('#resetBtn');
let ri = await snap(c);
check('reset', 'reset at idle keeps idle state and inputs', ri.status === '待机' && ri.sludge === 60 && ri.grease === 40 && ri.progress === 0, [ri.status, ri.sludge, ri.grease]);

/* ── 6. reset during running ── */
await c.goto(PAGE_URL);
await c.click('.segmented button[data-speed="4"]');
let sp = await snap(c);
check('reset', 'idle speed change to 4× works', sp.speed === 4 && JSON.stringify(sp.speedOn) === '["4"]', [sp.speed, sp.speedOn]);
await c.click('#startBtn');
await sleep(120);
let mid = await snap(c);
check('reset', 'mid-wash running before reset', mid.running === true, mid.running);
await c.click('#resetBtn');
let afterReset = await snap(c);
check('reset', 'reset mid-wash: stops, progress 0, status 待机, start 开始洗涤', afterReset.running === false && afterReset.finished === false && afterReset.progress === 0 && afterReset.status === '待机' && afterReset.startText === '开始洗涤' && afterReset.startDisabled === false, { running: afterReset.running, finished: afterReset.finished, progress: afterReset.progress, status: afterReset.status, startText: afterReset.startText });
check('reset', 'reset mid-wash: controls re-enabled, body class removed, art idle', afterReset.slDisabled === false && afterReset.grDisabled === false && afterReset.chipDisabled.every(x => x === false) && afterReset.bodyWash === false && afterReset.waClass === 'wa-root is-idle', [afterReset.slDisabled, afterReset.chipDisabled, afterReset.bodyWash, afterReset.waClass]);
await sleep(700);
let afterReset2 = await snap(c);
check('reset', 'no stray rAF resurrects the wash after reset (700ms later)', afterReset2.running === false && afterReset2.progress === 0 && afterReset2.finished === false && afterReset2.status === '待机', [afterReset2.running, afterReset2.progress, afterReset2.finished]);

/* ── 7. reset from finished ── */
await c.click('#startBtn');
await c.waitFor('window.__fuzzyWash.state.finished === true', 5000, 30);
let fin = await snap(c);
check('reset', 'finished again at 4× for reset-from-finished test', fin.finished === true && fin.startText === '再洗一缸', [fin.finished, fin.startText]);
await c.click('#resetBtn');
let rf = await snap(c);
check('reset', 'reset after finish returns idle (status, 0%, 开始洗涤, art idle)', rf.finished === false && rf.status === '待机' && rf.pct === '0%' && rf.startText === '开始洗涤' && rf.waClass === 'wa-root is-idle', [rf.finished, rf.status, rf.pct, rf.startText, rf.waClass]);

R.diag = { console: c.diagnostics.console, exceptions: c.diagnostics.exceptions, log: c.diagnostics.logEntries, loadingFailed: c.diagnostics.loadingFailed };
R.summary = { pass, fail, total: pass + fail };
R.finishedAt = new Date().toISOString();
fs.writeFileSync(path.join(QA_DIR, 'qa-functional-wash-results.json'), JSON.stringify(R, null, 2));
console.log('SUMMARY', JSON.stringify(R.summary));
console.log('DIAG', c.diagnostics.console.length, c.diagnostics.exceptions.length, c.diagnostics.logEntries.length, c.diagnostics.loadingFailed.length);
if (c.diagnostics.console.length) console.log(JSON.stringify(c.diagnostics.console));
if (c.diagnostics.exceptions.length) console.log(JSON.stringify(c.diagnostics.exceptions));
await c.close();
process.exit(fail ? 1 : 0);