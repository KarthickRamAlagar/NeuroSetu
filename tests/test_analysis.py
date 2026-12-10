"""The analysis steps must reproduce the numbers quoted in the term-project report."""
import json, pytest
from neurosetu.analysis.run import run_steps

@pytest.fixture(scope="module")
def R(tmp_path_factory):
    ns = run_steps(["s0_load", "s1_eda", "s2_unit1", "s3_bayes", "s4_bn", "s6_mrf"], out_dir=tmp_path_factory.mktemp("out"), quiet=True)
    return ns["R"]

def test_data(R): assert R["n"] == 88 and R["n_group"] == {"AD": 36, "FTD": 23, "control": 29}
def test_welch(R):
    assert R["welch_AD_vs_control"]["ratio"] == pytest.approx(5.5, abs=0.1); assert R["welch_AD_vs_control"]["p"] < 1e-8
    assert R["welch_FTD_vs_control"]["ratio"] == pytest.approx(3.3, abs=0.1)
def test_anova_chi(R):
    assert R["anova_log_global"]["F"] == pytest.approx(23.28, abs=0.01)
    assert R["chi2_slow_group"]["chi2"] == pytest.approx(24.41, abs=0.01) and R["chi2_slow_group"]["cramers_v"] == pytest.approx(0.527, abs=0.001)
    assert R["fisher_AD"]["odds"][0] == pytest.approx(21.6, abs=0.1)
def test_bayes(R):
    assert R["screen"]["sens"] == pytest.approx(36 / 59) and R["screen"]["spec"] == pytest.approx(27 / 29)
    assert R["screen"]["lr_pos"] == pytest.approx(8.8, abs=0.1)
def test_bn(R):
    q = R["queries"]["Q1 frontal and temporal and posterior all slow"]
    assert q["AD"] == pytest.approx(0.704, abs=0.001) and q["control"] == pytest.approx(0.007, abs=0.001)
    assert sum(q.values()) == pytest.approx(1)
    assert R["structures"]["M1 chain (add Frontal -> Temporal -> Posterior)"]["bic"] > R["structures"]["M0 naive (Group -> every evidence node)"]["bic"]
def test_mrf(R): assert R["mrf_mean_abs"]["edges"] > R["mrf_mean_abs"]["non_edges"]
