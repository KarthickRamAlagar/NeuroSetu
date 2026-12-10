"""Plots for one screening case (used by the PDF and the Colab notebook). White background, black text; colour only where it carries data."""
from __future__ import annotations
import numpy as np
from .engine.model import MODEL, REGIONS, CAUSE_LABEL, SLOW_CUT_LOG

INK, GREY, RED, BLUE = "#111111", "#9a9a9a", "#B2182B", "#0072B2"

def _plt():
    import matplotlib
    import matplotlib.pyplot as plt
    plt.rcParams.update({"font.size": 9.5, "axes.spines.top": False, "axes.spines.right": False, "axes.edgecolor": "#555", "axes.labelcolor": INK,
                         "xtick.color": INK, "ytick.color": INK, "figure.dpi": 110, "savefig.dpi": 200, "savefig.bbox": "tight"})
    return plt

def plot_stream(history: list, title: str, path: str):
    """Left: each 5 s epoch of log(theta/alpha). Right: how the live estimate pSlow settles."""
    plt = _plt(); t = [h["t"] for h in history]
    fig, ax = plt.subplots(1, 2, figsize=(9.6, 3.2))
    ax[0].plot(t, [h["log"] for h in history], color=GREY, lw=1, label="each 5 s epoch")
    ax[0].axhline(SLOW_CUT_LOG, color=INK, ls="--", lw=1); ax[0].text(t[-1], SLOW_CUT_LOG + 0.05, "cut-off (ratio 0.6)", ha="right", fontsize=8)
    ax[0].set_xlabel("seconds of recording"); ax[0].set_ylabel("log(theta/alpha)"); ax[0].set_title(title, fontsize=10, loc="left"); ax[0].legend(frameon=False, fontsize=8, loc="lower right")
    ax[1].plot(t, [h["p_slow"] for h in history], color=RED, lw=2); ax[1].set_ylim(0, 1.03)
    ax[1].set_xlabel("seconds of recording"); ax[1].set_ylabel("pSlow"); ax[1].set_title("Live estimate that the EEG is slowed", fontsize=10, loc="left")
    plt.tight_layout(); fig.savefig(path); plt.close(fig)

def plot_regions(z: dict, zs: dict, path: str):
    """Raw z-scores and the Markov-network smoothed z-scores for the five scalp regions."""
    plt = _plt(); x = np.arange(5); fig, ax = plt.subplots(figsize=(6.4, 3))
    ax.bar(x - 0.19, [z[r] for r in REGIONS], 0.36, color=GREY, label="raw z (against healthy controls)")
    ax.bar(x + 0.19, [zs[r] for r in REGIONS], 0.36, color=INK, label="smoothed by Markov network")
    for i, r in enumerate(REGIONS): ax.text(i + 0.19, zs[r] + 0.08, f"{zs[r]:.1f}", ha="center", fontsize=8, fontweight="bold")
    ax.axhline(0, color="#555", lw=0.8); ax.axhline(2, color="#555", ls=":", lw=0.8); ax.set_xticks(x); ax.set_xticklabels(REGIONS); ax.set_ylabel("z-score of log(theta/alpha)")
    ax.legend(frameon=False, fontsize=8, loc="upper right", bbox_to_anchor=(1, 1.18), ncol=2); plt.tight_layout(); fig.savefig(path); plt.close(fig)

def plot_posterior(post: dict, path: str, prior: dict | None = None):
    """Posterior probability of each cause (bar) with its 90% range (line)."""
    plt = _plt(); labels = [CAUSE_LABEL[c.id].split(" (")[0] for c in MODEL.causes] + ["None of these"]
    rs = [post["causes"][c.id] for c in MODEL.causes] + [post["none"]]
    m = np.array([r["mean"] for r in rs]); lo = m - np.array([r["lo"] for r in rs]); hi = np.array([r["hi"] for r in rs]) - m
    fig, ax = plt.subplots(figsize=(6.6, 2.9)); y = np.arange(len(rs))[::-1]
    ax.barh(y, m, color="#dcdcdc", height=0.55); ax.errorbar(m, y, xerr=[lo, hi], fmt="o", color=INK, capsize=4, ms=5)
    if prior:
        pm = [prior["causes"][c.id]["mean"] for c in MODEL.causes] + [prior["none"]["mean"]]
        ax.scatter(pm, y, marker="|", s=240, color=RED, zorder=4, label="before any evidence (prior)")
        ax.legend(frameon=False, fontsize=8, loc="lower center", bbox_to_anchor=(0.5, 1.0), ncol=1)
    for yy, v in zip(y, m): ax.text(1.02, yy, f"{v*100:.0f}%", va="center", fontweight="bold")
    ax.set_yticks(y); ax.set_yticklabels(labels); ax.set_xlim(0, 1.12); ax.set_xlabel("Posterior probability (bar) with 90% range (line)")
    plt.tight_layout(); fig.savefig(path); plt.close(fig)

def plot_decision(dec: dict, path: str):
    """Left: expected utility of each action. Right: net value of each further test (above zero = worth doing)."""
    plt = _plt(); fig, ax = plt.subplots(1, 2, figsize=(9.6, 3.0), gridspec_kw={"width_ratios": [1, 1.25]})
    acts = MODEL.actions; u = [dec["decision"]["utilities"][a.id] for a in acts]; best = dec["decision"]["best"]
    ax[0].barh(range(3), u, color=[INK if a.id == best else GREY for a in acts], height=0.55); ax[0].set_yticks(range(3)); ax[0].set_yticklabels([a.label for a in acts]); ax[0].invert_yaxis()
    lo_, hi_ = min(u + [0]), max(u + [0]); pad = (hi_ - lo_) * 0.12; ax[0].set_xlim(lo_ - pad, hi_ + pad * 2.2)
    for i, v in enumerate(u): ax[0].text(max(v, 0) + pad * 0.3, i, f"{v:.1f}", va="center", ha="left", fontsize=8.5, fontweight="bold")
    ax[0].axvline(0, color="#555", lw=0.8); ax[0].set_xlabel("Expected utility (points); black = best action")
    ts = [t for t in dec["tests"] if not t["done"]]; names = [t["label"].split(" (")[0].split(":")[0][:26] for t in ts]; net = [t["net"] for t in ts]
    ax[1].barh(range(len(ts)), net, color=[BLUE if n > 0 else GREY for n in net], height=0.55); ax[1].set_yticks(range(len(ts))); ax[1].set_yticklabels(names, fontsize=8.5); ax[1].invert_yaxis()
    ax[1].axvline(0, color=INK, lw=1); ax[1].set_xlabel("Net value of one more test = EVSI - cost - radiation - travel (points)")
    plt.tight_layout(); fig.savefig(path); plt.close(fig)

def plot_drivers(drivers: list, path: str):
    """Leave-one-out: how far each known finding moved its most affected cause."""
    plt = _plt()
    if not drivers: return False
    ds = drivers[:8]; fig, ax = plt.subplots(figsize=(6.4, 0.5 + 0.42 * len(ds)))
    names = []
    ids = {f.id: f.label for f in MODEL.findings}
    for d in ds: names.append(f"{ids.get(d['finding_id'], d['finding_id'])[:44]}  ({d['top_cause']})")
    v = [d["delta"][d["top_cause"]] * 100 for d in ds]
    ax.barh(range(len(ds)), v, color=[RED if x > 0 else BLUE for x in v], height=0.55); ax.set_yticks(range(len(ds))); ax.set_yticklabels(names, fontsize=8.5); ax.invert_yaxis()
    ax.axvline(0, color=INK, lw=1); ax.set_xlabel("Change in probability if this finding is removed (percentage points; red = it raised the cause)")
    plt.tight_layout(); fig.savefig(path); plt.close(fig); return True


# ------------------------------------------------------------------ brain, scalp and band pictures
REGION_PATCH = {"frontal": (250, 230, 150, 150, 0), "central": (450, 130, 90, 120, -12), "parietal": (610, 190, 105, 140, 10), "occipital": (770, 300, 70, 120, 0), "temporal": (470, 385, 170, 60, -10)}
_MID, _COOL, _WARM = np.array([247, 247, 243]), np.array([37, 99, 200]), np.array([220, 70, 20])

def log_rgb(v) -> np.ndarray:
    """Healthy (blue) -> cut-off (white) -> slowed (orange). Full blue 1.2 log-units below the cut-off, full orange 0.9 above it. Same scale as the web app."""
    v = np.asarray(v, float); t = np.where(v >= SLOW_CUT_LOG, np.minimum(1, (v - SLOW_CUT_LOG) / 0.9), -np.minimum(1, (SLOW_CUT_LOG - v) / 1.2))
    f = np.abs(t)[..., None]; tgt = np.where((t >= 0)[..., None], _WARM, _COOL)
    return (_MID + (tgt - _MID) * f) / 255.0

def diverge_rgb(d) -> np.ndarray:
    t = np.clip(np.asarray(d, float) / 1.4, -1, 1); f = np.abs(t)[..., None]; tgt = np.where((t >= 0)[..., None], _WARM, _COOL)
    return (_MID + (tgt - _MID) * f) / 255.0

def group_log_means(group: str = "control") -> dict:
    from .engine.stream import load_reference
    rows = [s for s in load_reference() if s["group"] == group]
    return {r: float(np.mean([np.log(s["ta"][r]) for s in rows])) for r in REGIONS}

def region_logs(eeg: dict | None) -> dict | None:
    """log(theta/alpha) of the five regions for this person, from eeg_stats_at."""
    if not eeg or not eeg.get("region_theta_alpha"): return None
    return {r: float(np.log(eeg["region_theta_alpha"][r])) for r in REGIONS}

def _is_aff(v, mode): return v > SLOW_CUT_LOG if mode == "slowing" else v > 0.7
def _tag(v, mode): return f"{v:+.2f}" if mode == "difference" else f"{'slowed' if v > SLOW_CUT_LOG else 'normal'} {v:+.2f}"

def plot_bands(bp: dict, path: str):
    plt = _plt(); tot = sum(bp.values()); names = list(bp); fig, ax = plt.subplots(figsize=(6.0, 2.4))
    ax.barh(range(len(names)), [bp[b] / tot * 100 for b in names], color=[RED if b in ("delta", "theta") else BLUE for b in names], height=0.6); ax.invert_yaxis()
    ax.set_yticks(range(len(names))); ax.set_yticklabels(names)
    for i, b in enumerate(names): ax.text(bp[b] / tot * 100 + 0.8, i, f"{bp[b] / tot * 100:.1f}%  ({bp[b]:.2f} uV^2)", va="center", fontsize=8.5)
    ax.set_xlabel("Share of total power (%), last 30 epochs; red = slow bands"); ax.set_xlim(0, max(bp[b] / tot * 100 for b in names) * 1.6)
    plt.tight_layout(); fig.savefig(path); plt.close(fig)

def plot_scalp(z: dict, zs: dict, path: str):
    """Top view of the head, five region nodes joined by the Markov-network edges. Red ring = z above 2."""
    plt = _plt(); from matplotlib.patches import Circle, Ellipse
    pos = {"frontal": (100, 46), "central": (100, 100), "temporal": (38, 100), "parietal": (100, 154), "occipital": (100, 206)}
    edges = [("frontal", "central"), ("frontal", "temporal"), ("central", "temporal"), ("central", "parietal"), ("temporal", "parietal"), ("temporal", "occipital"), ("parietal", "occipital")]
    fig, axs = plt.subplots(1, 2, figsize=(6.6, 3.4))
    for ax, vals, cap in zip(axs, (z, zs), ("raw z (against healthy controls)", "smoothed by Markov network")):
        ax.add_patch(Ellipse((100, 112), 176, 208, fill=False, ec="#9ca3af", lw=1.4))
        for a_, b_ in edges: ax.plot([pos[a_][0], pos[b_][0]], [pos[a_][1], pos[b_][1]], color="#9ca3af", lw=1.2, zorder=1)
        for r in REGIONS:
            v = vals[r]; t = max(-3, min(3, v)) / 3; col = (np.array([243, 244, 246]) + ((np.array([214, 120, 40]) if t >= 0 else np.array([96, 140, 200])) - np.array([243, 244, 246])) * abs(t)) / 255
            ax.add_patch(Circle(pos[r], 22, fc=col, ec=RED if v > 2 else "#4b5563", lw=2.6 if v > 2 else 1.1, zorder=3)); ax.text(pos[r][0], pos[r][1] - 2, f"{v:.1f}", ha="center", va="center", fontsize=9, fontweight="bold", zorder=4); ax.text(pos[r][0], pos[r][1] + 12, r, ha="center", va="center", fontsize=6.5, zorder=4)
        ax.set_xlim(0, 200); ax.set_ylim(228, 0); ax.set_aspect("equal"); ax.axis("off"); ax.set_title(cap, fontsize=9)
    fig.suptitle("Scalp regions, front of the head at the top; red ring = z above 2", fontsize=9, y=0.02); plt.tight_layout(); fig.savefig(path); plt.close(fig)

def plot_brain2d(this: dict, title_this: str, path: str):
    """Lateral brain, front on the left: healthy controls, this recording, difference. Red outline + 'slowed' mark regions above the cut-off."""
    plt = _plt(); from matplotlib.patches import Ellipse
    from matplotlib.image import imread
    from .paths import DATA
    img = imread(str(DATA / "assets" / "brain_lateral.png")); healthy = group_log_means("control"); diff = {r: this[r] - healthy[r] for r in REGIONS}
    fig, axs = plt.subplots(1, 3, figsize=(10.2, 3.3))
    for ax, vals, name, mode in zip(axs, (healthy, this, diff), ("Healthy controls", title_this, "Difference (this minus healthy)"), ("slowing", "slowing", "difference")):
        ax.imshow(img); n = 0
        for r, (cx, cy, rx, ry, rot) in REGION_PATCH.items():
            v = vals[r]; aff = _is_aff(v, mode); n += aff; col = log_rgb(v) if mode == "slowing" else diverge_rgb(v)
            ax.add_patch(Ellipse((cx, cy), 2 * rx, 2 * ry, angle=rot, fc=(*col, 0.86), ec=RED if aff else "#4b5d70", lw=2.6 if aff else 0.8, ls="-" if aff else "--"))
            ax.text(cx, cy - 8, r.capitalize(), ha="center", va="center", fontsize=6.6, fontweight="bold", color="#173b57", bbox=dict(boxstyle="round,pad=0.25", fc="white", ec=RED if aff else "#9fb0c3", lw=1.2 if aff else 0.6, alpha=0.96))
            ax.text(cx, cy + 22, _tag(v, mode), ha="center", va="center", fontsize=6, fontweight="bold", color=RED if aff else BLUE, bbox=dict(boxstyle="round,pad=0.15", fc="white", ec="none", alpha=0.9))
        ax.set_title(name, fontsize=9.5, loc="left"); ax.axis("off")
        msg = (f"{n} of 5 regions above the cut-off" if n else "all 5 regions below the cut-off") if mode == "slowing" else (f"{n} of 5 regions clearly higher" if n else "no clear difference")
        ax.text(450, 640, msg, ha="center", va="top", fontsize=8, fontweight="bold", color=RED if n else "#166534")
    plt.tight_layout(); fig.savefig(path); plt.close(fig)

_MESH = {}
def _mesh():
    if not _MESH:
        from .paths import DATA
        d = DATA / "brain"; pos = np.fromfile(d / "pos.f32", dtype="<f4").reshape(-1, 3); idx = np.fromfile(d / "idx.u32", dtype="<u4").reshape(-1, 3).astype(int)
        reg = np.fromfile(d / "region.u8", dtype="u1"); sulc = np.fromfile(d / "sulc.f32", dtype="<f4")
        a = np.zeros(len(pos)); cnt = np.zeros(len(pos))
        _MESH.update(pos=pos, idx=idx, reg=reg, sulc=sulc)
    return _MESH

def _smooth(vals_by_vertex, idx, iters=14):
    n = len(vals_by_vertex); a = vals_by_vertex.copy()
    e = np.concatenate([idx[:, [0, 1]], idx[:, [1, 0]], idx[:, [1, 2]], idx[:, [2, 1]], idx[:, [0, 2]], idx[:, [2, 0]]]); deg = np.bincount(e[:, 0], minlength=n)
    for _ in range(iters):
        s = np.zeros(n); np.add.at(s, e[:, 0], a[e[:, 1]]); a = (2 * a + s) / (deg + 2)
    return a

def plot_brain3d(this: dict, title_this: str, path: str, view: str = "left"):
    """Cortical surface (FreeSurfer fsaverage5), lateral view, with a pin and label on each region. Same colours as the web app."""
    plt = _plt(); from matplotlib.collections import PolyCollection
    m = _mesh(); pos, idx, reg, sulc = m["pos"], m["idx"], m["reg"], m["sulc"]; healthy = group_log_means("control"); diff = {r: this[r] - healthy[r] for r in REGIONS}
    sx, sy = (-pos[:, 1], pos[:, 2])    # screen x: front on the left (orig y is anterior); screen y: up
    tri = pos[idx]; nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); nrm /= (np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9)
    side = -1.0 if view == "left" else 1.0
    if (nrm[:, 0] * np.sign(tri[:, :, 0].mean(1) - 0.0)).mean() < 0: nrm = -nrm     # make normals point outward
    vis = nrm[:, 0] * side > 0.0; depth = tri[:, :, 0].mean(1) * side
    order = np.argsort(-depth[vis]); faces = idx[vis][order]; fn = nrm[vis][order]
    if view == "right": sxx = pos[:, 1]
    else: sxx = sx
    light = np.clip(fn @ np.array([side * 0.7, 0.3, 0.6]) , 0, 1); shade = 0.42 + 0.58 * light
    fig, axs = plt.subplots(1, 3, figsize=(10.2, 3.6))
    for ax, vals, name, mode in zip(axs, (healthy, this, diff), ("Healthy controls", title_this, "Difference (this minus healthy)"), ("slowing", "slowing", "difference")):
        v0 = np.array([vals[REGIONS[r]] for r in reg]); vv = _smooth(v0, idx); col = (log_rgb(vv) if mode == "slowing" else diverge_rgb(vv))
        base = (0.80 - 0.10 * np.clip(sulc, -1.2, 1.2) / 1.2)[:, None]; col = base * 0.12 + col * 0.88
        fc = col[faces].mean(1) * shade[:, None]
        polys = np.stack([sxx[faces], sy[faces]], axis=2); ax.add_collection(PolyCollection(polys, facecolors=np.clip(fc, 0, 1), edgecolors="none", linewidths=0))
        n = 0
        for r_i, r in enumerate(REGIONS):
            val = vals[r]; aff = _is_aff(val, mode); n += aff
            sel = np.where((reg == r_i) & (np.sign(pos[:, 0]) == side))[0]
            if not len(sel): continue
            cy, cz = pos[sel, 1].mean(), pos[sel, 2].mean(); lat = sel[np.abs(pos[sel, 0]) > 0.55 * np.abs(pos[sel, 0]).max()]
            b = lat[np.argmin((pos[lat, 1] - cy) ** 2 + (pos[lat, 2] - cz) ** 2)]; px, py = sxx[b], sy[b]
            ax.scatter([px], [py], s=22, color=RED if aff else BLUE, zorder=5, edgecolors="white", linewidths=0.6)
            ax.annotate(f"{r.capitalize()}\n{_tag(val, mode)}", (px, py), xytext=(px, py + 22), ha="center", va="bottom", fontsize=6.2, fontweight="bold", color=RED if aff else "#173b57", zorder=6,
                        bbox=dict(boxstyle="round,pad=0.25", fc="white", ec=RED if aff else BLUE, lw=1.2 if aff else 0.7, alpha=0.96), arrowprops=dict(arrowstyle="-", color="#334155", lw=0.7))
        ax.set_xlim(sxx.min() - 8, sxx.max() + 8); ax.set_ylim(sy.min() - 8, sy.max() + 28); ax.set_aspect("equal"); ax.axis("off"); ax.set_title(name, fontsize=9.5, loc="left")
        msg = (f"{n} of 5 regions slowed" if n else "no region slowed") if mode == "slowing" else (f"{n} of 5 regions clearly higher" if n else "no clear difference")
        ax.text(0.5, 0.0, msg, transform=ax.transAxes, ha="center", va="top", fontsize=8, fontweight="bold", color=RED if n else "#166534")
    fig.text(0.5, 0.005, "Average adult cortex template (fsaverage5); only the EEG colours differ. Not the person's own MRI.", ha="center", fontsize=7, color="#555")
    plt.tight_layout(rect=(0, 0.03, 1, 1)); fig.savefig(path); plt.close(fig)
