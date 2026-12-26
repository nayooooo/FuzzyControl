import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, PAGE_URL, QA_DIR, sleep } from './cdp.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const R = { startedAt: new Date().toISOString(), checks: [], notes: [], shots: [] };
let pass = 0, fail = 0;
function check(group, name, ok, detail) { R.checks.push({ group, name, ok: !!ok, detail }); if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + '[' + group + '] ' + name + (ok ? '' : ' :: ' + JSON.stringify(detail))); }

function a11yDom() {
  var $ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var byId = {};
  $('[id]').forEach(function (e) { byId[e.id] = (byId[e.id] || 0) + 1; });
  var dupIds = Object.keys(byId).filter(function (k) { return byId[k] > 1; });
  var missingRefs = [];
  $('[aria-labelledby],[aria-describedby],[aria-controls],[aria-owns],[aria-activedescendant],[for]').forEach(function (e) {
    var attrs = ['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-activedescendant', 'for'];
    attrs.forEach(function (a) { var v = e.getAttribute(a); if (!v) return; v.trim().split(/\s+/).forEach(function (id) { if (!byId[id]) missingRefs.push({ tag: e.tagName, id: e.id, attr: a, missing: id }); }); });
  });
  var headings = $('h1,h2,h3,h4,h5,h6').map(function (h) { return { tag: h.tagName, level: Number(h.tagName[1]), id: h.id, text: h.innerText.replace(/\s+/g, ' ').trim().slice(0, 70) }; });
  var skipped = []; var maxSeen = 0; headings.forEach(function (h) { if (h.level > maxSeen + 1) skipped.push(h); if (h.level > maxSeen) maxSeen = h.level; });
  var imgs = $('img').map(function (i) { return { src: i.getAttribute('src'), alt: i.getAttribute('alt'), hasAlt: i.hasAttribute('alt'), altLen: (i.getAttribute('alt') || '').length, role: i.getAttribute('role'), w: Math.round(i.getBoundingClientRect().width) }; });
  var inputs = $('input, select, textarea').map(function (i) { return { tag: i.tagName, id: i.id, type: i.type, min: i.min, max: i.max, step: i.step, value: i.value, ariaLabel: i.getAttribute('aria-label'), labels: i.labels ? i.labels.length : -1, ariaValueText: i.getAttribute('aria-valuetext') }; });
  var buttons = $('button').map(function (b) { var n = (b.getAttribute('aria-label') || b.innerText || b.textContent || '').replace(/\s+/g, ' ').trim(); return { id: b.id, text: n, ariaPressed: b.getAttribute('aria-pressed'), ariaExpanded: b.getAttribute('aria-expanded'), disabled: b.disabled }; });
  var links = $('a[href]').map(function (a) { var href = a.getAttribute('href'); return { text: (a.getAttribute('aria-label') || a.innerText || '').replace(/\s+/g, ' ').trim(), href: href, target: a.getAttribute('target'), rel: a.getAttribute('rel'), hashOk: href.charAt(0) !== '#' ? null : !!document.querySelector(href) }; });
  var badHash = links.filter(function (l) { return l.href.charAt(0) === '#' && !l.hashOk; });
  var noNameLinks = links.filter(function (l) { return !l.text; });
  var noNameButtons = buttons.filter(function (b) { return !b.text; });
  var tabindexPos = $('[tabindex]').filter(function (e) { return Number(e.getAttribute('tabindex')) > 0; }).map(function (e) { return e.tagName + '#' + e.id; });
  var focusable = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
  var focusables = $(focusable).filter(function (e) { return e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; });
  var focusablesInfo = focusables.map(function (e) { return { tag: e.tagName, id: e.id, text: (e.getAttribute('aria-label') || e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 42) }; });
  var hiddenFocusable = $('[aria-hidden="true"] a[href], [aria-hidden="true"] button, [aria-hidden="true"] input, [aria-hidden="true"] [tabindex]').filter(function (e) { return e.getClientRects().length > 0 && !e.closest('.wa-root'); }).map(function (e) { return e.tagName + '.' + e.className; });
  var live = $('[aria-live]').map(function (e) { return { id: e.id, live: e.getAttribute('aria-live'), atomic: e.getAttribute('aria-atomic'), text: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 60) }; });
  var table = document.getElementById('ruleMatrix');
  var tableDirectRoles = Array.prototype.map.call(table.children, function (e) { return e.getAttribute('role') || e.tagName; });
  var tableRows = table.querySelectorAll('[role=row], tr').length;
  var landmarks = $('header, nav, main, footer, [role=banner], [role=navigation], [role=main], [role=contentinfo]').map(function (e) { return { tag: e.tagName, id: e.id, ariaLabel: e.getAttribute('aria-label') }; });
  var canvas = $('canvas').map(function (e) { return { id: e.id, role: e.getAttribute('role'), label: e.getAttribute('aria-label') }; });
  return {
    lang: document.documentElement.lang, title: document.title, metaViewport: document.querySelector('meta[name=viewport]') && document.querySelector('meta[name=viewport]').content,
    dupIds: dupIds, missingRefs: missingRefs, headings: headings, skippedHeadings: skipped, imgs: imgs,
    inputs: inputs, buttons: buttons, noNameButtons: noNameButtons, links: links, badHash: badHash, noNameLinks: noNameLinks,
    tabindexPos: tabindexPos, focusableCount: focusables.length, focusables: focusablesInfo, hiddenFocusable: hiddenFocusable,
    live: live, tableDirectRoles: tableDirectRoles, tableRows: tableRows, landmarks: landmarks, canvas: canvas,
    tableAriaRowCount: table.getAttribute('aria-rowcount'), tableAriaColCount: table.getAttribute('aria-colcount'), tableRowWrapCount: table.querySelectorAll('.rm-row').length, tableCellsIndexed: Array.prototype.map.call(table.querySelectorAll('.rule-cell'), function (e) { return e.getAttribute('aria-rowindex') + ':' + e.getAttribute('aria-colindex'); }), tableHeadCount: table.querySelectorAll('[role=columnheader]').length, tableRowHeadCount: table.querySelectorAll('[role=rowheader]').length,
    mainCount: document.querySelectorAll('main').length,
    h1Count: document.querySelectorAll('h1').length,
    selectionText: window.getSelection ? String(window.getSelection()) : '',
    ariaHiddenCount: document.querySelectorAll('[aria-hidden="true"]').length,
    summaryCount: document.querySelectorAll('details > summary').length,
    detailsOpen: document.querySelector('details.rules-details').open,
    labelForCount: document.querySelectorAll('label[for]').length
  };
}

const c = await connect(); await c.enable(); await c.viewport(1440, 1000); await c.goto(PAGE_URL);
const dom = await c.evaluate('(' + a11yDom.toString() + ')()');
R.dom = dom;
check('a11y-structure', 'lang=zh-CN, title, viewport meta present', dom.lang === 'zh-CN' && dom.title.length > 0 && /width=device-width/.test(dom.metaViewport || ''), [dom.lang, dom.title, dom.metaViewport]);
check('a11y-structure', 'exactly one h1; heading levels never skip', dom.h1Count === 1 && dom.skippedHeadings.length === 0, { h1Count: dom.h1Count, skipped: dom.skippedHeadings, headings: dom.headings });
check('a11y-structure', 'no duplicate ids', dom.dupIds.length === 0, dom.dupIds);
check('a11y-structure', 'all aria-labelledby/describedby/controls/for references resolve', dom.missingRefs.length === 0, dom.missingRefs);
check('a11y-structure', 'all <img> have alt; 3 diagram images have descriptive alt; icons decorative alt=""', dom.imgs.every(i => i.hasAlt) && dom.imgs.filter(i => i.src.indexOf('diagrams/') >= 0).every(i => i.altLen >= 12) && dom.imgs.filter(i => i.src.indexOf('icon-') >= 0).every(i => i.alt === ''), dom.imgs);
check('a11y-structure', 'both sliders have aria-label; min/max/step correct; no <label for> used', dom.inputs.length === 2 && dom.inputs.every(i => i.ariaLabel && i.type === 'range' && i.min === '0' && i.max === '100' && i.step === '1') && dom.labelForCount === 0, dom.inputs);
check('a11y-structure', 'all buttons have non-empty accessible text/name', dom.noNameButtons.length === 0 && dom.buttons.length >= 10, { count: dom.buttons.length, noName: dom.noNameButtons });
check('a11y-structure', 'all links have accessible names and # targets exist', dom.noNameLinks.length === 0 && dom.badHash.length === 0, { noName: dom.noNameLinks, badHash: dom.badHash });
check('a11y-structure', 'external links use target=_blank + rel=noopener', dom.links.filter(l => l.target === '_blank').every(l => (l.rel || '').indexOf('noopener') >= 0), dom.links.filter(l => l.target === '_blank'));
check('a11y-structure', 'single main landmark; header/nav/footer landmarks present', dom.mainCount === 1 && dom.landmarks.some(x => x.tag === 'HEADER') && dom.landmarks.some(x => x.tag === 'NAV') && dom.landmarks.some(x => x.tag === 'FOOTER'), dom.landmarks);
check('a11y-structure', 'no positive tabindex; no focusable inside aria-hidden', dom.tabindexPos.length === 0 && dom.hiddenFocusable.length === 0, { tabindexPos: dom.tabindexPos, hiddenFocusable: dom.hiddenFocusable });
check('a11y-structure', 'canvas have role=img + aria-label', dom.canvas.length === 2 && dom.canvas.every(x => x.role === 'img' && x.label && x.label.length > 5), dom.canvas);
check('a11y-structure', 'aria-live region exists for rule insight', dom.live.some(x => x.id === 'insight' && x.live === 'polite'), dom.live);
check('a11y-structure', 'FIXED: rule table has 4 role=row wrappers (1 header + 3 data), 9 cells with aria-rowindex/colindex, aria-rowcount/colcount=4', dom.tableRowWrapCount === 4 && dom.tableRows === 4 && dom.tableAriaRowCount === '4' && dom.tableAriaColCount === '4' && dom.tableHeadCount === 4 && dom.tableRowHeadCount === 3 && dom.tableCellsIndexed.length === 9 && dom.tableCellsIndexed.every((v, i) => v === (Math.floor(i / 3) + 2) + ':' + ((i % 3) + 2)), { tableDirectRoles: dom.tableDirectRoles, tableRows: dom.tableRows, tableRowWrapCount: dom.tableRowWrapCount, aria: [dom.tableAriaRowCount, dom.tableAriaColCount], cells: dom.tableCellsIndexed, heads: [dom.tableHeadCount, dom.tableRowHeadCount] });

/* AX tree */
const ax = await c.send('Accessibility.getFullAXTree');
const axNodes = ax.nodes.filter(n => !n.ignored);
const simple = axNodes.map(n => ({ role: n.role && n.role.value, name: n.name && n.name.value, value: n.value && n.value.value, props: Object.fromEntries((n.properties || []).map(p => [p.name, p.value && p.value.value])), childIds: n.childIds || [], nodeId: n.nodeId, parentId: n.parentId }));
R.axSummary = { total: axNodes.length, roles: {} };
simple.forEach(n => { R.axSummary.roles[n.role] = (R.axSummary.roles[n.role] || 0) + 1; });
const axButtons = simple.filter(n => n.role === 'button').map(n => ({ name: n.name, props: n.props }));
const axSliders = simple.filter(n => n.role === 'slider').map(n => ({ name: n.name, value: n.value, props: n.props }));
const axHeadings = simple.filter(n => n.role === 'heading').map(n => ({ name: n.name, level: n.props.level }));
const axImgs = simple.filter(n => n.role === 'image' || n.role === 'img').map(n => ({ name: n.name }));
const axPb = simple.filter(n => n.role === 'progressbar').map(n => ({ name: n.name, value: n.value, props: n.props }));
const axTable = simple.find(n => n.role === 'table');
const axTableInfo = axTable ? { name: axTable.name, childRoles: axTable.childIds.map(id => { const x = simple.find(q => q.nodeId === id); return x ? x.role + ':' + (x.name || '').slice(0, 20) : '?'; }) } : null;
R.ax = { axButtons, axSliders, axHeadings, axImgs, axPb, axTableInfo };
console.log('AX roles', JSON.stringify(R.axSummary.roles));
console.log('AX buttons', JSON.stringify(axButtons.map(b => b.name)));
console.log('AX sliders', JSON.stringify(axSliders));
console.log('AX progressbar', JSON.stringify(axPb));
console.log('AX images', JSON.stringify(axImgs));
console.log('AX table', JSON.stringify(axTableInfo));
check('a11y-ax', 'every AX button has a non-empty accessible name', axButtons.length > 0 && axButtons.every(b => b.name && b.name.trim().length > 0), axButtons);
check('a11y-ax', '2 sliders exposed with names + values in AX tree', axSliders.length === 2 && axSliders.every(s => s.name && s.name.indexOf('污泥') >= 0 || s.name.indexOf('油脂') >= 0), axSliders);
check('a11y-ax', 'progressbar exposed with name 洗涤进度 and value 0', axPb.length === 1 && axPb[0].name === '洗涤进度' && Number(axPb[0].value) === 0, axPb);
check('a11y-ax', 'AX tree exposes rule table → 4 rows → headers/cells', !!axTableInfo && axTableInfo.childRoles.filter(x => x.indexOf('row:') === 0 || x.indexOf('row') === 0).length === 4, axTableInfo);
check('a11y-ax', 'all 3 diagram + 2 icons + washer exposed as images (5 imgs + washer + canvases)', axImgs.length >= 5, axImgs);

/* Check whether selected states are exposed for speed and preset chips */
await c.click('.chip[data-sludge="72"][data-grease="92"]');
await c.click('.segmented button[data-speed="2"]');
const ax2 = await c.send('Accessibility.getFullAXTree');
const simple2 = ax2.nodes.filter(n => !n.ignored);
const pressedInfo = [];
for (const name of ['2×', '1×', '火锅溅一身', '日常换洗', '▶ 自动演示']) {
  for (const n of simple2) { if (n.role && n.role.value === 'button' && n.name && n.name.value === name) { pressedInfo.push({ name, props: Object.fromEntries((n.properties || []).map(p => [p.name, p.value && p.value.value])) }); } }
}
R.pressedInfo = pressedInfo; console.log('pressedInfo', JSON.stringify(pressedInfo));
const getP = (nm) => { const x = pressedInfo.find(v => v.name === nm); return x && x.props ? x.props.pressed : undefined; };
const pressedAny = pressedInfo.map(x => x.props.pressed);
const domPressed = await c.evaluate('(function(){return Array.prototype.map.call(document.querySelectorAll(".chip[data-sludge], .segmented button"), function(b){return {name:b.textContent.trim(), pressed:b.getAttribute("aria-pressed"), cls:b.className};});})()');
console.log('pressedAny', JSON.stringify(pressedAny), 'domPressed', JSON.stringify(domPressed));
check('a11y-state', 'FIXED: selected chip + active speed exposed as aria-pressed=true in AX tree (and others false)', String(getP('2×')) === 'true' && String(getP('1×')) === 'false' && String(getP('火锅溅一身')) === 'true' && String(getP('日常换洗')) === 'false' && domPressed.every(x => x.pressed === (x.cls.indexOf('is-active') >= 0 || x.cls.indexOf('is-on') >= 0 ? 'true' : 'false')), { pressedInfo, domPressed });

/* Tab order + focus-visibility */
await c.goto(PAGE_URL);
await c.evaluate('window.scrollTo(0,0); if (document.activeElement) document.activeElement.blur();');
const order = [];
for (let i = 0; i < 26; i++) {
  await c.key('Tab', { code: 'Tab', vk: 9 });
  await sleep(60);
  const o = await c.evaluate('(function(){var e=document.activeElement;if(!e||e===document.body)return {tag:"BODY"};var s=getComputedStyle(e);var r=e.getBoundingClientRect();return {tag:e.tagName,id:e.id,text:(e.getAttribute("aria-label")||e.innerText||e.textContent||"").replace(/\s+/g," ").trim().slice(0,40),fv:e.matches(":focus-visible"),outline:s.outlineStyle+" "+s.outlineWidth,top:Math.round(r.top),visible:r.top<innerHeight&&r.bottom>0};})()');
  order.push(o);
}
R.tabOrder = order;
console.log('TAB ORDER', JSON.stringify(order.map(o => o.tag + (o.id ? '#' + o.id : '') + ':' + (o.text || '').slice(0, 20))));
const seen = order.map(o => (o.id || o.text || o.tag));
const uniq = Array.from(new Set(seen));
check('a11y-keyboard', 'Tab order reaches all ' + dom.focusableCount + ' focusable elements then cycles', uniq.length >= dom.focusableCount, { uniq: uniq.length, expected: dom.focusableCount, seen: uniq });
check('a11y-keyboard', 'every tabbed element shows :focus-visible and a solid outline >= 2px', order.every(o => o.tag === 'BODY' || (o.fv === true && /solid/.test(o.outline) && parseFloat(o.outline.split(' ').pop()) >= 2)), order.filter(o => o.tag !== 'BODY' && !(o.fv && /solid/.test(o.outline))));
check('a11y-keyboard', 'first Tab lands on skip-link, then brand link', order[0].id === '' && order[0].text.indexOf('跳到模拟器') >= 0 && order[1].tag === 'A', [order[0], order[1]]);

/* skip link actually skips */
await c.goto(PAGE_URL);
await c.key('Tab', { code: 'Tab', vk: 9 }); await sleep(60);
const sk1 = await c.evaluate('({id:document.activeElement.id, text:document.activeElement.textContent.trim()})');
await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' });
await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
await sleep(900);
const sk2 = await c.evaluate('({hash:location.hash, y:Math.round(scrollY), active:document.activeElement.id || document.activeElement.tagName})');
await c.key('Tab', { code: 'Tab', vk: 9 }); await sleep(80);
const sk3 = await c.evaluate('(function(){var e=document.activeElement;return {id:e.id, ok:!!e.closest("#simulator"), text:(e.getAttribute("aria-label")||e.innerText||"").replace(/\s+/g," ").trim().slice(0,30)};})()');
check('a11y-keyboard', 'skip link is first tab stop and moves focus/log to #simulator', sk1.text === '跳到模拟器' && sk2.hash === '#simulator' && sk2.y > 500, { sk1, sk2 });
check('a11y-keyboard', 'Tab after skip link lands inside #simulator', sk3.ok === true, sk3);

/* details summary keyboard toggle */
await c.evaluate('document.querySelector("details.rules-details summary").focus()');
await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' });
await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
await sleep(150);
const det = await c.evaluate('({open:document.querySelector("details.rules-details").open, preH:Math.round(document.querySelector("details.rules-details pre").getBoundingClientRect().height), preSW:document.querySelector("details.rules-details pre").scrollWidth, preCW:document.querySelector("details.rules-details pre").clientWidth})');
check('a11y-keyboard', 'rules <details> opens via keyboard Enter and shows 9-rule code block', det.open === true && det.preH > 100, det);

R.diag = { console: c.diagnostics.console, exceptions: c.diagnostics.exceptions, log: c.diagnostics.logEntries, loadingFailed: c.diagnostics.loadingFailed };
R.summary = { pass, fail, total: pass + fail };
fs.writeFileSync(path.join(QA_DIR, 'qa-a11y-results.json'), JSON.stringify(R, null, 2));
console.log('SUMMARY', JSON.stringify(R.summary));
console.log('DIAG', c.diagnostics.console.length, c.diagnostics.exceptions.length, c.diagnostics.logEntries.length, c.diagnostics.loadingFailed.length);
await c.close();