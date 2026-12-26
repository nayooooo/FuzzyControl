# FuzzyEngine — JS 推理引擎测试与验证

## 文件

| 文件 | 作用 |
| --- | --- |
| `../fuzzy-engine.js` | 纯 JS 推理引擎（UMD classic script：浏览器 `window.FuzzyEngine`；Node `module.exports`） |
| `fuzzy-engine.test.js` | Node 内置 `node:test` 测试（16 个 test，含 C 真值对照） |
| `validate-reference.js` | 独立验证脚本：打印 max/mean/RMSE/最差点，PASS 时退出码 0；`--json` 输出机器可读报告 |
| `reference-grid.csv` | 已有的 C 真值（101×101，4 位小数，未改动） |

## 运行

```powershell
# 从仓库根目录
node --test simulator/tests/fuzzy-engine.test.js
node simulator/tests/validate-reference.js
node simulator/tests/validate-reference.js --json

# 从 simulator/ 目录
node --test tests/fuzzy-engine.test.js

# 根目录直接 node --test 也会自动发现本测试文件
```

注意：Node 24 的 `node --test simulator/tests` 会把目录当模块加载而报 MODULE_NOT_FOUND；
请传测试文件路径，或在根目录使用无参数的 `node --test`。

## 验收数据（2026-12-26，Node v24.15.0）

| 指标 | 结果 |
| --- | --- |
| 参考点数 | 10201 |
| max abs error | **0.000049996948**（目标 < 0.005，要求 < 0.02） |
| mean abs error | **0.000025233906** |
| RMSE | 0.000028959628 |
| 最差点 | sludge=54, grease=33：C=23.5306，引擎=23.530550003，误差=0.000049997 |
| 4 位小数完全一致 | **10201 / 10201 (100%)** |
| evaluate vs evaluateFast | 逐位相同（centroid、area） |
| 耗时 | evaluateFast 全 10201 点约 27–44 ms；evaluateGrid(101) 约 22–33 ms |

max abs error 0.00005 正好等于 CSV 4 位小数的舍入误差：所有 10201 个点四舍五入到 4 位后与
参考值完全等价。原因是引擎复刻了 C 的 float32 逐步骤运算和 `for(float i=0; i<=60; i+=0.1f)`
的采样位置累加（601 点，最后一点为 59.999656677246094）。

## API 摘要

```js
const E = window.FuzzyEngine; // 或 require('./simulator/fuzzy-engine.js')

E.triangle(value, l, m, r[, k])        // float32 三角隶属度；非法 l/m/r 顺序返回 -1
E.evaluate(sludge, grease)             // 完整结果（见下）
E.evaluateFast(sludge, grease)         // -> { centroid:number, area:number }，无逐样本对象分配
E.evaluateSurface(sludgeValues, greaseValues)
                                       // -> { nSludge, nGrease, sludgeValues, greaseValues,
                                       //      centroids:Float64Array, areas:Float64Array }
                                       //    row-major: i*nGrease+j
E.evaluateGrid(n = 101)                // 0..100 等距 n 点；n=101 时索引即 i*101+j
E.INPUTS, E.OUTPUTS, E.RULES           // 模型常量（RULES 为 main.c 顺序）
E.SAMPLE_COUNT === 601, E.SAMPLE_STEP === 0.1
```

`evaluate` 返回：

```js
{
  sludge, grease,                       // 回显调用方传入的数值
  inputs: { sludge: {SD,MD,LD}, grease: {SG,MG,LG} },
  rules: [ { id:'SD-SG', sludge:'SD', grease:'SG', output:'VS', activation }, ...9 条 ],
  output: {
    samples: [ { x, mu }, ... 601 个 ], // x = 0, 0.1, ..., 60（规整 k/10）
    centroid,                           // 面积中心，0..60；Σmu=0 -> 0
    area                                // 601 点 Σmu（double，未乘步长；连续面积 = area*0.1）
  }
}
```

`evaluateFast` 只返回 `{ centroid, area }`，与 `evaluate().output` 的这两个字段逐位一致。
`evaluateSurface` 的 `centroids` / `areas` 是 `Float64Array`（row-major），适合 101×101 控制面。

## 注意事项

1. **samples[].x 与 centroid 的采样位置不同**：`samples[].x` 是展示用的规整 0,0.1,...,60；
   centroid/area 的 μ 序列用 C 的 float 累加位置 X 计算（最后一点 59.9996567）。
   用 samples 的 x 在 double 下重算质心与返回的 centroid 最大差约 **2.7e-4**（<0.001）；
   `area === samples.reduce((s, q) => s + q.mu, 0)` 是精确相等的。
2. **area 不是几何面积**：`area = Σμ`（未乘 0.1）；几何面积为 `area * 0.1`。
   UI 里显示的 Σμ 用它、Σv·μ 用 `centroid * area` 是正确的。
3. **sludge 方向并非全局单调**：grease 方向在 101×101 网格上全局非减；但 sludge 方向有真实回落
   （C 真值同样如此），例如 sludge 25→26、grease=71 时 33.8640 → 33.7304，下降 0.1336。
   做图表/文案时不要断言「污泥越多时间越长」；grease=0 时 sludge 方向单调。
4. **float32**：三角隶属度、激活、聚合、centroid 的 float32 累加全部用 `Math.fround` 复刻；
   输入在内部转为 float32（如 12.3 → 12.300000190734863），`evaluate` 的 sludge/grease 回显原值。
5. **越界/非法输入**：非有限数（NaN/Infinity/undefined 等）抛 `TypeError`；
   有限但超出三角支集 [-1,101] 的输入（如 -10、150）隶属度全 0 → centroid 0、area 0；
   -0.5 / 100.5 仍在 SD / LD 支集内，按 C 语义会得到非零隶属度（不是 0）。
6. `evaluate` 和 `evaluateFast` 都会返回新对象（evaluateFast 不共享可变结果）；内部 scratch 仅在同步
   调用期间复用，不泄露给调用方。
