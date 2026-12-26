
import { connect, PAGE_URL } from './cdp.mjs';
const c = await connect();
await c.enable();
await c.viewport(1440, 1000);
await c.goto(PAGE_URL);
const s = await c.evaluate(`(function(){
  var st = window.__fuzzyWash.state;
  return {
    title: document.title, ready: document.readyState,
    w: innerWidth, h: innerHeight, docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight,
    state: {sludge:st.sludge,grease:st.grease,speed:st.speed,running:st.running,finished:st.finished,progress:st.progress,t:st.result.output.centroid},
    texts: {
      verdict: document.getElementById('verdictTime').textContent,
      flow: document.getElementById('flowResult').textContent,
      cta: document.getElementById('ctaTime').textContent,
      defuzz: document.getElementById('defuzzValue').textContent,
      stats: document.getElementById('defuzzStats').textContent,
      count: document.getElementById('insightCount').textContent,
      hint: document.getElementById('surfaceHint').textContent,
      sMin: document.getElementById('surfaceMin').textContent,
      sMax: document.getElementById('surfaceMax').textContent,
      status: document.getElementById('statusText').textContent,
      pct: document.getElementById('progressPct').textContent,
      btn: document.getElementById('startBtnText').textContent,
      reset: document.getElementById('resetBtn').textContent,
      readout: document.getElementById('progressLabel').textContent,
      membership: [...document.querySelectorAll('#sludgeMembership .mem-row, #greaseMembership .mem-row')].map(r=>r.textContent.trim().replace(/\s+/g,' ')),
      insightList: document.getElementById('insightList').innerText.trim().replace(/\s+/g,' | '),
      insightFoot: document.getElementById('insightFoot').textContent
    },
    surface: { ready: window.__fuzzyWash.surfaceState.ready, elapsed: window.__fuzzyWash.surfaceState.elapsed, min: window.__fuzzyWash.surfaceState.min, max: window.__fuzzyWash.surfaceState.max },
    imgs: [...document.images].map(i=>({src:i.getAttribute('src'), complete:i.complete, nw:i.naturalWidth, nh:i.naturalHeight, w:Math.round(i.getBoundingClientRect().width), h:Math.round(i.getBoundingClientRect().height)})),
    waRoot: (()=>{const r=document.querySelector('.wa-root'); if(!r) return null; return {cls:r.className, style:r.getAttribute('style'), label:r.getAttribute('aria-label'), digits:r.querySelector('.wa-led-digits')?.textContent};})()
  };
})()`);
console.log(JSON.stringify(s, null, 2));
console.log('CONSOLE', JSON.stringify(c.diagnostics.console));
console.log('EXC', JSON.stringify(c.diagnostics.exceptions));
console.log('LOG', JSON.stringify(c.diagnostics.logEntries.slice(0,20)));
console.log('RESP', JSON.stringify(c.diagnostics.responses.map(r=>({u:r.url.split('/').slice(-2).join('/'),s:r.status,t:r.type,m:r.mimeType}))));
console.log('FAIL', JSON.stringify(c.diagnostics.loadingFailed));
console.log('REQN', c.diagnostics.requests.length, JSON.stringify(c.diagnostics.requests.map(r=>r.url.split('/').pop())));
await c.shot('qa-desktop-1440.png');
await c.close();
