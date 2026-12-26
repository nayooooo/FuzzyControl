import { createRequire } from 'node:module';
import path from 'node:path';
const E = createRequire(import.meta.url)(path.resolve(process.cwd(), 'simulator/fuzzy-engine.js'));
let hits=[];
for(let s=0;s<=100;s++) for(let g=0;g<=100;g++){
  const r=E.evaluate(s,g);
  const act=r.rules.filter(q=>q.activation>0.0001);
  const hi=act.filter(q=>q.activation<=0.001);
  if(hi.length) hits.push({s,g,acts:hi.map(q=>q.id+':'+q.activation)});
}
console.log('hits', hits.length, JSON.stringify(hits.slice(0,15)));
// also activation in (0, 0.0001] counted as not active
let hits2=[]; for(let s=0;s<=100;s++) for(let g=0;g<=100;g++){const r=E.evaluate(s,g); const z=r.rules.filter(q=>q.activation>0&&q.activation<=0.0001); if(z.length) hits2.push({s,g,acts:z.map(q=>q.id+':'+q.activation)});}
console.log('hits2', hits2.length, JSON.stringify(hits2.slice(0,10)));
// characterization of negative sludge steps by magnitude
let mags={tiny:0,small:0,mid:0,big:0}, examples=[]; let maxNeg=[0,0,0,0];
for(let g=0; g<=100; g++){let prev=E.evaluateFast(0,g).centroid; for(let s=1;s<=100;s++){const c=E.evaluateFast(s,g).centroid; const d=c-prev; if(d<-1e-9){ if(d>-0.001)mags.tiny++; else if(d>-0.01)mags.small++; else if(d>-0.05)mags.mid++; else mags.big++; if(d<maxNeg[0]) maxNeg=[d,s-1,s,g]; if(d<-0.05) examples.push([s-1,s,g,+prev.toFixed(3),+c.toFixed(3),+d.toFixed(3)]);} prev=c;}}
console.log('neg magnitudes', mags, 'max', maxNeg, 'big examples', JSON.stringify(examples.slice(0,20)), 'bigCount', examples.length);