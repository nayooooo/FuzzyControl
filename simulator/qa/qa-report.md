# FuzzyWash 网页版模拟器 · 独立 QA 报告

**结论：无 blocker / high。** 核心功能、数值一致性、状态机、键盘操作、URL 参数、reduced-motion 全部通过（297/297 自动断言）；lead 的 a11y 小修已复验通过。当前剩余 **1 medium + 4 low + 3 polish**，都集中在边缘场景和可访问性打磨，不影响主流程。

> **12:40 follow-up Addendum（文末）**：M-1、L-1、L-2（chips/speed）、L-4、P-1、P-2、P-3 已修复并复验通过；仍开放 L-3（小字号）与新增 N-1（footer 链接 19px 触摸目标）。`1 哈希与 `4 为 first-round 记录；follow-up 版本/回归见文末。


- QA 时段：2026-12-26 12:23–12:37（Asia/Shanghai）
- 范围：`simulator/index.html`、`styles.css`、`app.js`、`fuzzy-engine.js`、`washer-art.js/.css`、`assets/**`、`README.md`
- 方式：只读源码；报告、脚本、截图全部写入 `simulator/qa/`。独立 Edge 159 headless（`--remote-debugging-port=9224` + 全新 `user-data-dir`，未触碰 lead 的 9223）用自写 CDP harness 驱动；Node v24.15.0。
- 复现脚本：`simulator/qa/independent/*.mjs`；原始结果 `simulator/qa/qa-*-results.json`；逐项日志 `simulator/qa/independent/*.log`。

## 1. 被测版本（SHA-256 / mtime）

| 文件 | 大小 | 最后写入 | SHA-256 |
|---|---:|---|---|
| index.html | 21163 | 12:32:30 | `e63498955cf59f35579871fa41fd01a11ccf7d19b26cf121e4b20ee5f8d41c44` |
| app.js | 37259 | 12:32:23 | `e464888510250fbb3743d8cd7b5f9551d1dc0fc82c8ddf367c3900edd6987e82` |
| styles.css | 35422 | 12:32:30 | `c8b77ef2828fc0435655f88a594578be17e32d27b8a8421cb972601703fd1b8d` |
| fuzzy-engine.js | 17829 | 12:14:19 | `40d5bfb916f6132c2cfae304e4d8559aad5fb6f2d324fe5576e37d3cd03204fe` |
| washer-art.js | 33393 | 12:21:35 | `daf2fb66450724f0233154383c709d39eeb74a89bda1906b10c523880effafd1` |
| washer-art.css | 9067 | 12:21:34 | `fcdd9df75ec0ab641bba55f12c4ee7884d55feb78c82972ff3ff94042b96a74b` |
| README.md | 4595 | 12:17:59 | `779cf240603cff7c855abad0ac83c2d0ec6cdc6ea9d8b9f39628e4d98e7f0513` |

**变更与复验说明**

- QA 开始（12:23）时的版本与上表不同；12:32:23–30 lead 落了 a11y 修复（`app.js` / `index.html` / `styles.css` 变化）。**12:33 起全部套件已在新版上重跑**，12:36:15 最后一次 a11y 复核时三文件哈希与上表一致。
- `washer-art.js`（mtime 12:21:35）与 `washer-art.css`（12:21:34）在 12:23–12:36 的 QA 全程未变（哈希一致）——即「art 最后小修」没有在 QA 窗口内再次落盘。**若之后 art 还有改动，请对动画舞台再做一次快速 smoke**（本报告的动画类名/进度环结论基于上述哈希）。
- 未测试：`art-preview.html`（独立预览页，不属模拟器用户路径）、`tests` 的 UI（Node 单测另行执行）。

## 2. 自动化结果总览

| 套件 | 断言 | 结果 | 覆盖 |
|---|---:|---|---|
| `qa-functional-core.mjs` | 127 | 127/127 | 初始态、5+ 个数值点、滑杆键盘/鼠标、快捷 chip、自动演示 |
| `qa-functional-wash.mjs` | 55 | 55/55 | 开始洗涤→进行中→完成→再洗一缸、速度切换、重置、彩纸 |
| `qa-surface.mjs` | 21 | 21/21 | 控制面 hover/点击/拖动/边缘、热力图数值 |
| `qa-responsive.mjs` | 20 | 20/20 | 1440 / 1024 / 768 / 390：溢出、截断、重叠、图片、tooltip 边缘 |
| `qa-url-reduced.mjs` | 20 | 20/20 | URL 参数（run/auto/at/speed/越界）、prefers-reduced-motion |
| `qa-tooltip-mobile.mjs` | 4 | 4/4 | 390 宽下的 tooltip 裁切 / 视口变化测量 |
| `qa-a11y.mjs` | 26 | 26/26 | 结构、ARIA、AX 树、Tab 顺序、焦点可见、skip link、details |
| `qa-copy.mjs` | 12 | 12/12 | 文案真实性、规则表对照、数字/单位、README 措辞 |
| `qa-network-console.mjs` | 12 | 12/12 | 资源 200、零网络失败、零 console、aria-pressed 同步 |
| **合计** | **297** | **297/297** | |

补充证据：

- `node --test simulator/tests/fuzzy-engine.test.js` → **16/16 pass**。
- `node simulator/tests/validate-reference.js` → **10201/10201 个 C 真值在 4 位小数下完全一致**；max abs error 0.000049997、mean 0.000025234、RMSE 0.000028960；worst point (54,33) C=23.5306 / engine=23.530550。
- 全部套件运行期间：console errors/warnings **0**、未捕获异常 **0**、`Log.entryAdded` **0**、`Network.loadingFailed` **0**。

## 3. 已修复并复验（12:32 落盘；清理报告时可移除本节）

| 编号 | 原发现 | 复验结果（12:33–12:36） |
|---|---|---|
| **F-1（原 low）** | 规则矩阵 `role=table` 直接子级是 columnheader/rowheader/cell，没有 `role=row` | **已修复，通过。** 现为 4 个 `.rm-row[role=row]`（1 表头 + 3 数据行）；4 columnheader（左上角带 `aria-label`）、3 rowheader、9 个 `role=cell`，带 `aria-rowindex=2..4` / `aria-colindex=2..4`；`aria-rowcount=4`、`aria-colcount=4`。AX 树中 `table` 的 child 为 4×`row` → headers/cells。修复后网格仍是 4 列对齐（见 `qa-rule-matrix-1440.png` / `qa-rule-matrix-390.png`）。 |
| **F-2（原 low）** | 预设 chip / 速度按钮的选中态只在 `is-active` / `is-on` class，AX 树无 pressed/selected | **已修复，通过。** 初始 HTML 的 `aria-pressed` + JS 同步均生效。已验：初始 1×=true；点 72/92 chip → 仅该 chip true；改滑杆 → 4 个 chip 全 false；点 4× → 仅 4× true；`?speed=2&sludge=45&grease=40` → 2× 与「日常换洗」true。CDP Accessibility 树里 `pressed` 值与 DOM 一致（true/false）。 |
| **F-3（原 a11y FAIL）** | 「按钮可访问名」断言失败 | **误报，非产品问题。** 我的断言写了 `dom.buttons.length >= 15`，实际页面只有 10 个 `<button>`（3 速度 + 重置 + 开始 + 4 场景 + 演示）；10/10 的 AX 可访问名非空。改阈值后复跑通过。 |

## 4. 未解决发现（按严重度）

> 状态（12:40 follow-up 后）：M-1、L-1、L-2（chips/speed）、L-4、P-1、P-2、P-3 已修复并复验通过，见文末 Addendum；L-3 仍开放。以下为 first-round 原始记录。


### M-1（medium）控制面 hover 提示在绘图区边缘被裁；390 宽右缘 hover 会把布局视口撑到 450

- **复现 A（1024×768）**：打开 `index.html` → 滚到「03 / 控制面」→ 鼠标移到热力图**最右缘**（grease=100、sludge=50）。`#surfaceTip` 的 rect 为 left=837.32 / right=1036.68，视口宽 1024 → **右边溢出 12.7px 被裁**，读到的文字在「41.7 m…」处断掉（截图 `qa-tooltip-right-edge-1024.png`）。
- **复现 B（768×1024）**：同样操作 → right=780.68 vs 768 → **裁 12.7px**（截图 `qa-tooltip-right-edge-768.png`）。
- **复现 C（390×844，CDP mobile 模拟）**：左缘 hover → tip left=-21.23 → **左裁 21.2px**（`qa-mobile-390-tooltip-left.png`）。右缘 hover → tip right=449.68；**同时 innerWidth 390→450、documentElement.scrollWidth / body.scrollWidth 390→450（clientWidth 仍 390），整页横向变成 450 宽，右侧 60px 内容被裁**（`qa-mobile-390-tooltip-right.png`）；指针离开后恢复 390（`qa-mobile-390-after-tooltip.png`）。
- **通过对照**：1440 宽下四条边均不裁切；1024/768 的 left/top/bottom 也不裁；hover 文字与坐标一致。
- **原因**：`.surface-tip` 用 `left: pointerX` + `transform: translate(-50%, calc(-100% - 12px))`，没有水平 clamp（`styles.css:913–928`；`app.js:616–624`）。
- **证据**：`qa-responsive-results.json` → `viewports[].tooltipEdges`；`qa-tooltip-mobile-results.json` → `measurements`；上面列出的截图。
- **建议**：显示/更新文字后读 `tip.offsetWidth`，把 left 夹在 `[2, wrapWidth - tipWidth - 2]`（或按左右缘翻转对齐），transform 只保留 Y 方向；对 390/768/1024 的四个边缘回归。
- **影响**：仅限 tooltip 的读值；滑杆、chip、点击/拖动取点均不受影响。**未确认**：真实手机浏览器（iOS Safari / Android Chrome）是否也发生同样的视口扩张（本轮为 CDP mobile emulation）；桌面 1024/768 的裁切是实测。

### L-1（low）≤1120 宽时「左右」方位文案与实际堆叠布局不符

- **复现**：390×844 打开页面 → 读「调好右边两个旋钮，再点『开始洗涤』。」；「左边是 3×3 的规则激活矩阵……右边把激活的规则合成一条曲线……」。
- **实际**：≤1120px 时 `.bench` 与 `.reason-grid` 均为单列。390 实测：stageTop 1057 → controlTop 1772（滑杆在下方）；ruleTop 2720 → defuzzTop 3174（曲线在下方）。1024/768 同样单列。文案仍说「右边」「左边」。
- **证据**：`qa-copy-results.json` → `observations[directional-copy-wrong-on-narrow]`；`qa-mobile-390-full.png` / `qa-1024-full.png` / `qa-768-full.png`。
- **建议**：改成无方向措辞（「把这两个旋钮…」「规则矩阵下面…」），或按断点切换两套文案。

### L-2（low）触摸目标偏小

- 390 / 1024 / 1440 相同：动画速度按钮 **35×21 / 36×21**（高度 21px，低于 WCAG 2.5.8 Target Size Minimum 的 24×24）；5 个预设 chip 高 **29px**；页脚两个 about 链接命中高 16–23px（行内链接可算例外）。
- **证据**：`qa-responsive-results.json` → `scan.tinyTargets`（10 项）；三条测量在三个桌面/手机宽度一致。
- **建议**：速度按钮加高到 ≥24（最好 44）；chip 提到 36–44 高，或给足 padding 扩大命中区；这一项不影响操作，但手机上容易误触。

### L-3（low）小字号偏多（9.5px 及以下）

- 四个宽度下都测得 **49 个文本叶节点 font-size < 10px**：membership 数值 9.5px、滑杆 0/50/100 刻度 9.5px、insight 计数/百分比 9.5px、`sub` 7.2px（装饰）、规则 mini legend 10px 等；在 390 手机上不放大。
- 其中 membership 数值、规则激活百分比是理解模型的关键数字；次要数据 9.5px 在手机上偏吃力。
- **证据**：`qa-responsive-results.json` → `scan.smallText`（前 15 条）与 `smallTextCount=49`。
- **建议**：把 `mem-val` / `rc-act` / `i-pct` 这类数据字号提到 11–12px；装饰性下标可不管。

### L-4（low）≤760 主导航被完全隐藏，且没有替代入口

- `.main-nav { display: none }`；390 实测 `nav=no`、4 个锚点（模拟器 / 推理过程 / 控制面 / 原理）在手机完全不可达，而整页高 6551px，只能长滚动。
- **证据**：`qa-responsive-results.json` → 390 的 `scan.navDisplay`；`qa-layout-notes.json` → `m390.nav='none'`。
- **建议**：加一个可横向滚动的简化锚点条或折叠菜单；至少保留「跳到推理过程 / 控制面」的入口。

### P-1（polish）1024 / 768 的 theory 三卡变成 2 列，第 3 张孤悬左侧

- 1024：三张卡 x=28 / 516 / 28（w=466）；768：x=28 / 388 / 28（w=338）。第三行左对齐，右边留空；不破版但略失衡。
- **证据**：`qa-layout-notes.json` → `m1024.theory` / `m768.theory`；`qa-1024-full.png` / `qa-768-full.png`。
- **建议**：1024–1120 用 3 列（或第 3 张跨 2 列）；761–1120 直接 1 列。

### P-2（polish）1440 两列等高时，右侧控制卡的 insight 与 CTA 之间约 209px 空档

- 1440 实测：`#insight` bottom=1343 → `.cta-row` top=1552 → **209px 空白**；两卡同高 898px、底边对齐正常。桌面全页图中可见这一段空白偏大。
- **证据**：`qa-layout-notes.json` → `m1440`；`qa-desktop-1440-full.png`。
- **建议**：让 insight/CTA 之间按比例分配，或允许右卡不等高（`align-items:start`），也可插入一条提示填充。

### P-3（polish）README 把自动演示说成「在 4 个场景间往返」，实际是单向循环

- 实测 autoSeq（ms）：12/8 (651) → 45/40 (2945) → 72/92 (5139) → 96/58 (7376) → 12/8 (9658)；没有逆向回放。
- **证据**：`qa-functional-core-results.json` → `autoSeq`；`qa-copy-results.json` → `observations[readme-auto-wording]`。
- **建议**：README 改为「在 4 个场景间循环」。页面本身没有「往返」字样。

## 5. 通过项（证据摘要）

### 5.1 初始态与数值一致性

- 初始：sludge=50 / grease=50、speed=1、idle、progress=0；`verdictTime` / `flowResult` / `ctaTime` / `defuzzValue` 均为 **25.0**；污泥 SD/MD/LD = 0/1/0，油脂 SG/MG/LG = 0/1/0；规则矩阵仅 MD-MG=100%，「1 / 9 条激活」；`Σμ 150.0 · Σv·μ 3750`；surface min/max 3.3 / 53.4；surfaceHint 显示 10,201 次推理（实测 JS 27–37 ms）；art 为 `wa-root is-idle`、LED 25.0、`--progress 0`。
- 8 个点的页面显示 vs engine vs C 参考（`reference-grid.csv`）：

| 输入 sludge/grease | verdictTime | engine centroid | C 网格（4 位） | Σμ 显示 | Σv·μ 显示 | 激活规则 |
|---|---:|---:|---:|---:|---:|---:|
| 50/50 | 25.0 | 25.000013 | 25.0000 | 150.0 | 3750 | 1 |
| 72/92 | 40.5 | 40.489563 | 40.4896 | 184.7 | 7478 | 4 |
| 0/0 | 3.3 | 3.300001 | 3.3000 | 50.5 | 167 | 1 |
| 100/100 | 53.4 | 53.366425 | 53.3664 | 100.5 | 5363 | 1 |
| 25/71 | 33.9 | 33.864014 | 33.8640 | 192.1 | 6505 | 4 |
| 12/8 | 13.9 | 13.852768 | 13.8528 | 106.1 | 1469 | 4 |
| 45/40 | 22.5 | 22.542009 | 22.5420 | 165.5 | 3732 | 4 |
| 96/58 | 40.4 | 40.419880 | 40.4199 | 185.2 | 7484 | 4 |

- 8 点最大 |centroid − C 真值| = **0.0000370**（72/92）< 5e-5；`verdictTime` 全部等于 `fmt1(engine)`，`state.result.centroid` 与 engine 逐位相等；`verdictTime`、`state.result.centroid` 与 engine 三处同值。
- 每个点：Σμ 显示 = `engine.output.area.toFixed(1)`；Σv·μ 显示 = `(centroid·area).toFixed(0)`；用显示的两数相除与 centroid 相差 ≤0.02（显示取整导致）。注：页面用 `centroid×area` 反推 Σv·μ，与 `samples.reduce(x·mu)` 的「真值」最大差约 0.026（100/100：5363.2235 vs 5363.2491），属于 float32 累加/取整噪声，不构成不一致；逐点显示的数字均正确。
- 每点 9 格：百分比 = `Math.round(min(μ污泥, μ油脂)×100)`，bar 宽度、`aria-label` 的「激活 x.xx」、`data-active` 阈值、输出集字母全部与 engine 一致；3+3 个隶属度数值与条宽完全一致；`insightCount` 与激活数一致。
- 控制面：180 个抽样点 `evaluateSurface` 与 `evaluateFast` 逐位相等；全图 min=3.3000007@(0,0)、max=53.3664246@(100,100)，与显示 3.3 / 53.4 一致。

### 5.2 交互与状态机

- **滑杆键盘**：焦点在 `#sludgeRange` 后 ArrowRight 50→51、ArrowLeft 51→50、End→100（verdict 41.7）、Home→0（50 grease 时 25.0）；grease End 0/100→41.7、Home→0/0→3.3；所有显示（verdict / flow / cta / defuzz）同步。鼠标点 grease 轨道 72% → 73，chrome 默认步进正确；改滑杆会清空当前 chip。
- **快捷 chip**：4 个（12/8→13.9、45/40→22.5、72/92→40.5、96/58→40.4）点击后 state、滑杆、输出、active 样式都正确；键盘焦点 + Enter 点「日常换洗」生效。
- **自动演示**：点击后 `aria-pressed=true` / 文案变「■ 停止演示」；序列 12/8 → 45/40 → 72/92 → 96/58 → 12/8，两轮循环；中间过渡态数值与 engine 一致；再点停 → 文案/aria 复原、数值冻结 600ms；演示中点「开始洗涤」会先停演示再开洗。
- **洗涤生命周期（50/50、1×）**：点开始 → running、状态「洗涤中」、开始按钮 disabled +「洗涤中…」、重置变「停止」、2 个滑杆与 5 个 chip（含演示）禁用、3 个速度按钮仍可用、`body.is-washing`、`wa-root is-running`、进度 0% / aria-valuenow 0 / `--progress 0`。进行中每帧：aria-valuenow、百分比、fill 宽度、剩余分钟文案（`total×(1−p)`）、`--progress`、进度环 dashoffset/opacity 全部与 state 一致（fill/文案容差 0.05、进度环 0.2 内）。
- **速度运行中切换**：1×（5150.0ms）→ 点击 2×（2575.0ms）→ 4×（1287.5ms）；进度不归零、按 `elapsed/duration` 连续；切换后 300ms 内进度照常推进；无立即误完成。
- **完成**：running=false、finished=true、progress=1、状态「洗净完成」、开始按钮恢复且文字「再洗一缸」、重置回「重置」、滑杆/chip/速度全部恢复；100% / aria 100 / fill 100% / 「洗净完成」；hint 文案正确；`body.is-washing` 移除、`wa-root is-idle is-finished`；`--progress=1`、进度环闭合、LED done 标签显示（time 标签 opacity 0→done opacity 1）；**48 片 confetti** 立即出现，2.9s 后清零。
- **再洗一缸**：点击重启 → running、finished=false、progress≈0、4× 时长 1287.5ms 继承；再次完成 → 100% + 再洗一缸 + 48 片彩纸。
- **完成后改滑杆**：finished 清除、progress=0、状态「待机」、0% / aria 0 / 开始洗涤 / art is-idle；verdict 按新输入重算（60/40）。idle 点重置无副作用。
- **重置**：运行中点「停止」→ 立即 idle、进度 0、控件恢复、art idle、700ms 后无残留 rAF 复活；完成后点「重置」→ 同样回 idle。
- **控制面**：hover(20/80) → tooltip 文案「污泥 20 · 油脂 80 → 35.7 min」与 surface 值一致、定位在光标上方；点击 (30/70) → 滑杆/输出/verdict 全同步并清空 chip；拖拽 20/80→70/20 的 5 个中间态与 tooltip 一致、终值正确；松开后 hover 不再改输入；点击绘图区 padding 被忽略；左上角点击映射 100/0 → verdict 25.0。
- **URL 参数**：`?sludge=72&grease=92&speed=4&run=1` → 72/92、40.5、4× 被选中、run 自动开始、时长 1713.46ms = (2400+40.4896×110)/4，完成 100% + 彩纸；`?auto=1` → 自动演示启动并改输入，再点停；`?sludge=45&grease=40&auto=1` 示例生效；`?at=0.4&run=1&speed=4` → 首帧后 progress≥0.4 并完成；越界 `sludge=150&grease=-5` 夹到 100/0、`speed=3` 忽略保留 1×；`sludge=abc&grease=` 回退 50/50、`speed=2` 生效；`25/71`→33.9。
- **reduced motion**：`prefers-reduced-motion: reduce` 下 matchMedia 为 true、scroll-behavior auto、动画时长 0.001ms；洗涤时长 800ms（`min(900,300+25×20)`）；完成时不发 confetti（0 片），仍正常进入 done。

### 5.3 响应式

- **无文档级横向溢出**：1440→docW 1425（滚动条 15）、1024→1009、768→753、390→390；body 同宽。无元素越出视口边缘（tooltip 的 M-1 单独列）。
- **无文字截断**：`scrollWidth > clientWidth` 且 overflow hidden 的元素 0 个（包括 390 的 `.i-tag`）；无内容块两两重叠（主卡/hero/section/理论卡/footer 等 0 对）。
- **图片**：5 张 `<img>` 全部 complete 且 naturalWidth>0（icon 64×64、memberships 1763×788、controller-core 916×561、fit 607×240）；CSS 的 `texture-grain.svg` 也 200。
- 1440：hero h1 96px，bench 两列 625/589，reason 两列 619/595；1024/768 的 hero/bench/reason/surface 均为单列（theory 仍 2 列，见 P-1），1024 h1 70.66px、768 52.99px；390 h1 50.7px、无滚动条、stage 362 宽、surfaceCanvas 330×330。
- 无额外横向滚动；390 长页 6551px 可接受。

### 5.4 结构 / 可访问性

- `lang="zh-CN"`、title、viewport `width=device-width`；**唯一 h1**；13 个标题层级不跳级（h1→h2→h3）；重复 id 0；aria-labelledby/describedby/controls/for 引用全部可解析。
- 5 张图片均有 alt：3 张示意图的描述性 alt 与图相符（已对照原图）；2 个装饰图标 `alt=""`；`role=img` 的洗衣机 + 2 个 canvas 也有 aria-label（AX 树 6 个 image 节点）。
- 2 个 `input[type=range]` 均有 aria-label（「污泥 sludge，0 到 100」等），min 0 / max 100 / step 1，AX 为 2 个 slider（value 50，可设）。
- 10 个 button 全部有非空可访问名（AX 逐一确认）；9 个链接有名称且本地 `#` 目标存在；外链 target=_blank 均带 rel=noopener。
- 1 个 main + header + nav + footer 地标；无正 tabindex；aria-hidden 中无 focusable；`aria-live=polite` 的 insight 存在；canvas `role=img`；progressbar 名称「洗涤进度」、value 0→100。
- **Tab 顺序**：22 个可聚焦元素全部可达 → 首项 skip link → brand → 4 导航 → source → 3 速度 → 重置 → 2 滑杆 → 4 chip → 演示 → 开始 → `<details>` summary → 2 个 about 链接 → 循环；每个 Tab 落点 `:focus-visible` 为 true 且 outline 3px solid；首 Tab 为「跳到模拟器」，Enter 后 hash=#simulator、scrollY>500，继续 Tab 落在 #simulator 内；`<details>` 键盘 Enter 可展开 9 条规则代码。
- F-1 / F-2 见第 3 节；修复后：table 4 row / 9 cell 索引正确，AX pressed 正确。
- 其余观察（未定级）：Tab 顺序中「动画速度 / 重置」出现在两个滑杆之前（DOM 次序 stage 卡在前）；是否构成不便可再权衡。

### 5.5 控制台 / 资源

- 12 个 file:// 资源全部 **200**：index、styles、washer-art.css、icon-mud、icon-oil、memberships、controller-core、fit、texture-grain、fuzzy-engine、washer-art、app。另有 1 个 data: URI 背景（200，非网络请求）。
- 无 HTTP(S) 请求；`loadingFailed=0`。
- 完整 sweep（load → chip/slider/speed/auto/wash/reset → finish）后 console error/warning 0、exception 0、Log 0；`favicon.svg` 文件存在。
- 页面 10,201 点控制面计算在 27–37ms 完成（无阻塞告警）。

### 5.6 文案真实性

- 页面 9 条规则逐字（顺序一致）等于 `FuzzyEngine.RULES`；3 输入集 / 5 输出集 / 9 规则 / 101×101 / 10,201 / 3×3 与结构一致；「论域 0–60 min，步长 0.1」与 `OUTPUTS` 一致。
- 「污泥=50 时 MD=1、SD=LD=0」为真；「最轻 3.3 / 最脏 53.4」与 engine 全图极值（0,0 / 100,100）一致。
- 「小怪癖」数值逐字验证：25→26、grease 71 → 33.864 → 33.730（显示 33.86→33.73）；该四舍五入正确。
- 单调性：在全部 101×101 相邻整数步上，**油脂方向 0 次回落**；**污泥方向 1611 次回落（其中 603 次 >0.05，最大 −0.1336 @25→26, g=71）** → 页面「污泥方向并不严格单调」「油脂方向是」均成立。备注（非问题）：非单调不止一个点、分布较广，「规则在交界处打架」是简化说法；「小怪癖」的举例本身无错。
- 未发现「污泥越多时间越长」之类的错误单调断言；无 undefined/NaN/null/TODO/占位；时间单位统一用分钟/min；数字与公式（Σv·μ / Σμ、min、max）与 engine 一致。
- README 的「往返」措辞见 P-3。

## 6. 截图清单（全部在 `simulator/qa/`）

| 文件 | 内容 |
|---|---|
| `qa-desktop-1440.png` / `qa-desktop-1440-full.png` | 1440×1000 首屏 / 全页 |
| `qa-running-1440.png` | 50/50 洗涤中（1×，含进度环/倒计时） |
| `qa-finished-1440.png` | 洗净完成 + 彩纸 +「再洗一缸」 |
| `qa-surface-tooltip-1440.png` | 控制面 hover 20/80 的 tooltip |
| `qa-1024.png` / `qa-1024-full.png` | 1024×768 首屏 / 全页 |
| `qa-768.png` / `qa-768-full.png` | 768×1024 首屏 / 全页 |
| `qa-390.png` / `qa-390-full.png` | 390×844 首屏 / 全页（mobile emulation） |
| `qa-mobile-390.png` / `qa-mobile-390-full.png` | 同上（390 命名别名，便于对照任务示例） |
| `qa-tooltip-right-edge-1440.png` / `-1024` / `-768` / `-390` | 控制面右缘 hover 的 tooltip |
| `qa-mobile-390-tooltip-left.png` / `qa-mobile-390-tooltip-right.png` / `qa-mobile-390-after-tooltip.png` | 390 左缘裁切 / 右缘撑宽 / 离开后恢复 |
| `qa-rule-matrix-1440.png` / `qa-rule-matrix-only-1440.png` / `qa-rule-matrix-390.png` | 修复后规则矩阵（1440 / 390） |
| `qa-reason-390.png` / `qa-surface-panel-768.png` | 390 推理区 / 768 控制面区 |
| `qa-url-run-running.png` / `qa-url-run-finished.png` | `?sludge=72&grease=92&speed=4&run=1` 运行中 / 完成 |
| `qa-1440.png` / `qa-1440-full.png` | responsive 套件的 1440 截图（与 desktop 命名重复） |

- 文本快照：`qa-visible-text-1440.txt`、`qa-visible-text-390.txt`。
- 机器可读：`qa-functional-core-results.json`、`qa-functional-wash-results.json`、`qa-surface-results.json`、`qa-responsive-results.json`、`qa-url-reduced-results.json`、`qa-tooltip-mobile-results.json`、`qa-a11y-results.json`、`qa-copy-results.json`、`qa-network-console-results.json`、`qa-layout-notes.json`。
- 复现脚本：`simulator/qa/independent/{cdp,qa-functional-core,qa-functional-wash,qa-surface,qa-responsive,qa-url-reduced,qa-tooltip-mobile,qa-a11y,qa-copy,qa-network-console,qa-layout-notes,qa-summary}.mjs`；对应 `*.log`。手动复现：以 `--remote-debugging-port=9224` 起 Edge，用这些脚本加载 `file:///E:/Agent/DSH/Projects/FuzzyControl/simulator/index.html`。

## 7. 限制 / 未确认

- **未用真实读屏软件**（NVDA / JAWS / VoiceOver）实测；AX 树与 Tab 顺序是自动检查结果，实际朗读体验**未确认**。
- **未用真实手机**；390 结论来自 CDP `mobile:true` 模拟（viewport/mobile emu），iOS Safari / Android Chrome 的 tooltip 视口扩张行为**未确认**；1024/768 的裁切为桌面 headless 实测。
- 仅测 **Edge 159**（Chromium 159）；未测 Firefox / Safari。未计算颜色对比度（WCAG 1.4.3）、未做 200% 浏览器缩放、未测 320px 及更窄。
- `art-preview.html` 未测；未做长时间（>12.5s auto 循环） soak 测试；未测试睡眠/后台标签页切回时 rAF 的边界。
- 「prefers-reduced-motion」在真实系统设置下的行为按 emulation 验证；真实设置细节未单独核对。

## 8. 总体评价

**整体质量高，可交付。** 数值部分是这套页面的强项：8 个点（含 5 个指定点）的页面显示、JS engine 与 C 参考网格三者一致，差异都在 5e-5 以内，完全来自 float32/显示取整；规则矩阵、隶属度、Σμ/Σv·μ、控制面 180 点与 engine 逐位吻合，文案中的数字与单调性声明也逐条验真。状态机完整、无残留 rAF、无 console 报错、无资源失败；键盘、skip link、焦点环、ARIA 与 reduced-motion 的覆盖明显高于一般 demo。

**建议**：上线前修一下 **M-1**（tooltip clamp，改动小、收益直接），顺手处理 L-1 的方位文案、L-2/L-3 的触摸尺寸与小字号即可；P-1/P-2 是观感打磨，P-3 是 README 措辞。没有阻断级问题，当前版本可以发布。

---

# Addendum · 12:40 follow-up 修复回归（2026-12-26 12:39–12:43）

**结论：follow-up 全部通过，未发现回归。** 本轮只做针对性回归：新增 `qa-followup.mjs` **72/72**、a11y **26/26**、core **127/127**，合计 **225/225**；console 0 / exception 0 / resource failure 0。上文 `4 的 **M-1、L-1、L-2、L-4、P-1、P-2、P-3 均已 fixed**；**L-3（小字号）本轮未处理，仍为 open low**；另新增 1 条 low 观察 **N-1**（新 footer 锚点 19px 高）。老 `qa-responsive-results.json` / `qa-tooltip-mobile-results.json` 中的 tooltip 裁切数据是**修复前快照**，保留对照；修复后数据在 `qa-followup-results.json`。

## A. follow-up 被测版本（2026-12-26 12:38:42–51 落盘）

| 文件 | 大小 | 最后写入 | SHA-256 |
|---|---:|---|---|
| index.html | 21471 | 12:38:51 | `1c7901edc31a5dbbaed74690d5013ce45f1bf202de59e9f399feaa567d030b38` |
| app.js | 38279 | 12:38:51 | `17f0f900e6515e4a97af6690711b2c22107ca1b140bd26c532299e83651af9e6` |
| styles.css | 36183 | 12:38:51 | `e51792143ded097b7d70f0c68308e18a7fa0f3cc3ce41ffd9c57bdedb5c033c4` |
| README.md | 4588 | 12:38:42 | `d73346908137c4d124bc00ff713548fc01ccdc45139649824929e310592bb2c3` |
| fuzzy-engine.js | 17829 | 12:14:19 | `40d5bfb916f6132c2cfae304e4d8559aad5fb6f2d324fe5576e37d3cd03204fe`（未变） |
| washer-art.js | 33393 | 12:21:35 | `daf2fb66450724f0233154383c709d39eeb74a89bda1906b10c523880effafd1`（未变） |
| washer-art.css | 9067 | 12:21:34 | `fcdd9df75ec0ab641bba55f12c4ee7884d55feb78c82972ff3ff94042b96a74b`（未变） |

- 12:39:39 至 12:41:39 复核时哈希一致；本轮测试期间源码未再变化。``1` 的哈希是 first-round（12:32）版本，保留历史。
- 本轮验收时间：tooltip/390/1024 回归 12:40（`qa-followup.log`）；a11y 与 core 12:41；P-2 抽查 12:41。

## B. 逐项修复复验

### M-1 — ✅ FIXED（tooltip 水平 clamp）

- 覆盖：**1024×768 / 768×1024 / 390×844（mobile 模拟）三档 × 6 个边缘点** = 18 点（left-mid、right-mid、top-mid、bottom-mid、right-top=100/100、left-bottom=0/0）。
- 结果：18/18 hidden=false 且 rect 完全在视口内（l≥0、r≤vw、t≥0、b≤vh）；18/18 文本/数值与 `surfaceState.values` 一致；**18/18 hover 时 innerWidth / documentElement.clientWidth / scrollWidth / body.scrollWidth 与基线完全一致**；指针离开后 tooltip hidden 且宽度仍为基线。

| 宽度 | 修复前 right-mid | 修复后 right-mid | 修复后 left-mid | hover 时视口 / docW |
|---|---|---|---|---|
| 1024 | l=837.32 r=1036.68（裁 12.7） | **749.82–949.18** | 59.77–246.23 | iw 1024 / docW 1009（不变） |
| 768 | r=780.68（裁 12.7） | **493.82–693.18** | 59.77–246.23 | iw 768 / docW 753（不变） |
| 390 | 右缘 hover 时 iw/docW=450（+60） | **156.82–356.18** | 33.77–220.23 | **iw 390 / docW 390（不再变宽）** |

- 390 最长文案点 right-top(100/100)：150.10–355.90；left-bottom(0/0)：34.21–207.79；全部不裁。
- 截图：`qa-followup-tooltip-1024-right.png` / `-768-right.png` / `-390-right.png` 与对应 `-left.png`（共 6 张）；数据 `qa-followup-results.json` → `measurements.tooltip_*`。
- 备注：贴边时 tooltip 中心会离开光标正上方（clamp 的预期取舍），文字仍指向同一数据点。**未确认**项不变：真实手机浏览器未测（CDP mobile emulation）；1024/768 桌面裁切/不裁是实测。

### L-1 — ✅ FIXED（方位文案）

- 390/768 中旧文案「调好右边两个旋钮」「左边是 3×3 的规则激活矩阵」「右边把激活的规则合成一条曲线」均已消失；新文案「先调『污泥』『油脂』两个旋钮…」「规则激活矩阵里…」在 390 可见（已改 `index.html` 137/229 行及 `app.js` idle hint）。`qa-followup.mjs` → copy-L1 两项通过。

### L-2 — ✅ FIXED（chips / speed），残余见 N-1

- 390 实测：5 个 `.chip`（4 预设 + 演示）**高 36px**（宽 88/76/88/76/91）；3 个速度按钮 **39/40/40 × 32px**（修复前 35×21 / 36×21、chip 29）。
- 390 仍无横向溢出、无文字裁切。`qa-followup.mjs` → 390-target 通过。
- 残余：页脚 about 文本链接 16–23px 高、新增 footer 链接 19px 高（见 N-1）。行内文本链接可套 WCAG 2.5.8 inline 例外；新 footer 导航不是行内语境。

### L-4 — ✅ FIXED（移动端页脚锚点）

- 390：`.footer-links` display:flex、order:5、width 362、aria-label「页脚导航」、4 个链接（模拟器/推理过程/控制面/原理）均可见；`.main-nav` 仍 display:none。
- 功能：点「控制面」→ hash=#surface、scrollY=3611、`#surface` top=92（scroll-padding-top:92 生效）。通过。
- 备注：入口在页面最底，需滚到底才见；顶部无导航的现状未变，属可接受折中。

### P-1 — ✅ FIXED（theory 三卡）

- 1024×768：`.theory-grid` 的 grid-template-columns = **`303px 303px 303px`**（3 列）；三卡 l=28/353/678、w=303、t=4937、h=407，右缘 981 ≤ 1024；docW=1009，无元素溢出/无文字裁切。截图 `qa-followup-theory-1024.png`。
- 768×1024：`697px` 单列，三卡同左 28、t=4765/5173/5580 堆叠；docW=753。
- 两档 `overflowScan` 均 offenders=0、clipped=0。

### P-2 — ✅ FIXED（1440 空档 + 新「一句话」）

- 1440×1000，默认 50/50：insight bottom 1343 → verdictLine 1353–1408（高 55px）→ ctaTop 1552；**`ctaTop − verdictBottom = 144`**（lead 说的数值一致；first-round 209）。
- 切 72/92：verdictLine bottom 1448 → **gap 104**；卡高仍 898、底边对齐；docW 1425 无溢出。
- 文案抽查：50/50 →「1 条规则被激活，最强的是 污泥-MD ∧ 油脂-MG → 时间-M（100%）……面积重心落在 25.0 min。」；72/92 →「4 条…最强的是 污泥-MD ∧ 油脂-LG → 时间-L（56%）……40.5 min」— 与 engine 激活排序/值一致。
- 截图 `qa-followup-verdictline-1440.png`；数据 `qa-followup-p2-results.json`。

### P-3 — ✅ FIXED（README）

- `simulator/README.md` 第 4 行已为「自动演示会在 4 个场景间**循环**」；grep 无「往返」。

### 仍开放（未在本轮处理）

- **L-3（low）小字号**：本轮未动。first-round 的 49 个 <10px 文本节点仍在（新 `.verdict-cap` 9.5px 属同类）；可以把 `mem-val` / `rc-act` / `i-pct` 等关键数据提到 11–12px。
- **N-1（new, low）新增 footer 锚点触摸目标偏小**：390 实测 4 个 `.footer-links a` 高 **19px**（「原理」宽 24px）；这是独立的 nav 链接（不在句子里），不适用 WCAG 2.5.8 的行内例外。建议 `padding-block: 3px` 提到 ≥24（最好 44），或做成 36–44 高的 pill。
- first-round `5.4 的 Tab 顺序观察（speed/reset 在滑杆之前）未变；不是缺陷，未处理。

## C. 回归运行记录

| 回归 | 断言 | 结果 | 时间 | 记录 |
|---|---:|---|---|---|
| `qa-followup.mjs`（tooltip 三档 18 点 + 390 目标 + theory + copy） | 72 | **72/72** | 12:40 | `qa-followup-results.json` / `qa-followup.log` |
| `qa-a11y.mjs`（全部 26 项） | 26 | **26/26** | 12:41 | `qa-a11y-results.json` |
| `qa-functional-core.mjs`（core 冒烟，全 127） | 127 | **127/127** | 12:41 | `qa-functional-core-results.json` |
| `qa-followup-p2.mjs`（P-2 抽查） | — | gap 144 / 104 实测 | 12:41 | `qa-followup-p2-results.json` |
| **合计** | **225** | **225/225** | | 全部 exit 0；console 0 / exception 0 / log 0 / loadingFailed 0 |

- a11y 26/26：1440 下 `.footer-links` 为 display:none，原 22 个 tab stop 不变，仍全过（含 F-1/F-2 修复项）。
- core 127/127：新增 verdictLine / footer 未破坏任何原断言（数值、状态机、键盘、chips、auto 等）。
- 按要求**未再全量重跑** wash / surface / responsive / url-reduced / copy；已做的 1024/768/390 overflowScan 与 1440 P-2 抽查未发现新溢出/截断。

## D. 本轮新增文件

- `qa-followup-results.json`、`qa-followup-p2-results.json`
- `qa-followup-tooltip-{1024,768,390}-{left,right}.png`、`qa-followup-theory-1024.png`、`qa-followup-mobile-390-footer.png`、`qa-followup-verdictline-1440.png`
- `independent/qa-followup.mjs`、`independent/qa-followup-p2.mjs`、`independent/qa-followup.log`

**Addendum 结论**：所有 follow-up 修复均按说明生效，未发现回归；除 first-round 尚余的 L-3 与新的小目标观察 N-1 外，无新问题。可以发布。

---

## E. Lead post-QA 微调（12:44–12:47）

QA follow-up 之后，lead 又做了两处 low 级打磨，并重跑 final E2E（6 个数值点全对、状态机 pass、console error 0、390 下 sw=vw）：

- **L-3 小字号**：`styles.css` 中所有 <10px 的主样式字号提到 10px。重测（1440/390）<10px 文本叶节点 49 → 13：8 个是 washer SVG 内的装饰微字（badge / side-label / panel-cap / led-label / brand-text / seal-small），4 个 `<sub>` 角标 + 1 个行内 code（9.89px）。
- **N-1 footer 链接**：390 下 `.footer-links a` 从 19px 高 → 44px 高（宽 36–60，inline-flex + min-height:44）；4 个链接仍全部可见。

**最终文件 SHA-256（12:47）**

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| index.html | 21471 | `1c7901edc31a5dbbaed74690d5013ce45f1bf202de59e9f399feaa567d030b38` |
| app.js | 38279 | `17f0f900e6515e4a97af6690711b2c22107ca1b140bd26c532299e83651af9e6` |
| styles.css | 36347 | `257ca4dd65d515fa3924726882128078b4e48af1533b6fdc65824313e2c0be0f` |
| fuzzy-engine.js | 17829 | `40d5bfb916f6132c2cfae304e4d8559aad5fb6f2d324fe5576e37d3cd03204fe` |
| washer-art.js | 33393 | `daf2fb66450724f0233154383c709d39eeb74a89bda1906b10c523880effafd1` |
| washer-art.css | 9067 | `fcdd9df75ec0ab641bba55f12c4ee7884d55feb78c82972ff3ff94042b96a74b` |
| README.md | 4588 | `d73346908137c4d124bc00ff713548fc01ccdc45139649824929e310592bb2c3` |

最终截图：`final-desktop-full.png`、`final-desktop-sim-1440.png`、`final-desktop-running-1440.png`、`final-desktop-finished-1440.png`、`final-mobile-full.png`、`final-mobile-top-390.png`。

