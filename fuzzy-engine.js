/*!
 * fuzzy-engine.js — FuzzyControl 洗衣机示例的纯 JS 推理引擎
 *
 * 与 C 库 test/fc_controller/fc_controller/main.c 的洗衣机示例逐位对齐：
 *   - 输入 sludge, grease ∈ [0, 100]
 *   - 三角隶属度严格按 src/core/fc_core.c 的 fc_core_Triangle 分支
 *   - 9 条规则按 main.c 的顺序：激活 = fminf(mu_sludge, mu_grease)
 *   - Mamdani 聚合：mu(v) = max over rules min(activation, mu_out(v))
 *   - 面积中心法：centroid = Σ v·mu(v) / Σ mu(v)，Σmu = 0 时为 0
 *
 * 重要：C 的 accurate_number / fuzzy_number 都是 float。本文件在热点路径上用
 * Math.fround 逐步模拟 float32 运算，并用 C 的 float 累加方式产生输出采样点：
 *     for (float i = 0; i <= 60; i += 0.1f) ...
 * 该循环共 601 次，但 float 累加使最后一点为 59.999656677246094 而非精确的 60。
 * 用这套采样位置求和，evaluateFast 与 reference-grid.csv 的 10201 个 C 真值
 * 四舍五入到 4 位小数后全部一致（最大绝对误差约 5e-5，即 CSV 舍入误差）。
 *
 * 为了 UI 绘图方便，evaluate(...).output.samples[].x 返回规整的 0, 0.1, ..., 60；
 * centroid 仍用上面的 C float 累加位置计算。用 samples 的 x 在 double 下重算质心
 * 与返回的 centroid 最大相差约 2.7e-4（小于 0.001），仅供展示无碍。
 * area 是 601 个采样点聚合隶属度的 double 求和（与 samples.reduce 一致，不乘步长）。
 *
 * UMD classic script（无 import/export，可直接 file:// 打开）：
 *   浏览器: window.FuzzyEngine
 *   Node:   const FuzzyEngine = require('./simulator/fuzzy-engine.js')
 *
 * 作者: engine (FuzzyControl simulator)
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  }
  if (typeof define === 'function' && define.amd) {
    define(function () { return api; });
  }
  if (typeof window !== 'undefined' && window) {
    window.FuzzyEngine = api;
  }
  if (root && typeof root === 'object') {
    root.FuzzyEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis
  : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  var fround = Math.fround;

  /* ------------------------------------------------------------------ *
   * 1. 模型常量（与 main.c 一一对应）
   * ------------------------------------------------------------------ */

  /** 输入模糊集：三角参数 [l, m, r], k = 1。 */
  var INPUTS = [
    {
      name: 'sludge',
      sets: [
        { name: 'SD', l: -1, m: 0, r: 50, k: 1 },
        { name: 'MD', l: 0, m: 50, r: 100, k: 1 },
        { name: 'LD', l: 50, m: 100, r: 101, k: 1 }
      ]
    },
    {
      name: 'grease',
      sets: [
        { name: 'SG', l: -1, m: 0, r: 50, k: 1 },
        { name: 'MG', l: 0, m: 50, r: 100, k: 1 },
        { name: 'LG', l: 50, m: 100, r: 101, k: 1 }
      ]
    }
  ];

  /** 输出 time：范围 [0, 60]，步长 0.1；5 个三角模糊集。 */
  var OUTPUTS = [
    {
      name: 'time',
      min: 0,
      max: 60,
      step: 0.1,
      sets: [
        { name: 'VS', l: -1, m: 0, r: 10, k: 1 },
        { name: 'S', l: 0, m: 10, r: 25, k: 1 },
        { name: 'M', l: 10, m: 25, r: 40, k: 1 },
        { name: 'L', l: 25, m: 40, r: 60, k: 1 },
        { name: 'VL', l: 40, m: 60, r: 61, k: 1 }
      ]
    }
  ];

  /** 9 条规则，严格按 main.c 的添加顺序。 */
  var RULES = [
    { id: 'SD-SG', sludge: 'SD', grease: 'SG', output: 'VS', text: 'IF sludge-SD AND grease-SG THEN time-VS' },
    { id: 'SD-MG', sludge: 'SD', grease: 'MG', output: 'M', text: 'IF sludge-SD AND grease-MG THEN time-M' },
    { id: 'SD-LG', sludge: 'SD', grease: 'LG', output: 'L', text: 'IF sludge-SD AND grease-LG THEN time-L' },
    { id: 'MD-SG', sludge: 'MD', grease: 'SG', output: 'S', text: 'IF sludge-MD AND grease-SG THEN time-S' },
    { id: 'MD-MG', sludge: 'MD', grease: 'MG', output: 'M', text: 'IF sludge-MD AND grease-MG THEN time-M' },
    { id: 'MD-LG', sludge: 'MD', grease: 'LG', output: 'L', text: 'IF sludge-MD AND grease-LG THEN time-L' },
    { id: 'LD-SG', sludge: 'LD', grease: 'SG', output: 'M', text: 'IF sludge-LD AND grease-SG THEN time-M' },
    { id: 'LD-MG', sludge: 'LD', grease: 'MG', output: 'L', text: 'IF sludge-LD AND grease-MG THEN time-L' },
    { id: 'LD-LG', sludge: 'LD', grease: 'LG', output: 'VL', text: 'IF sludge-LD AND grease-LG THEN time-VL' }
  ];

  /** 输出采样点数：0, 0.1, ..., 60 共 601 个。 */
  var SAMPLE_COUNT = 601;
  var SAMPLE_STEP = 0.1;

  /* ------------------------------------------------------------------ *
   * 2. float32 三角隶属度（fc_core_Triangle 的逐分支复刻）
   * ------------------------------------------------------------------ */

  /**
   * 与 C 的 fc_core_Triangle(value, l, m, r, k) 相同的 float32 语义。
   * 参数须已为 float32 可表示值；无效的 l/m/r 顺序返回 -1（FUZZY_DATA_ILLEGAL_VALUE）。
   *
   * C 原分支：
   *   if (value < m)  { if (value <= l) return 0; return k * ((value - l) / (m - l)); }
   *   else if (value > m) { if (value >= r) return 0; return k * ((r - value) / (r - m)); }
   *   else return k;
   */
  function triangleF(value, l, m, r, k) {
    if (l > m || l > r) return -1;
    if (m > r) return -1;
    if (value < m) {
      if (value <= l) return 0;
      return fround(k * fround(fround(value - l) / fround(m - l)));
    }
    if (value > m) {
      if (value >= r) return 0;
      return fround(k * fround(fround(r - value) / fround(r - m)));
    }
    return k;
  }

  /**
   * 公开的三角隶属度函数（float32 精度，与 fc_core_Triangle 一致）。
   * @param {number} value 输入值
   * @param {number} l 左零点
   * @param {number} m 峰值点（value === m 时返回 k）
   * @param {number} r 右零点
   * @param {number} [k=1] 放大系数
   * @returns {number} 隶属度，或 -1（l/m/r 顺序非法，与 C 的 FUZZY_DATA_ILLEGAL_VALUE 一致）
   */
  function triangle(value, l, m, r, k) {
    if (k === undefined) k = 1;
    return triangleF(fround(value), fround(l), fround(m), fround(r), fround(k));
  }

  /* ------------------------------------------------------------------ *
   * 3. 预计算：C 的 float 累加采样位置 X、5 个输出集的隶属度表
   * ------------------------------------------------------------------ */

  // C: for (accurate_number i = min; i <= max; i += step)，min=0, max=60, step=0.1f
  // 601 次：X[0] = 0, X[1] = fround(0.1f), ..., X[600] = 59.999656677246094
  var X = new Float64Array(SAMPLE_COUNT);
  (function initX() {
    var x = 0;
    var step = fround(0.1);
    for (var i = 0; i < SAMPLE_COUNT; i++) {
      X[i] = x;
      x = fround(x + step);
    }
  })();

  // samples[].x 用的规整位置（仅用于展示；centroid 用上面的 X）
  var CLEAN_X = new Float64Array(SAMPLE_COUNT);
  for (var ci = 0; ci < SAMPLE_COUNT; ci++) CLEAN_X[ci] = Math.round(ci) / 10;

  // OUT_MU[j][k] = mu_out_j(X[k])，顺序同 OUTPUTS[0].sets: VS, S, M, L, VL
  var OUT_MU = OUTPUTS[0].sets.map(function (set) {
    var arr = new Float64Array(SAMPLE_COUNT);
    var l = fround(set.l), m = fround(set.m), r = fround(set.r), k = fround(set.k);
    for (var i = 0; i < SAMPLE_COUNT; i++) arr[i] = triangleF(X[i], l, m, r, k);
    return arr;
  });
  var MU_VS = OUT_MU[0], MU_S = OUT_MU[1], MU_M = OUT_MU[2], MU_L = OUT_MU[3], MU_VL = OUT_MU[4];

  /* ------------------------------------------------------------------ *
   * 4. 输入校验 / 激活度
   * ------------------------------------------------------------------ */

  function normalizeInput(value, name) {
    var n = typeof value === 'number' ? value : Number(value);
    if (!isFinite(n)) {
      throw new TypeError('FuzzyEngine: ' + name + ' must be a finite number');
    }
    return fround(n);
  }

  /**
   * 计算 9 条规则的激活度（写入 out[0..8]，顺序同 RULES）。
   * 激活 = min(mu_sludge, mu_grease)，与 C 的 __FC_CORE_OPERA_INT (fminf) 一致。
   */
  function fillActivations(s, g, out) {
    var sSD = triangleF(s, -1, 0, 50, 1);
    var sMD = triangleF(s, 0, 50, 100, 1);
    var sLD = triangleF(s, 50, 100, 101, 1);
    var gSG = triangleF(g, -1, 0, 50, 1);
    var gMG = triangleF(g, 0, 50, 100, 1);
    var gLG = triangleF(g, 50, 100, 101, 1);

    out[0] = Math.min(sSD, gSG); // SD + SG -> VS
    out[1] = Math.min(sSD, gMG); // SD + MG -> M
    out[2] = Math.min(sSD, gLG); // SD + LG -> L
    out[3] = Math.min(sMD, gSG); // MD + SG -> S
    out[4] = Math.min(sMD, gMG); // MD + MG -> M
    out[5] = Math.min(sMD, gLG); // MD + LG -> L
    out[6] = Math.min(sLD, gSG); // LD + SG -> M
    out[7] = Math.min(sLD, gMG); // LD + MG -> L
    out[8] = Math.min(sLD, gLG); // LD + LG -> VL
  }

  // 9 条规则 -> 5 个输出集的最大激活度。
  // max over rules min(act_r, mu_out(v)) === max over sets min(max_act_set, mu_out(v))
  // （取 max 只选值、不引入舍入，float32 下该恒等式精确成立）。
  function levelsFromActivations(acts, out) {
    out[0] = acts[0];                               // VS
    out[1] = acts[3];                               // S
    out[2] = Math.max(acts[1], acts[4], acts[6]);   // M
    out[3] = Math.max(acts[2], acts[5], acts[7]);   // L
    out[4] = acts[8];                               // VL
    return out;
  }

  /* ------------------------------------------------------------------ *
   * 5. 解模糊（面心法）——与 C 的 __fc_output_unfuzzy_area_center_method 一致
   * ------------------------------------------------------------------ */

  // 复用的小缓冲区：evaluateFast 热路径不产生逐样本对象。
  var SCRATCH_ACTS = new Float64Array(9);
  var SCRATCH_LEVELS = new Float64Array(5);
  var SUM_RESULT = { centroid: 0, area: 0 };

  /**
   * @param {Float64Array} levels [VS, S, M, L, VL] 五个输出集的最大激活度
   * @returns {{centroid:number, area:number}} 内部复用对象（调用方须立刻复制字段）
   */
  function defuzzify(levels) {
    var lVS = levels[0], lS = levels[1], lM = levels[2], lL = levels[3], lVL = levels[4];
    var num = 0, den = 0; // C: fuzzy_number xint_val = 0, int_val = 0;（float32 累加）
    var area = 0;         // 展示用：double 累加的 Σmu（与 samples.reduce 一致）
    for (var k = 0; k < SAMPLE_COUNT; k++) {
      // C: ms = max over rules of min(act, fs->ms(value)); 这里按 5 个输出集压缩后等价
      var mu = 0, t;
      t = MU_VS[k] < lVS ? MU_VS[k] : lVS; if (t > mu) mu = t;
      t = MU_S[k] < lS ? MU_S[k] : lS; if (t > mu) mu = t;
      t = MU_M[k] < lM ? MU_M[k] : lM; if (t > mu) mu = t;
      t = MU_L[k] < lL ? MU_L[k] : lL; if (t > mu) mu = t;
      t = MU_VL[k] < lVL ? MU_VL[k] : lVL; if (t > mu) mu = t;

      // C 在 float 中累加：int_val += ms; xint_val += i * ms;
      // ms === 0 的项不改变 ±0 以外的结果（i >= 0），跳过等价。
      if (mu !== 0) {
        den = fround(den + mu);
        num = fround(num + fround(X[k] * mu));
        area += mu;
      }
    }
    SUM_RESULT.centroid = den !== 0 ? fround(num / den) : 0;
    SUM_RESULT.area = area;
    return SUM_RESULT;
  }

  /* ------------------------------------------------------------------ *
   * 6. 公开 API
   * ------------------------------------------------------------------ */

  /**
   * 完整推理（供 UI 展示隶属度、规则激活、输出曲线）。
   *
   * @param {number} sludge 污泥，[0, 100]
   * @param {number} grease 油脂，[0, 100]
   * @returns {{
   *   sludge:number, grease:number,
   *   inputs:{sludge:{SD:number,MD:number,LD:number}, grease:{SG:number,MG:number,LG:number}},
   *   rules:Array<{id:string, sludge:string, grease:string, output:string, activation:number}>,
   *   output:{samples:Array<{x:number, mu:number}>, centroid:number, area:number}
   * }}
   *   area = 601 个采样点的 Σmu（double 累加，与 samples.reduce 一致，不乘步长）。
   *   centroid 的分子/分母在 float32 中累加（C 的 xint_val / int_val），因此
   *   centroid 与用 samples 的 x 在 double 下重算的值最大差约 2.7e-4。
   *   samples[].x 为规整的 0,0.1,...,60；centroid 用 C 的 float 累加位置 X。
   */
  function evaluate(sludge, grease) {
    var sludgeIn = typeof sludge === 'number' ? sludge : Number(sludge);
    var greaseIn = typeof grease === 'number' ? grease : Number(grease);
    var s = normalizeInput(sludgeIn, 'sludge');   // float32，与 C 的 decimal_number 一致
    var g = normalizeInput(greaseIn, 'grease');

    var acts = new Float64Array(9);
    fillActivations(s, g, acts);
    var levels = levelsFromActivations(acts, new Float64Array(5));

    // 用与 evaluateFast 完全相同的 defuzzify 得到 centroid / area（保证逐位一致）
    var r = defuzzify(levels);
    var centroid = r.centroid;
    var area = r.area;

    // samples（mu 用压缩后的 5 个 level 聚合；x 用规整位置）
    var samples = new Array(SAMPLE_COUNT);
    var lVS = levels[0], lS = levels[1], lM = levels[2], lL = levels[3], lVL = levels[4];
    for (var k = 0; k < SAMPLE_COUNT; k++) {
      var mu = 0, t;
      t = MU_VS[k] < lVS ? MU_VS[k] : lVS; if (t > mu) mu = t;
      t = MU_S[k] < lS ? MU_S[k] : lS; if (t > mu) mu = t;
      t = MU_M[k] < lM ? MU_M[k] : lM; if (t > mu) mu = t;
      t = MU_L[k] < lL ? MU_L[k] : lL; if (t > mu) mu = t;
      t = MU_VL[k] < lVL ? MU_VL[k] : lVL; if (t > mu) mu = t;
      samples[k] = { x: CLEAN_X[k], mu: mu };
    }

    var rules = new Array(9);
    for (var i = 0; i < 9; i++) {
      rules[i] = {
        id: RULES[i].id,
        sludge: RULES[i].sludge,
        grease: RULES[i].grease,
        output: RULES[i].output,
        activation: acts[i]
      };
    }

    return {
      sludge: sludgeIn,   // 回显调用方传入的数值（内部计算用 float32 的 s/g）
      grease: greaseIn,
      inputs: {
        sludge: { SD: triangleF(s, -1, 0, 50, 1), MD: triangleF(s, 0, 50, 100, 1), LD: triangleF(s, 50, 100, 101, 1) },
        grease: { SG: triangleF(g, -1, 0, 50, 1), MG: triangleF(g, 0, 50, 100, 1), LG: triangleF(g, 50, 100, 101, 1) }
      },
      rules: rules,
      output: {
        samples: samples,
        centroid: centroid,
        area: area
      }
    };
  }

  /**
   * 快速推理：只返回 { centroid, area }，不分配 samples/rules 对象。
   * 适合在页面里循环计算 101×101 控制面（预计算 601×5 输出隶属度表 + 5 级压缩激活）。
   * 与 evaluate(...).output 的 centroid / area 逐位相同。
   *
   * @param {number} sludge
   * @param {number} grease
   * @returns {{centroid:number, area:number}}
   */
  function evaluateFast(sludge, grease) {
    var s = normalizeInput(sludge, 'sludge');
    var g = normalizeInput(grease, 'grease');
    fillActivations(s, g, SCRATCH_ACTS);
    levelsFromActivations(SCRATCH_ACTS, SCRATCH_LEVELS);
    var r = defuzzify(SCRATCH_LEVELS);
    return { centroid: r.centroid, area: r.area };
  }

  /**
   * 批量计算控制面：对 sludgeValues × greaseValues 的每个组合调用 evaluateFast。
   * 返回的 centroids / areas 是 row-major Float64Array：索引 i * nGrease + j，
   * 对应 sludgeValues[i]、greaseValues[j]（即与外层污泥、内层油脂的顺序一致）。
   *
   * @param {ArrayLike<number>} sludgeValues
   * @param {ArrayLike<number>} greaseValues
   * @returns {{nSludge:number, nGrease:number, sludgeValues:Float64Array, greaseValues:Float64Array,
   *            centroids:Float64Array, areas:Float64Array}}
   */
  function evaluateSurface(sludgeValues, greaseValues) {
    if (sludgeValues == null || greaseValues == null) {
      throw new TypeError('FuzzyEngine.evaluateSurface(sludgeValues, greaseValues): both arrays are required');
    }
    var ns = sludgeValues.length;
    var ng = greaseValues.length;
    if (typeof ns !== 'number' || typeof ng !== 'number') {
      throw new TypeError('FuzzyEngine.evaluateSurface: arguments must be array-like');
    }
    var sv = new Float64Array(ns);
    var gv = new Float64Array(ng);
    var i, j;
    for (i = 0; i < ns; i++) sv[i] = normalizeInput(sludgeValues[i], 'sludgeValues[' + i + ']');
    for (j = 0; j < ng; j++) gv[j] = normalizeInput(greaseValues[j], 'greaseValues[' + j + ']');

    var centroids = new Float64Array(ns * ng);
    var areas = new Float64Array(ns * ng);
    for (i = 0; i < ns; i++) {
      for (j = 0; j < ng; j++) {
        fillActivations(sv[i], gv[j], SCRATCH_ACTS);
        levelsFromActivations(SCRATCH_ACTS, SCRATCH_LEVELS);
        var r = defuzzify(SCRATCH_LEVELS);
        centroids[i * ng + j] = r.centroid;
        areas[i * ng + j] = r.area;
      }
    }
    return {
      nSludge: ns,
      nGrease: ng,
      sludgeValues: sv,
      greaseValues: gv,
      centroids: centroids,
      areas: areas
    };
  }

  /**
   * 便捷函数：在 0..100 上取 n 个等距点（默认 n=101，即整数 0..100），
   * 返回 evaluateSurface 的结果；额外便于直接检查控制面。
   */
  function evaluateGrid(n) {
    if (n === undefined) n = 101;
    if (!(typeof n === 'number' && n >= 2 && Math.floor(n) === n)) {
      throw new RangeError('FuzzyEngine.evaluateGrid(n): n must be an integer >= 2');
    }
    var xs = new Array(n);
    for (var i = 0; i < n; i++) xs[i] = i === n - 1 ? 100 : (i * 100) / (n - 1);
    return evaluateSurface(xs, xs);
  }

  return {
    triangle: triangle,
    INPUTS: INPUTS,
    OUTPUTS: OUTPUTS,
    RULES: RULES,
    evaluate: evaluate,
    evaluateFast: evaluateFast,
    evaluateSurface: evaluateSurface,
    evaluateGrid: evaluateGrid,
    SAMPLE_COUNT: SAMPLE_COUNT,
    SAMPLE_STEP: SAMPLE_STEP
  };
});
