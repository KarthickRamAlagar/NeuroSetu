"""Netica-style decision layer: expected utility of each action, value of information of each test (EVSI, EVPI). Port of neticaEngine.ts."""
from __future__ import annotations
import math
from dataclasses import dataclass
from .bn import Overrides, Params, joint, marginals, mean_params, p_finding
from .model import Model, Test

DEFAULT_SETTINGS = {"points_per_thousand_inr": 3.0, "points_per_radiation": 1.5, "points_per_tier": 2.0, "facility_tier": 1}

def evaluate_actions(m: Model, post: dict) -> dict:
    """EU(a) = sum_c P(c|e) * benefit(c, a) + burden(a). Points, not money."""
    return {a.id: m.burden.get(a.id, 0) + sum(post[c.id] * m.benefit[c.id][a.id] for c in m.causes) for a in m.actions}

def decide(m: Model, j: list[float]) -> dict:
    u = evaluate_actions(m, marginals(m, j))
    srt = sorted(u.items(), key=lambda kv: -kv[1])
    spread = (srt[0][1] - srt[-1][1]) or 1
    return {"utilities": u, "best": srt[0][0], "runner_up": srt[1][0], "close_call": (srt[0][1] - srt[1][1]) / spread < 0.1}

def _entropy(p) -> float: return -sum(x * math.log2(x) for x in p if x > 0)

def compute_evsi(m: Model, params: Params, hard: dict, soft: dict, t: Test, st: dict | None = None) -> dict:
    """EVSI = E_Y[ max_d EU(d|Y) ] - max_d EU(d); then net of cost, radiation and travel penalties."""
    st = st or DEFAULT_SETTINGS
    j0 = joint(m, params, hard, soft); base = decide(m, j0); eu0 = base["utilities"][base["best"]]
    open_ = [f for f in t.findings if f not in hard and f not in soft and f in params.cells]
    cost = (t.cost_inr[0] + t.cost_inr[1]) / 2; travel = max(0, t.access - st["facility_tier"])
    penalty = cost / 1000 * st["points_per_thousand_inr"] + t.radiation * st["points_per_radiation"] + travel * st["points_per_tier"]
    head = {"test_id": t.id, "label": t.label, "cost_inr": cost, "radiation": t.radiation, "needs_travel": travel > 0}
    if not open_:
        return {**head, "evsi": 0.0, "change_prob": 0.0, "info_bits": 0.0, "net": -penalty, "done": True}
    h0 = _entropy(j0); ev = -eu0; change = 0.0; h_after = 0.0; S = len(j0)
    for o in range(1 << len(open_)):
        w = []; po = 0.0
        for s in range(S):
            l = 1.0
            for i, f in enumerate(open_):
                pf = p_finding(m, params, f, s); l *= pf if o & (1 << i) else 1 - pf
            w.append(j0[s] * l); po += w[s]
        if po <= 0: continue
        w = [x / po for x in w]
        d = decide(m, w)
        ev += po * d["utilities"][d["best"]]
        if d["best"] != base["best"]: change += po
        h_after += po * _entropy(w)
    return {**head, "evsi": max(0.0, ev), "change_prob": change, "info_bits": max(0.0, h0 - h_after), "net": max(0.0, ev) - penalty, "done": False}

def rank_tests(m: Model, band: str, hard: dict, soft: dict, st: dict | None = None, ov: Overrides | None = None) -> list[dict]:
    params = mean_params(m, band, ov)
    out = [compute_evsi(m, params, hard, soft, t, st) for t in m.tests]
    return sorted(out, key=lambda x: (x["done"], -x["net"]))

def compute_evpi(m: Model, params: Params, hard: dict, soft: dict) -> float:
    """Value of PERFECT information: the most any test could add. Every EVSI is at or below it."""
    j0 = joint(m, params, hard, soft); base = decide(m, j0); S = len(j0); t = 0.0
    for s in range(S):
        only = [0.0] * S; only[s] = 1.0
        d = decide(m, only); t += j0[s] * d["utilities"][d["best"]]
    return max(0.0, t - base["utilities"][base["best"]])

def evaluate_influence_diagram(m: Model, band: str, hard: dict, soft: dict, st: dict | None = None, ov: Overrides | None = None) -> dict:
    params = mean_params(m, band, ov)
    decision = decide(m, joint(m, params, hard, soft))
    tests = rank_tests(m, band, hard, soft, st, ov)
    nb = next((t for t in tests if not t["done"] and t["net"] > 0), None)
    return {"decision": decision, "tests": tests, "evpi": compute_evpi(m, params, hard, soft), "next_best": nb}
