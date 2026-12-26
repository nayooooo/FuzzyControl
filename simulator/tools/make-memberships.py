import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.font_manager import FontProperties

FONT = r"C:/Windows/Fonts/msyh.ttc"
FONTB = r"C:/Windows/Fonts/msyhbd.ttc"
fp = FontProperties(fname=FONT)
fpb = FontProperties(fname=FONTB)

def tri(x, l, m, r, k=1.0):
    y = np.zeros_like(x, dtype=float)
    lft = (x > l) & (x < m)
    mid = (x == m)
    rgt = (x > m) & (x < r)
    y[lft] = k * (x[lft] - l) / (m - l)
    y[mid] = k
    y[rgt] = k * (r - x[rgt]) / (r - m)
    return y

fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12, 5.5), dpi=150,
                              gridspec_kw={"width_ratios": [1.05, 1.35]})
fig.patch.set_facecolor("#fffdf6")

ink = "#16313c"
grey = "#8a9ba0"

# ---------- left: inputs ----------
x = np.linspace(0, 100, 801)
sets1 = [("SD", -1, 0, 50, "#0b7a80"), ("MD", 0, 50, 100, "#dfaa2e"), ("LD", 50, 100, 101, "#ff6b4a")]
for code, l, m, r, col in sets1:
    y = tri(x, l, m, r)
    ax1.fill_between(x, 0, y, color=col, alpha=0.13, linewidth=0)
    ax1.plot(x, y, color=col, linewidth=2.6, solid_capstyle="round")
    if code == "SD":
        ax1.text(2, 1.06, "SD 少泥", color=col, fontproperties=fpb, fontsize=11.5, ha="left")
    elif code == "MD":
        ax1.text(50, 1.06, "MD 中泥", color=col, fontproperties=fpb, fontsize=11.5, ha="center")
    else:
        ax1.text(98, 1.06, "LD 多泥", color=col, fontproperties=fpb, fontsize=11.5, ha="right")
ax1.set_xlim(0, 100); ax1.set_ylim(0, 1.22)
ax1.set_xticks([0, 25, 50, 75, 100]); ax1.set_yticks([0, 0.5, 1])
ax1.set_xlabel("污泥 sludge / 油脂 grease", fontproperties=fp, fontsize=11.5, color=ink, labelpad=6)
ax1.set_ylabel("隶属度  μ", fontproperties=fp, fontsize=11.5, color=ink, labelpad=6)
ax1.set_title("输入：三档三角隶属函数", fontproperties=fpb, fontsize=14, color=ink, loc="left", pad=12)

# ---------- right: output ----------
x2 = np.linspace(0, 60, 801)
sets2 = [("VS", -1, 0, 10, "#0b7a80"), ("S", 0, 10, 25, "#2e95a0"), ("M", 10, 25, 40, "#dfaa2e"), ("L", 25, 40, 60, "#f08a4b"), ("VL", 40, 60, 61, "#ff6b4a")]
for code, l, m, r, col in sets2:
    y = tri(x2, l, m, r)
    ax2.fill_between(x2, 0, y, color=col, alpha=0.12, linewidth=0)
    ax2.plot(x2, y, color=col, linewidth=2.4, solid_capstyle="round")
    if code == "VS":
        ax2.text(1, 1.06, "VS", color=col, fontproperties=fpb, fontsize=11.5, ha="left")
    elif code == "VL":
        ax2.text(59, 1.06, "VL", color=col, fontproperties=fpb, fontsize=11.5, ha="right")
    else:
        ax2.text(m, 1.06, code, color=col, fontproperties=fpb, fontsize=11.5, ha="center")
ax2.set_xlim(0, 60); ax2.set_ylim(0, 1.22)
ax2.set_xticks([0, 10, 20, 30, 40, 50, 60]); ax2.set_yticks([0, 0.5, 1])
ax2.set_xlabel("洗涤时间 time / min", fontproperties=fp, fontsize=11.5, color=ink, labelpad=6)
ax2.set_ylabel("隶属度  μ", fontproperties=fp, fontsize=11.5, color=ink, labelpad=6)
ax2.set_title("输出：五档洗涤时间模糊集", fontproperties=fpb, fontsize=14, color=ink, loc="left", pad=12)

for ax in (ax1, ax2):
    ax.set_facecolor("#fffdf6")
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    for side in ("left", "bottom"):
        ax.spines[side].set_color("#b7c4c4")
    ax.tick_params(colors=grey, labelsize=9.5, length=3, width=1)
    ax.grid(axis="y", color="#16313c", alpha=0.07, linewidth=1)
    ax.set_axisbelow(True)

fig.tight_layout(pad=1.6, w_pad=2.6)
out = r"E:/Agent/DSH/Projects/FuzzyControl/simulator/assets/diagrams/memberships.png"
fig.savefig(out, facecolor=fig.get_facecolor(), bbox_inches="tight")
print("saved", out)
