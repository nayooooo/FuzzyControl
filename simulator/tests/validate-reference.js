#!/usr/bin/env node
'use strict';

/**
 * 独立验证脚本：把 FuzzyEngine.evaluateFast 与 simulator/tests/reference-grid.csv
 * （来自 C 库的真实输出，101×101=10201 点，4 位小数）逐点比对，打印验收报告。
 *
 * 用法：
 *   node simulator/tests/validate-reference.js
 *   node simulator/tests/validate-reference.js --json   # 机器可读
 *
 * 退出码：0 = PASS（max abs error < 0.005 且 evaluate/evaluateFast 无差异），1 = FAIL。
 */

const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');

const ENGINE_PATH = path.join(__dirname, '..', 'fuzzy-engine.js');
const GRID_PATH = path.join(__dirname, 'reference-grid.csv');
const FE = require(ENGINE_PATH);

function loadGrid() {
  const lines = fs.readFileSync(GRID_PATH, 'utf8').trim().split(/\r?\n/);
  if (lines.length !== 10201) {
    throw new Error('reference-grid.csv: expected 10201 rows, got ' + lines.length);
  }
  const rows = new Array(lines.length);
  for (let idx = 0; idx < lines.length; idx++) {
    const parts = lines[idx].split(',');
    if (parts.length !== 3) throw new Error('bad CSV row ' + (idx + 1));
    const sludge = Number(parts[0]);
    const grease = Number(parts[1]);
    const time = Number(parts[2]);
    if (!Number.isFinite(sludge) || !Number.isFinite(grease) || !Number.isFinite(time)) {
      throw new Error('non-finite CSV numeric at row ' + (idx + 1));
    }
    rows[idx] = { sludge, grease, time };
  }
  return rows;
}

function main() {
  const jsonOnly = process.argv.includes('--json');
  const rows = loadGrid();

  let maxAbs = 0;
  let sumAbs = 0;
  let sumSq = 0;
  let roundedMatches = 0;
  let worst = null;

  const t0 = performance.now();
  for (let idx = 0; idx < rows.length; idx++) {
    const row = rows[idx];
    const got = FE.evaluateFast(row.sludge, row.grease).centroid;
    const err = Math.abs(got - row.time);
    sumAbs += err;
    sumSq += err * err;
    if (err > maxAbs) {
      maxAbs = err;
      worst = { sludge: row.sludge, grease: row.grease, reference: row.time, engine: got, absError: err };
    }
    if (Math.round(got * 1e4) === Math.round(row.time * 1e4)) roundedMatches++;
  }
  const evaluateFastAllMs = performance.now() - t0;
  const meanAbs = sumAbs / rows.length;
  const rmse = Math.sqrt(sumSq / rows.length);

  // evaluate 与 evaluateFast 一致性 + samples 重算
  const checkPoints = [[0, 0], [0, 100], [100, 0], [100, 100], [50, 50], [25, 75],
                       [15, 59], [54, 33], [33, 67], [12.3, 45.6]];
  let mismatches = 0;
  let maxCentroidRecomputeDiff = 0;
  let maxAreaRecomputeDiff = 0;
  for (const [s, g] of checkPoints) {
    const full = FE.evaluate(s, g).output;
    const fast = FE.evaluateFast(s, g);
    if (fast.centroid !== full.centroid || fast.area !== full.area) mismatches++;
    let sumMu = 0;
    let sumXMu = 0;
    for (const sample of full.samples) {
      sumMu += sample.mu;
      sumXMu += sample.x * sample.mu;
    }
    maxAreaRecomputeDiff = Math.max(maxAreaRecomputeDiff, Math.abs(sumMu - full.area));
    if (sumMu > 0) {
      maxCentroidRecomputeDiff = Math.max(maxCentroidRecomputeDiff, Math.abs(sumXMu / sumMu - full.centroid));
    }
  }

  const t1 = performance.now();
  const grid = FE.evaluateGrid(101);
  const evaluateGridMs = performance.now() - t1;

  // evaluateGrid 与 CSV 的误差应和 evaluateFast 相同
  let gridMaxAbs = 0;
  for (let idx = 0; idx < rows.length; idx++) {
    gridMaxAbs = Math.max(gridMaxAbs, Math.abs(grid.centroids[idx] - rows[idx].time));
  }

  const pass = maxAbs < 0.005 && mismatches === 0 && gridMaxAbs < 0.005;

  const report = {
    grid: 'simulator/tests/reference-grid.csv',
    rows: rows.length,
    maxAbsError: maxAbs,
    meanAbsError: meanAbs,
    rmse: rmse,
    worstPoint: worst,
    roundedMatches: roundedMatches,
    roundedMatchRatio: roundedMatches / rows.length,
    evaluateVsEvaluateFast: { checked: checkPoints.length, mismatches: mismatches },
    maxCentroidRecomputeDiff: maxCentroidRecomputeDiff,
    maxAreaRecomputeDiff: maxAreaRecomputeDiff,
    evaluateGridMaxAbsError: gridMaxAbs,
    timingsMs: {
      evaluateFastAll: evaluateFastAllMs,
      evaluateGrid101: evaluateGridMs
    },
    thresholds: { requiredMaxAbs: 0.02, targetMaxAbs: 0.005, achievedMaxAbs: maxAbs },
    pass: pass
  };

  if (jsonOnly) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } else {
    const lines = [
      'FuzzyEngine vs C reference-grid.csv (101 x 101)',
      '================================================',
      'rows                    : ' + report.rows,
      'max absolute error      : ' + maxAbs.toFixed(9) + '   (target <0.005, spec <0.02)',
      'mean absolute error     : ' + meanAbs.toFixed(9),
      'RMSE                    : ' + rmse.toFixed(9),
      'worst point             : sludge=' + worst.sludge + ', grease=' + worst.grease +
        ' | C=' + worst.reference.toFixed(4) + ' | engine=' + worst.engine.toFixed(9) +
        ' | abs err=' + worst.absError.toFixed(9),
      '4-decimal exact matches : ' + roundedMatches + ' / ' + rows.length + ' (' +
        (100 * roundedMatches / rows.length).toFixed(2) + '%)',
      'evaluate vs evaluateFast: ' + mismatches + ' mismatches over ' + checkPoints.length + ' points',
      'samples recompute maxdiff: centroid=' + maxCentroidRecomputeDiff.toFixed(9) +
        ', area=' + maxAreaRecomputeDiff.toFixed(9),
      'evaluateGrid(101) maxerr: ' + gridMaxAbs.toFixed(9),
      'timings                 : evaluateFast all=' + evaluateFastAllMs.toFixed(1) + ' ms, evaluateGrid(101)=' +
        evaluateGridMs.toFixed(1) + ' ms',
      'RESULT                  : ' + (pass ? 'PASS' : 'FAIL')
    ];
    process.stdout.write(lines.join('\n') + '\n');
  }

  process.exitCode = pass ? 0 : 1;
}

try {
  main();
} catch (err) {
  console.error(err && err.stack ? err.stack : err);
  process.exitCode = 1;
}
