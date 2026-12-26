import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, PAGE_URL, QA_DIR, sleep } from './cdp.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const R = { startedAt: new Date().toISOString(), checks: [], notes: [], resources: [] };
let pass = 0, fail = 0;
function check(group, name, ok, detail) { R.checks.push({ group, name, ok: !!ok, detail }); if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + '[' + group + '] ' + name + (ok ? '' : ' :: ' + JSON.stringify(detail))); }
const c = await connect(); await c.enable(); await c.viewport(1440, 1000); await c.goto(PAGE_URL); await sleep(600);
const res = c.diagnostics.responses.slice();
const fileRes = res.filter(r => r.url.startsWith('file:'));
const dataRes = res.filter(r => r.url.startsWith('data:'));
const httpRes = res.filter(r => /^https?:/.test(r.url));
R.resources = fileRes.map(r => ({ file: r.url.replace(/^file:\/\/\//, '').replace(/^.*simulator\//, 'simulator/'), status: r.status, mime: r.mimeType, type: r.type }));
console.log('RESOURCES ' + JSON.stringify(R.resources));
console.log('data URIs', dataRes.length, dataRes.map(x => x.url.length));
check('network', 'all file:// resources return HTTP 200 (12 resources)', fileRes.length === 12 && fileRes.every(r => r.status === 200), fileRes.map(r => [r.url.split('/').pop(), r.status]));
check('network', 'no failed network loads', c.diagnostics.loadingFailed.length === 0, c.diagnostics.loadingFailed);
check('network', 'no external HTTP(S) requests (pure local, zero network)', httpRes.length === 0 && c.diagnostics.requests.filter(r => /^https?:/.test(r.url)).length === 0, httpRes);
check('network', 'all declared images loaded (complete + naturalWidth>0)', await c.evaluate('Array.from(document.images).every(i=>i.complete&&i.naturalWidth>0)'), true);
const expectedNames = ['index.html','styles.css','washer-art.css','icon-mud.svg','icon-oil.svg','memberships.png','controller-core.jpg','fit.jpg','texture-grain.svg','fuzzy-engine.js','washer-art.js','app.js'];
const gotNames = R.resources.map(x => path.basename(x.file));
check('network', 'expected 12 resources loaded incl. texture, diagrams, 3 JS', expectedNames.every(n => gotNames.includes(n)), { expectedNames, gotNames });
check('network', 'favicon file exists on disk', fs.existsSync(path.join(QA_DIR, '..', 'assets', 'favicon.svg')), null);

/* aria-pressed sync across interaction paths */
await c.click('.chip[data-sludge="72"][data-grease="92"]');
let ap1 = await c.evaluate('(function(){return Array.prototype.map.call(document.querySelectorAll(".chip[data-sludge]"),function(b){return b.getAttribute("aria-pressed");}).join(",")+"|"+Array.prototype.map.call(document.querySelectorAll(".segmented button"),function(b){return b.getAttribute("aria-pressed");}).join(",");})()');
check('aria-sync', 'chip click: exactly the 72/92 chip aria-pressed=true; speed 1× still true', ap1 === 'false,false,true,false|true,false,false', ap1);
await c.evaluate('(function(){var a=document.getElementById("sludgeRange"),b=document.getElementById("greaseRange");a.value=60;b.value=40;a.dispatchEvent(new Event("input",{bubbles:true}));})()'); await sleep(80);
let ap2 = await c.evaluate('Array.prototype.map.call(document.querySelectorAll(".chip[data-sludge]"),function(b){return b.getAttribute("aria-pressed");}).join(",")');
check('aria-sync', 'slider change clears all chip aria-pressed (no preset selected)', ap2 === 'false,false,false,false', ap2);
await c.click('.segmented button[data-speed="4"]');
let ap3 = await c.evaluate('Array.prototype.map.call(document.querySelectorAll(".segmented button"),function(b){return b.getAttribute("aria-pressed");}).join(",")');
check('aria-sync', 'speed 4× click updates aria-pressed to 4× only', ap3 === 'false,false,true', ap3);
await c.goto(PAGE_URL + '?speed=2&sludge=45&grease=40');
let ap4 = await c.evaluate('Array.prototype.map.call(document.querySelectorAll(".segmented button"),function(b){return b.getAttribute("aria-pressed");}).join(",")+"|"+Array.prototype.map.call(document.querySelectorAll(".chip[data-sludge]"),function(b){return b.getAttribute("aria-pressed");}).join(",");')
check('aria-sync', 'URL ?speed=2&sludge=45&grease=40 sets aria-pressed for 2× and 日常换洗', ap4 === 'false,true,false|false,true,false,false', ap4);

/* interaction sweep for console errors */
await c.goto(PAGE_URL);
await c.click('#startBtn'); await sleep(250);
await c.click('#resetBtn'); await sleep(120);
await c.click('#demoBtn'); await sleep(500); await c.click('#demoBtn'); await sleep(120);
await c.click('.segmented button[data-speed="4"]'); await c.click('#startBtn');
await c.waitFor('window.__fuzzyWash.state.finished === true', 5000, 30); await sleep(200);
await c.click('#resetBtn'); await sleep(200);
const errs = c.diagnostics.console.filter(x => x.type === 'error' || x.type === 'assert');
const warns = c.diagnostics.console.filter(x => x.type === 'warning');
const logErr = c.diagnostics.logEntries.filter(x => x.level === 'error');
console.log('CONSOLE', c.diagnostics.console.length, 'EXC', c.diagnostics.exceptions.length, 'LOG', c.diagnostics.logEntries.length);
check('console', 'zero console errors/warnings across load + chip/slider/speed/auto/wash/reset sweep', errs.length === 0 && warns.length === 0 && c.diagnostics.exceptions.length === 0 && logErr.length === 0, { errs, warns, exc: c.diagnostics.exceptions, logErr });
check('console', 'page has no unhandled exceptions', c.diagnostics.exceptions.length === 0, c.diagnostics.exceptions);

R.diag = { console: c.diagnostics.console, exceptions: c.diagnostics.exceptions, log: c.diagnostics.logEntries, loadingFailed: c.diagnostics.loadingFailed };
R.summary = { pass, fail, total: pass + fail };
fs.writeFileSync(path.join(QA_DIR, 'qa-network-console-results.json'), JSON.stringify(R, null, 2));
console.log('SUMMARY', JSON.stringify(R.summary));
await c.close();