"""The Python engine must give the same numbers as the web app's TypeScript engine (fixture dumped from it with the same seed)."""
import json, math
from pathlib import Path
import pytest
from neurosetu.engine.model import MODEL
from neurosetu.engine.bn import infer_posterior, mean_params, d_separation_report
from neurosetu.engine.decision import evaluate_influence_diagram
from neurosetu.engine.explain import leave_one_out
from neurosetu.engine.mrf import propagate_scalp_mrf, solve_scalp_mrf
from neurosetu.engine.dist import mulberry32
from neurosetu.engine.estimator import EegEstimator

T = json.load(open(Path(__file__).parent / "fixtures" / "ts_dump.json"))
TOL = 1e-9

def test_model_tables_match():
    for f, tf in zip(MODEL.findings, T["model"]["findings"]):
        assert f.id == tf["id"]
        assert f.background.p == pytest.approx(tf["background"]["p"], abs=1e-12)
        for c in MODEL.causes: assert f.cells[c.id].p == pytest.approx(tf["cells"][c.id]["p"], abs=1e-12), (f.id, c.id)
    for c, tc in zip(MODEL.causes, T["model"]["causes"]):
        for b in ("under65", "65to74", "75plus"): assert c.prior[b].p == pytest.approx(tc["prior"][b]["p"])
    assert MODEL.benefit == T["model"]["benefit"] and MODEL.burden == T["model"]["burden"]
    for t, tt in zip(MODEL.tests, T["model"]["tests"]):
        assert (t.id, t.radiation, t.access, list(t.cost_inr)) == (tt["id"], tt["radiation"], tt["access"], tt["costInr"])

def test_rng_matches():
    r = mulberry32(7)
    for x in T["rng"]: assert r() == pytest.approx(x, abs=1e-15)

@pytest.mark.parametrize("i", range(3))
def test_posterior_decision_drivers(i):
    c = T["cases"][i]
    post = infer_posterior(MODEL, c["band"], c["hard"], c["soft"])
    for k, r in c["post"]["causes"].items():
        for key in ("mean", "lo", "hi"): assert post["causes"][k][key] == pytest.approx(r[key], abs=TOL), (k, key)
    for key in ("mean", "lo", "hi"): assert post["none"][key] == pytest.approx(c["post"]["none"][key], abs=TOL)
    assert post["unknown"] == c["post"]["unknown"]
    dec = evaluate_influence_diagram(MODEL, c["band"], c["hard"], c["soft"])
    d = c["dec"]
    assert dec["decision"]["best"] == d["decision"]["best"] and dec["decision"]["close_call"] == d["decision"]["closeCall"]
    for a, u in d["decision"]["utilities"].items(): assert dec["decision"]["utilities"][a] == pytest.approx(u, abs=TOL)
    assert dec["evpi"] == pytest.approx(d["evpi"], abs=TOL)
    for t, tt in zip(dec["tests"], d["tests"]):
        assert t["test_id"] == tt["testId"]
        for a, b in (("evsi", "evsi"), ("net", "net"), ("change_prob", "changeProb"), ("info_bits", "infoBits")): assert t[a] == pytest.approx(tt[b], abs=TOL)
    dr = leave_one_out(MODEL, c["band"], c["hard"], c["soft"])
    assert [x["finding_id"] for x in dr] == [x["findingId"] for x in c["dr"]]
    for x, tx in zip(dr, c["dr"]):
        for k, v in tx["delta"].items(): assert x["delta"][k] == pytest.approx(v, abs=TOL)

def test_mrf_and_estimator():
    v = [1.2, -0.3, 2.0, 0.5, 0.9]
    assert propagate_scalp_mrf(v) == pytest.approx(T["mrf"]["it"], abs=TOL)
    assert solve_scalp_mrf(v) == pytest.approx(T["mrf"]["ex"], abs=TOL)
    assert propagate_scalp_mrf(v, iterations=500) == pytest.approx(solve_scalp_mrf(v), abs=1e-8)
    e = EegEstimator()
    for x, tx in zip([-0.2, 0.1, 0.4, 0.5, 0.45], T["est"]):
        s = e.push(x)
        for a, b in (("mean", "mean"), ("sd", "sd"), ("p_slow", "pSlow")): assert s[a] == pytest.approx(tx[b], abs=TOL)

def test_dseparation():
    p = mean_params(MODEL, "65to74")
    got = [d_separation_report(MODEL, p, "AD", "FTD", {}), d_separation_report(MODEL, p, "AD", "FTD", {"EEG_slow": True}), d_separation_report(MODEL, p, "AD", "memory_loss", {"MMSE_low": True})]
    for g, t in zip(got, T["dsep"]):
        assert g["d_separated"] == t["dSeparated"] and g["numerically_independent"] == t["numericallyIndependent"]
        assert g["explaining_away_active"] == t["explainingAwayActive"] and g["max_gap"] == pytest.approx(t["maxGap"], abs=1e-12)
        assert g["text"].split("gap")[0] == t["text"].split("gap")[0]
