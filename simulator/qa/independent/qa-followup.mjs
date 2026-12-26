import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, PAGE_URL, QA_DIR, sleep } from './cdp.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const R = { startedAt: new Date().toISOString(), checks: [], measurements: {}, shots: [], notes: [] };
let pass = 0, fail = 0;
function check(group, name, ok, detail) { R.checks.push({ group, name, ok: !!ok, detail }); if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + '[' + group + '] ' + name + (ok ? '' : ' :: ' + JSON.stringify(detail))); }
const c = await connect(); await c.enable();

function overflowScan() {
  var all = Array.prototype.slice.call(document.querySelectorAll('body *'));
  var vw = window.innerWidth; var offenders = [], clipped = [];
  for (var i = 0; i < all.length; i++) {
    var el = all[i]; if (el.closest('.page-bg, .confetti-layer, .skip-link, svg, .noscript')) continue;
    var s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden') continue;
    var r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) continue;
    if (r.right > vw + 0.5 || r.left < -0.5) offenders.push({ tag: el.tagName, id: el.id, cls: String(el.className.baseVal !== undefined ? el.className.baseVal : el.className).slice(0, 60), l: Math.round(r.left), r: Math.round(r.right) });
    if ((s.overflowX === 'hidden' || s.overflowX === 'clip' || s.textOverflow === 'ellipsis') && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) clipped.push({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 50), cw: el.clientWidth, sw: el.scrollWidth, text: (el.textContent || '').trim().slice(0, 60) });
  }
  var targets = []; Array.prototype.forEach.call(document.querySelectorAll('button, a[href], summary, input[type=range]'), function (el) { if (el.closest('.page-bg, .skip-link, svg, .confetti-layer')) return; var s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden') return; var r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return; targets.push({ tag: el.tagName, id: el.id, cls: String(el.className).split(' ')[0], text: (el.getAttribute('aria-label') || el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height) }); });
  return { vw: vw, docW: document.documentElement.scrollWidth, bodyW: document.body.scrollWidth, docH: document.documentElement.scrollHeight, offenders: offenders, clipped: clipped, targets: targets };
}

/* ══════ A. tooltip edge regression @ 1024 / 768 / 390 ══════ */
const widths = [ { name: '1024', w: 1024, h: 768, mobile: false }, { name: '768', w: 768, h: 1024, mobile: false }, { name: '390', w: 390, h: 844, mobile: true } ];
for (const wv of widths) {
  await c.viewport(wv.w, wv.h, { mobile: wv.mobile });
  await c.goto(PAGE_URL); await sleep(200);
  const base = await c.evaluate('(function(){return {iw:innerWidth, ih:innerHeight, docW:document.documentElement.scrollWidth, bodyW:document.body.scrollWidth, cw:document.documentElement.clientWidth};})()');
  await c.evaluate('document.getElementById("surfaceCanvas").scrollIntoView({block:"center",behavior:"instant"})'); await sleep(250);
  const g = await c.evaluate('(function(){var cv=document.getElementById("surfaceCanvas");var r=cv.getBoundingClientRect();var w=r.width;var pad=w<520?{l:42,r:10,t:10,b:43}:{l:52,r:16,t:14,b:46};return {left:r.left,top:r.top,width:r.width,height:r.height,pad:pad,pw:w-pad.l-pad.r,ph:r.height-pad.t-pad.b};})()');
  const pts = [ { n: 'left-mid', s: 50, g: 0 }, { n: 'right-mid', s: 50, g: 100 }, { n: 'top-mid', s: 100, g: 50 }, { n: 'bottom-mid', s: 0, g: 50 }, { n: 'right-top', s: 100, g: 100 }, { n: 'left-bottom', s: 0, g: 0 } ];
  const rows = [];
  for (const q of pts) {
    const x = g.left + g.pad.l + (q.g / 100) * g.pw; const y = g.top + g.pad.t + (1 - q.s / 100) * g.ph;
    await c.mouseMove(x, y); await sleep(120);
    const t = await c.evaluate('(function(){var t=document.getElementById("surfaceTip");var r=t.getBoundingClientRect();return {hidden:t.hidden,text:t.textContent,l:r.left,rt:r.right,t:r.top,b:r.bottom,w:r.width,iw:innerWidth,ih:innerHeight,docW:document.documentElement.scrollWidth,bodyW:document.body.scrollWidth,cw:document.documentElement.clientWidth};})()');
    const exp = await c.evaluate('window.__fuzzyWash.surfaceState.values[' + (q.s * 101 + q.g) + ']');
    const inside = t.hidden === false && t.l >= -0.5 && t.rt <= t.iw + 0.5 && t.t >= -0.5 && t.b <= t.ih + 0.5;
    const widthStable = t.iw === base.iw && t.cw === base.cw && t.docW === base.docW && t.bodyW === base.bodyW;
    const textOk = t.text === '污泥 ' + q.s + ' · 油脂 ' + q.g + ' → ' + exp.toFixed(1) + ' min';
    rows.push({ n: q.n, s: q.s, g: q.g, hidden: t.hidden, l: +t.l.toFixed(2), r: +t.rt.toFixed(2), t: +t.t.toFixed(2), b: +t.b.toFixed(2), iw: t.iw, docW: t.docW, text: t.text });
    check('tooltip-' + wv.name, q.n + ': visible, fully inside viewport (no clip)', inside, rows[rows.length - 1]);
    check('tooltip-' + wv.name, q.n + ': layout viewport / scrollWidth unchanged while tip visible', widthStable, { base, now: rows[rows.length - 1] });
    check('tooltip-' + wv.name, q.n + ': text/value correct', textOk, t.text);
    if (q.n === 'right-mid') { await c.shot('qa-followup-tooltip-' + wv.name + '-right.png'); R.shots.push('qa-followup-tooltip-' + wv.name + '-right.png'); }
    if (q.n === 'left-mid') { await c.shot('qa-followup-tooltip-' + wv.name + '-left.png'); R.shots.push('qa-followup-tooltip-' + wv.name + '-left.png'); }
  }
  await c.mouseMove(5, 300); await sleep(120);
  const after = await c.evaluate('(function(){var t=document.getElementById("surfaceTip");return {hidden:t.hidden,iw:innerWidth,docW:document.documentElement.scrollWidth};})()');
  check('tooltip-' + wv.name, 'after pointer leaves: tooltip hidden & width stays baseline', after.hidden === true && after.iw === base.iw && after.docW === base.docW, after);
  R.measurements['tooltip_' + wv.name] = { base, rows, after };
  console.log('TOOLTIP ' + wv.name + ' ' + JSON.stringify(rows.map(r => ({ n: r.n, l: r.l, r: r.r, iw: r.iw, docW: r.docW }))));
}

/* ══════ B. 390 chip/target sizes + footer nav + overflow ══════ */
await c.viewport(390, 844, { mobile: true }); await c.goto(PAGE_URL); await sleep(200);
const m390 = await c.evaluate([
  '(function(){',
  'var map = function (sel) { return Array.prototype.map.call(document.querySelectorAll(sel), function (b) { var r = b.getBoundingClientRect(); var s = getComputedStyle(b); return { text: b.textContent.trim().slice(0, 20), w: Math.round(r.width), h: Math.round(r.height), minH: s.minHeight, display: s.display }; }); };',
  'var fl = document.querySelector(".footer-links");',
  'return { chips: map("#presetRow .chip"), speeds: map(".segmented button"), footerLinks: map(".footer-links a"), footerNav: fl ? {display:getComputedStyle(fl).display, ariaLabel:fl.getAttribute("aria-label"), order:getComputedStyle(fl).order, width:Math.round(fl.getBoundingClientRect().width)} : null };',
  '})()'
].join(' '));
R.measurements.m390 = m390;
console.log('M390 ' + JSON.stringify(m390));
check('390-target', 'all 4 preset chips min-height >= 36 on mobile', m390.chips.length === 5 && m390.chips.filter(x => x.text.indexOf('演示') < 0).every(x => x.h >= 36), m390.chips);
check('390-target', 'all 3 speed buttons min-height >= 32 on mobile', m390.speeds.length === 3 && m390.speeds.every(x => x.h >= 32), m390.speeds);
check('390-target', 'mobile footer nav is visible (display:flex) with 4 named anchor links', m390.footerLinks.length === 4 && m390.footerNav && m390.footerNav.display === 'flex' && m390.footerNav.ariaLabel === '页脚导航', m390.footerNav);
const scan390 = await c.evaluate('(' + overflowScan.toString() + ')()');
R.measurements.scan390 = scan390;
check('390-target', '390: no document-level horizontal overflow after new elements (docW<=390)', scan390.docW <= 390 && scan390.bodyW <= 390, { docW: scan390.docW, bodyW: scan390.bodyW });
check('390-target', '390: no viewport-horizontal element overflow / no clipped text', scan390.offenders.length === 0 && scan390.clipped.length === 0, { off: scan390.offenders.slice(0, 10), clipped: scan390.clipped.slice(0, 10) });
R.notes.tinyTargets390 = scan390.targets.filter(x => x.h < 30);
console.log('TINY390', JSON.stringify(R.notes.tinyTargets390));
await c.evaluate('window.scrollTo(0, document.documentElement.scrollHeight)'); await sleep(250);
await c.shot('qa-followup-mobile-390-footer.png'); R.shots.push('qa-followup-mobile-390-footer.png');

/* footer nav link actually jumps */
await c.click('.footer-links a[href="#surface"]'); await sleep(1000);
const jump = await c.evaluate('(function(){var r=document.getElementById("surface").getBoundingClientRect();return {hash:location.hash, top:Math.round(r.top), scrollY:Math.round(scrollY)};})()');
check('390-target', 'new footer nav link 控制面 jumps to #surface', jump.hash === '#surface' && jump.top >= 0 && jump.top < 260 && jump.scrollY > 2000, jump);

/* ══════ C. 1024 theory 3 columns (no overflow); 768 → 1 column ══════ */
await c.viewport(1024, 768); await c.goto(PAGE_URL); await sleep(200);
const t1024 = await c.evaluate('(function(){var g=document.querySelector(".theory-grid");var cs=getComputedStyle(g);var cards=Array.prototype.map.call(document.querySelectorAll(".theory-card"),function(e){var r=e.getBoundingClientRect();return {l:Math.round(r.left),t:Math.round(r.top+scrollY),w:Math.round(r.width),h:Math.round(r.height),r:Math.round(r.right)};});return {cols:cs.gridTemplateColumns, count:cs.gridTemplateColumns.split(" ").length, cards:cards, vw:innerWidth, docW:document.documentElement.scrollWidth, gridW:Math.round(g.getBoundingClientRect().width)};})()');
R.measurements.theory1024 = t1024; console.log('THEORY1024 ' + JSON.stringify(t1024));
check('theory-1024', 'theory grid is 3 columns at 1024', t1024.count === 3 && t1024.cards.length === 3, t1024.cols);
check('theory-1024', '3 cards side by side: equal width, same top, each ~300px, last right within viewport', t1024.cards.every(x => x.t === t1024.cards[0].t) && Math.max(...t1024.cards.map(x => x.w)) - Math.min(...t1024.cards.map(x => x.w)) <= 1 && t1024.cards.every(x => x.w >= 280 && x.w <= 340) && t1024.cards.every(x => x.r <= 1024), t1024.cards);
check('theory-1024', '1024 page has no horizontal overflow after theory change', t1024.docW <= 1024, t1024.docW);
const scan1024 = await c.evaluate('(' + overflowScan.toString() + ')()');
R.measurements.scan1024 = scan1024;
check('theory-1024', '1024: no viewport-horizontal element overflow / no clipped text', scan1024.offenders.length === 0 && scan1024.clipped.length === 0, { off: scan1024.offenders.slice(0, 10), clipped: scan1024.clipped.slice(0, 10) });
const rc = await c.evaluate('(function(){var e=document.querySelector(".theory-grid");var r=e.getBoundingClientRect();return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height};})()');
await c.shot('qa-followup-theory-1024.png', { clip: { x: Math.max(0, rc.x - 12), y: rc.y - 12, width: Math.min(1024, rc.width + 24), height: rc.height + 24 } }); R.shots.push('qa-followup-theory-1024.png');

await c.viewport(768, 1024); await c.goto(PAGE_URL); await sleep(200);
const t768 = await c.evaluate('(function(){var g=document.querySelector(".theory-grid");var cs=getComputedStyle(g);var cards=Array.prototype.map.call(document.querySelectorAll(".theory-card"),function(e){var r=e.getBoundingClientRect();return {l:Math.round(r.left),t:Math.round(r.top+scrollY),w:Math.round(r.width),h:Math.round(r.height)};});return {cols:cs.gridTemplateColumns, count:cs.gridTemplateColumns.split(" ").length, cards:cards, vw:innerWidth, docW:document.documentElement.scrollWidth};})()');
R.measurements.theory768 = t768; console.log('THEORY768 ' + JSON.stringify(t768));
check('theory-768', '768 theory grid is single column (cards stacked, same left)', t768.count === 1 && t768.cards.length === 3 && t768.cards.every(x => x.l === t768.cards[0].l) && t768.cards[1].t > t768.cards[0].t && t768.cards[2].t > t768.cards[1].t, t768);
check('theory-768', '768 page has no horizontal overflow', t768.docW <= 768, t768.docW);
const scan768 = await c.evaluate('(' + overflowScan.toString() + ')()');
check('theory-768', '768: no viewport-horizontal element overflow / no clipped text', scan768.offenders.length === 0 && scan768.clipped.length === 0, { off: scan768.offenders.slice(0, 10), clipped: scan768.clipped.slice(0, 10) });

/* L-1 copy spot-check (no leftover left/right wording) */
const dirTxt = await c.evaluate('document.body.innerText');
const leftovers = ['调好右边两个旋钮', '左边是 3×3 的规则激活矩阵', '右边把激活的规则合成一条曲线'].filter(x => dirTxt.indexOf(x) >= 0);
check('copy-L1', 'old left/right directional copy removed at 768', leftovers.length === 0, leftovers);
await c.viewport(390, 844, { mobile: true }); await c.goto(PAGE_URL); await sleep(200);
const mTxt = await c.evaluate('document.body.innerText');
const okNew = mTxt.indexOf('先调「污泥」「油脂」两个旋钮') >= 0 && mTxt.indexOf('规则激活矩阵里') >= 0;
check('copy-L1', 'new neutral wording present at 390', okNew && leftovers.every(x => mTxt.indexOf(x) < 0), { okNew });

R.diag = { console: c.diagnostics.console, exceptions: c.diagnostics.exceptions, log: c.diagnostics.logEntries, loadingFailed: c.diagnostics.loadingFailed };
R.summary = { pass, fail, total: pass + fail };
R.finishedAt = new Date().toISOString();
fs.writeFileSync(path.join(QA_DIR, 'qa-followup-results.json'), JSON.stringify(R, null, 2));
console.log('SUMMARY', JSON.stringify(R.summary));
console.log('DIAG', c.diagnostics.console.length, c.diagnostics.exceptions.length, c.diagnostics.logEntries.length, c.diagnostics.loadingFailed.length);
if (c.diagnostics.console.length) console.log(JSON.stringify(c.diagnostics.console));
if (c.diagnostics.exceptions.length) console.log(JSON.stringify(c.diagnostics.exceptions));
await c.close();
process.exit(fail ? 1 : 0);