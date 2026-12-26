# FuzzyWash · 模糊洗衣实验室

FuzzyControl C 库自带「洗衣机」示例的网页版模拟器：拧「污泥」「油脂」两个旋钮，看 9 条模糊规则 + 一次面积中心计算如何决定这缸衣服该洗多久 —— 还有一缸可以看的滚筒动画。

> 纯静态页面，零依赖、零构建、零网络请求。直接双击 [index.html](index.html) 就能玩。
>
> **在线试玩：** <https://nayooooo.github.io/FuzzyControl/>

## 怎么玩

1. 拖 **污泥 sludge** / **油脂 grease**（0–100）两个滑杆，或点「快捷场景」；
2. 下面三个可视化会实时变化：
   - **规则激活矩阵**：3×3 格子里每条规则的激活度 = min(μ污泥, μ油脂)；
   - **Mamdani 合成 + 面积中心**：合成曲线和它的重心；
   - **控制面**：101×101 次推理的热力图，点 / 拖任意位置也能反过来拨动旋钮；
3. 按 **开始洗涤**：洗衣机会按求出的分钟数（动画加速）转起来，污渍随进度淡去、泡泡升起、滚筒停转后撒彩纸；
4. **自动演示** 会在 4 个场景间循环；**动画速度** 可选 1× / 2× / 4×；**重置** 回到待机。

可用 URL 参数复现某个画面（file:// 下也可用）：

    index.html?sludge=72&grease=92&speed=2&run=1
    index.html?sludge=45&grease=40&auto=1

参数：sludge / grease（0–100）、speed（1|2|4）、run=1（自动开始洗涤）、auto=1（自动演示）、at=0.4（从 40% 进度开始，调试用）。

## 文件

    simulator/
    ├─ index.html                 页面结构
    ├─ styles.css                 版式、配色、控件、图表外框
    ├─ washer-art.js / .css       洗衣机主视觉 + 动画（WasherArt.mount）
    ├─ fuzzy-engine.js            纯 JS 模糊推理引擎（UMD，Node 可 require）
    ├─ app.js                     状态机、滑杆、canvas 图表、控制面、动画
    ├─ assets/
    │  ├─ art/                    原创 SVG 图标（污泥、油脂、泡泡…）
    │  └─ diagrams/               原仓库图片 + 生成的隶属函数图
    ├─ tests/
    │  ├─ fuzzy-engine.test.js    16 个 node:test
    │  ├─ validate-reference.js   与 C 真值对照的独立报告
    │  └─ reference-grid.csv      C 库真值：101×101（sludge,grease,time）
    ├─ tools/make-memberships.py  隶属函数图的生成脚本
    └─ qa/                        截图与验证记录

## 算法与 C 库的对应

fuzzy-engine.js 是 src/core/fc_controller.c / fc_output.c / fc_core.c 这套洗衣机示例的 1:1 移植：

| 步骤 | C 库 | 网页 |
| --- | --- | --- |
| 模糊化 | fc_input_fuzzing + fc_core_Triangle | FuzzyEngine.triangle，相同的三角参数 |
| 规则激活 | fc_controller_reasoning：min(μ_sludge, μ_grease) | rules[].activation |
| Mamdani 合成 | fc_output_unfuzzing：max_r min(α_r, μ_out(v)) | output.samples[].mu |
| 清晰化 | FC_OUTPUT_AREA_CENTER_METHOD：Σv·μ / Σμ | output.centroid |

- 输入：污泥 SD=tri(-1,0,50)、MD=tri(0,50,100)、LD=tri(50,100,101)；油脂 SG/MG/LG 同参；输出 time∈[0,60] step 0.1，VS/S/M/L/VL 五档。
- 9 条规则与隶属函数逐字取自 test/fc_controller/fc_controller/main.c。
- C 的 accurate_number 是 float：引擎在热点路径用 Math.fround 模拟 float32 累加；采样位置也按 C 的 float i=0; i<=60; i+=0.1f 得到（最后一点是 59.99966）。
- **验证**：与 C 库生成的 101×101 真值逐点比对，10201/10201 点在 4 位小数下完全一致：max abs error ≈ 0.00005，mean ≈ 0.000025，RMSE ≈ 0.000029。

### 两个值得知道的点

- **AND / OR 没有优先级**：C 库的 fc_controller_reasoning 是纯从左到右折叠。本示例 9 条规则全是 AND，所以不受影响；要是写混了 OR，记得按左结合理解。
- **控制面不是全局单调的**：油脂方向是；污泥方向在规则交界处有很小的回落（例如 sludge 25→26、grease=71 时 33.86 → 33.73 分钟）。C 真值同样如此——这是规则表本身的样子，不是 JS 的数值误差。

## 测试

    cd FuzzyControl
    node --test simulator/tests/fuzzy-engine.test.js
    node simulator/tests/validate-reference.js

（Node 24 下请直接指定文件；node --test simulator/tests 这种目录写法在该版本会 MODULE_NOT_FOUND。）

## 来源与许可

- 算法、规则、原始示意图：[nayooooo/FuzzyControl](https://github.com/nayooooo/FuzzyControl)（MIT）。
- 这个网页版是新加的 simulator/，复用仓库自带的 img/ 示意图；洗衣机插画、图标、界面为原创。

## 部署（GitHub Pages）

- 在线地址：<https://nayooooo.github.io/FuzzyControl/>
- GitHub Pages 从 **gh-pages 分支根目录** 发布（含 `.nojekyll`），内容 = `simulator/` 的运行文件（不含 tests / qa / tools）。
- 推送到 `master` 且改了 `simulator/**` 时，`.github/workflows/deploy-simulator.yml` 会自动把站点重新同步到 `gh-pages`；也可在 Actions 页手动 Run workflow。
- 换域名：仓库 Settings → Pages → Custom domain（域名商加 CNAME 记录）即可；不想用 GitHub Pages 也可把 `simulator/` 这几个静态文件拖给 Cloudflare Pages / Vercel / Netlify。
- 手动兜底：把 `simulator/` 的 index.html、styles.css、app.js、fuzzy-engine.js、washer-art.js、washer-art.css、assets/（+ `.nojekyll`）复制到 `gh-pages` 分支根目录并 push。
