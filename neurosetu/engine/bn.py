"""Noisy-OR Bayesian network over four causes (AD, FTD, Vascular, Treatable). Exact inference over all 2^4 = 16 combinations.
Port of src/engine/bnEngine.ts."""
from __future__ import annotations
import math
from dataclasses import dataclass, field
from .model import MODEL, Model, N_EFF, CAUSE_IDS
from .dist import mulberry32, beta_draw, quantile

def clip(p: float) -> float: return min(0.999, max(0.001, p))

@dataclass
class Overrides:
    prior_scale: dict = field(default_factory=dict)   # {"AD": 1.5}
    cpt: dict = field(default_factory=dict)           # "finding.cause", "finding.bg" or "prior.cause"

@dataclass
class Params:
    prior: dict
    cells: dict   # finding id -> {"alone": {cause: p}, "bg": p}

def mean_params(m: Model, band: str, ov: Overrides | None = None) -> Params:
    ov = ov or Overrides()
    prior = {c.id: clip(ov.cpt.get(f"prior.{c.id}", c.prior[band].p * ov.prior_scale.get(c.id, 1))) for c in m.causes}
    cells = {}
    for f in m.findings:
        alone = {c.id: clip(ov.cpt.get(f"{f.id}.{c.id}", f.cells[c.id].p)) for c in m.causes}
        cells[f.id] = {"alone": alone, "bg": clip(ov.cpt.get(f"{f.id}.bg", f.background.p))}
    return Params(prior, cells)

def _n_of(cell) -> float: return cell.n if cell.n is not None else N_EFF[cell.level]

def sample_params(m: Model, band: str, rng, ov: Overrides | None = None) -> Params:
    """One imagined version of every table number, drawn from a Beta curve whose width depends on the evidence tier."""
    base = mean_params(m, band, ov)
    draw = lambda p, n: clip(beta_draw(max(0.02, p * n), max(0.02, (1 - p) * n), rng))
    prior = {c.id: draw(base.prior[c.id], _n_of(c.prior[band])) for c in m.causes}
    cells = {}
    for f in m.findings:
        alone = {c.id: draw(base.cells[f.id]["alone"][c.id], _n_of(f.cells[c.id])) for c in m.causes}
        cells[f.id] = {"alone": alone, "bg": draw(base.cells[f.id]["bg"], _n_of(f.background))}
    return Params(prior, cells)

def p_finding(m: Model, params: Params, fid: str, state: int) -> float:
    """Noisy-OR: chance the finding is present given which causes are present (bitmask over m.causes)."""
    row = params.cells[fid]
    miss = 1 - row["bg"]
    for i, c in enumerate(m.causes):
        if state & (1 << i):
            miss *= 1 - max(0.0, 1 - (1 - row["alone"][c.id]) / (1 - row["bg"]))
    return 1 - miss

def joint(m: Model, params: Params, hard: dict | None = None, soft: dict | None = None) -> list[float]:
    """Posterior over the 16 combinations of causes. Unknown findings are left out (= summed over both answers).
    Hard evidence: True/False. Soft evidence q = chance the finding is present (virtual evidence)."""
    hard, soft = hard or {}, soft or {}
    S = 1 << len(m.causes)
    p = []
    for s in range(S):
        w = 1.0
        for i, c in enumerate(m.causes):
            q = params.prior[c.id]; w *= q if s & (1 << i) else 1 - q
        for fid, v in hard.items():
            if fid not in params.cells: continue
            pf = p_finding(m, params, fid, s); w *= pf if v else 1 - pf
        for fid, q in soft.items():
            if fid not in params.cells or fid in hard: continue
            pf = p_finding(m, params, fid, s); w *= q * pf + (1 - q) * (1 - pf)
        p.append(w)
    z = sum(p)
    return [x / z for x in p]

def marginals(m: Model, j: list[float]) -> dict:
    return {c.id: sum(j[s] for s in range(len(j)) if s & (1 << i)) for i, c in enumerate(m.causes)}

def none_prob(j: list[float]) -> float: return j[0]

def _range(xs, mu):
    s = sorted(xs)
    return {"mean": mu, "lo": min(mu, quantile(s, 0.05)), "hi": max(mu, quantile(s, 0.95))}

def infer_posterior(m: Model, band: str, hard=None, soft=None, draws: int = 300, seed: int = 7, overrides: Overrides | None = None) -> dict:
    """Posterior chance of each cause with a 90% range. Point value = table as written; the range = redraw every table number `draws` times."""
    hard, soft = hard or {}, soft or {}
    rng = mulberry32(seed)
    j0 = joint(m, mean_params(m, band, overrides), hard, soft)
    mean, mean_none = marginals(m, j0), none_prob(j0)
    per = {c.id: [] for c in m.causes}; none = []
    for _ in range(draws):
        j = joint(m, sample_params(m, band, rng, overrides), hard, soft)
        mg = marginals(m, j)
        for c in m.causes: per[c.id].append(mg[c.id])
        none.append(none_prob(j))
    known = set(hard) | set(soft)
    return {"causes": {c.id: _range(per[c.id], mean[c.id]) for c in m.causes}, "none": _range(none, mean_none),
            "unknown": [f.id for f in m.findings if f.id not in known], "evidence_count": len(known)}

# ---------------- graph logic: d-separation against numeric independence ----------------
def model_dag(m: Model) -> dict:
    nodes = [c.id for c in m.causes] + [f.id for f in m.findings]
    parents = {c.id: [] for c in m.causes}
    for f in m.findings: parents[f.id] = [c.id for c in m.causes]
    return {"nodes": nodes, "parents": parents}

def check_d_separation(dag: dict, x: str, y: str, z: list[str]) -> bool:
    """Moral ancestral graph test: keep ancestors of X, Y, Z; marry parents; drop directions; remove Z; look for a path."""
    keep = {x, y, *z}; stack = list(keep)
    while stack:
        n = stack.pop()
        for p in dag["parents"].get(n, []):
            if p not in keep: keep.add(p); stack.append(p)
    adj: dict[str, set] = {}
    def link(a, b):
        if a == b: return
        adj.setdefault(a, set()).add(b); adj.setdefault(b, set()).add(a)
    for n in keep:
        ps = [p for p in dag["parents"].get(n, []) if p in keep]
        for p in ps: link(n, p)
        for i in range(len(ps)):
            for k in range(i + 1, len(ps)): link(ps[i], ps[k])
    blocked = set(z)
    if x in blocked or y in blocked: return True
    seen, q = {x}, [x]
    while q:
        n = q.pop(0)
        if n == y: return False
        for nb in adj.get(n, ()):
            if nb not in seen and nb not in blocked: seen.add(nb); q.append(nb)
    return True

def joint_over(m: Model, params: Params, nodes: list[str]) -> list[float]:
    """Exact joint table over chosen binary nodes; others summed out. Index bit i = value of nodes[i]."""
    k = len(nodes); out = [0.0] * (1 << k)
    cidx = [next((i for i, c in enumerate(m.causes) if c.id == n), -1) for n in nodes]
    for s in range(1 << len(m.causes)):
        w = 1.0
        for i, c in enumerate(m.causes):
            q = params.prior[c.id]; w *= q if s & (1 << i) else 1 - q
        for a in range(1 << k):
            ok, wa = True, w
            for i in range(k):
                v = (a >> i) & 1
                if cidx[i] >= 0:
                    if bool(s & (1 << cidx[i])) != bool(v): ok = False; break
                else:
                    pf = p_finding(m, params, nodes[i], s); wa *= pf if v else 1 - pf
            if ok: out[a] += wa
    return out

def independence_gap(m: Model, params: Params, x: str, y: str, z: list[str]) -> float:
    nodes = [x, y, *z]; j = joint_over(m, params, nodes); gap = 0.0
    for zv in range(1 << len(z)):
        cell = lambda xv, yv: j[xv | (yv << 1) | (zv << 2)]
        pz = cell(0, 0) + cell(1, 0) + cell(0, 1) + cell(1, 1)
        if pz < 1e-12: continue
        for xv in (0, 1):
            for yv in (0, 1):
                pxy = cell(xv, yv) / pz; px = (cell(xv, 0) + cell(xv, 1)) / pz; py = (cell(0, yv) + cell(1, yv)) / pz
                gap = max(gap, abs(pxy - px * py))
    return gap

def _cond_prob(m, params, x, z: dict, y_fixed: str | None = None) -> float:
    ids = list(z); nodes = [x] + ([y_fixed] if y_fixed else []) + ids
    j = joint_over(m, params, nodes); num = den = 0.0
    off = 1 + (1 if y_fixed else 0)
    for a in range(len(j)):
        ok = all(bool((a >> (i + off)) & 1) == z[zid] for i, zid in enumerate(ids))
        if y_fixed and not ((a >> 1) & 1): ok = False
        if not ok: continue
        den += j[a]
        if a & 1: num += j[a]
    return num / den

def is_cause(i: str) -> bool: return i in CAUSE_IDS

def d_separation_report(m: Model, params: Params, x: str, y: str, given: dict | None = None) -> dict:
    given = given or {}; z = list(given); dag = model_dag(m)
    d_sep = check_d_separation(dag, x, y, z); gap = independence_gap(m, params, x, y, z)
    numeric = gap < 1e-9; explain = False; label = f"{x} and {y}"
    if is_cause(x) and is_cause(y) and z:
        before, after = _cond_prob(m, params, x, given), _cond_prob(m, params, x, given, y)
        explain = (not d_sep) and after < before - 1e-9
        text = (f"{label} are d-separated given [{', '.join(z)}] in the graph, and the numbers agree (gap {gap:.1e})." if d_sep else
                f"{label} are NOT d-separated given [{', '.join(z)}]: the shared finding links them. Explaining away: P({x} | evidence) = {before*100:.1f}%, but once {y} is also known to be present it falls to {after*100:.1f}%.")
    elif is_cause(x) and is_cause(y):
        text = f"{label} are independent before any evidence: no path joins them without a shared child. Graph and numbers agree (gap {gap:.1e}). Observe a shared finding to see explaining away."
    else:
        text = (f"{label} are d-separated given [{', '.join(z) or 'nothing'}]." if d_sep else f"{label} are connected given [{', '.join(z) or 'nothing'}] (numeric gap {gap:.2e}).")
    return {"query_pair": [x, y], "given": z, "d_separated": d_sep, "numerically_independent": numeric, "agree": d_sep == numeric,
            "explaining_away_active": explain, "max_gap": gap, "text": text}
