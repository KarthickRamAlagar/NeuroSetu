"""Why did the numbers move? Leave-one-out drivers and what-if. Port of explainEngine.ts."""
from __future__ import annotations
from .bn import Overrides, infer_posterior, joint, marginals, mean_params
from .model import Model

def leave_one_out(m: Model, band: str, hard: dict, soft: dict, ov: Overrides | None = None) -> list[dict]:
    """Remove each known finding in turn. delta = P(with) - P(without)."""
    params = mean_params(m, band, ov); full = marginals(m, joint(m, params, hard, soft)); out = []
    ids = list(hard) + [k for k in soft if k not in hard]
    for fid in ids:
        h2 = {k: v for k, v in hard.items() if k != fid}; s2 = {k: v for k, v in soft.items() if k != fid}
        without = marginals(m, joint(m, params, h2, s2))
        delta, best, strength = {}, m.causes[0].id, 0.0
        for c in m.causes:
            delta[c.id] = full[c.id] - without[c.id]
            if abs(delta[c.id]) > strength: strength, best = abs(delta[c.id]), c.id
        out.append({"finding_id": fid, "delta": delta, "strength": strength, "top_cause": best})
    return sorted(out, key=lambda d: -d["strength"])

def run_what_if(m: Model, band: str, hard: dict, soft: dict, overrides: dict, ov: Overrides | None = None) -> dict:
    """Same inference with some findings forced present (True), absent (False) or unknown (None)."""
    h2, s2 = dict(hard), dict(soft)
    for fid, v in overrides.items():
        h2.pop(fid, None); s2.pop(fid, None)
        if v is not None: h2[fid] = v
    return infer_posterior(m, band, h2, s2, draws=100, overrides=ov)
