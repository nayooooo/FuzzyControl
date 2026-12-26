import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const E = createRequire(import.meta.url)(path.resolve(here, '../../fuzzy-engine.js'));
const pts = [[50,50],[72,92],[0,0],[100,100],[25,71],[25,72],[25,70],[26,71],[12,8],[45,40],[96,58]];
const rows = [];
for (const [s,g] of pts) {
  const r = E.evaluate(s,g);
  const area = r.output.area; const t = r.output.centroid; const sumv = r.output.samples.reduce((a,q)=>a+q.x*q.mu,0);
  const acts = r.rules.filter(q=>q.activation>0.0001).map(q=>q.id+':'+q.activation.toFixed(6)).join(', ');
  const row = {s,g,t,area:+area.toFixed(4), t_area:+(t*area).toFixed(4), sumvmu:+sumv.toFixed(4), sumRatio:+(sumv/area).toFixed(6), displayArea:area.toFixed(1), displaySum:(t*area).toFixed(0), ratioOfDisplay:(Math.round(t*area)/ +area.toFixed(1)).toFixed(3), acts, inputs:r.inputs};
  rows.push(row);
  console.log(JSON.stringify(row));
}
let mn=1e9, mx=-1e9, mnpt, mxpt;
for (let s=0;s<=100;s++) for(let g=0;g<=100;g++){const r=E.evaluateFast(s,g); if(r.centroid<mn){mn=r.centroid;mnpt=[s,g];} if(r.centroid>mx){mx=r.centroid;mxpt=[s,g];}}
console.log('surface min/max', mn, mnpt, mx, mxpt);
for (const g of [70,71,72,73]) console.log('25/26 at g='+g, E.evaluateFast(25,g).centroid.toFixed(5), E.evaluateFast(26,g).centroid.toFixed(5), 'diff', (E.evaluateFast(26,g).centroid-E.evaluateFast(25,g).centroid).toFixed(5));
let neg=[]; for (let g=0; g<=100; g++) { let prev=E.evaluateFast(0,g).centroid; for (let s=1;s<=100;s++){const c=E.evaluateFast(s,g).centroid; if(c<prev-1e-9) neg.push([s-1,s,g,+prev.toFixed(4),+c.toFixed(4)]); prev=c;}}
console.log('negative sludge steps', neg.length, JSON.stringify(neg.slice(0,60)));
let negG=[]; for (let s=0;s<=100;s++){let prev=E.evaluateFast(s,0).centroid; for(let g=1;g<=100;g++){const c=E.evaluateFast(s,g).centroid; if(c<prev-1e-9)negG.push([s,g-1,g,prev,c]); prev=c;}}
console.log('negative grease steps', negG.length, JSON.stringify(negG.slice(0,5)));
console.log('50/50 samples area check', E.evaluate(50,50).output.samples.reduce((a,q)=>a+q.mu,0));
fs.writeFileSync(path.join(here, 'ref-values.json'), JSON.stringify({rows,min:{v:mn,pt:mnpt},max:{v:mx,pt:mxpt},negCount:neg.length,negSample:neg.slice(0,20)}, null, 2));