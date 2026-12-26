# WasherArt — 洗衣机主视觉 QA 笔记

任务：task-3 · 负责人：art · 状态：完成

## 交付文件

| 文件 | 说明 |
|---|---|
| `simulator/washer-art.js` | 主模块。UMD：浏览器全局 `window.WasherArt`；`mount(containerEl, initial?) -> controller`。内联 SVG 由 `buildMarkup(uid)` 生成（全部 id 带实例后缀，可多实例）。 |
| `simulator/washer-art.css` | 全部视觉与 CSS keyframes；所有规则都限定在 `.wa-root` / `.wa-*` 下，不污染宿主页面。 |
| `simulator/assets/art/icon-mud.svg` | 64×64 污泥图标（必需）|
| `simulator/assets/art/icon-oil.svg` | 64×64 油脂图标（必需）|
| `simulator/assets/art/icon-bubble.svg` | 64×64 泡泡图标（必需）|
| `simulator/assets/art/icon-sparkle.svg` | 64×64 洁净闪亮图标（必需）|
| `simulator/assets/art/icon-clock.svg` | 64×64 预计时间图标（额外）|
| `simulator/assets/art/icon-shirt.svg` | 64×64 衣物图标（额外）|
| `simulator/assets/art/texture-grain.svg` | 可平铺纸感颗粒；washer-art.css 以 `background-image` 引用 |
| `simulator/art-preview.html` | 自测预览页：滑块/开关/预设/自动演示/bench；`?scene=idle\|washing\|heavy\|rinse\|clean\|finished`、`?bare=1&w=600`；`window.__artPreview` |
| `simulator/qa/` | 截图、`art-report.json`、`capture.mjs`（CDP 自动化）、`no-link-test.html`（自动注入 CSS 测试）|

## 控制器 API

```html
<link rel="stylesheet" href="washer-art.css"> <!-- 可省：JS 会自动注入同目录 CSS -->
<script src="washer-art.js"></script>
<div id="washerArt"></div>
<script>
  const art = WasherArt.mount(document.getElementById('washerArt'), { running: true }); // 第 2 参可选
  const off = () => art.setState({ sludge: 62, grease: 45, time: 31.5, progress: 0.35, running: true, finished: false });
</script>
```

`WasherArt.mount(containerEl | selector, initial?)` 返回 controller：

| 成员 | 说明 |
|---|---|
| `setState(patch?)` | 合并并应用字段；`undefined/null` 保持上次值；返回 controller 便于链式。`setState()` 无参是 no-op。未知字段忽略。数值字符串可接受；非法数值忽略。 |
| `getState()` | 返回当前 6 字段快照（新对象）。 |
| `destroy()` | 移除 `.wa-root`、清 WeakMap；之后 setState 安全 no-op。 |
| `root` / `el` / `svg` | 根 `div.wa-root`（role=img）与内层 `<svg>`。 |
| `window.WasherArt.defaults` | `{sludge:45, grease:30, time:25, progress:0, running:false, finished:false}` |
| `window.WasherArt.formatTime(t)` | 一位小数格式，如 `25.0` |
| `window.WasherArt.version` | `1.0.0` |

字段与夹取：`sludge / grease: 0..100`，`time: 0..60`（显示 `toFixed(1) + " min"`，0 → `0.0`），`progress: 0..1`，`running / finished: boolean`（truthy 强制转换）；越界夹取。

### 状态 → 画面映射

- `sludge`：衣物 + 玻璃上的泥渍、泥点、水里的悬浮脏点，水的泥色叠加（随 progress 消退）。
- `grease`：金色油滴（衣物/玻璃）、水面油膜椭圆、水色偏黄绿叠加（随 progress 消退）。
- `time`：LED 数字（≈ xx.x min）。
- `progress`：`--progress` → 污渍系数 `(1-progress)`、水位（translateY 16→0）、外圈珊瑚进度环（`pathLength=100` 的 stroke-dashoffset）、泡泡泡沫浓度、衣物洁净闪光。
- `running`：滚筒（衣物/袜子组绕 300,438 旋转 19s/圈）、水波位移、气泡上浮、泡沫微浮、机身 0.86s 轻微抖动、LED 状态点闪烁、播放→暂停图标。
- `finished`：暖色 radial aura、水色变清、污渍清零、`ALL CLEAN!` 贴纸（弹入）、9 颗 twinkle 星、LED 文案切 `ALL DONE · FRESH`、按钮变回播放。
- 默认 idle：整机 5.8s 轻微呼吸（translateY -2.4px）。

### 只更新属性、不重建 DOM

`setState` 只做：根元素 `--sludge/--grease/--progress` 三个 CSS 自定义属性、根元素三个状态 class、LED 文本节点（仅当格式化后的时间变化）。
120 次变值 setState 的 MutationObserver 实测：**childList 0、characterData 0**，SVG 元素 identity 不变，节点数 434 → 434。
3000 次 setState bench：**avg 0.004–0.006 ms / call**（JS 侧；见 art-report.json）。

### 容器 / 尺寸注意事项

- 根元素 `.wa-root { width:100%; aspect-ratio:600/680; border-radius:24px; overflow:hidden; background:#f7f2e7 }`；`svg viewBox="0 0 600 680"`，宽度自适应，高度 = 宽度 × 1.1333。
- 500px 宽 → 567px 高；569px（集成页）→ 645px；手机 326px → 369px。页面无需给高度，`.wa-root` 自带 1:1.1333 占位，防布局跳动。
- 推荐容器宽度 500–600px；≥280px 都能用（≤330px 时编辑器小字是装饰级小字）。不需要改页面即可适配。
- 容器内会被 append 一个 `.wa-root`；重复 `mount` 同一容器会自动 destroy 上一个。多实例 id 唯一（clipPath/pattern 带 `wa1-` 后缀）。
- CSS 会自动注入：若页面没有 `<link href="...washer-art.css">`，`mount` 时按 `washer-art.js` 的 URL 推导同目录 CSS 插入 `<link data-washer-art-css>`；已有 link 时不重复注入。
- 页面已有全局 reduced-motion 规则（`*` 上 duration .001ms !important）时，本模块用更高优先级的 `animation:none !important` 覆盖（已在集成页实测 spin/bubble/machine animationName=none）。
- 字体：Georgia italic（内置标题）、Bahnschrift（LED/小字）。无外部字体/网络请求。

## QA 截图索引（simulator/qa/）

| 文件 | 内容 |
|---|---|
| `art-preview.png` | **主视觉（900×1000，裸图 600px 宽，washing 场景，冻结 1.8s）** |
| `art-idle.png` | idle（45/30 · 25.0 min · progress 0）|
| `art-washing.png` | washing（70/55 · 39.6 · 34%）|
| `art-heavy.png` | heavy（92/84 · 54.2 · 6%）|
| `art-rinse.png` | rinse（38/30 · 21.8 · 72%）|
| `art-clean.png` | clean（12/8 · 9.4 · 93%）|
| `art-finished.png` | finished（ALL CLEAN 封印 + sparkles，progress 1）|
| `art-narrow-560.png` | 容器 516×585（手机级）|
| `art-preview-sheet.png` | 预览页整页（滑块 + 预设 + 图标行）|
| `art-icons.png` | 6 个图标 contact strip |
| `art-reduced-motion.png` | prefers-reduced-motion: reduce 下的 washing 静态画面 |
| `_spin-0000/2600/5200/7800/10400.png` | 同一 washing 场景不同动画时间的滚筒旋转序列（截图时暂停在 t）|
| `page-simulator-1440.png` / `page-full-1440.png` | 集成页 index.html 实机（1440×1200）|
| `page-mobile-390.png` / `page-simulator-mobile-390.png` | 集成页 390px 手机视口 |

## QA 证据（art-report.json）

- API：默认态、undefined/null keep、越界夹取、LED 格式（0 → 0.0，7.25 → 7.3，60 → 60.0，12.34 → 12.3）、running/finished class 切换、remount、destroy、多实例 id 唯一（18 个 id 无重复）全部通过。
- `autoCss`：无 link 的 `no-link-test.html` 自动注入 1 条 CSS，borderRadius 24px、spinAnimation wa-spin、LED 18.5，全部正常。
- `reducedMotion`：matchMedia=true，animationName=none ×3，`document.getAnimations().length = 0`（预览页与集成页均验证）。
- 集成页 1440：`.wa-root` 569×645，无横向滚动（scrollWidth=1440），consoleErrors = []；LED 25.0，class `wa-root is-idle`。
- 集成页 390：`.wa-root` 326×369，scrollWidth=390 无溢出。

## 复跑

```powershell
node simulator/qa/capture.mjs   # 启动 headless Edge + CDP，约 15s，重写全部 art-*.png / page-*.png / art-report.json
```
（脚本测试的是本地 `file:///.../simulator/` 下的 art-preview.html / index.html；未修改任何 test/ 或页面文件。）
