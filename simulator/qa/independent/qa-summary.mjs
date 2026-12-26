import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const qa = path.resolve(here, '..');
const files = ['qa-functional-core-results.json','qa-functional-wash-results.json','qa-surface-results.json','qa-responsive-results.json','qa-url-reduced-results.json','qa-tooltip-mobile-results.json','qa-a11y-results.json','qa-copy-results.json'];
let pass=0, fail=0;
for (const f of files) {
  const p=path.join(qa,f); if(!fs.existsSync(p)){console.log('MISSING', f); continue;}
  const o=JSON.parse(fs.readFileSync(p,'utf8'));
  pass+=o.summary?.pass||0; fail+=o.summary?.fail||0;
  console.log(f, JSON.stringify(o.summary), 'checks', o.checks?.length || 0, 'obs', (o.observations||[]).map(x=>x.id).join(','));
  if (f==='qa-responsive-results.json') for (const v of o.viewports) console.log('  ', v.name, 'rule', JSON.stringify(v.scan.key['.rule-panel']), 'defuzz', JSON.stringify(v.scan.key['.defuzz-panel']), 'off', v.scan.offenders.length, 'clip', v.scan.clipped.length, 'overlaps', v.scan.overlaps.length, 'tooltip', JSON.stringify(v.tooltipEdges.map(x=>({n:x.name,clipL:x.clipL,clipR:x.clipR}))));
}
console.log('TOTAL CHECKS', pass+fail, 'pass', pass, 'fail', fail);