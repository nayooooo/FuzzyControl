import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { connect, PAGE_URL, QA_DIR, sleep } from './cdp.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const E = require(path.resolve(here, '../../fuzzy-engine.js'));
const fmt1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const R = { startedAt: new Date().toISOString(), checks: [], shots: [], notes: [] };
let pass = 0, fail = 0;
function check(group, name, ok, detail) { R.checks.push({ group, name, ok: !!ok, detail }); if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + '[' + group + '] ' + name + (ok ? '' : ' :: ' + JSON.stringify(detail))); }
const c = await connect(); await c.enable(); await c.viewport(1440, 1000);

function stPage() { var st = window.__fuzzyWash.state; var $ = function (id) { return document.getElementById(id); }; return { s: st.sludge, g: st.grease, speed: st.speed, running: st.running, finished: st.finished, progress: st.progress, verdict: $('verdictTime').textContent, status: $('statusText').textContent, startText: $('startBtnText').textContent, startDisabled: $('startBtn').disabled, pct: $('progressPct').textContent, label: $('progressLabel').textContent, speedOn: Array.prototype.map.call(document.querySelectorAll('.segmented button.is-on'), function (b) { return b.getAttribute('data-speed'); }), demoPressed: $('demoBtn').getAttribute('aria-pressed'), demoText: $('demoBtn').textContent, confetti: document.querySelectorAll('#confettiLayer .confetti-piece').length, slVal: $('sludgeRange').value, grVal: $('greaseRange').value, run: st.run ? { total: st.run.total, duration: st.run.duration, start: st.run.start, elapsed: performance.now() - st.run.start } : null }; }
async function st() { return await c.evaluate('(' + stPage.toString() + ')()'); }
const q = async (s) => await c.goto(PAGE_URL + '?' + s);

/* ── ?sludge=72&grease=92&speed=4&run=1 ── */
await q('sludge=72&grease=92&speed=4&run=1');
try { await c.waitFor('window.__fuzzyWash.state.running === true', 4000, 30); } catch (e) { console.log('wait running timeout'); }
let a = await st();
check('url-run', 'query values applied: 72/92, verdict 40.5', a.s === 72 && a.g === 92 && a.verdict === '40.5' && a.slVal === '72' && a.grVal === '92', [a.s, a.g, a.verdict]);
check('url-run', 'speed=4 selected at load', a.speed === 4 && JSON.stringify(a.speedOn) === '["4"]', [a.speed, a.speedOn]);
check('url-run', 'run=1 starts washing (running, 洗涤中, controls disabled)', a.running === true && a.status === '洗涤中' && a.startDisabled === true && a.startText === '洗涤中…', [a.running, a.status, a.startText]);
check('url-run', 'run.duration = (2400 + 40.4896×110)/4 ≈ 1713.5ms at 4×', a.run && Math.abs(a.run.duration - (2400 + E.evaluate(72, 92).output.centroid * 110) / 4) < 2, a.run);
await c.shot('qa-url-run-running.png'); R.shots.push('qa-url-run-running.png');
await c.waitFor('window.__fuzzyWash.state.finished === true', 5000, 30);
let b = await st();
check('url-run', 'run=1 reaches finished: 再洗一缸, 100%, confetti', b.finished === true && b.startText === '再洗一缸' && b.pct === '100%' && b.confetti > 0, [b.finished, b.startText, b.pct, b.confetti]);
await c.shot('qa-url-run-finished.png'); R.shots.push('qa-url-run-finished.png');

/* ── ?auto=1 ── */
await q('auto=1');
let autoOn = false;
try { await c.waitFor('document.getElementById("demoBtn").getAttribute("aria-pressed") === "true"', 4000, 40); autoOn = true; } catch (e) {}
let b0 = await st();
check('url-auto', 'auto=1 turns on demo (aria-pressed=true, text 停止演示)', autoOn && b0.demoPressed === 'true' && b0.demoText.indexOf('停止演示') >= 0, [autoOn, b0.demoPressed, b0.demoText]);
let moved = false; let firstMoved = null;
for (let i = 0; i < 60; i++) { const x = await c.evaluate('(function(){var st=window.__fuzzyWash.state;return {s:st.sludge,g:st.grease,v:document.getElementById("verdictTime").textContent};})()'); if (x.s !== 50 || x.g !== 50) { moved = true; firstMoved = x; break; } await sleep(80); }
check('url-auto', 'auto=1 actually begins changing inputs after load', moved, firstMoved);
if (firstMoved) check('url-auto', 'auto=1 changed state verdict matches engine', firstMoved.v === fmt1(E.evaluate(firstMoved.s, firstMoved.g).output.centroid), firstMoved);
await c.click('#demoBtn'); await sleep(200);
let b1 = await st(); await sleep(400); let b2 = await st();
check('url-auto', 'clicking demo stops auto=1 and values freeze', b1.demoPressed === 'false' && b1.s === b2.s && b1.g === b2.g, [b1.demoPressed, [b1.s, b1.g], [b2.s, b2.g]]);

/* ── ?sludge=45&grease=40&auto=1 (README example) ── */
await q('sludge=45&grease=40&auto=1');
let r0 = await st();
check('url-auto', 'sludge/grease query + auto=1: starts at 45/40 before auto moves', r0.s === 45 && r0.g === 40, [r0.s, r0.g]);
let auto2 = false; try { await c.waitFor('document.getElementById("demoBtn").getAttribute("aria-pressed") === "true"', 4000, 40); auto2 = true; } catch (e) {}
check('url-auto', 'README example ?sludge=45&grease=40&auto=1 activates demo', auto2, auto2);
await c.click('#demoBtn');

/* ── ?at=0.4&run=1&speed=4 ── */
await q('sludge=50&grease=50&speed=4&run=1&at=0.4');
try { await c.waitFor('window.__fuzzyWash.state.running === true', 4000, 30); } catch (e) {}
let at0 = await st();
try { await c.waitFor('window.__fuzzyWash.state.progress >= 0.4', 2000, 20); } catch (e) { console.log('wait progress timeout'); }
let at = await st();
check('url-at', 'at=0.4 starts mid-run (progress >= 0.4, < 0.95)', at.running === true && at.progress >= 0.4 && at.progress < 0.95, { p: at.progress, run: at.run, pImmediate: at0.progress });
await c.waitFor('window.__fuzzyWash.state.finished === true', 5000, 30);
let atf = await st();
check('url-at', 'at=0.4 run still reaches finished', atf.finished === true && atf.pct === '100%', [atf.finished, atf.pct]);

/* ── clamping / invalid params ── */
await q('sludge=150&grease=-5&speed=3');
let cl = await st();
check('url-robust', 'out-of-range sludge=150/grease=-5 clamp to 100/0; invalid speed=3 ignored (stays 1)', cl.s === 100 && cl.g === 0 && cl.speed === 1 && JSON.stringify(cl.speedOn) === '["1"]', cl);
check('url-robust', 'clamped state verdict matches engine (100/0)', cl.verdict === fmt1(E.evaluate(100, 0).output.centroid), cl.verdict);
await q('sludge=abc&grease=&speed=2');
let inv = await st();
check('url-robust', 'non-numeric sludge/grease fall back to 50/50; speed=2 is honored', inv.s === 50 && inv.g === 50 && inv.speed === 2 && JSON.stringify(inv.speedOn) === '["2"]', inv);
await q('sludge=25&grease=71');
let pt = await st();
check('url-robust', '?sludge=25&grease=71 idle → 33.9', pt.s === 25 && pt.g === 71 && pt.verdict === '33.9', [pt.s, pt.g, pt.verdict]);

/* ── prefers-reduced-motion ── */
await c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await c.goto(PAGE_URL);
let pr = await c.evaluate('(function(){var el=document.querySelector(".wa-clothes-spin"); return {mq:matchMedia("(prefers-reduced-motion: reduce)").matches, dur:el?getComputedStyle(el).animationDuration:null, sb:getComputedStyle(document.documentElement).scrollBehavior};})()');
check('reduced-motion', 'prefers-reduced-motion is honored (media matches, animations ~0ms, smooth scroll off)', pr.mq === true && pr.sb === 'auto' && (pr.dur === '0.001ms' || pr.dur === '1e-06s' || pr.dur === '0s'), pr);
await c.click('#startBtn'); await sleep(80);
let rm = await st();
check('reduced-motion', 'reduced-motion wash duration ≈ 800ms (min(900, 300+25*20))', rm.running === true && rm.run && Math.abs(rm.run.duration - 800.000267) < 2, rm.run);
await c.waitFor('window.__fuzzyWash.state.finished === true', 4000, 30);
let rmf = await st();
check('reduced-motion', 'reduced-motion finish completes, but no confetti', rmf.finished === true && rmf.startText === '再洗一缸' && rmf.confetti === 0, [rmf.finished, rmf.startText, rmf.confetti]);
await c.send('Emulation.setEmulatedMedia', { features: [] });

R.diag = { console: c.diagnostics.console, exceptions: c.diagnostics.exceptions, log: c.diagnostics.logEntries, loadingFailed: c.diagnostics.loadingFailed };
R.summary = { pass, fail, total: pass + fail };
fs.writeFileSync(path.join(QA_DIR, 'qa-url-reduced-results.json'), JSON.stringify(R, null, 2));
console.log('SUMMARY', JSON.stringify(R.summary));
console.log('DIAG', c.diagnostics.console.length, c.diagnostics.exceptions.length, c.diagnostics.logEntries.length, c.diagnostics.loadingFailed.length);
if (c.diagnostics.console.length) console.log(JSON.stringify(c.diagnostics.console));
if (c.diagnostics.exceptions.length) console.log(JSON.stringify(c.diagnostics.exceptions));
await c.close();
process.exit(fail ? 1 : 0);