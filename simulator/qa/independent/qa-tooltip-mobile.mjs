import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, PAGE_URL, QA_DIR, sleep } from './cdp.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const R = { startedAt: new Date().toISOString(), checks: [], measurements: [], shots: [] };
let pass = 0, fail = 0;
function check(group, name, ok, detail) { R.checks.push({ group, name, ok: !!ok, detail }); if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + '[' + group + '] ' + name + (ok ? '' : ' :: ' + JSON.stringify(detail))); }
const c = await connect(); await c.enable();
await c.viewport(390, 844, { mobile: true });
await c.goto(PAGE_URL);
async function vpinfo() { return await c.evaluate('(function(){return {iw:innerWidth,ih:innerHeight,docW:document.documentElement.scrollWidth,bodyW:document.body.scrollWidth,cw:document.documentElement.clientWidth, vv: window.visualViewport ? {w:window.visualViewport.width,h:window.visualViewport.height,scale:window.visualViewport.scale} : null, sy:window.scrollY};})()'); }
let v0 = await vpinfo();
console.log('before scroll', JSON.stringify(v0));
await c.evaluate('document.getElementById("surfaceCanvas").scrollIntoView({block:"center",behavior:"instant"})');
await sleep(250);
let v1 = await vpinfo();
console.log('after scroll', JSON.stringify(v1));
const g = await c.evaluate('(function(){var cv=document.getElementById("surfaceCanvas");var r=cv.getBoundingClientRect();var w=r.width;var pad=w<520?{l:42,r:10,t:10,b:43}:{l:52,r:16,t:14,b:46};return {left:r.left,top:r.top,width:r.width,height:r.height,pad:pad,pw:w-pad.l-pad.r,ph:r.height-pad.t-pad.b};})()');
const pR = { x: g.left + g.pad.l + g.pw, y: g.top + g.pad.t + 0.5 * g.ph };
const pL = { x: g.left + g.pad.l, y: g.top + g.pad.t + 0.5 * g.ph };
await c.mouseMove(pR.x, pR.y); await sleep(200);
let v2 = await vpinfo();
let t2 = await c.evaluate('(function(){var t=document.getElementById("surfaceTip");var r=t.getBoundingClientRect();return {hidden:t.hidden,text:t.textContent,l:r.left,r:r.right,t:r.top,b:r.bottom,w:r.width};})()');
console.log('after right-edge hover', JSON.stringify(v2), JSON.stringify(t2));
await c.shot('qa-mobile-390-tooltip-right.png'); R.shots.push('qa-mobile-390-tooltip-right.png');
const scale = v2.vv ? v2.vv.scale : 1;
check('tooltip-mobile', 'hovering grease=100 at 390px causes layout viewport to expand / page zoom-out', v2.iw > 390 || (v2.vv && v2.vv.scale < 1), { iwBefore: v1.iw, iwAfter: v2.iw, vv: v2.vv, docW: v2.docW });
check('tooltip-mobile', 'tooltip right edge is clipped or exceeds 390px viewport', t2.r > 390 + 0.5, { tipRight: t2.r, viewport: 390 });
await c.mouseMove(5, 200); await sleep(250);
let v3 = await vpinfo();
console.log('after leave', JSON.stringify(v3));
check('tooltip-mobile', 'viewport snaps back to 390 after tooltip hides (transient expansion while visible)', v3.iw === 390 && v3.docW === 390, { after: v3.iw, docW: v3.docW });
await c.shot('qa-mobile-390-after-tooltip.png'); R.shots.push('qa-mobile-390-after-tooltip.png');

/* fresh reload to measure left edge at true 390 */
await c.goto(PAGE_URL);
await c.evaluate('document.getElementById("surfaceCanvas").scrollIntoView({block:"center",behavior:"instant"})');
await sleep(250);
let g2 = await c.evaluate('(function(){var cv=document.getElementById("surfaceCanvas");var r=cv.getBoundingClientRect();var w=r.width;var pad=w<520?{l:42,r:10,t:10,b:43}:{l:52,r:16,t:14,b:46};return {left:r.left,top:r.top,width:r.width,height:r.height,pad:pad,pw:w-pad.l-pad.r,ph:r.height-pad.t-pad.b};})()');
await c.mouseMove(g2.left + g2.pad.l, g2.top + g2.pad.t + 0.5 * g2.ph); await sleep(200);
let t3 = await c.evaluate('(function(){var t=document.getElementById("surfaceTip");var r=t.getBoundingClientRect();return {hidden:t.hidden,text:t.textContent,l:r.left,r:r.right};})()');
let v4 = await vpinfo();
console.log('left edge', JSON.stringify(v4), JSON.stringify(t3));
check('tooltip-mobile', 'left-edge tooltip is clipped at 390px (left < 0)', t3.l < -0.5, { tipLeft: t3.l });
await c.shot('qa-mobile-390-tooltip-left.png'); R.shots.push('qa-mobile-390-tooltip-left.png');

/* check if body overflow-x hidden prevents horizontal scroll on desktop 390 emulation */
const hs = await c.evaluate('(function(){window.scrollTo(300, window.scrollY); var x=window.scrollX; window.scrollTo(0, window.scrollY); return {scrollX:x, docW:document.documentElement.scrollWidth, iw:innerWidth};})()');
console.log('scrollX after trying scrollTo(300)', JSON.stringify(hs));

R.measurements = { v0, v1, v2, v3, t2, t3 };
R.summary = { pass, fail, total: pass + fail };
fs.writeFileSync(path.join(QA_DIR, 'qa-tooltip-mobile-results.json'), JSON.stringify(R, null, 2));
console.log('SUMMARY', JSON.stringify(R.summary));
await c.close();