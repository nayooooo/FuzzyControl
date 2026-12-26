import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, PAGE_URL, QA_DIR, sleep } from './cdp.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const R = { startedAt: new Date().toISOString(), viewports: [], checks: [], notes: [], shots: [] };
let pass = 0, fail = 0;
function check(group, name, ok, detail) { R.checks.push({ group, name, ok: !!ok, detail: detail === undefined ? null : detail }); if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + '[' + group + '] ' + name + (ok ? '' : ' :: ' + JSON.stringify(detail))); }

function scanPage() {
  var vw = window.innerWidth, vh = window.innerHeight;
  var de = document.documentElement, b = document.body;
  var all = Array.prototype.slice.call(document.querySelectorAll('body *'));
  var offenders = [], clipped = [], smallText = [], tinyTargets = [], imgs = [];
  var skipSel = '.page-bg, .confetti-layer, .skip-link, svg, .noscript';
  for (var i = 0; i < all.length; i++) {
    var el = all[i];
    if (el.closest(skipSel)) continue;
    var s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') continue;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (r.right > vw + 0.5 || r.left < -0.5) {
      offenders.push({ tag: el.tagName.toLowerCase(), id: el.id, cls: String(el.className.baseVal !== undefined ? el.className.baseVal : el.className).slice(0, 80), left: Math.round(r.left * 10) / 10, right: Math.round(r.right * 10) / 10, w: Math.round(r.width), text: (el.textContent || '').trim().slice(0, 40) });
    }
    if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
      if (s.overflowX === 'hidden' || s.overflowX === 'clip' || s.overflowY === 'hidden' || s.overflowY === 'clip' || s.textOverflow === 'ellipsis') {
        clipped.push({ tag: el.tagName.toLowerCase(), id: el.id, cls: String(el.className.baseVal !== undefined ? el.className.baseVal : el.className).slice(0, 80), cw: el.clientWidth, sw: el.scrollWidth, ch: el.clientHeight, sh: el.scrollHeight, text: (el.textContent || '').trim().slice(0, 70), textOverflow: s.textOverflow, overflow: s.overflowX + '/' + s.overflowY });
      }
    }
    if (el.children.length === 0 && (el.textContent || '').trim() && s.display !== 'inline') {
      var fs = parseFloat(s.fontSize);
      if (fs < 10 && !el.closest('.wa-root')) smallText.push({ tag: el.tagName.toLowerCase(), cls: String(el.className.baseVal !== undefined ? el.className.baseVal : el.className).slice(0, 60), px: fs, text: (el.textContent || '').trim().slice(0, 40) });
    }
  }
  var inter = 'button, a[href], summary, input[type=range], .chip';
  Array.prototype.forEach.call(document.querySelectorAll(inter), function (el) {
    if (el.closest('.page-bg, .skip-link, svg, .confetti-layer')) return;
    var s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden') return;
    var r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return;
    if (r.height < 30 || r.width < 30) tinyTargets.push({ tag: el.tagName.toLowerCase(), id: el.id, cls: String(el.className).slice(0, 50), w: Math.round(r.width), h: Math.round(r.height), text: (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40) });
  });
  Array.prototype.forEach.call(document.images, function (im) {
    var r = im.getBoundingClientRect();
    imgs.push({ src: im.getAttribute('src'), complete: im.complete, nw: im.naturalWidth, nh: im.naturalHeight, w: Math.round(r.width), h: Math.round(r.height), alt: im.getAttribute('alt') });
  });
  var blocksSel = '.hero-copy, .hero-flow, .section-head, .bench > .panel, .reason-grid > .panel, .surface-panel, .theory-card, .rules-details, .about-strip, .site-footer .footer-inner, .site-header .header-inner';
  var blocks = Array.prototype.map.call(document.querySelectorAll(blocksSel), function (el) { var r = el.getBoundingClientRect(); return { el: el, r: r, cls: String(el.className).slice(0, 60), tag: el.tagName }; }).filter(function (x) { return x.r.width > 0 && x.r.height > 0; });
  var overlaps = [];
  for (var a = 0; a < blocks.length; a++) for (var bb = a + 1; bb < blocks.length; bb++) {
    var A = blocks[a].r, B = blocks[bb].r;
    var ow = Math.min(A.right, B.right) - Math.max(A.left, B.left); var oh = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
    if (ow > 4 && oh > 4) { if (blocks[a].el.contains(blocks[bb].el) || blocks[bb].el.contains(blocks[a].el)) continue; overlaps.push({ a: blocks[a].cls, b: blocks[bb].cls, ow: Math.round(ow), oh: Math.round(oh) }); }
  }
  var key = {};
  ['.hero-copy', '.hero-flow', '.bench', '.stage-card', '.control-card', '.reason-grid', '.rule-panel', '.defuzz-panel', '.surface-panel', '#surfaceCanvas', '.theory-grid', '.site-header .header-inner', '.footer-inner'].forEach(function (sel) { var el = document.querySelector(sel); if (el) { var r = el.getBoundingClientRect(); key[sel] = { l: Math.round(r.left), t: Math.round(r.top + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) }; } });
  return {
    vw: vw, vh: vh, docW: de.scrollWidth, docH: de.scrollHeight, bodyW: b.scrollWidth, docClientW: de.clientWidth,
    scrollbar: window.innerWidth - de.clientWidth,
    offenders: offenders, clipped: clipped, smallText: smallText.slice(0, 40), smallTextCount: smallText.length, tinyTargets: tinyTargets, imgs: imgs, overlaps: overlaps, key: key,
    headerH: Math.round(document.querySelector('.site-header').getBoundingClientRect().height),
    navDisplay: getComputedStyle(document.querySelector('.main-nav')).display,
    h1: (function () { var h = document.querySelector('h1'); var s = getComputedStyle(h); var r = h.getBoundingClientRect(); return { fs: s.fontSize, w: Math.round(r.width), sw: h.scrollWidth }; })()
  };
}

const c = await connect(); await c.enable();
const vps = [
  { name: '1440', w: 1440, h: 1000, mobile: false },
  { name: '1024', w: 1024, h: 768, mobile: false },
  { name: '768', w: 768, h: 1024, mobile: false },
  { name: '390', w: 390, h: 844, mobile: true }
];
for (const vp of vps) {
  await c.viewport(vp.w, vp.h, { mobile: vp.mobile });
  await c.goto(PAGE_URL);
  await sleep(250);
  const sc = await c.evaluate('(' + scanPage.toString() + ')()');
  R.viewports.push({ name: vp.name, w: vp.w, h: vp.h, mobile: vp.mobile, scan: sc });
  console.log('=== ' + vp.name + ' === vw=' + sc.vw + ' docW=' + sc.docW + ' docH=' + sc.docH + ' scrollbar=' + sc.scrollbar);
  console.log('offenders', sc.offenders.length, JSON.stringify(sc.offenders.slice(0, 20)));
  console.log('clipped', sc.clipped.length, JSON.stringify(sc.clipped.slice(0, 20)));
  console.log('smallText', sc.smallTextCount, JSON.stringify(sc.smallText.slice(0, 15)));
  console.log('tinyTargets', sc.tinyTargets.length, JSON.stringify(sc.tinyTargets.slice(0, 30)));
  console.log('imgs bad', sc.imgs.filter(i => !i.complete || !i.nw || !i.w || !i.h).length, JSON.stringify(sc.imgs));
  console.log('overlaps', JSON.stringify(sc.overlaps));
  console.log('key', JSON.stringify(sc.key));
  console.log('nav', sc.navDisplay, 'headerH', sc.headerH, 'h1', JSON.stringify(sc.h1));
  await c.shot('qa-' + vp.name + '.png'); R.shots.push('qa-' + vp.name + '.png');
  await c.shot('qa-' + vp.name + '-full.png', { fullPage: true }); R.shots.push('qa-' + vp.name + '-full.png');
  check('responsive-' + vp.name, 'no document-level horizontal overflow (scrollWidth <= innerWidth)', sc.docW <= sc.vw && sc.bodyW <= sc.vw, { docW: sc.docW, vw: sc.vw, bodyW: sc.bodyW, clientW: sc.docClientW });
  check('responsive-' + vp.name, 'all images loaded (complete, naturalWidth>0, rendered >0)', sc.imgs.every(i => i.complete && i.nw > 0 && i.nh > 0 && i.w > 0 && i.h > 0), sc.imgs.filter(i => !i.complete || !i.nw || !i.w));
  check('responsive-' + vp.name, 'no main-block overlap', sc.overlaps.length === 0, sc.overlaps);
  check('responsive-' + vp.name, 'no unexpected viewport-horizontal element overflow', sc.offenders.length === 0, sc.offenders.slice(0, 15));
  check('responsive-' + vp.name, 'no clipped text (except allowed ellipsis cases)', sc.clipped.length === 0, sc.clipped.slice(0, 15));
  R.notes.push({ vp: vp.name, clippedCount: sc.clipped.length, offenders: sc.offenders.length, smallTextCount: sc.smallTextCount, tinyTargets: sc.tinyTargets.length });
}

/* Edge tooltip clipping sweep + screenshots */
for (const vp of vps) {
  await c.viewport(vp.w, vp.h, { mobile: vp.mobile });
  await c.goto(PAGE_URL);
  await c.evaluate('document.getElementById("surfaceCanvas").scrollIntoView({block:"center",behavior:"instant"})');
  await sleep(250);
  const g = await c.evaluate('(function(){var cv=document.getElementById("surfaceCanvas");var r=cv.getBoundingClientRect();var w=r.width;var pad=w<520?{l:42,r:10,t:10,b:43}:{l:52,r:16,t:14,b:46};return {left:r.left,top:r.top,width:r.width,height:r.height,pad:pad,pw:w-pad.l-pad.r,ph:r.height-pad.t-pad.b};})()');
  const pts = [ { name: 'right-edge', s: 50, g: 100 }, { name: 'left-edge', s: 50, g: 0 }, { name: 'top-edge', s: 100, g: 50 }, { name: 'bottom-edge', s: 0, g: 50 } ];
  const rec = [];
  for (const q of pts) {
    const x = g.left + g.pad.l + (q.g / 100) * g.pw; const y = g.top + g.pad.t + (1 - q.s / 100) * g.ph;
    await c.mouseMove(x, y); await sleep(100);
    const t = await c.evaluate('(function(){var t=document.getElementById("surfaceTip");var r=t.getBoundingClientRect();var c=document.getElementById("surfaceCanvas").getBoundingClientRect();return {hidden:t.hidden,text:t.textContent,l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height,cv:{l:c.left,r:c.right,t:c.top,b:c.bottom},vw:innerWidth,vh:innerHeight};})()');
    rec.push({ name: q.name, ...t, clipL: Math.max(0, Math.round(-t.l)), clipR: Math.max(0, Math.round(t.r - t.vw)), clipT: Math.max(0, Math.round(-t.t)), clipB: Math.max(0, Math.round(t.b - t.vh)) });
    if (q.name === 'right-edge') await c.shot('qa-tooltip-right-edge-' + vp.name + '.png');
  }
  await c.mouseMove(5, 500);
  R.viewports.find(v => v.name === vp.name).tooltipEdges = rec;
  console.log('TOOLTIP ' + vp.name + ' ' + JSON.stringify(rec));
}

R.diag = { console: c.diagnostics.console, exceptions: c.diagnostics.exceptions, log: c.diagnostics.logEntries, loadingFailed: c.diagnostics.loadingFailed };
R.summary = { pass, fail, total: pass + fail };
R.finishedAt = new Date().toISOString();
fs.writeFileSync(path.join(QA_DIR, 'qa-responsive-results.json'), JSON.stringify(R, null, 2));
console.log('SUMMARY', JSON.stringify(R.summary));
console.log('DIAG', c.diagnostics.console.length, c.diagnostics.exceptions.length, c.diagnostics.logEntries.length, c.diagnostics.loadingFailed.length);
await c.close();