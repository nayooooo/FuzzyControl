'use strict';

/**
 * FuzzyEngine 单元测试 + C 真值对照。
 *
 * 运行：
 *   node --test simulator/tests/fuzzy-engine.test.js
 * 或：
 *   cd simulator && node --test tests/fuzzy-engine.test.js
 *
 * 仅依赖 Node 内置模块（node:test / node:assert / node:fs / node:vm），无需 npm install。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ENGINE_PATH = path.join(__dirname, '..', 'fuzzy-engine.js');
const GRID_PATH = path.join(__dirname, 'reference-grid.csv');
const FE = require(ENGINE_PATH);

const EXPECTED_RULE_IDS = [
  'SD-SG', 'SD-MG', 'SD-LG',
  'MD-SG', 'MD-MG', 'MD-LG',
  'LD-SG', 'LD-MG', 'LD-LG'
];
const EXPECTED_RULE_OUTPUTS = ['VS', 'M', 'L', 'S', 'M', 'L', 'M', 'L', 'VL'];

/* ------------------------------------------------------------------ *
 * helpers
 * ------------------------------------------------------------------ */

let cachedReference = null;

/** 读取 reference-grid.csv（sludge 外层、grease 内层，共 101×101）。 */
function referenceGrid() {
  if (cachedReference) return cachedReference;
  const lines = fs.readFileSync(GRID_PATH, 'utf8').trim().split(/\r?\n/);
  assert.equal(lines.length, 10201, 'reference-grid.csv 应有 101×101=10201 行');
  const rows = new Array(lines.length);
  for (let idx = 0; idx < lines.length; idx++) {
    const parts = lines[idx].split(',');
    assert.equal(parts.length, 3, 'CSV 第 ' + (idx + 1) + ' 行应有 3 列');
    const sludge = Number(parts[0]);
    const grease = Number(parts[1]);
    const time = Number(parts[2]);
    assert.equal(sludge, Math.floor(idx / 101), 'CSV sludge 顺序不符，第 ' + (idx + 1) + ' 行');
    assert.equal(grease, idx % 101, 'CSV grease 顺序不符，第 ' + (idx + 1) + ' 行');
    assert.ok(Number.isFinite(time), 'CSV time 非有限数，第 ' + (idx + 1) + ' 行');
    rows[idx] = { sludge: sludge, grease: grease, time: time };
  }
  cachedReference = rows;
  return rows;
}

/**
 * 独立复刻 C 的采样位置：
 *   for (accurate_number i = 0; i <= 60; i += 0.1f)
 * 共 601 次，最后一点为 59.999656677246094（不是精确 60）。
 */
function cSamplePositions() {
  const xs = new Float64Array(601);
  let x = 0;
  const step = Math.fround(0.1);
  let n = 0;
  while (x <= 60) {
    xs[n++] = x;
    x = Math.fround(x + step);
  }
  assert.equal(n, 601, 'C 循环应产生 601 个采样点');
  assert.ok(Math.abs(xs[600] - 59.999656677246094) < 1e-12);
  return xs;
}

/* ------------------------------------------------------------------ *
 * 1. UMD / API 形态
 * ------------------------------------------------------------------ */

test('UMD：classic script 在浏览器沙箱暴露 window.FuzzyEngine；Node require 返回同一套 API', () => {
  const src = fs.readFileSync(ENGINE_PATH, 'utf8');
  // 不得使用 ES module 语法（页面用 file:// 直接加载 classic script）
  assert.ok(!/^\s*(?:import|export)\b/m.test(src), 'fuzzy-engine.js 不应包含 import/export');

  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'fuzzy-engine.js' });

  const B = sandbox.window.FuzzyEngine;
  assert.ok(B && typeof B === 'object', 'window.FuzzyEngine 应存在');
  for (const key of ['triangle', 'evaluate', 'evaluateFast', 'evaluateSurface', 'evaluateGrid']) {
    assert.equal(typeof B[key], 'function', 'window.FuzzyEngine.' + key + ' 应为函数');
  }
  assert.ok(Array.isArray(B.INPUTS) && B.INPUTS.length === 2);
  assert.ok(Array.isArray(B.OUTPUTS) && B.OUTPUTS.length === 1);
  assert.ok(Array.isArray(B.RULES) && B.RULES.length === 9);

  // 沙箱与 Node require 结果数值一致
  assert.equal(B.evaluate(50, 50).output.centroid, FE.evaluate(50, 50).output.centroid);
  assert.equal(B.evaluateFast(12.3, 45.6).centroid, FE.evaluateFast(12.3, 45.6).centroid);
});

test('API 形状：evaluate 的 rules / inputs / samples / centroid / area 字段齐全', () => {
  const r = FE.evaluate(25, 75);
  assert.equal(r.sludge, 25);
  assert.equal(r.grease, 75);
  assert.deepEqual(Object.keys(r.inputs.sludge).sort(), ['LD', 'MD', 'SD']);
  assert.deepEqual(Object.keys(r.inputs.grease).sort(), ['LG', 'MG', 'SG']);
  assert.equal(r.rules.length, 9);
  assert.equal(r.output.samples.length, 601);
  assert.equal(typeof r.output.centroid, 'number');
  assert.equal(typeof r.output.area, 'number');
  assert.ok(Number.isFinite(r.output.centroid));
  assert.ok(Number.isFinite(r.output.area));

  const f = FE.evaluateFast(25, 75);
  assert.deepEqual(Object.keys(f).sort(), ['area', 'centroid']);
  assert.equal(typeof f.centroid, 'number');
  assert.equal(typeof f.area, 'number');
});

/* ------------------------------------------------------------------ *
 * 2. 模型常量（逐项对照 main.c）
 * ------------------------------------------------------------------ */

test('模型常量 INPUTS / OUTPUTS / RULES 与 main.c 完全一致', () => {
  assert.deepEqual(
    FE.INPUTS.map(function (inp) { return inp.name; }),
    ['sludge', 'grease']
  );
  assert.deepEqual(
    FE.INPUTS.map(function (inp) {
      return inp.sets.map(function (s) { return [s.name, s.l, s.m, s.r, s.k]; });
    }),
    [
      [['SD', -1, 0, 50, 1], ['MD', 0, 50, 100, 1], ['LD', 50, 100, 101, 1]],
      [['SG', -1, 0, 50, 1], ['MG', 0, 50, 100, 1], ['LG', 50, 100, 101, 1]]
    ]
  );

  assert.equal(FE.OUTPUTS.length, 1);
  const out = FE.OUTPUTS[0];
  assert.equal(out.name, 'time');
  assert.equal(out.min, 0);
  assert.equal(out.max, 60);
  assert.equal(out.step, 0.1);
  assert.deepEqual(
    out.sets.map(function (s) { return [s.name, s.l, s.m, s.r, s.k]; }),
    [
      ['VS', -1, 0, 10, 1],
      ['S', 0, 10, 25, 1],
      ['M', 10, 25, 40, 1],
      ['L', 25, 40, 60, 1],
      ['VL', 40, 60, 61, 1]
    ]
  );

  assert.equal(FE.RULES.length, 9);
  assert.deepEqual(FE.RULES.map(function (r) { return r.id; }), EXPECTED_RULE_IDS);
  assert.deepEqual(FE.RULES.map(function (r) { return r.output; }), EXPECTED_RULE_OUTPUTS);
  for (let i = 0; i < 9; i++) {
    const r = FE.RULES[i];
    assert.equal(r.id, r.sludge + '-' + r.grease);
    assert.equal(r.text, 'IF sludge-' + r.sludge + ' AND grease-' + r.grease + ' THEN time-' + r.output);
  }
  assert.equal(FE.SAMPLE_COUNT, 601);
  assert.equal(FE.SAMPLE_STEP, 0.1);
});

/* ------------------------------------------------------------------ *
 * 3. 三角隶属度（fc_core_Triangle）
 * ------------------------------------------------------------------ */

test('triangle：value==m→k；value<=l→0；value>=r→0；以及 float32 舍入', () => {
  const T = FE.triangle;

  // SD = tri(-1, 0, 50)：value==m=0 → k
  assert.equal(T(0, -1, 0, 50), 1);
  assert.equal(T(-1, -1, 0, 50), 0);   // value<=l
  assert.equal(T(-2, -1, 0, 50), 0);
  assert.equal(T(50, -1, 0, 50), 0);   // value>=r
  assert.equal(T(51, -1, 0, 50), 0);
  assert.equal(T(25, -1, 0, 50), 0.5);

  // MD = tri(0, 50, 100)
  assert.equal(T(0, 0, 50, 100), 0);    // value<=l（值为左零点时也是 0）
  assert.equal(T(50, 0, 50, 100), 1);
  assert.equal(T(25, 0, 50, 100), 0.5);
  assert.equal(T(75, 0, 50, 100), 0.5);
  assert.equal(T(100, 0, 50, 100), 0);  // value>=r

  // LD = tri(50, 100, 101)：50 是左零点 → 0，不是 1（C 的 value<m 分支先判 value<=l）
  assert.equal(T(50, 50, 100, 101), 0);
  assert.equal(T(100, 50, 100, 101), 1);
  assert.equal(T(101, 50, 100, 101), 0);
  assert.equal(T(75, 50, 100, 101), 0.5);

  // 输出模糊集的边界（10 是 VS 右零点 / S 左零点；60 是 VL 峰值）
  assert.equal(T(10, -1, 0, 10), 0);
  assert.equal(T(10, 0, 10, 25), 1);
  assert.equal(T(25, 0, 10, 25), 0);
  assert.equal(T(40, 10, 25, 40), 0);
  assert.equal(T(40, 25, 40, 60), 1);
  assert.equal(T(60, 25, 40, 60), 0);
  assert.equal(T(40, 40, 60, 61), 0);   // value<=l
  assert.equal(T(60, 40, 60, 61), 1);
  assert.equal(T(61, 40, 60, 61), 0);
  assert.equal(T(60.5, 40, 60, 61), 0.5);

  // 放大系数 k：value==m 返回 k；其余按 k*隶属度
  assert.equal(T(0, -1, 0, 50, 2.5), 2.5);
  assert.equal(T(25, 0, 50, 100, 2), 1);
  assert.equal(T(25, -1, 0, 50, 2), 1);

  // float32：与 C 中 float 运算一致（不是 double 的 0.98）
  assert.equal(T(1, -1, 0, 50), Math.fround(49 / 50));
  assert.equal(T(1, 0, 50, 100), Math.fround(1 / 50));
  assert.notEqual(T(1, 0, 50, 100), 0.02); // double 0.02 与 float32(0.02) 不同

  // 非法 l/m/r 顺序 → C 返回 FUZZY_DATA_ILLEGAL_VALUE (-1)
  assert.equal(T(5, 10, 0, 20), -1);   // l>m
  assert.equal(T(5, 20, 10, 30), -1);  // l>m
  assert.equal(T(5, 0, 30, 20), -1);   // m>r
  assert.equal(T(5, 0, 10, 20), 0.5);  // 合法
});

/* ------------------------------------------------------------------ *
 * 4. 模糊化、规则激活
 * ------------------------------------------------------------------ */

test('输入隶属度：0 / 50 / 100 边界与中点 25 / 75', () => {
  const a = FE.evaluate(0, 0);
  assert.deepEqual(a.inputs.sludge, { SD: 1, MD: 0, LD: 0 });
  assert.deepEqual(a.inputs.grease, { SG: 1, MG: 0, LG: 0 });

  // 50 是 SD 的右零点、MD 的峰值、LD 的左零点 → 只有 MD=1（LD 在左零点严格为 0）
  const mid = FE.evaluate(50, 50);
  assert.deepEqual(mid.inputs.sludge, { SD: 0, MD: 1, LD: 0 });
  assert.deepEqual(mid.inputs.grease, { SG: 0, MG: 1, LG: 0 });

  const hi = FE.evaluate(100, 100);
  assert.deepEqual(hi.inputs.sludge, { SD: 0, MD: 0, LD: 1 });
  assert.deepEqual(hi.inputs.grease, { SG: 0, MG: 0, LG: 1 });

  const q = FE.evaluate(25, 75);
  assert.deepEqual(q.inputs.sludge, {
    SD: FE.triangle(25, -1, 0, 50),
    MD: FE.triangle(25, 0, 50, 100),
    LD: FE.triangle(25, 50, 100, 101)
  });
  assert.deepEqual(q.inputs.grease, {
    SG: FE.triangle(75, -1, 0, 50),
    MG: FE.triangle(75, 0, 50, 100),
    LG: FE.triangle(75, 50, 100, 101)
  });
  assert.equal(q.inputs.sludge.SD, 0.5);
  assert.equal(q.inputs.sludge.MD, 0.5);
  assert.equal(q.inputs.sludge.LD, 0);
  assert.equal(q.inputs.grease.SG, 0);
  assert.equal(q.inputs.grease.MG, 0.5);
  assert.equal(q.inputs.grease.LG, 0.5);

  // 非整数输入：返回原始回显值，而 inputs 用 float32 计算
  const d = FE.evaluate(12.3, 45.6);
  assert.equal(d.sludge, 12.3);
  assert.equal(d.grease, 45.6);
  assert.equal(d.inputs.sludge.SD, FE.triangle(12.3, -1, 0, 50));
  assert.ok(Math.abs(d.inputs.sludge.SD + d.inputs.sludge.MD - 1) < 1e-6);
});

test('9 条规则激活度 = min(mu_sludge, mu_grease)，顺序与 main.c 一致', () => {
  const points = [[0, 0], [0, 50], [0, 100], [50, 0], [50, 50], [50, 100],
                  [100, 0], [100, 50], [100, 100], [25, 75], [15, 59], [33, 67]];
  for (const [s, g] of points) {
    const r = FE.evaluate(s, g);
    assert.equal(r.rules.length, 9);
    for (let i = 0; i < 9; i++) {
      const rule = r.rules[i];
      assert.equal(rule.id, EXPECTED_RULE_IDS[i]);
      assert.equal(rule.output, EXPECTED_RULE_OUTPUTS[i]);
      assert.equal(rule.sludge, EXPECTED_RULE_IDS[i].slice(0, 2));
      assert.equal(rule.grease, EXPECTED_RULE_IDS[i].slice(3, 5));
      assert.equal(
        rule.activation,
        Math.min(r.inputs.sludge[rule.sludge], r.inputs.grease[rule.grease]),
        'activation at (' + s + ',' + g + ') rule ' + rule.id
      );
      assert.ok(rule.activation >= 0 && rule.activation <= 1);
    }
  }

  // (25,75): SD=MD=MG=LG=0.5 → 四条规则各 0.5
  const r = FE.evaluate(25, 75);
  assert.deepEqual(
    r.rules.map(function (x) { return x.activation; }),
    [0, 0.5, 0.5, 0, 0.5, 0.5, 0, 0, 0]
  );
});

test('9 个角点分别只激活一条规则（覆盖全部 9 条），质心与 C 真值一致', () => {
  const corners = [
    { s: 0, g: 0, id: 'SD-SG', out: 'VS', ref: 3.3 },
    { s: 0, g: 50, id: 'SD-MG', out: 'M', ref: 25 },
    { s: 0, g: 100, id: 'SD-LG', out: 'L', ref: 41.6667 },
    { s: 50, g: 0, id: 'MD-SG', out: 'S', ref: 11.6667 },
    { s: 50, g: 50, id: 'MD-MG', out: 'M', ref: 25 },
    { s: 50, g: 100, id: 'MD-LG', out: 'L', ref: 41.6667 },
    { s: 100, g: 0, id: 'LD-SG', out: 'M', ref: 25 },
    { s: 100, g: 50, id: 'LD-MG', out: 'L', ref: 41.6667 },
    { s: 100, g: 100, id: 'LD-LG', out: 'VL', ref: 53.3664 }
  ];
  for (const c of corners) {
    const r = FE.evaluate(c.s, c.g);
    const active = r.rules.filter(function (x) { return x.activation > 0; });
    assert.equal(active.length, 1, '只有一条规则激活 at (' + c.s + ',' + c.g + ')');
    assert.equal(active[0].id, c.id);
    assert.equal(active[0].output, c.out);
    assert.equal(active[0].activation, 1);
    assert.ok(Math.abs(r.output.centroid - c.ref) < 0.0001,
      '(' + c.s + ',' + c.g + ') centroid=' + r.output.centroid + ' ref=' + c.ref);
  }
});

/* ------------------------------------------------------------------ *
 * 5. 聚合 / 解模糊 / samples
 * ------------------------------------------------------------------ */

test('output.samples：601 个规整 x（0..60 步长 0.1），mu 逐位等于对 9 条规则的 min-max 聚合', () => {
  const r = FE.evaluate(25, 75);
  const samples = r.output.samples;
  assert.equal(samples.length, 601);
  for (let k = 0; k < 601; k++) {
    assert.equal(samples[k].x, k / 10, 'samples[' + k + '].x');
    assert.ok(samples[k].mu >= 0 && samples[k].mu <= 1, 'mu in [0,1] at k=' + k);
    if (k > 0) assert.ok(samples[k].x > samples[k - 1].x);
  }
  assert.equal(samples[0].x, 0);
  assert.equal(samples[600].x, 60);

  // 用 C 的 float 累加采样位置 X 重新做一次 min-max 聚合，应与 samples[k].mu 完全相同
  const X = cSamplePositions();
  const sets = {};
  for (const set of FE.OUTPUTS[0].sets) sets[set.name] = set;

  for (const [s, g] of [[25, 75], [15, 59], [33, 67]]) {
    const rr = FE.evaluate(s, g);
    for (let k = 0; k < 601; k++) {
      let mu = 0;
      for (let i = 0; i < 9; i++) {
        const rule = rr.rules[i];
        const set = sets[rule.output];
        const t = Math.min(FE.triangle(X[k], set.l, set.m, set.r, set.k), rule.activation);
        if (t > mu) mu = t;
      }
      assert.equal(rr.output.samples[k].mu, mu, 'min-max 聚合 at (' + s + ',' + g + ') k=' + k);
    }
  }
});

test('面积中心：centroid=Σx·mu/Σmu，area=Σmu，x=0..60 无激活时为 0', () => {
  for (const [s, g] of [[0, 0], [25, 75], [54, 33], [100, 100], [50, 50]]) {
    const r = FE.evaluate(s, g);
    let sumMu = 0;
    let sumXMu = 0;
    for (const sample of r.output.samples) {
      sumMu += sample.mu;
      sumXMu += sample.x * sample.mu;
    }
    assert.equal(r.output.area, sumMu);          // area 为 double 累加的 Σmu（不乘步长）
    assert.ok(sumMu > 0);
    // samples 的 x 是规整值，而 centroid 用 C 的 float 累加位置 → 允许 ≤2.7e-4 的差
    const recomputed = sumXMu / sumMu;
    assert.ok(Math.abs(recomputed - r.output.centroid) < 5e-4,
      'centroid 与 samples 重算差=' + Math.abs(recomputed - r.output.centroid));
    assert.ok(r.output.centroid >= 0 && r.output.centroid <= 60);
  }

  // (50,50) 只有 M=tri(10,25,40) 激活；对称三角形 → 质心约 (10+25+40)/3 = 25
  const m = FE.evaluate(50, 50);
  assert.ok(Math.abs(m.output.centroid - 25) < 0.001);
  // 离散面积 = Σmu ≈ 连续面积/步长 = (0.5*30*1)/0.1 = 150
  assert.ok(Math.abs(m.output.area * 0.1 - 15) < 1e-3);
  assert.equal(m.output.centroid, FE.evaluateFast(50, 50).centroid);

  // 无任何规则激活（输入越界时隶属度全 0）→ Σmu=0 → centroid=0
  const none = FE.evaluate(-10, -10);
  assert.equal(none.output.centroid, 0);
  assert.equal(none.output.area, 0);
  assert.ok(none.output.samples.every(function (x) { return x.mu === 0; }));
  assert.equal(FE.evaluateFast(150, 150).centroid, 0);
  assert.equal(FE.evaluateFast(150, 150).area, 0);

  // 手算校验：单规则 S(0,10,25)、L(25,40,60)、M(10,25,40) 的连续三角质心 (l+m+r)/3
  //（未截断，所以采样质心应很接近解析值）
  assert.ok(Math.abs(FE.evaluate(50, 0).output.centroid - (0 + 10 + 25) / 3) < 0.001);
  assert.ok(Math.abs(FE.evaluate(50, 100).output.centroid - (25 + 40 + 60) / 3) < 0.001);
  assert.ok(Math.abs(FE.evaluate(50, 50).output.centroid - (10 + 25 + 40) / 3) < 0.001);
});

test('evaluateFast 与 evaluate 的 centroid / area 逐位相同', () => {
  const pts = [[0, 0], [0, 100], [100, 0], [100, 100], [50, 50], [25, 75],
               [15, 59], [33, 67], [54, 33], [1, 1], [99, 99], [12.3, 45.6], [0.1, 99.9]];
  for (const [s, g] of pts) {
    const full = FE.evaluate(s, g).output;
    const fast = FE.evaluateFast(s, g);
    assert.equal(fast.centroid, full.centroid, 'centroid (' + s + ',' + g + ')');
    assert.equal(fast.area, full.area, 'area (' + s + ',' + g + ')');
  }
});

/* ------------------------------------------------------------------ *
 * 6. 与 reference-grid.csv 对照（核心验收）
 * ------------------------------------------------------------------ */

test('reference-grid.csv：10201 个 C 真值全部在 4 位小数下复现（max abs error ~5e-5）', () => {
  const rows = referenceGrid();
  let maxAbs = 0;
  let sumAbs = 0;
  let sumSq = 0;
  let worst = null;
  let roundedMatches = 0;

  const t0 = performance.now();
  for (let idx = 0; idx < rows.length; idx++) {
    const row = rows[idx];
    const got = FE.evaluateFast(row.sludge, row.grease).centroid;
    assert.ok(Number.isFinite(got), 'centroid must be finite at ' + row.sludge + ',' + row.grease);
    const err = Math.abs(got - row.time);
    sumAbs += err;
    sumSq += err * err;
    if (err > maxAbs) {
      maxAbs = err;
      worst = { sludge: row.sludge, grease: row.grease, ref: row.time, got: got, err: err };
    }
    if (Math.round(got * 1e4) === Math.round(row.time * 1e4)) roundedMatches++;
  }
  const elapsedMs = performance.now() - t0;
  const meanAbs = sumAbs / rows.length;
  const rmse = Math.sqrt(sumSq / rows.length);

  console.log('# reference-grid metrics: ' + JSON.stringify({
    rows: rows.length,
    maxAbsError: maxAbs,
    meanAbsError: meanAbs,
    rmse: rmse,
    worst: worst,
    roundedMatches: roundedMatches,
    evaluateFastMs: elapsedMs
  }));

  assert.equal(roundedMatches, rows.length, '4 位小数下应 10201/10201 全部一致');
  assert.ok(maxAbs < 0.0001, 'max abs error ' + maxAbs + ' 应 < 0.0001（目标 <0.005）');
  assert.ok(meanAbs < 0.00005, 'mean abs error ' + meanAbs + ' 应 < 0.00005');
  assert.ok(maxAbs < 0.005, '必须满足用户目标 max<0.005');
  assert.equal(worst.sludge, 54);
  assert.equal(worst.grease, 33);
  assert.ok(Math.abs(worst.ref - 23.5306) < 1e-12);
});

test('evaluateGrid(101) / evaluateSurface：row-major、面积、与 CSV 对照', () => {
  const rows = referenceGrid();
  const grid = FE.evaluateGrid(101);
  assert.equal(grid.nSludge, 101);
  assert.equal(grid.nGrease, 101);
  assert.equal(grid.centroids.length, 10201);
  assert.equal(grid.areas.length, 10201);
  assert.equal(grid.sludgeValues[0], 0);
  assert.equal(grid.sludgeValues[100], 100);
  assert.equal(grid.greaseValues[0], 0);
  assert.equal(grid.greaseValues[100], 100);
  for (let i = 0; i < 101; i++) {
    assert.equal(grid.sludgeValues[i], i);
    assert.equal(grid.greaseValues[i], i);
  }

  let maxAbs = 0;
  for (let i = 0; i < 101; i++) {
    for (let j = 0; j < 101; j++) {
      const idx = i * 101 + j;
      const got = grid.centroids[idx];
      const err = Math.abs(got - rows[idx].time);
      if (err > maxAbs) maxAbs = err;
    }
  }
  assert.ok(maxAbs < 0.0001, 'evaluateGrid max err ' + maxAbs);
  // row-major 抽查：索引 i*nGrease+j 对应 (sludge=i, grease=j)
  assert.equal(grid.centroids[25 * 101 + 71], FE.evaluateFast(25, 71).centroid);
  assert.equal(grid.centroids[71 * 101 + 25], FE.evaluateFast(71, 25).centroid);
  assert.notEqual(grid.centroids[25 * 101 + 71], grid.centroids[71 * 101 + 25]);
  assert.equal(grid.areas[0], FE.evaluateFast(0, 0).area);
  assert.equal(grid.areas[10200], FE.evaluateFast(100, 100).area);

  // 非均匀 / 非方形 evaluateSurface
  const sVals = [0, 33.3, 100];
  const gVals = [0, 50, 100];
  const surf = FE.evaluateSurface(sVals, gVals);
  assert.equal(surf.nSludge, 3);
  assert.equal(surf.nGrease, 3);
  assert.equal(surf.centroids.length, 9);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const fast = FE.evaluateFast(sVals[i], gVals[j]);
      assert.equal(surf.centroids[i * 3 + j], fast.centroid);
      assert.equal(surf.areas[i * 3 + j], fast.area);
    }
  }
  // 2×3 形状确认 row-major 步长是 nGrease
  const surf2 = FE.evaluateSurface([0, 100], [0, 50, 100]);
  assert.equal(surf2.centroids.length, 6);
  assert.equal(surf2.centroids[0], FE.evaluateFast(0, 0).centroid);
  assert.equal(surf2.centroids[2], FE.evaluateFast(0, 100).centroid);
  assert.equal(surf2.centroids[3], FE.evaluateFast(100, 0).centroid);
  assert.equal(surf2.centroids[5], FE.evaluateFast(100, 100).centroid);
});

/* ------------------------------------------------------------------ *
 * 7. 控制面结构（含重要发现：sludge 方向并非全局单调）
 * ------------------------------------------------------------------ */

test('控制面结构：grease 方向全局单调非减；sludge 方向不单调（C 真值同样如此）', () => {
  const grid = FE.evaluateGrid(101).centroids;

  // grease 增大 → time 不减（101 条 sludge 列全部成立）
  for (let i = 0; i < 101; i++) {
    for (let j = 0; j < 100; j++) {
      assert.ok(grid[i * 101 + j] <= grid[i * 101 + j + 1] + 1e-12,
        'grease 方向单调破坏 at sludge=' + i + ', grease=' + j);
    }
  }

  // sludge 增大并非全局单调：C 真值在 (25,71) -> (26,71) 下降 0.1336
  const drop = grid[25 * 101 + 71] - grid[26 * 101 + 71];
  assert.ok(Math.abs(drop - 0.1335906982421875) < 1e-9, '反例 drop=' + drop);
  assert.ok(drop > 0.1, 'sludge 方向存在真实回落');

  // 对照 C 真值：同样下降 33.8640 -> 33.7304
  const rows = referenceGrid();
  assert.equal(rows[25 * 101 + 71].time, 33.864);
  assert.equal(rows[26 * 101 + 71].time, 33.7304);
  assert.ok(rows[25 * 101 + 71].time > rows[26 * 101 + 71].time);

  // grease=0 边界上，sludge 方向是单调非减的
  for (let i = 0; i < 100; i++) {
    assert.ok(grid[i * 101] <= grid[(i + 1) * 101] + 1e-12,
      'grease=0 时 sludge 单调破坏 at i=' + i);
  }

  // 全局范围在 [0, 60] 内，且极值来自参考网格
  let min = Infinity;
  let max = -Infinity;
  for (let k = 0; k < grid.length; k++) {
    if (grid[k] < min) min = grid[k];
    if (grid[k] > max) max = grid[k];
  }
  assert.ok(Math.abs(min - 3.3) < 1e-4);
  assert.ok(Math.abs(max - 53.3664) < 1e-4);
});

/* ------------------------------------------------------------------ *
 * 8. 输入校验 / 独立性 / 杂项
 * ------------------------------------------------------------------ */

test('非法输入抛 TypeError；有限越界输入按 C 语义得到零面积与 centroid=0', () => {
  for (const bad of [NaN, Infinity, -Infinity, undefined, 'abc']) {
    assert.throws(function () { FE.evaluateFast(bad, 50); }, TypeError,
      'evaluateFast(' + String(bad) + ', 50) 应抛 TypeError');
    assert.throws(function () { FE.evaluate(bad, 50); }, TypeError);
    assert.throws(function () { FE.evaluate(50, bad); }, TypeError);
  }
  assert.throws(function () { FE.evaluateSurface(null, [0, 1]); }, TypeError);
  assert.throws(function () { FE.evaluateGrid(0); }, RangeError);
  assert.throws(function () { FE.evaluateGrid(3.5); }, RangeError);

  // 有限但越出三角支集 [-1, 101]：隶属度全 0 → Σmu=0 → centroid 0
  // （注意 -0.5 / 100.5 仍在 SD / LD 的支集内，按 C 会得到非零隶属度，不是 0）
  assert.equal(FE.evaluateFast(-2, -2).centroid, 0);
  assert.equal(FE.evaluateFast(-10, -10).centroid, 0);
  assert.equal(FE.evaluateFast(101, 101).centroid, 0);
  assert.equal(FE.evaluateFast(150, 150).centroid, 0);

  // 合法边界值
  assert.equal(FE.evaluate(0, 0).output.centroid, FE.evaluateFast(0, 0).centroid);
  assert.equal(FE.evaluate(100, 100).output.centroid, FE.evaluateFast(100, 100).centroid);
  assert.ok(Math.abs(FE.evaluate(0, 0).output.centroid - 3.3) < 1e-4);
  assert.ok(Math.abs(FE.evaluate(100, 100).output.centroid - 53.3664) < 1e-4);
});

test('每次调用返回独立对象（evaluateFast 不共享可变结果；evaluate 的样本不被后续调用覆盖）', () => {
  const a = FE.evaluateFast(10, 20);
  const b = FE.evaluateFast(30, 40);
  assert.notEqual(a, b);
  const aCentroid = a.centroid;
  const aArea = a.area;
  FE.evaluateFast(70, 80);
  assert.equal(a.centroid, aCentroid);
  assert.equal(a.area, aArea);

  const e1 = FE.evaluate(10, 20);
  const before = e1.output.samples[10].mu;
  const c1 = e1.output.centroid;
  FE.evaluate(30, 40);
  assert.equal(e1.output.samples[10].mu, before);
  assert.equal(e1.output.centroid, c1);
  assert.notEqual(e1.output.samples, FE.evaluate(10, 20).output.samples);
});

test('性能：evaluateGrid(101) 与 evaluateFast 循环应远快于 UI 预算', () => {
  FE.evaluateFast(50, 50); // warm-up
  const t0 = performance.now();
  const grid = FE.evaluateGrid(101);
  const gridMs = performance.now() - t0;
  assert.equal(grid.centroids.length, 10201);

  const t1 = performance.now();
  let checksum = 0;
  for (let i = 0; i < 101; i++) {
    for (let j = 0; j < 101; j++) checksum += FE.evaluateFast(i, j).centroid;
  }
  const loopMs = performance.now() - t1;
  assert.ok(checksum > 0);
  console.log('# perf: evaluateGrid(101)=' + gridMs.toFixed(1) + ' ms; evaluateFast 10201 calls=' + loopMs.toFixed(1) + ' ms');

  assert.ok(gridMs < 2000, 'evaluateGrid(101) 太慢: ' + gridMs + ' ms');
  assert.ok(loopMs < 2000, '101×101 evaluateFast 太慢: ' + loopMs + ' ms');
});
