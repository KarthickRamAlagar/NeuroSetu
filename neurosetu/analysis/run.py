"""Runs the analysis steps in one shared namespace (the same way notebook cells share variables) and writes results.json and the figures."""
from __future__ import annotations
import time
from pathlib import Path
from ..paths import DATA, OUT

STEPS = ["s0_load", "s1_eda", "s2_unit1", "s3_bayes", "s4_bn", "s5_eval", "s6_mrf"]
LABEL = {"s0_load": "load data", "s1_eda": "exploratory analysis", "s2_unit1": "Unit I tests", "s3_bayes": "Bayes theorem",
         "s4_bn": "Bayesian network + queries", "s5_eval": "leave-one-person-out evaluation", "s6_mrf": "Markov network + save results"}
STEP_DIR = Path(__file__).parent / "steps"

def run_steps(steps=None, out_dir=None, csv=None, show=False, ns=None, quiet=False) -> dict:
    """Execute the named steps (default all). Returns the shared namespace; ns['R'] holds every number."""
    import matplotlib
    if not show: matplotlib.use("Agg")
    out = Path(out_dir or OUT); figs = out / "figs"; figs.mkdir(parents=True, exist_ok=True)
    ns = ns if ns is not None else {}
    ns.update(CSV=str(csv or DATA / "ds004504_regional_ratios.csv"), FIGS=str(figs), RESULTS=str(out / "results.json"), __name__="neurosetu_analysis")
    for name in steps or STEPS:
        t = time.time()
        if not quiet: print(f"\n=== {name}: {LABEL[name]} ===")
        code = compile((STEP_DIR / f"{name}.py").read_text(), str(STEP_DIR / f"{name}.py"), "exec")
        exec(code, ns)
        if not show:
            import matplotlib.pyplot as plt; plt.close("all")
        if not quiet: print(f"   ({time.time() - t:.1f} s)")
    return ns

def fit_network(out_dir=None) -> dict:
    """Load + fit the Bayesian network on all 88 people (no leave-one-out). Returns the namespace with `model`, `ve`, `q`."""
    import contextlib, io
    with contextlib.redirect_stdout(io.StringIO()):
        return run_steps(["s0_load", "s4_bn"], out_dir=out_dir, quiet=True)

def infer(evidence: dict, out_dir=None) -> dict:
    """P(Group | evidence) from the fitted pgmpy network. Evidence keys: Age (<60, 60-69, 70+), MMSE (<18, 18-23, 24+), Frontal / Temporal / Posterior (ok, slow)."""
    ns = fit_network(out_dir)
    return ns["q"](evidence)
