/*!
 * WasherArt v1.0.0 — FuzzyControl hero washing-machine illustration
 * ------------------------------------------------------------------
 * Self-contained inline-SVG illustration with CSS-keyframe animation.
 *
 *   <link rel="stylesheet" href="washer-art.css">   (optional: auto-injected)
 *   <script src="washer-art.js"></script>
 *   <div id="washerArt"></div>
 *   <script>
 *     var art = WasherArt.mount(document.getElementById('washerArt'));
 *     art.setState({ sludge: 62, grease: 45, time: 31.5, progress: 0.35,
 *                    running: true, finished: false });
 *   </script>
 *
 * mount(containerEl, initial?) -> controller
 * controller.setState({ sludge, grease, time, progress, running, finished })
 *   sludge / grease : 0..100   (mud / oil soiling, drives stains + water tint)
 *   time            : 0..60 min (LED read-out, one decimal)
 *   progress        : 0..1     (stains fade, water rises, progress ring)
 *   running         : boolean  (drum + waves + bubbles + rattle)
 *   finished         : boolean  (sparkle / clean glow / seal)
 * Missing / undefined / null fields keep their previous value.
 * setState only writes CSS custom properties, a couple of classes and the LED
 * text node — no DOM is created or rebuilt after mount.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.WasherArt = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var DEFAULTS = { sludge: 45, grease: 30, time: 25, progress: 0, running: false, finished: false };

  /* ------------------------------------------------------------------ */
  /* stylesheet auto-injection (works when the page only loads the JS)   */
  /* ------------------------------------------------------------------ */
  var cssHref = null;
  (function resolveCssHref() {
    if (typeof document === 'undefined') return;
    var src = '';
    try {
      var cs = document.currentScript;
      if (cs && cs.src) src = cs.src;
      if (!src) {
        var scripts = document.getElementsByTagName('script');
        for (var i = scripts.length - 1; i >= 0; i--) {
          if (scripts[i].src && /washer-art\.js(?:[?#].*)?$/.test(scripts[i].src)) { src = scripts[i].src; break; }
        }
      }
    } catch (e) { src = ''; }
    if (src) cssHref = src.replace(/washer-art\.js(?:[?#].*)?$/, 'washer-art.css');
  })();

  function ensureStyles() {
    if (typeof document === 'undefined' || !cssHref) return;
    var links = document.querySelectorAll('link[rel="stylesheet"]');
    for (var i = 0; i < links.length; i++) {
      var href = links[i].getAttribute('href') || '';
      if (/washer-art\.css(?:[?#].*)?$/.test(href)) return;
    }
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = cssHref;
    link.setAttribute('data-washer-art-css', '');
    (document.head || document.documentElement).appendChild(link);
  }

  /* ------------------------------------------------------------------ */
  /* tiny helpers                                                        */
  /* ------------------------------------------------------------------ */
  function isFiniteNumber(v) { return typeof v === 'number' && isFinite(v); }
  function toNum(v) {
    if (isFiniteNumber(v)) return v;
    if (typeof v === 'string' && v.trim() !== '') { var n = Number(v); return isFinite(n) ? n : NaN; }
    return NaN;
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function r2(v) { return Math.round(v * 100) / 100; }
  function fmtTime(t) { return (Math.round(t * 10) / 10).toFixed(1); }

  /* smooth, tileable wave: odd half-periods bulge up, even ones down.
     x1 - x0 should be an integer multiple of period/2 for seamless looping. */
  function waveD(x0, x1, baseY, amp, period, bottomY, close) {
    var d = 'M ' + x0 + ' ' + baseY;
    var x = x0, up = true, half = period / 2;
    while (x < x1 - 0.001) {
      var nx = Math.min(x + half, x1);
      d += ' Q ' + r2((x + nx) / 2) + ' ' + r2(baseY + (up ? -2 : 2) * amp) + ' ' + r2(nx) + ' ' + r2(baseY);
      x = nx; up = !up;
    }
    if (close) d += ' L ' + x1 + ' ' + bottomY + ' L ' + x0 + ' ' + bottomY + ' Z';
    return d;
  }

  function sparkleD(x, y, r) {
    var a = r * 0.12, b = r * 0.34;
    return 'M ' + r2(x) + ' ' + r2(y - r) +
      ' C ' + r2(x + a) + ' ' + r2(y - b) + ' ' + r2(x + b) + ' ' + r2(y - a) + ' ' + r2(x + r) + ' ' + r2(y) +
      ' C ' + r2(x + b) + ' ' + r2(y + a) + ' ' + r2(x + a) + ' ' + r2(y + b) + ' ' + r2(x) + ' ' + r2(y + r) +
      ' C ' + r2(x - a) + ' ' + r2(y + b) + ' ' + r2(x - b) + ' ' + r2(y + a) + ' ' + r2(x - r) + ' ' + r2(y) +
      ' C ' + r2(x - b) + ' ' + r2(y - a) + ' ' + r2(x - a) + ' ' + r2(y - b) + ' ' + r2(x) + ' ' + r2(y - r) + ' Z';
  }

  function arcAt(cx, cy, r, degFrom, degTo) {
    var a1 = degFrom * Math.PI / 180, a2 = degTo * Math.PI / 180;
    var x1 = cx + Math.cos(a1) * r, y1 = cy + Math.sin(a1) * r;
    var x2 = cx + Math.cos(a2) * r, y2 = cy + Math.sin(a2) * r;
    return 'M ' + r2(x1) + ' ' + r2(y1) + ' A ' + r + ' ' + r + ' 0 0 1 ' + r2(x2) + ' ' + r2(y2);
  }

  /* ------------------------------------------------------------------ */
  /* small illustration pieces                                           */
  /* ------------------------------------------------------------------ */
  var SHIRT = 'M -33 -35 L -55 -13 L -44 2 L -28 -10 L -28 34 Q -28 43 -19 43 L 19 43 Q 28 43 28 34 L 28 -10 L 44 2 L 55 -13 L 33 -35 Q 14 -34 10 -25 Q 0 -13 -10 -25 Q -14 -34 -33 -35 Z';
  var SOCK = 'M -35 -44 L 0 -44 Q 3 -44 3 -39 L 4 -2 Q 5 8 14 12 L 25 17 Q 36 22 36 33 Q 36 44 25 44 L 6 44 Q -13 44 -23 29 Q -30 18 -30 5 L -35 -6 Z';
  var SPLAT = 'M -17 1 C -19 -8 -11 -13 -4 -11 C 0 -18 12 -18 15 -10 C 23 -10 26 -1 21 5 C 24 13 14 19 7 15 C 2 21 -9 19 -11 13 C -19 14 -22 5 -17 1 Z';
  var DROP = 'M 0 -11 C 4 -4 9 0 9 5 C 9 10 5 14 0 14 C -5 14 -9 10 -9 5 C -9 0 -4 -4 0 -11 Z';

  function splatMarkup() {
    return '<path d="' + SPLAT + '" fill="#8a5a36"/>' +
      '<circle cx="25" cy="-12" r="3" fill="#8a5a36"/>' +
      '<circle cx="31" cy="2" r="1.8" fill="#8a5a36"/>' +
      '<circle cx="-22" cy="-12" r="2.2" fill="#8a5a36"/>' +
      '<circle cx="21" cy="17" r="2.4" fill="#6f4527"/>' +
      '<path d="M -13 -4 C -9 -9 -2 -9 3 -6" fill="none" stroke="#b07a4c" stroke-width="2.4" stroke-linecap="round"/>' +
      '<circle cx="-3" cy="6" r="2.4" fill="#6f4527"/>' +
      '<circle cx="8" cy="2" r="1.7" fill="#6f4527"/>';
  }

  function oilDropMarkup() {
    return '<path d="' + DROP + '" fill="#f4c95d" stroke="#c89127" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<path d="M -4.5 4.5 Q -4.5 1.5 -2 0" fill="none" stroke="#fff7e2" stroke-width="2" stroke-linecap="round"/>' +
      '<circle cx="3" cy="8" r="1.5" fill="#ff6b4a" opacity=".55"/>';
  }

  function buildMarkup(uid) {
    function id(name) { return uid + '-' + name; }

    /* ---- procedural bits ------------------------------------------- */
    var bezelDots = '';
    for (var i = 0; i < 28; i++) {
      var ba = i / 28 * Math.PI * 2;
      bezelDots += '<circle cx="' + r2(300 + Math.cos(ba) * 144) + '" cy="' + r2(402 + Math.sin(ba) * 144) + '" r=".95"/>';
    }

    var dialTicks = '';
    for (var j = 0; j < 12; j++) {
      var da = (j * 30 - 90) * Math.PI / 180;
      var rIn = j % 3 === 0 ? 27.5 : 29.2;
      var rOut = j % 3 === 0 ? 35 : 33.6;
      dialTicks += '<line x1="' + r2(170 + Math.cos(da) * rIn) + '" y1="' + r2(190 + Math.sin(da) * rIn) +
        '" x2="' + r2(170 + Math.cos(da) * rOut) + '" y2="' + r2(190 + Math.sin(da) * rOut) + '"/>';
    }

    var bubbles = '';
    var bubbleSpecs = [
      [214, 478, 5.2, 86, 8, 6.8, -1.4],
      [238, 502, 3.4, 102, -6, 7.6, -5.2],
      [274, 484, 4.2, 94, 7, 6.1, -2.9],
      [318, 500, 5.6, 104, -9, 8.2, -0.5],
      [350, 470, 3.8, 78, 6, 5.7, -3.6],
      [380, 492, 4.6, 92, -8, 7.2, -6.1],
      [360, 448, 2.8, 62, 5, 5.2, -1.9],
      [228, 452, 2.6, 56, -4, 5.4, -4.4],
      [392, 436, 3.0, 46, 4, 6.4, -2.2],
      [300, 486, 2.4, 82, 3, 6.6, -5.5]
    ];
    for (var b = 0; b < bubbleSpecs.length; b++) {
      var bs = bubbleSpecs[b];
      bubbles += '<g class="wa-bubble" style="--rise:' + bs[3] + 'px;--drift:' + bs[4] + 'px;--dur:' + bs[5] + 's;--delay:' + bs[6] + 's">' +
        '<circle cx="' + bs[0] + '" cy="' + bs[1] + '" r="' + bs[2] + '" fill="#fbf8ef" stroke="#0b7a80" stroke-width="' + Math.max(1.5, bs[2] * 0.34).toFixed(1) + '"/>' +
        '<circle cx="' + r2(bs[0] - bs[2] * 0.3) + '" cy="' + r2(bs[1] - bs[2] * 0.32) + '" r="' + r2(Math.max(0.9, bs[2] * 0.24)) + '" fill="#ffffff" opacity=".95"/>' +
        '</g>';
    }

    var foam = '';
    var foamSpecs = [
      [214, 372, 5.2], [225, 367, 8.2], [238, 374, 5.4], [230, 361, 3.6],
      [283, 372, 4.0], [294, 367, 7.0], [306, 373, 5.0], [299, 359, 3.0],
      [340, 370, 6.0], [352, 365, 8.2], [364, 372, 4.8], [357, 357, 3.2],
      [376, 368, 4.2], [388, 376, 3.0]
    ];
    for (var f = 0; f < foamSpecs.length; f++) {
      var fs = foamSpecs[f];
      foam += '<g class="wa-foam-item"><circle cx="' + fs[0] + '" cy="' + fs[1] + '" r="' + fs[2] + '" fill="#fbf8ef" stroke="#0b7a80" stroke-width="2"/>' +
        '<circle cx="' + r2(fs[0] - fs[2] * 0.32) + '" cy="' + r2(fs[1] - fs[2] * 0.3) + '" r="' + r2(Math.max(0.8, fs[2] * 0.24)) + '" fill="#ffffff"/></g>';
    }

    var finishSparkles = [
      [168, 270, 15, '#f4c95d', 1.8, -0.2],
      [174, 500, 12, '#ff6b4a', 2.2, -1.1],
      [424, 500, 15, '#f4c95d', 2.0, -0.6],
      [534, 344, 10, '#0b7a80', 2.4, -1.5],
      [60, 430, 11, '#f4c95d', 1.9, -0.8],
      [300, 242, 8, '#0b7a80', 2.1, -1.3],
      [378, 338, 6.5, '#f7f2e7', 1.6, -0.4],
      [230, 350, 6, '#f7f2e7', 1.8, -1.0],
      [510, 430, 8, '#ff6b4a', 2.3, -1.7]
    ];
    var finishSparkleMarkup = '';
    for (var s = 0; s < finishSparkles.length; s++) {
      var sp = finishSparkles[s];
      finishSparkleMarkup += '<path class="wa-twinkle" d="' + sparkleD(sp[0], sp[1], sp[2]) + '" fill="' + sp[3] +
        '" style="--dur:' + sp[4] + 's;--delay:' + sp[5] + 's"/>';
    }

    var waveBack = waveD(60, 560, 363.5, 6, 100, 560, true);
    var waveFront = waveD(45, 545, 371, 5.5, 125, 560, true);
    var waveFrontLine = waveD(45, 545, 371, 5.5, 125, 560, false);

    /* floating soil specks (fade with sludge) */
    var fleckSpecs = [[206, 424, 2.4], [216, 468, 1.8], [388, 430, 2.2], [378, 472, 1.7], [392, 458, 2.8],
      [282, 492, 1.6], [342, 500, 2.2], [230, 438, 1.5], [366, 420, 1.8], [252, 484, 1.6], [404, 420, 1.5], [196, 448, 1.9]];
    var flecks = '';
    for (var k = 0; k < fleckSpecs.length; k++) {
      flecks += '<circle cx="' + fleckSpecs[k][0] + '" cy="' + fleckSpecs[k][1] + '" r="' + fleckSpecs[k][2] + '" fill="' + (k % 3 === 0 ? '#c08a56' : '#6f4527') + '"/>';
    }

    return `<svg class="wa-svg" viewBox="0 0 600 680" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid meet">
  <defs>
    <clipPath id="${id('glass')}"><circle cx="300" cy="402" r="114"/></clipPath>
    <clipPath id="${id('shirt')}"><path d="${SHIRT}"/></clipPath>
    <clipPath id="${id('sock')}"><path d="${SOCK}"/></clipPath>
    <pattern id="${id('halftone')}" width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)">
      <circle cx="3" cy="3" r="1.8" fill="#16313c" opacity=".62"/>
    </pattern>
    <pattern id="${id('scan')}" width="3" height="3" patternUnits="userSpaceOnUse">
      <rect width="3" height="1.2" fill="#cfeaf1" opacity=".14"/>
    </pattern>
    <radialGradient id="${id('glow')}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#f4c95d" stop-opacity=".62"/>
      <stop offset="55%" stop-color="#f4c95d" stop-opacity=".32"/>
      <stop offset="100%" stop-color="#f4c95d" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <!-- ============ backdrop ============ -->
  <g class="wa-backdrop">
    <rect width="600" height="680" fill="#f7f2e7"/>
    <path d="M 70 606 L 70 308 A 230 230 0 0 1 530 308 L 530 606 Z" fill="#cfeaf1"/>
    <g fill="#f7f2e7">
      <circle cx="222" cy="108" r="11"/><circle cx="240" cy="100" r="15"/><circle cx="259" cy="108" r="10"/>
      <rect x="211" y="101" width="59" height="15" rx="7.5"/>
      <circle cx="358" cy="101" r="7"/><circle cx="369" cy="96" r="10"/><circle cx="381" cy="101" r="7"/>
      <rect x="352" y="99" width="36" height="9" rx="4.5"/>
    </g>

    <circle cx="486" cy="104" r="98" fill="none" stroke="#f4c95d" stroke-width="4" stroke-dasharray="2.5 12" stroke-linecap="round"/>
    <circle cx="486" cy="104" r="84" fill="#f4c95d"/>
    <circle cx="486" cy="104" r="84" fill="url(#${id('halftone')})" opacity=".42"/>

    <!-- page-margin ornaments -->
    <path d="${sparkleD(410, 42, 11)}" fill="#ff6b4a"/>
    <path d="${sparkleD(570, 36, 8)}" fill="#0b7a80"/>
    <path d="${sparkleD(42, 254, 9)}" fill="#f4c95d"/>
    <path d="${sparkleD(566, 252, 8)}" fill="#ff6b4a"/>
    <circle cx="392" cy="24" r="2.4" fill="#ff6b4a"/>
    <circle cx="580" cy="120" r="2.2" fill="#0b7a80"/>
    <circle cx="28" cy="280" r="2.1" fill="#16313c"/>
    <circle cx="576" cy="288" r="2.4" fill="#f4c95d"/>
    <circle cx="46" cy="308" r="14" fill="none" stroke="#0b7a80" stroke-width="3" opacity=".8"/>
    <path d="${arcAt(46, 308, 14, 198, 250)}" fill="none" stroke="#0b7a80" stroke-width="3" stroke-linecap="round"/>
    <circle cx="68" cy="338" r="5.5" fill="#cfeaf1" stroke="#0b7a80" stroke-width="2.4"/>
    <circle cx="556" cy="372" r="9" fill="none" stroke="#ff6b4a" stroke-width="2.8"/>
    <circle cx="569" cy="396" r="4" fill="#ff6b4a"/>
    <circle cx="548" cy="430" r="5" fill="none" stroke="#0b7a80" stroke-width="2.2"/>
  </g>

  <!-- ============ editorial layer ============ -->
  <g class="wa-editorial">
    <rect x="28" y="26" width="154" height="29" rx="14.5" fill="#16313c"/>
    <circle cx="42" cy="40.5" r="3.4" fill="#ff6b4a"/>
    <text x="51" y="43.8" class="wa-badge-text">FUZZY WASH · No. 01</text>
    <text x="27" y="93" class="wa-headline">clean,</text>
    <text x="27" y="125" class="wa-headline">by feel<tspan fill="#ff6b4a">.</tspan></text>
    <text x="588" y="216" text-anchor="end" class="wa-side-label">40° COTTON</text>
    <path d="M 534 225 L 588 225" fill="none" stroke="#16313c" stroke-width="1.4" opacity=".28"/>
  </g>

  <!-- ============ wavy ground band ============ -->
  <g class="wa-ground">
    <path d="${waveD(-40, 640, 621, 14, 170, 690, true)}" fill="#0b7a80"/>
    <path d="${waveD(-40, 640, 637, 9, 130, 690, true)}" fill="#0d888e"/>
    <g fill="none" stroke="#f7f2e7" stroke-width="2.6" opacity=".7">
      <circle cx="42" cy="640" r="10"/><circle cx="62" cy="658" r="4.5"/>
    </g>
    <g fill="#f7f2e7" opacity=".72">
      <circle cx="552" cy="638" r="7.5"/><circle cx="534" cy="660" r="3.4"/>
    </g>
    <path d="${sparkleD(134, 655, 7)}" fill="#f4c95d"/>
    <path d="${sparkleD(466, 651, 6)}" fill="#f4c95d"/>
    <text x="300" y="659" text-anchor="middle" class="wa-tagline">A LITTLE FUZZ, A LOT OF CLEAN.</text>
  </g>

  <!-- finish aura sits behind the machine -->
  <circle class="wa-finish-aura" cx="300" cy="402" r="245" fill="url(#${id('glow')})"/>

  <!-- ============ the washer ============ -->
  <g class="wa-machine">
    <rect x="112" y="140" width="404" height="468" rx="52" fill="#16313c"/>
    <rect x="98" y="128" width="404" height="468" rx="52" fill="#fbf6ec" stroke="#16313c" stroke-width="6"/>
    <path d="M 114 276 L 114 514" fill="none" stroke="#eee4d1" stroke-width="5" stroke-linecap="round"/>

    <!-- control panel -->
    <g class="wa-panel">
      <rect x="120" y="148" width="360" height="90" rx="28" fill="#16313c"/>

      <g class="wa-dial">
        <g class="wa-dial-ticks" stroke="#cfeaf1" stroke-width="2.2" stroke-linecap="round" opacity=".5">${dialTicks}</g>
        <circle cx="170" cy="190" r="24.5" fill="#f7f2e7"/>
        <circle cx="170" cy="190" r="19" fill="none" stroke="#16313c" stroke-width="1.2" opacity=".18"/>
        <g transform="rotate(-38 170 190)">
          <line x1="170" y1="187" x2="170" y2="171" stroke="#ff6b4a" stroke-width="5" stroke-linecap="round"/>
        </g>
        <circle cx="170" cy="190" r="4.6" fill="#16313c"/>
        <circle cx="170" cy="190" r="2.1" fill="#f4c95d"/>
      </g>
      <text x="170" y="231.5" text-anchor="middle" class="wa-panel-cap">PROGRAM</text>

      <g class="wa-display">
        <rect x="214" y="160" width="174" height="58" rx="13" fill="#0a2830" stroke="#2d5560" stroke-width="2.4"/>
        <rect x="216.2" y="162.2" width="169.6" height="53.6" rx="10.8" fill="url(#${id('scan')})"/>
        <text class="wa-led-label wa-led-label--time" x="227" y="176.5">WASH TIME</text>
        <text class="wa-led-label wa-led-label--done" x="227" y="176.5">ALL DONE · FRESH</text>
        <circle class="wa-led-dot" cx="375" cy="173.5" r="3" fill="#ff6b4a"/>
        <text class="wa-led-approx" x="226.5" y="206">≈</text>
        <text class="wa-led-digits" x="243" y="207">25.0</text>
        <text class="wa-led-unit" x="376.5" y="206.5" text-anchor="end">min</text>
      </g>

      <g class="wa-btn wa-btn--start">
        <circle cx="415" cy="190" r="15.5" fill="#ff6b4a"/>
        <path class="wa-icon-play" d="M 410 182.5 L 410 197.5 L 423.5 190 Z" fill="#f7f2e7"/>
        <g class="wa-icon-pause">
          <rect x="409.5" y="182.5" width="4.8" height="15" rx="1.6" fill="#f7f2e7"/>
          <rect x="416.2" y="182.5" width="4.8" height="15" rx="1.6" fill="#f7f2e7"/>
        </g>
      </g>
      <g class="wa-btn wa-btn--rinse">
        <circle cx="452" cy="190" r="15.5" fill="#f7f2e7"/>
        <path d="M 452 180.6 C 454.5 185 458.4 188 458.4 192.3 C 458.4 196.2 455.5 198.9 452 198.9 C 448.5 198.9 445.6 196.2 445.6 192.3 C 445.6 188 449.5 185 452 180.6 Z" fill="#0b7a80"/>
        <path d="M 449.2 192.5 Q 449.3 195.2 451.8 196.3" fill="none" stroke="#f7f2e7" stroke-width="1.8" stroke-linecap="round"/>
      </g>
      <text x="433.5" y="231.5" text-anchor="middle" class="wa-panel-cap">FUZZY</text>
    </g>

    <!-- porthole door -->
    <g class="wa-door">
      <circle cx="300" cy="402" r="150" fill="#f1e7d3" stroke="#16313c" stroke-width="6"/>
      <circle cx="300" cy="402" r="143.5" fill="none" stroke="#ddcfb4" stroke-width="1.6"/>
      <g class="wa-bezel-dots" fill="#16313c" opacity=".24">${bezelDots}</g>
      <circle cx="300" cy="402" r="137" fill="none" stroke="#e2d4ba" stroke-width="6.5"/>
      <circle class="wa-progress-ring" cx="300" cy="402" r="137" pathLength="100" fill="none" stroke="#ff6b4a" stroke-width="6.5" stroke-linecap="round" transform="rotate(-90 300 402)"/>
      <circle cx="300" cy="402" r="121.5" fill="none" stroke="#16313c" stroke-width="9"/>
      <circle cx="300" cy="402" r="114" fill="#dff1f4"/>

      <g clip-path="url(#${id('glass')})">
        <g class="wa-water-lift">
          <g class="wa-wave-track wa-wave-track--back">
            <path d="${waveBack}" fill="#a9dee5"/>
            <path class="wa-water-mud wa-water-mud--soft" d="${waveBack}" fill="#8a5a36"/>
          </g>
          <g class="wa-wave-track wa-wave-track--front">
            <path d="${waveFront}" fill="#3ea5ac"/>
            <path class="wa-water-mud" d="${waveFront}" fill="#8a5a36"/>
            <path class="wa-water-oil" d="${waveFront}" fill="#e9b94f"/>
            <path d="${waveFrontLine}" fill="none" stroke="#f7f2e7" stroke-width="2.4" opacity=".5" stroke-linecap="round"/>
          </g>

          <g class="wa-oil wa-oil-slick">
            <ellipse cx="246" cy="386" rx="24" ry="7" fill="#f4c95d" opacity=".55"/>
            <ellipse cx="246" cy="386" rx="24" ry="7" fill="none" stroke="#ff6b4a" stroke-width="2.2"/>
            <ellipse cx="246" cy="386" rx="13" ry="3.6" fill="none" stroke="#f7f2e7" stroke-width="1.8" opacity=".8"/>
            <ellipse cx="368" cy="382" rx="15" ry="4.5" fill="#f4c95d" opacity=".5"/>
            <ellipse cx="368" cy="382" rx="15" ry="4.5" fill="none" stroke="#ff6b4a" stroke-width="2"/>
          </g>

          <g class="wa-foam">${foam}</g>
        </g>

        <g class="wa-flecks">${flecks}</g>

        <g class="wa-clothes-spin">
          <!-- coral tee with a smiling sun print -->
          <g transform="translate(268 433) rotate(-7) scale(.84)">
            <g clip-path="url(#${id('shirt')})">
              <path d="${SHIRT}" fill="#ff6b4a"/>
              <g transform="translate(0 9)">
                <g fill="none" stroke="#f4c95d" stroke-width="2.6" stroke-linecap="round">
                  <line x1="0" y1="-16.5" x2="0" y2="-21"/>
                  <line x1="11.7" y1="-11.7" x2="14.8" y2="-14.8"/>
                  <line x1="16.5" y1="0" x2="21" y2="0"/>
                  <line x1="11.7" y1="11.7" x2="14.8" y2="14.8"/>
                  <line x1="0" y1="16.5" x2="0" y2="21"/>
                  <line x1="-11.7" y1="11.7" x2="-14.8" y2="14.8"/>
                  <line x1="-16.5" y1="0" x2="-21" y2="0"/>
                  <line x1="-11.7" y1="-11.7" x2="-14.8" y2="-14.8"/>
                </g>
                <circle r="13" fill="#f4c95d"/>
                <circle cx="-4.3" cy="-2" r="1.45" fill="#16313c"/>
                <circle cx="4.3" cy="-2" r="1.45" fill="#16313c"/>
                <path d="M -4 3.2 Q 0 6.2 4 3.2" fill="none" stroke="#16313c" stroke-width="1.7" stroke-linecap="round"/>
                <circle cx="-7.3" cy="1.6" r="1.7" fill="#ffb39d" opacity=".85"/>
                <circle cx="7.3" cy="1.6" r="1.7" fill="#ffb39d" opacity=".85"/>
              </g>
              <path d="M -15 35.5 Q -10 31.5 -5 35.5 T 5 35.5 T 15 35.5" fill="none" stroke="#f7f2e7" stroke-width="2.3" stroke-linecap="round" opacity=".85"/>
              <path d="M -21 12 Q -19 20 -21 27" fill="none" stroke="#e4553a" stroke-width="2.4" stroke-linecap="round"/>
              <path d="M 20 22 Q 18 30 19 36" fill="none" stroke="#e4553a" stroke-width="2.4" stroke-linecap="round"/>
            </g>
            <path d="${SHIRT}" fill="none" stroke="#16313c" stroke-width="4.2" stroke-linejoin="round"/>
            <path d="M -12.5 -27.5 Q 0 -14 12.5 -27.5" fill="none" stroke="#f7f2e7" stroke-width="4.4" stroke-linecap="round"/>
            <g clip-path="url(#${id('shirt')})">
              <g class="wa-mud">
                <g transform="translate(14 27) rotate(24) scale(.52)">${splatMarkup()}</g>
                <g transform="translate(-42 -8) rotate(-18) scale(.42)">${splatMarkup()}</g>
              </g>
              <g class="wa-oil">
                <g transform="translate(-22 21) rotate(-18) scale(.7)">${oilDropMarkup()}</g>
                <g transform="translate(33 -8) rotate(20) scale(.5)">${oilDropMarkup()}</g>
              </g>
              <g class="wa-clean-glint">
                <path d="${sparkleD(-17, -15, 5.2)}" fill="#f7f2e7"/>
                <path d="${sparkleD(28, 17, 4.2)}" fill="#f7f2e7"/>
              </g>
            </g>
          </g>

          <!-- teal sock -->
          <g transform="translate(343 432) rotate(20) scale(.74)">
            <g clip-path="url(#${id('sock')})">
              <path d="${SOCK}" fill="#0b7a80"/>
              <circle cx="37" cy="38" r="20" fill="#f4c95d"/>
              <circle cx="-28" cy="40" r="18" fill="#f4c95d"/>
              <rect x="-42" y="-15" width="84" height="5" fill="#f7f2e7"/>
              <rect x="-42" y="-6" width="84" height="5" fill="#f7f2e7"/>
              <path d="M -35 -44 L 0 -44 Q 3 -44 3 -39 L 3.7 -31 L -35 -31 Z" fill="#f7f2e7"/>
            </g>
            <path d="${SOCK}" fill="none" stroke="#16313c" stroke-width="4.2" stroke-linejoin="round"/>
            <path d="M -35 -31 L 3.7 -31" fill="none" stroke="#16313c" stroke-width="3" stroke-linecap="round"/>
            <g clip-path="url(#${id('sock')})">
              <g class="wa-mud">
                <g transform="translate(12 24) rotate(18) scale(.46)">${splatMarkup()}</g>
              </g>
              <g class="wa-oil">
                <g transform="translate(-14 2) rotate(-12) scale(.58)">${oilDropMarkup()}</g>
              </g>
              <g class="wa-clean-glint"><path d="${sparkleD(14, -18, 4.6)}" fill="#f7f2e7"/></g>
            </g>
          </g>

          <!-- sunny sock -->
          <g transform="translate(322 472) rotate(-28) scale(.62)">
            <g clip-path="url(#${id('sock')})">
              <path d="${SOCK}" fill="#f4c95d"/>
              <circle cx="37" cy="38" r="20" fill="#ff6b4a"/>
              <circle cx="-28" cy="40" r="18" fill="#ff6b4a"/>
              <rect x="-42" y="-15" width="84" height="5" fill="#f7f2e7"/>
              <rect x="-42" y="-6" width="84" height="5" fill="#f7f2e7"/>
              <path d="M -35 -44 L 0 -44 Q 3 -44 3 -39 L 3.7 -31 L -35 -31 Z" fill="#f7f2e7"/>
            </g>
            <path d="${SOCK}" fill="none" stroke="#16313c" stroke-width="4.2" stroke-linejoin="round"/>
            <path d="M -35 -31 L 3.7 -31" fill="none" stroke="#16313c" stroke-width="3" stroke-linecap="round"/>
            <g clip-path="url(#${id('sock')})">
              <g class="wa-mud">
                <g transform="translate(10 24) rotate(14) scale(.44)">${splatMarkup()}</g>
              </g>
              <g class="wa-oil">
                <g transform="translate(-10 0) rotate(-8) scale(.5)">${oilDropMarkup()}</g>
              </g>
              <g class="wa-clean-glint"><path d="${sparkleD(12, -16, 4.2)}" fill="#f7f2e7"/></g>
            </g>
          </g>
        </g>

        <g class="wa-bubbles">${bubbles}</g>

        <!-- a few mud / oil marks smeared on the glass itself -->
        <g class="wa-glass-mud wa-mud">
          <g transform="translate(232 472) rotate(-16) scale(.55)">${splatMarkup()}</g>
          <g transform="translate(384 448) rotate(32) scale(.42)">${splatMarkup()}</g>
          <g transform="translate(222 342) rotate(12) scale(.36)">${splatMarkup()}</g>
        </g>
        <g class="wa-glass-oil wa-oil">
          <g transform="translate(244 320) rotate(-10) scale(.55)">${oilDropMarkup()}</g>
          <g transform="translate(374 328) rotate(15) scale(.44)">${oilDropMarkup()}</g>
        </g>

        <circle class="wa-finish-water" cx="300" cy="402" r="114" fill="#ffffff"/>
      </g>

      <circle cx="300" cy="402" r="114" fill="none" stroke="#16313c" stroke-width="5.5"/>

      <g class="wa-glass-shine">
        <path d="${arcAt(300, 402, 95, 202, 247)}" fill="none" stroke="#f7f2e7" stroke-width="8" stroke-linecap="round" opacity=".72"/>
        <path d="${arcAt(300, 402, 95, 55, 71)}" fill="none" stroke="#f7f2e7" stroke-width="4.5" stroke-linecap="round" opacity=".4"/>
        <circle cx="252" cy="316" r="3.2" fill="#f7f2e7" opacity=".8"/>
      </g>
      <path d="${arcAt(300, 402, 145.5, 206, 231)}" fill="none" stroke="#f7f2e7" stroke-width="3" stroke-linecap="round" opacity=".55"/>
    </g>

    <g class="wa-brand">
      <rect x="234" y="566" width="132" height="21" rx="10.5" fill="#16313c"/>
      <text x="300" y="580.5" text-anchor="middle" class="wa-brand-text">FUZZY CONTROL</text>
      <circle cx="125" cy="576" r="2.3" fill="#16313c" opacity=".28"/>
      <circle cx="475" cy="576" r="2.3" fill="#16313c" opacity=".28"/>
    </g>
    <rect x="150" y="588" width="74" height="17" rx="8.5" fill="#16313c"/>
    <rect x="376" y="588" width="74" height="17" rx="8.5" fill="#16313c"/>
  </g>

  <!-- ============ finished: sparkles + seal ============ -->
  <g class="wa-finish">
    ${finishSparkleMarkup}
    <g transform="translate(462 272) rotate(-10)">
      <g class="wa-seal">
        <circle r="42" fill="#f4c95d" stroke="#16313c" stroke-width="5"/>
        <circle r="33.5" fill="none" stroke="#16313c" stroke-width="2.2" stroke-dasharray="2 5" stroke-linecap="round"/>
        <path d="${sparkleD(0, -18, 5.5)}" fill="#ff6b4a"/>
        <text x="0" y="-2.5" text-anchor="middle" class="wa-seal-small">ALL</text>
        <text x="0" y="15.5" text-anchor="middle" class="wa-seal-big">CLEAN!</text>
      </g>
    </g>
  </g>
</svg>`;
  }

  /* ------------------------------------------------------------------ */
  /* mount / controller                                                  */
  /* ------------------------------------------------------------------ */
  var instanceSeq = 0;
  var mountedRoots = (typeof WeakMap === 'function') ? new WeakMap() : null;

  function mount(container, initial) {
    if (typeof document === 'undefined') throw new Error('WasherArt.mount() needs a DOM');
    var host = typeof container === 'string' ? document.querySelector(container) : container;
    if (!host || host.nodeType !== 1) throw new TypeError('WasherArt.mount(container): container element not found');

    if (mountedRoots && mountedRoots.has(host)) {
      var prev = mountedRoots.get(host);
      if (prev && prev.destroy) { try { prev.destroy(); } catch (e) {} }
    }

    ensureStyles();

    var uid = 'wa' + (++instanceSeq);
    var state = {
      sludge: DEFAULTS.sludge, grease: DEFAULTS.grease, time: DEFAULTS.time,
      progress: DEFAULTS.progress, running: DEFAULTS.running, finished: DEFAULTS.finished
    };
    var rootEl = document.createElement('div');
    rootEl.className = 'wa-root is-idle';
    rootEl.setAttribute('role', 'img');
    rootEl.setAttribute('aria-label', '滚筒洗衣机插画：圆窗里有水波、翻滚的衣物与泡泡，LED 屏显示预计洗涤时间。');
    rootEl.innerHTML = buildMarkup(uid);

    var digitsEl = rootEl.querySelector('.wa-led-digits');
    var svgEl = rootEl.querySelector('svg');
    var destroyed = false;

    /* last written values — guards against redundant style writes on rAF */
    var last = { sludge: -1, grease: -1, progress: -1, running: null, finished: null, time: '' };

    function apply() {
      if (destroyed) return;
      var s = state;
      if (s.sludge !== last.sludge) {
        last.sludge = s.sludge;
        rootEl.style.setProperty('--sludge', (s.sludge / 100).toFixed(4));
      }
      if (s.grease !== last.grease) {
        last.grease = s.grease;
        rootEl.style.setProperty('--grease', (s.grease / 100).toFixed(4));
      }
      if (s.progress !== last.progress) {
        last.progress = s.progress;
        rootEl.style.setProperty('--progress', s.progress.toFixed(4));
      }
      if (s.running !== last.running || s.finished !== last.finished) {
        last.running = s.running;
        last.finished = s.finished;
        rootEl.classList.toggle('is-running', s.running);
        rootEl.classList.toggle('is-idle', !s.running);
        rootEl.classList.toggle('is-finished', s.finished);
      }
      var t = fmtTime(s.time);
      if (t !== last.time) {
        last.time = t;
        if (digitsEl) digitsEl.textContent = t;
      }
    }

    function setState(patch) {
      if (destroyed || !patch || typeof patch !== 'object') return api;
      var changed = false, v;

      if (patch.sludge !== undefined && patch.sludge !== null) {
        v = toNum(patch.sludge);
        if (isFinite(v)) { v = clamp(v, 0, 100); if (v !== state.sludge) { state.sludge = v; changed = true; } }
      }
      if (patch.grease !== undefined && patch.grease !== null) {
        v = toNum(patch.grease);
        if (isFinite(v)) { v = clamp(v, 0, 100); if (v !== state.grease) { state.grease = v; changed = true; } }
      }
      if (patch.time !== undefined && patch.time !== null) {
        v = toNum(patch.time);
        if (isFinite(v)) { v = clamp(v, 0, 60); if (v !== state.time) { state.time = v; changed = true; } }
      }
      if (patch.progress !== undefined && patch.progress !== null) {
        v = toNum(patch.progress);
        if (isFinite(v)) { v = clamp(v, 0, 1); if (v !== state.progress) { state.progress = v; changed = true; } }
      }
      if (patch.running !== undefined && patch.running !== null) {
        v = !!patch.running;
        if (v !== state.running) { state.running = v; changed = true; }
      }
      if (patch.finished !== undefined && patch.finished !== null) {
        v = !!patch.finished;
        if (v !== state.finished) { state.finished = v; changed = true; }
      }
      if (changed) apply();
      return api;
    }

    function getState() {
      return {
        sludge: state.sludge, grease: state.grease, time: state.time,
        progress: state.progress, running: state.running, finished: state.finished
      };
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      if (rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
      if (mountedRoots && mountedRoots.get(host) === api) mountedRoots.delete(host);
    }

    var api = {
      root: rootEl,
      el: rootEl,
      svg: svgEl,
      setState: setState,
      getState: getState,
      destroy: destroy
    };

    host.appendChild(rootEl);
    apply();
    if (mountedRoots) mountedRoots.set(host, api);
    if (initial && typeof initial === 'object') setState(initial);
    return api;
  }

  return {
    version: VERSION,
    defaults: { sludge: DEFAULTS.sludge, grease: DEFAULTS.grease, time: DEFAULTS.time, progress: DEFAULTS.progress, running: DEFAULTS.running, finished: DEFAULTS.finished },
    mount: mount,
    formatTime: fmtTime
  };
});
