import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, PAGE_URL, QA_DIR, sleep } from './cdp.mjs';
const c = await connect(); await c.enable(); await c.viewport(1440, 1000); await c.goto(PAGE_URL); await sleep(150);
async function m() { return await c.evaluate('(function(){var i=document.getElementById("insight").getBoundingClientRect();var v=document.getElementById("verdictLine").getBoundingClientRect();var cta=document.querySelector(".cta-row").getBoundingClientRect();return {insightBottom:Math.round(i.bottom+scrollY), verdictTop:Math.round(v.top+scrollY), verdictBottom:Math.round(v.bottom+scrollY), verdictH:Math.round(v.height), ctaTop:Math.round(cta.top+scrollY), gap:Math.round(cta.top-v.bottom), gapFromInsight:Math.round(cta.top-i.bottom), text:document.getElementById("verdictLine").innerText.replace(/\s+/g," ").trim(), docW:document.documentElement.scrollWidth, vw:innerWidth, scrollH:document.documentElement.scrollHeight};})()'); }
const a = await m(); console.log('DEFAULT', JSON.stringify(a));
await c.click('.chip[data-sludge="72"][data-grease="92"]'); await sleep(100);
const b = await m(); console.log('72/92', JSON.stringify(b));
await c.evaluate('document.getElementById("verdictLine").scrollIntoView({block:"center",behavior:"instant"})'); await sleep(150);
const rc = await c.evaluate('(function(){var e=document.getElementById("verdictLine");var r=e.getBoundingClientRect();return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height};})()');
await c.shot('qa-followup-verdictline-1440.png', { clip: { x: Math.max(0, rc.x - 24), y: rc.y - 24, width: rc.width + 48, height: rc.height + 100 } });
const out = { default: a, at7292: b }; fs.writeFileSync(path.join(QA_DIR,'qa-followup-p2-results.json'), JSON.stringify(out,null,2));
await c.close();