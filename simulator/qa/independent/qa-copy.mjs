import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { connect, PAGE_URL, QA_DIR, sleep } from './cdp.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const E = require(path.resolve(here, '../../fuzzy-engine.js'));
const R = { startedAt: new Date().toISOString(), checks: [], observations: [], notes: [] };
let pass = 0, fail = 0;
function check(group, name, ok, detail) { R.checks.push({ group, name, ok: !!ok, detail }); if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + '[' + group + '] ' + name + (ok ? '' : ' :: ' + JSON.stringify(detail))); }

const c = await connect(); await c.enable(); await c.viewport(1440, 1000); await c.goto(PAGE_URL);
const txt = await c.evaluate('document.body.innerText');
fs.writeFileSync(path.join(QA_DIR, 'qa-visible-text-1440.txt'), txt);
const detailTxt = await c.evaluate('document.querySelector("details.rules-details").textContent');
const fullTxt = txt + '\n' + detailTxt;
const pre = await c.evaluate('document.querySelector("details.rules-details pre").textContent');
const ruleLines = pre.trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean);
const engRules = E.RULES.map(r => r.text);
check('copy', 'the 9 displayed rules match FuzzyEngine.RULES exactly, in order', ruleLines.length === 9 && JSON.stringify(ruleLines) === JSON.stringify(engRules), { ruleLines, engRules });
check('copy', 'engine has 9 rules, 3 input sets each, 5 output sets', E.RULES.length === 9 && E.INPUTS.every(i => i.sets.length === 3) && E.OUTPUTS[0].sets.length === 5, { rules: E.RULES.length, inSets: E.INPUTS.map(i => i.sets.length), outSets: E.OUTPUTS[0].sets.length });
check('copy', 'output universe 0–60 and step 0.1 match page claim', E.OUTPUTS[0].min === 0 && E.OUTPUTS[0].max === 60 && E.OUTPUTS[0].step === 0.1 && fullTxt.indexOf('论域 0–60 min，步长 0.1') >= 0 && fullTxt.indexOf('0–60 min') >= 0, { min: E.OUTPUTS[0].min, max: E.OUTPUTS[0].max, step: E.OUTPUTS[0].step });
const at50 = E.evaluate(50, 50).inputs;
check('copy', 'claim 污泥=50 → MD=1 SD=LD=0 is true', at50.sludge.MD === 1 && at50.sludge.SD === 0 && at50.sludge.LD === 0, at50.sludge);
check('copy', 'page says 9 rules / 101×101 / 10,201 / 3×3 and structure agrees', txt.indexOf('9 条') >= 0 && txt.indexOf('101×101') >= 0 && txt.indexOf('3×3') >= 0 && txt.indexOf('10,201') >= 0, 'ok');

/* numerical claims in copy */
const q25 = E.evaluateFast(25, 71).centroid, q26 = E.evaluateFast(26, 71).centroid;
const claimA = txt.match(/污泥 25→26、油脂 ≈71 时，时间会从 ([0-9.]+) 掉到 ([0-9.]+) 分钟/);
R.notes.push({ quirkClaim: claimA && claimA[0], actual: [25, 71, q25, 26, 71, q26] });
check('copy', 'quirk claim numbers (25→26, grease≈71: 33.86→33.73) match engine', !!claimA && claimA[1] === q25.toFixed(2) && claimA[2] === q26.toFixed(2), { claim: claimA && claimA.slice(1), actual: [q25.toFixed(2), q26.toFixed(2)] });
let mn = 1e9, mx = -1e9, mnpt, mxpt; for (let s = 0; s <= 100; s++) for (let g = 0; g <= 100; g++) { const v = E.evaluateFast(s, g).centroid; if (v < mn) { mn = v; mnpt = [s, g]; } if (v > mx) { mx = v; mxpt = [s, g]; } }
R.notes.push({ surfaceMin: [mn, mnpt], surfaceMax: [mx, mxpt] });
check('copy', 'surface min 3.3 / max 53.4 labels match engine extremes', mn.toFixed(1) === '3.3' && mx.toFixed(1) === '53.4' && mnpt.join() === '0,0' && mxpt.join() === '100,100', { mn, mnpt, mx, mxpt });
let negG = 0, negS = 0, negSm = 0; for (let s = 0; s <= 100; s++) { let prev = E.evaluateFast(s, 0).centroid; for (let g = 1; g <= 100; g++) { const v = E.evaluateFast(s, g).centroid; if (v < prev - 1e-9) negG++; prev = v; } } for (let g = 0; g <= 100; g++) { let prev = E.evaluateFast(0, g).centroid; for (let s = 1; s <= 100; s++) { const v = E.evaluateFast(s, g).centroid; if (v < prev - 1e-9) { negS++; if (v < prev - 0.05) negSm++; } prev = v; } }
R.notes.push({ negativeGreaseSteps: negG, negativeSludgeSteps: negS, negativeSludgeStepsOver005: negSm });
check('copy', 'claim "油脂方向单调" holds over all 101×101 adjacent integer steps', negG === 0, negG);
check('copy', 'claim "污泥方向不严格单调" holds (there are negative adjacent steps)', negS > 0, negS);

/* naive monotonic claim must not exist */
const badPatterns = [/污泥越多[^。\n]{0,12}越长/g, /油脂越多[^。\n]{0,12}越长/g, /越脏[^。\n]{0,6}越久/g, /(?<!不)严格单调/g];
const badHits = []; for (const re of badPatterns) { let m; while ((m = re.exec(fullTxt))) badHits.push({ re: String(re), hit: m[0] }); }
check('copy', 'no naive monotonic claim like "污泥越多时间越长"; "不严格单调" only in negated quirk note', badHits.length === 0, badHits);
const quirkCtx = txt.split('\n').filter(l => l.indexOf('单调') >= 0 || l.indexOf('小怪癖') >= 0);
R.notes.push({ quirkLines: quirkCtx });
console.log('QUIRK LINES', JSON.stringify(quirkCtx));

/* leftover / broken content */
const junk = /\bundefined\b|\bNaN\b|\bnull\b|TODO|FIXME|lorem|占位/gi; const junkHits = fullTxt.match(junk) || [];
check('copy', 'no undefined/NaN/null/TODO/placeholder text in visible page', junkHits.length === 0, junkHits);
check('copy', 'no mixed wrong unit: time shown in 分钟/min only (no 秒 for verdict)', !/洗涤时间[^。\n]{0,8}秒/.test(fullTxt), []);

/* directions wording at desktop vs mobile */
const dir = ['调好右边两个旋钮', '左边是 3×3 的规则激活矩阵', '右边把激活的规则合成一条曲线'];
const hasDir = dir.filter(d => txt.indexOf(d) >= 0);
R.notes.push({ directionalCopyDesktop: hasDir });
await c.viewport(390, 844, { mobile: true }); await c.goto(PAGE_URL); await sleep(150);
const txtM = await c.evaluate('document.body.innerText');
fs.writeFileSync(path.join(QA_DIR, 'qa-visible-text-390.txt'), txtM);
const dirM = dir.filter(d => txtM.indexOf(d) >= 0);
R.notes.push({ directionalCopyMobile: dirM });
const layoutMobile = await c.evaluate('(function(){var b=document.querySelector(".bench").getBoundingClientRect();var sc=document.querySelector(".stage-card").getBoundingClientRect();var cc=document.querySelector(".control-card").getBoundingClientRect();var rg=document.querySelector(".reason-grid").getBoundingClientRect();var rp=document.querySelector(".rule-panel").getBoundingClientRect();var dp=document.querySelector(".defuzz-panel").getBoundingClientRect();return {stageTop:Math.round(sc.top),controlTop:Math.round(cc.top),ruleTop:Math.round(rp.top),defuzzTop:Math.round(dp.top),sameCol: cc.top>sc.bottom, stacked: dp.top>rp.bottom};})()');
R.observations.push({ id: 'directional-copy-wrong-on-narrow', severity: 'low', text: 'Layout-dependent copy ("右边两个旋钮", "左边是…右边…") remains at <=1120px where panels are stacked (controls below, not right)', detail: { dirM, layoutMobile } });
console.log('OBS directional copy', JSON.stringify({ dirM, layoutMobile }));

/* README wording checks */
const readme = fs.readFileSync(path.resolve(here, '../../README.md'), 'utf8');
const autoBack = /往返/.exec(readme);
R.observations.push({ id: 'readme-auto-wording', severity: 'polish', text: 'README says auto demo "在 4 个场景间往返", actual observed sequence is one-way cycle 12/8→45/40→72/92→96/58→12/8 (no reverse pass)', detail: autoBack && autoBack[0] });
console.log('OBS readme auto', autoBack && autoBack[0]);

/* A11y text alternative for membership list semantics (info) */
const memLabels = await c.evaluate('(function(){return Array.prototype.map.call(document.querySelectorAll(".membership"), function(e){return {id:e.id, role:e.getAttribute("role"), ariaLabel:e.getAttribute("aria-label")};});})()');
R.notes.push({ membershipContainers: memLabels });

R.summary = { pass, fail, total: pass + fail };
fs.writeFileSync(path.join(QA_DIR, 'qa-copy-results.json'), JSON.stringify(R, null, 2));
console.log('SUMMARY', JSON.stringify(R.summary));
await c.close();