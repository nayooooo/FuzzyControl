/* FuzzyWash — app.js
 * 连接 FuzzyEngine / WasherArt 与页面：输入、动画、推理可视化、控制面。
 */
(function () {
  'use strict';

  var E = window.FuzzyEngine;
  if (!E || typeof E.evaluate !== 'function') {
    console.error('[FuzzyWash] fuzzy-engine.js 没有加载成功');
    return;
  }

  var $ = function (id) { return document.getElementById(id); };
  var qsa = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var clamp = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
  var fmt1 = function (v) { return (Math.round(v * 10) / 10).toFixed(1); };

  var SLUDGE_SETS = [
    { code: 'SD', cn: '少泥', color: '#0b7a80' },
    { code: 'MD', cn: '中泥', color: '#dfaa2e' },
    { code: 'LD', cn: '多泥', color: '#ff6b4a' }
  ];
  var GREASE_SETS = [
    { code: 'SG', cn: '少油', color: '#0b7a80' },
    { code: 'MG', cn: '中油', color: '#dfaa2e' },
    { code: 'LG', cn: '多油', color: '#ff6b4a' }
  ];
  var OUT_CN = { VS: '极短', S: '短', M: '中', L: '长', VL: '极长' };
  var AUTO_POINTS = [
    { sludge: 12, grease: 8 },
    { sludge: 45, grease: 40 },
    { sludge: 72, grease: 92 },
    { sludge: 96, grease: 58 }
  ];

  var state = {
    sludge: 50,
    grease: 50,
    speed: 1,
    running: false,
    finished: false,
    progress: 0,
    result: null,
    run: null,
    rafId: 0
  };

  var els = {
    statusChip: $('statusChip'),
    statusText: $('statusText'),
    washerStage: $('washerStage'),
    verdictTime: $('verdictTime'),
    flowResult: $('flowResult'),
    ctaTime: $('ctaTime'),
    progressLabel: $('progressLabel'),
    progressPct: $('progressPct'),
    progressTrack: $('progressTrack'),
    progressFill: $('progressFill'),
    readoutHint: $('readoutHint'),
    resetBtn: $('resetBtn'),
    sludgeValue: $('sludgeValue'),
    sludgeRange: $('sludgeRange'),
    sludgeMembership: $('sludgeMembership'),
    greaseValue: $('greaseValue'),
    greaseRange: $('greaseRange'),
    greaseMembership: $('greaseMembership'),
    presetRow: $('presetRow'),
    demoBtn: $('demoBtn'),
    startBtn: $('startBtn'),
    startBtnText: $('startBtnText'),
    ctaNote: $('ctaNote'),
    ruleMatrix: $('ruleMatrix'),
    defuzzCanvas: $('defuzzCanvas'),
    defuzzValue: $('defuzzValue'),
    defuzzStats: $('defuzzStats'),
    insightCount: $('insightCount'),
    insightList: $('insightList'),
    insightFoot: $('insightFoot'),
    verdictLine: $('verdictLine'),
    surfaceCanvas: $('surfaceCanvas'),
    surfaceTip: $('surfaceTip'),
    surfaceHint: $('surfaceHint'),
    surfaceMin: $('surfaceMin'),
    surfaceMax: $('surfaceMax'),
    confettiLayer: $('confettiLayer')
  };

  var art = null;
  try {
    if (window.WasherArt && typeof window.WasherArt.mount === 'function') {
      art = window.WasherArt.mount(els.washerStage);
    }
  } catch (err) {
    console.warn('[FuzzyWash] WasherArt 初始化失败：', err);
  }

  function setArt() {
    if (!art) return;
    var data = {
      sludge: state.sludge,
      grease: state.grease,
      time: state.result ? state.result.output.centroid : 0,
      progress: state.progress,
      running: state.running,
      finished: state.finished
    };
    if (typeof art.setState === 'function') art.setState(data);
    else if (typeof art.update === 'function') art.update(data);
  }

  /* ───────────────────────────── membership rows ───────────────────────────── */

  function buildMembership(container, sets) {
    var html = '';
    for (var i = 0; i < sets.length; i++) {
      var s = sets[i];
      html += '<div class="mem-row" data-code="' + s.code + '">' +
        '<span class="mem-code">' + s.code + '</span>' +
        '<span class="mem-name">' + s.cn + '</span>' +
        '<span class="mem-track"><i style="width:0%;--mem-color:' + s.color + '"></i></span>' +
        '<span class="mem-val">0.00</span>' +
        '</div>';
    }
    container.innerHTML = html;
  }

  function updateMembership(container, degrees, sets) {
    var rows = qsa('.mem-row', container);
    for (var i = 0; i < rows.length; i++) {
      var code = rows[i].getAttribute('data-code');
      var v = degrees && typeof degrees[code] === 'number' ? degrees[code] : 0;
      var pct = clamp(v, 0, 1) * 100;
      var fill = rows[i].querySelector('.mem-track i');
      var val = rows[i].querySelector('.mem-val');
      if (fill) fill.style.width = pct.toFixed(1) + '%';
      if (val) val.textContent = v.toFixed(2);
    }
  }

  /* ───────────────────────────── rule matrix ───────────────────────────── */

  var RULE_ROWS = [
    { code: 'SD', cn: '少泥' }, { code: 'MD', cn: '中泥' }, { code: 'LD', cn: '多泥' }
  ];
  var RULE_COLS = [
    { code: 'SG', cn: '少油' }, { code: 'MG', cn: '中油' }, { code: 'LG', cn: '多油' }
  ];
  var RULE_BASE = [252, 248, 238];
  var RULE_HOT = [255, 107, 74];

  function buildRuleMatrix() {
    var html = '<div class="rm-row rm-head" role="row">' +
      '<div class="rm-corner" role="columnheader" aria-label="行：污泥；列：油脂">污泥 ↓<br>油脂 →</div>';
    var c, r, i, j;
    for (j = 0; j < RULE_COLS.length; j++) {
      html += '<div class="rm-colhead" role="columnheader"><span>' + RULE_COLS[j].code + '</span><small>' + RULE_COLS[j].cn + '</small></div>';
    }
    html += '</div>';
    for (i = 0; i < RULE_ROWS.length; i++) {
      r = RULE_ROWS[i];
      html += '<div class="rm-row" role="row">';
      html += '<div class="rm-rowhead" role="rowheader"><span>' + r.code + '</span><small>' + r.cn + '</small></div>';
      for (j = 0; j < RULE_COLS.length; j++) {
        c = RULE_COLS[j];
        html += '<div class="rule-cell" role="cell" data-rule="' + r.code + '-' + c.code + '" aria-colindex="' + (j + 2) + '" aria-rowindex="' + (i + 2) + '">' +
          '<div class="rc-top"><span class="rc-out">—</span><span class="rc-cn"></span></div>' +
          '<div class="rc-bottom"><span class="rc-bar"><i></i></span><span class="rc-act">0%</span></div>' +
          '</div>';
      }
      html += '</div>';
    }
    els.ruleMatrix.innerHTML = html;
  }

  function ruleBackground(a) {
    var t = Math.pow(clamp(a, 0, 1), 0.9);
    var r = Math.round(RULE_BASE[0] + (RULE_HOT[0] - RULE_BASE[0]) * t);
    var g = Math.round(RULE_BASE[1] + (RULE_HOT[1] - RULE_BASE[1]) * t);
    var b = Math.round(RULE_BASE[2] + (RULE_HOT[2] - RULE_BASE[2]) * t);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function updateRuleMatrix(result) {
    var cells = qsa('.rule-cell', els.ruleMatrix);
    var byId = {};
    var i;
    for (i = 0; i < result.rules.length; i++) byId[result.rules[i].id] = result.rules[i];

    for (i = 0; i < cells.length; i++) {
      var cell = cells[i];
      var rule = byId[cell.getAttribute('data-rule')];
      if (!rule) continue;
      var a = clamp(rule.activation, 0, 1);
      cell.style.backgroundColor = ruleBackground(a);
      cell.style.borderColor = a > 0.001 ? 'rgba(22,49,60,.72)' : 'rgba(22,49,60,.2)';
      cell.setAttribute('data-active', a > 0.001 ? '1' : '0');
      cell.title = 'IF sludge-' + rule.sludge + ' AND grease-' + rule.grease + ' THEN time-' + rule.output + ' · 激活 ' + a.toFixed(3);
      cell.setAttribute('aria-label', '污泥 ' + rule.sludge + ' 且油脂 ' + rule.grease + ' → 时间 ' + rule.output + '，激活 ' + a.toFixed(2));

      var outEl = cell.querySelector('.rc-out');
      var cnEl = cell.querySelector('.rc-cn');
      var barEl = cell.querySelector('.rc-bar i');
      var actEl = cell.querySelector('.rc-act');
      if (outEl) outEl.textContent = rule.output;
      if (cnEl) cnEl.textContent = OUT_CN[rule.output] || '';
      if (barEl) barEl.style.width = (a * 100).toFixed(1) + '%';
      if (actEl) actEl.textContent = Math.round(a * 100) + '%';
    }
  }

  /* ───────────────────────────── canvas helpers ───────────────────────────── */

  function fitCanvas(canvas) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(1, Math.round(rect.width));
    var h = Math.max(1, Math.round(rect.height));
    var bw = Math.round(w * dpr);
    var bh = Math.round(h * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, w: w, h: h, dpr: dpr };
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ───────────────────────────── defuzz chart ───────────────────────────── */

  function drawDefuzz() {
    var result = state.result;
    if (!result) return;
    var f = fitCanvas(els.defuzzCanvas);
    var ctx = f.ctx, w = f.w, h = f.h;
    var pad = { l: 30, r: 12, t: 20, b: 26 };
    var pw = Math.max(20, w - pad.l - pad.r);
    var ph = Math.max(20, h - pad.t - pad.b);
    var baseY = pad.t + ph;
    var samples = result.output.samples;
    var i, px, py;

    // horizontal grid + y labels
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = '10px "Cascadia Code", Consolas, monospace';
    for (i = 0; i <= 4; i++) {
      var yv = i / 4;
      py = pad.t + ph * (1 - yv);
      ctx.strokeStyle = i === 0 ? 'rgba(22,49,60,.45)' : 'rgba(22,49,60,.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.l, Math.round(py) + 0.5);
      ctx.lineTo(pad.l + pw, Math.round(py) + 0.5);
      ctx.stroke();
      if (i % 2 === 0) {
        ctx.fillStyle = '#6d838b';
        ctx.fillText(i === 0 ? '0' : yv.toFixed(1), pad.l - 6, py);
      }
    }

    // x ticks
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#6d838b';
    for (i = 0; i <= 60; i += 10) {
      px = pad.l + (i / 60) * pw;
      ctx.strokeStyle = 'rgba(22,49,60,.07)';
      ctx.beginPath();
      ctx.moveTo(Math.round(px) + 0.5, pad.t);
      ctx.lineTo(Math.round(px) + 0.5, baseY);
      ctx.stroke();
      ctx.fillText(String(i), px, baseY + 6);
    }
    ctx.textAlign = 'right';
    ctx.font = '10px "Cascadia Code", Consolas, monospace';
    ctx.fillText('min', pad.l + pw, baseY + 18);

    // μ axis glyph
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = 'italic 12px Georgia, "Times New Roman", serif';
    ctx.fillStyle = '#6d838b';
    ctx.fillText('μ', 6, 4);

    // aggregate curve
    ctx.beginPath();
    for (i = 0; i < samples.length; i++) {
      px = pad.l + (samples[i].x / 60) * pw;
      py = pad.t + ph * (1 - clamp(samples[i].mu, 0, 1));
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    var grad = ctx.createLinearGradient(0, pad.t, 0, baseY);
    grad.addColorStop(0, 'rgba(11,122,128,.30)');
    grad.addColorStop(1, 'rgba(11,122,128,.02)');
    ctx.save();
    ctx.lineTo(pad.l + pw, baseY);
    ctx.lineTo(pad.l, baseY);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    for (i = 0; i < samples.length; i++) {
      px = pad.l + (samples[i].x / 60) * pw;
      py = pad.t + ph * (1 - clamp(samples[i].mu, 0, 1));
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = '#0b7a80';
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    // centroid line + dot + pill
    var c = clamp(result.output.centroid, 0, 60);
    var cx = pad.l + (c / 60) * pw;
    ctx.strokeStyle = '#ff6b4a';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(cx, pad.t);
    ctx.lineTo(cx, baseY);
    ctx.stroke();
    ctx.setLineDash([]);

    var idx = clamp(Math.round(c * 10), 0, samples.length - 1);
    var my = pad.t + ph * (1 - clamp(samples[idx].mu, 0, 1));
    ctx.beginPath();
    ctx.arc(cx, my, 4.6, 0, Math.PI * 2);
    ctx.fillStyle = '#ff6b4a';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fffdf6';
    ctx.stroke();

    var label = fmt1(c) + ' min';
    ctx.font = '700 11px "Bahnschrift", "Segoe UI", sans-serif';
    var tw = ctx.measureText(label).width;
    var bw = tw + 16;
    var bh = 22;
    var bx = clamp(cx - bw / 2, pad.l, pad.l + pw - bw);
    var by = pad.t + 1;
    roundRect(ctx, bx, by, bw, bh, 7);
    ctx.fillStyle = '#fffdf6';
    ctx.fill();
    ctx.strokeStyle = '#16313c';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#16313c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + bw / 2, by + bh / 2 + 0.5);
  }

  /* ───────────────────────────── control surface ───────────────────────────── */

  var surfaceState = {
    ready: false,
    busy: false,
    values: null,
    heat: null,
    min: 0,
    max: 0,
    elapsed: 0
  };
  var surfaceDrag = false;

  function surfacePad(w) {
    return w < 520
      ? { l: 42, r: 10, t: 10, b: 43 }
      : { l: 52, r: 16, t: 14, b: 46 };
  }

  var PALETTE = [
    [0.00, 28, 59, 74],
    [0.22, 11, 122, 128],
    [0.45, 75, 155, 140],
    [0.64, 201, 195, 107],
    [0.78, 244, 201, 93],
    [0.92, 255, 143, 96],
    [1.00, 255, 107, 74]
  ];

  function paletteAt(t) {
    t = clamp(t, 0, 1);
    for (var i = 1; i < PALETTE.length; i++) {
      if (t <= PALETTE[i][0]) {
        var a = PALETTE[i - 1], b = PALETTE[i];
        var k = (t - a[0]) / (b[0] - a[0] || 1);
        return [
          Math.round(a[1] + (b[1] - a[1]) * k),
          Math.round(a[2] + (b[2] - a[2]) * k),
          Math.round(a[3] + (b[3] - a[3]) * k)
        ];
      }
    }
    return [255, 107, 74];
  }

  function buildSurfaceHeat() {
    var c = document.createElement('canvas');
    c.width = 101;
    c.height = 101;
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(101, 101);
    var s, g, idx, rgb, v;
    for (s = 0; s <= 100; s++) {
      for (g = 0; g <= 100; g++) {
        v = surfaceState.values[s * 101 + g];
        rgb = paletteAt(v / 60);
        idx = ((100 - s) * 101 + g) * 4;
        img.data[idx] = rgb[0];
        img.data[idx + 1] = rgb[1];
        img.data[idx + 2] = rgb[2];
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    surfaceState.heat = c;
  }

  function drawSurface() {
    var f = fitCanvas(els.surfaceCanvas);
    var ctx = f.ctx, w = f.w, h = f.h;
    var pad = surfacePad(w);
    var pw = Math.max(20, w - pad.l - pad.r);
    var ph = Math.max(20, h - pad.t - pad.b);
    var i, px, py;

    if (surfaceState.heat) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(surfaceState.heat, pad.l, pad.t, pw, ph);
    } else {
      ctx.fillStyle = 'rgba(22,49,60,.05)';
      ctx.fillRect(pad.l, pad.t, pw, ph);
      ctx.fillStyle = '#6d838b';
      ctx.font = '12px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('正在计算 101 × 101 个输入…', pad.l + pw / 2, pad.t + ph / 2);
    }

    ctx.strokeStyle = 'rgba(22,49,60,.65)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad.l, pad.t, pw, ph);

    // ticks
    ctx.font = '10px "Cascadia Code", Consolas, monospace';
    ctx.fillStyle = '#6d838b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (i = 0; i <= 100; i += 25) {
      px = pad.l + (i / 100) * pw;
      ctx.fillText(String(i), px, pad.t + ph + 7);
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (i = 0; i <= 100; i += 25) {
      py = pad.t + ph * (1 - i / 100);
      ctx.fillText(String(i), pad.l - 7, py);
    }

    // axis titles
    ctx.fillStyle = '#35525f';
    ctx.font = '600 11px "Microsoft YaHei", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('油脂 grease →', pad.l + pw / 2, h - 3);
    ctx.save();
    ctx.translate(12, pad.t + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('污泥 sludge →', 0, 0);
    ctx.restore();

    // current-position marker + its value pill
    if (state.result) {
      var mx = pad.l + (state.grease / 100) * pw;
      var my = pad.t + (1 - state.sludge / 100) * ph;

      ctx.save();
      ctx.strokeStyle = 'rgba(255,253,246,.55)';
      ctx.setLineDash([3, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.l, my);
      ctx.lineTo(pad.l + pw, my);
      ctx.moveTo(mx, pad.t);
      ctx.lineTo(mx, pad.t + ph);
      ctx.stroke();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(mx, my, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = '#fffdf6';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#16313c';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(mx, my, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ff6b4a';
      ctx.fill();

      var label = fmt1(state.result.output.centroid) + ' min';
      ctx.font = '700 10.5px "Bahnschrift", "Segoe UI", sans-serif';
      var tw = ctx.measureText(label).width;
      var bw = tw + 13;
      var bh = 19;
      var bx = clamp(mx - bw / 2, pad.l + 2, pad.l + pw - bw - 2);
      var by = my - 30;
      if (by < pad.t + 2) by = my + 13;
      roundRect(ctx, bx, by, bw, bh, 6);
      ctx.fillStyle = 'rgba(255,253,246,.95)';
      ctx.fill();
      ctx.strokeStyle = '#16313c';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#16313c';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx + bw / 2, by + bh / 2 + 0.5);
    }
  }

  function computeSurface() {
    if (surfaceState.busy || surfaceState.ready) return;
    surfaceState.busy = true;
    els.surfaceHint.textContent = '正在用 JS 引擎计算 10,201 个点…';

    window.setTimeout(function () {
      try {
        var t0 = performance.now();
        var vals;
        if (typeof E.evaluateSurface === 'function') {
          var sVals = [], gVals = [];
          for (var i = 0; i <= 100; i++) { sVals.push(i); gVals.push(i); }
          var res = E.evaluateSurface(sVals, gVals);
          vals = res.centroids;
        } else {
          vals = new Float32Array(101 * 101);
          for (var s = 0; s <= 100; s++) {
            for (var g = 0; g <= 100; g++) {
              var q = typeof E.evaluateFast === 'function' ? E.evaluateFast(s, g) : E.evaluate(s, g).output;
              vals[s * 101 + g] = q.centroid;
            }
          }
        }
        surfaceState.values = vals;
        var mn = Infinity, mx = -Infinity;
        for (var k = 0; k < vals.length; k++) {
          if (vals[k] < mn) mn = vals[k];
          if (vals[k] > mx) mx = vals[k];
        }
        surfaceState.min = mn;
        surfaceState.max = mx;
        surfaceState.elapsed = performance.now() - t0;
        buildSurfaceHeat();
        surfaceState.ready = true;
        surfaceState.busy = false;
        if (els.surfaceMin) els.surfaceMin.textContent = mn.toFixed(1);
        if (els.surfaceMax) els.surfaceMax.textContent = mx.toFixed(1);
        els.surfaceHint.textContent = '全图 10,201 次推理 · JS 用时 ' + (surfaceState.elapsed < 1 ? '不到 1' : Math.round(surfaceState.elapsed)) + ' ms · 点击 / 拖动改变输入';
        drawSurface();
      } catch (err) {
        surfaceState.busy = false;
        console.error('[FuzzyWash] 控制面计算失败：', err);
        els.surfaceHint.textContent = '控制面计算失败，请刷新页面再试。';
      }
    }, 60);
  }

  function surfacePosFromEvent(evt) {
    var rect = els.surfaceCanvas.getBoundingClientRect();
    var x = evt.clientX - rect.left;
    var y = evt.clientY - rect.top;
    var pad = surfacePad(rect.width);
    var pw = Math.max(1, rect.width - pad.l - pad.r);
    var ph = Math.max(1, rect.height - pad.t - pad.b);
    var fx = (x - pad.l) / pw;
    var fy = (y - pad.t) / ph;
    return {
      x: x,
      y: y,
      inside: fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1,
      grease: clamp(Math.round(fx * 100), 0, 100),
      sludge: clamp(Math.round((1 - fy) * 100), 0, 100)
    };
  }

  function bindSurfaceEvents() {
    var cv = els.surfaceCanvas;

    cv.addEventListener('pointerdown', function (evt) {
      if (!surfaceState.ready) return;
      var p = surfacePosFromEvent(evt);
      if (!p.inside) return;
      evt.preventDefault();
      surfaceDrag = true;
      try { cv.setPointerCapture(evt.pointerId); } catch (e) { /* noop */ }
      setFromUser(p.sludge, p.grease);
    });

    cv.addEventListener('pointermove', function (evt) {
      if (!surfaceState.ready) return;
      var p = surfacePosFromEvent(evt);
      if (p.inside) {
        var v = surfaceState.values[p.sludge * 101 + p.grease];
        els.surfaceTip.textContent = '污泥 ' + p.sludge + ' · 油脂 ' + p.grease + ' → ' + v.toFixed(1) + ' min';
        els.surfaceTip.hidden = false;
        // 水平 clamp：贴边时把提示框留在 canvas 内，避免撑宽页面
        var tipW = els.surfaceTip.offsetWidth;
        var minX = tipW / 2 + 4;
        var maxX = els.surfaceCanvas.clientWidth - tipW / 2 - 4;
        var tipX = maxX < minX ? els.surfaceCanvas.clientWidth / 2 : clamp(p.x, minX, maxX);
        els.surfaceTip.style.left = tipX + 'px';
        els.surfaceTip.style.top = p.y + 'px';
        if (surfaceDrag) setFromUser(p.sludge, p.grease);
      } else {
        els.surfaceTip.hidden = true;
      }
    });

    function endDrag(evt) {
      if (surfaceDrag) {
        surfaceDrag = false;
        try { cv.releasePointerCapture(evt.pointerId); } catch (e) { /* noop */ }
      }
    }
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', endDrag);
    cv.addEventListener('pointerleave', function () {
      if (!surfaceDrag) els.surfaceTip.hidden = true;
    });
  }

  /* ───────────────────────────── result rendering ───────────────────────────── */

  function applyInputs(sludge, grease) {
    state.sludge = clamp(Math.round(sludge), 0, 100);
    state.grease = clamp(Math.round(grease), 0, 100);

    els.sludgeRange.value = String(state.sludge);
    els.greaseRange.value = String(state.grease);
    els.sludgeRange.style.setProperty('--fill', state.sludge + '%');
    els.greaseRange.style.setProperty('--fill', state.grease + '%');
    els.sludgeValue.textContent = String(state.sludge);
    els.greaseValue.textContent = String(state.grease);

    state.result = E.evaluate(state.sludge, state.grease);
    renderResult();
    syncPresetActive();
  }

  function renderResult() {
    var r = state.result;
    if (!r) return;
    var t = r.output.centroid;

    els.verdictTime.textContent = fmt1(t);
    els.flowResult.textContent = fmt1(t);
    els.ctaTime.textContent = fmt1(t);
    els.defuzzValue.textContent = fmt1(t);

    updateMembership(els.sludgeMembership, r.inputs.sludge, SLUDGE_SETS);
    updateMembership(els.greaseMembership, r.inputs.grease, GREASE_SETS);
    updateRuleMatrix(r);

    var active = 0;
    for (var i = 0; i < r.rules.length; i++) if (r.rules[i].activation > 0.0001) active++;
    var area = r.output.area;
    var sumxv = t * area;
    els.defuzzStats.textContent = '激活 ' + active + ' / 9 条规则 · Σμ ' + area.toFixed(1) + ' · Σv·μ ' + sumxv.toFixed(0);
    els.defuzzCanvas.setAttribute('aria-label', 'Mamdani 合成隶属度曲线：面积中心 ' + fmt1(t) + ' 分钟');

    updateInsight(r);
    drawDefuzz();
    drawSurface();
    setArt();
  }

  function updateInsight(result) {
    var sorted = result.rules.slice().sort(function (a, b) { return b.activation - a.activation; });
    var active = sorted.filter(function (r) { return r.activation > 0.0001; });
    els.insightCount.textContent = active.length + ' / 9 条激活';

    var html = '';
    for (var i = 0; i < Math.min(3, active.length); i++) {
      var q = active[i];
      var pct = Math.round(q.activation * 100);
      html += '<li class="insight-item">' +
        '<span class="i-tag">污泥-' + q.sludge + ' ∧ 油脂-' + q.grease + ' → 时间-' + q.output + '</span>' +
        '<span class="i-bar"><i style="width:' + pct + '%"></i></span>' +
        '<span class="i-pct">' + pct + '%</span>' +
        '</li>';
    }
    els.insightList.innerHTML = html;

    if (active.length > 0) {
      var topRule = active[0];
      var topPct = Math.round(topRule.activation * 100);
      els.verdictLine.innerHTML = '<span class="verdict-cap">一句话</span>' +
        active.length + ' 条规则被激活，最强的是 <b>污泥-' + topRule.sludge + ' ∧ 油脂-' + topRule.grease + ' → 时间-' + topRule.output + '</b>（' + topPct + '%）。' +
        '输出曲线取并集后，面积重心落在 <b>' + fmt1(result.output.centroid) + ' min</b>。';
    } else {
      els.verdictLine.innerHTML = '<span class="verdict-cap">一句话</span>这次没有规则被激活，输出为 0。';
    }

    var rest = 9 - active.length;
    if (active.length === 0) {
      els.insightFoot.textContent = '没有规则被激活——把旋钮拧到 0–100 之间试试。';
    } else if (active.length <= 3) {
      els.insightFoot.textContent = '其余 ' + rest + ' 条规则激活度为 0，对这次答案没有贡献。';
    } else {
      els.insightFoot.textContent = '还有 ' + (active.length - 3) + ' 条激活的规则没列出，矩阵里可以看到全部 9 条。';
    }
  }

  function syncPresetActive() {
    var chips = qsa('.chip[data-sludge]', els.presetRow);
    for (var i = 0; i < chips.length; i++) {
      var c = chips[i];
      var on = Number(c.getAttribute('data-sludge')) === state.sludge &&
        Number(c.getAttribute('data-grease')) === state.grease;
      c.classList.toggle('is-active', on);
      c.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  /* ───────────────────────────── running animation ───────────────────────────── */

  var prefersReduced = false;
  try { prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* noop */ }

  function setStatus(kind) {
    els.statusChip.setAttribute('data-state', kind);
    els.statusText.textContent = kind === 'running' ? '洗涤中' : kind === 'done' ? '洗净完成' : '待机';
  }

  function setControlsDisabled(flag) {
    els.sludgeRange.disabled = flag;
    els.greaseRange.disabled = flag;
    var chips = qsa('.chip', els.presetRow);
    for (var i = 0; i < chips.length; i++) chips[i].disabled = flag;
  }

  function showIdle() {
    state.running = false;
    state.finished = false;
    state.progress = 0;
    state.rafId = 0;

    setStatus('idle');
    els.progressLabel.textContent = '待机中';
    els.progressPct.textContent = '0%';
    els.progressFill.style.width = '0%';
    els.progressTrack.setAttribute('aria-valuenow', '0');
    els.readoutHint.textContent = '先调「污泥」「油脂」两个旋钮，再点「开始洗涤」。';
    els.startBtn.disabled = false;
    els.startBtnText.textContent = '开始洗涤';
    els.resetBtn.textContent = '重置';
    document.body.classList.remove('is-washing');
    setControlsDisabled(false);
    setArt();
  }

  function updateProgressUI(p) {
    var pct = clamp(p, 0, 1);
    els.progressFill.style.width = (pct * 100).toFixed(1) + '%';
    els.progressPct.textContent = Math.round(pct * 100) + '%';
    els.progressTrack.setAttribute('aria-valuenow', String(Math.round(pct * 100)));
    if (state.run) {
      var remaining = state.run.total * (1 - pct);
      els.progressLabel.textContent = '洗涤中 · 还剩 ' + remaining.toFixed(1) + ' 分钟';
    }
    setArt();
  }

  function tickWash(now) {
    if (!state.running || !state.run) return;
    var p = (now - state.run.start) / state.run.duration;
    if (!isFinite(p) || p < 0) p = 0;
    if (p >= 1) {
      state.progress = 1;
      updateProgressUI(1);
      finishWash();
      return;
    }
    state.progress = p;
    updateProgressUI(p);
    state.rafId = window.requestAnimationFrame(tickWash);
  }

  function startWash() {
    if (state.running) return;
    stopAuto(true);
    if (!state.result) state.result = E.evaluate(state.sludge, state.grease);

    var total = state.result.output.centroid;
    state.finished = false;
    state.progress = 0;
    state.running = true;

    var base = prefersReduced ? Math.min(900, 300 + total * 20) : 2400 + total * 110;
    state.run = {
      base: base,
      duration: Math.max(150, base / Math.max(0.5, state.speed)),
      start: performance.now(),
      total: total
    };

    setStatus('running');
    setControlsDisabled(true);
    els.startBtn.disabled = true;
    els.startBtnText.textContent = '洗涤中…';
    els.resetBtn.textContent = '停止';
    els.readoutHint.textContent = '滚筒转起来啦！动画加速播放中，看看污渍一点点消失。';
    document.body.classList.add('is-washing');
    updateProgressUI(0);

    // URL 参数 / 调试：从指定进度开始
    var atParam = new URLSearchParams(location.search).get('at');
    if (atParam !== null) {
      var at = parseFloat(atParam);
      if (isFinite(at)) state.run.start = performance.now() - clamp(at, 0, 0.999) * state.run.duration;
    }

    state.rafId = window.requestAnimationFrame(tickWash);
  }

  function finishWash() {
    state.running = false;
    state.finished = true;
    state.progress = 1;
    state.rafId = 0;

    setStatus('done');
    els.startBtn.disabled = false;
    els.startBtnText.textContent = '再洗一缸';
    els.resetBtn.textContent = '重置';
    els.progressLabel.textContent = '洗净完成';
    els.progressPct.textContent = '100%';
    els.progressFill.style.width = '100%';
    els.progressTrack.setAttribute('aria-valuenow', '100');
    els.readoutHint.textContent = '这缸建议用时 ' + fmt1(state.result.output.centroid) + ' 分钟。想再来一缸，直接点「再洗一缸」。';
    document.body.classList.remove('is-washing');
    setControlsDisabled(false);
    setArt();
    launchConfetti();
  }

  function stopWash() {
    if (state.rafId) window.cancelAnimationFrame(state.rafId);
    showIdle();
  }

  function launchConfetti() {
    if (prefersReduced) return;
    var layer = els.confettiLayer;
    if (!layer) return;
    var colors = ['#ff6b4a', '#f4c95d', '#0b7a80', '#cfeaf1', '#7c5fa8', '#ff9c6b'];
    for (var i = 0; i < 48; i++) {
      var piece = document.createElement('i');
      piece.className = 'confetti-piece';
      piece.style.left = (Math.random() * 100) + 'vw';
      piece.style.background = colors[Math.floor(Math.random() * colors.length)];
      piece.style.setProperty('--dur', (900 + Math.random() * 900) + 'ms');
      piece.style.setProperty('--delay', (Math.random() * 240) + 'ms');
      piece.style.setProperty('--drift', ((Math.random() - 0.5) * 200) + 'px');
      piece.style.setProperty('--spin', (Math.random() * 720 - 360) + 'deg');
      if (Math.random() < 0.4) piece.style.borderRadius = '50%';
      layer.appendChild(piece);
      window.setTimeout(function (node) { return function () { if (node.parentNode) node.parentNode.removeChild(node); }; }(piece), 2600);
    }
  }

  /* ───────────────────────────── auto demo ───────────────────────────── */

  var auto = { on: false, raf: 0, timer: 0, index: 0 };

  function stopAuto(silentLabel) {
    if (auto.raf) window.cancelAnimationFrame(auto.raf);
    if (auto.timer) window.clearTimeout(auto.timer);
    auto.raf = 0;
    auto.timer = 0;
    if (auto.on) {
      auto.on = false;
      els.demoBtn.classList.remove('is-on');
      els.demoBtn.setAttribute('aria-pressed', 'false');
      els.demoBtn.textContent = '▶ 自动演示';
    } else if (!silentLabel) {
      // noop
    }
  }

  function autoSchedule(delay) {
    auto.timer = window.setTimeout(function () {
      if (!auto.on || state.running) return;
      var p = AUTO_POINTS[auto.index % AUTO_POINTS.length];
      auto.index++;
      autoTween(p.sludge, p.grease, 720);
    }, delay);
  }

  function autoTween(toS, toG, ms) {
    var fromS = state.sludge;
    var fromG = state.grease;
    var t0 = performance.now();
    function step(now) {
      if (!auto.on || state.running) return;
      var t = Math.min(1, (now - t0) / ms);
      var e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      applyInputs(Math.round(fromS + (toS - fromS) * e), Math.round(fromG + (toG - fromG) * e));
      if (t < 1) auto.raf = window.requestAnimationFrame(step);
      else autoSchedule(1500);
    }
    auto.raf = window.requestAnimationFrame(step);
  }

  function startAuto() {
    if (state.running) return;
    if (state.finished) showIdle();
    auto.on = true;
    auto.index = 0;
    els.demoBtn.classList.add('is-on');
    els.demoBtn.setAttribute('aria-pressed', 'true');
    els.demoBtn.textContent = '■ 停止演示';
    autoSchedule(120);
  }

  /* ───────────────────────────── user input ───────────────────────────── */

  function setFromUser(sludge, grease) {
    if (state.running) return;
    stopAuto();
    if (state.finished) {
      state.finished = false;
      state.progress = 0;
    }
    applyInputs(sludge, grease);
    if (!state.running) showIdle();
  }

  function onSliderInput() {
    if (state.running) return;
    setFromUser(Number(els.sludgeRange.value), Number(els.greaseRange.value));
  }

  /* ───────────────────────────── events & init ───────────────────────────── */

  function bindEvents() {
    els.sludgeRange.addEventListener('input', onSliderInput);
    els.greaseRange.addEventListener('input', onSliderInput);

    els.presetRow.addEventListener('click', function (evt) {
      var chip = evt.target && evt.target.closest ? evt.target.closest('button.chip[data-sludge]') : null;
      if (!chip || state.running) return;
      setFromUser(Number(chip.getAttribute('data-sludge')), Number(chip.getAttribute('data-grease')));
    });

    els.demoBtn.addEventListener('click', function () {
      if (state.running) return;
      if (auto.on) stopAuto();
      else startAuto();
    });

    els.startBtn.addEventListener('click', function () {
      if (state.running) return;
      stopAuto();
      startWash();
    });

    els.resetBtn.addEventListener('click', function () {
      stopAuto();
      if (state.running || state.finished) {
        stopWash();
      } else {
        showIdle();
      }
    });

    qsa('.segmented button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sp = Number(btn.getAttribute('data-speed')) || 1;
        state.speed = sp;
        qsa('.segmented button').forEach(function (b) {
          b.classList.toggle('is-on', b === btn);
          b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
        });
        if (state.running && state.run) {
          var newDur = Math.max(150, state.run.base / sp);
          state.run.start = performance.now() - state.progress * newDur;
          state.run.duration = newDur;
        }
      });
    });

    bindSurfaceEvents();

    var ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(function () {
        if (ro._raf) return;
        ro._raf = window.requestAnimationFrame(function () {
          ro._raf = 0;
          drawDefuzz();
          drawSurface();
        });
      });
      ro.observe(els.defuzzCanvas.parentElement);
      ro.observe(els.surfaceCanvas.parentElement);
    }
  }

  function readQuery() {
    var q = new URLSearchParams(location.search);
    var s = parseInt(q.get('sludge'), 10);
    var g = parseInt(q.get('grease'), 10);
    if (isFinite(s)) state.sludge = clamp(s, 0, 100);
    if (isFinite(g)) state.grease = clamp(g, 0, 100);
    var sp = Number(q.get('speed'));
    if (sp === 1 || sp === 2 || sp === 4) {
      state.speed = sp;
      qsa('.segmented button').forEach(function (b) {
        var on = Number(b.getAttribute('data-speed')) === sp;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    return q;
  }

  function init() {
    buildMembership(els.sludgeMembership, SLUDGE_SETS);
    buildMembership(els.greaseMembership, GREASE_SETS);
    buildRuleMatrix();
    bindEvents();

    var q = readQuery();
    applyInputs(state.sludge, state.grease);
    showIdle();

    window.setTimeout(computeSurface, 80);

    if (q.get('auto') === '1') window.setTimeout(startAuto, 350);
    if (q.get('run') === '1') window.setTimeout(startWash, 300);

    // 给 QA / 控制台用的调试出口
    window.__fuzzyWash = {
      state: state,
      setInputs: setFromUser,
      startWash: startWash,
      reset: stopWash,
      startAuto: startAuto,
      stopAuto: stopAuto,
      surfaceState: surfaceState
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
