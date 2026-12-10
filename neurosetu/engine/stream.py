"""EEG numbers after epoch `upto` of a recorded person. Pure function of (subject, upto), like the app. Port of streamState.ts + epochStreamer.ts."""
from __future__ import annotations
import json, math
from ..paths import DATA
from .estimator import EegEstimator
from .model import BANDS, REGIONS, SLOW_CUT_LOG
from .mrf import smooth_regions
from .stats import (build_reference, channel_weights, compute_band_features, region_z_scores, run_hypothesis_suite, window_ratio)

WINDOW = 30

def load_reference() -> list: return json.load(open(DATA / "reference-subjects.json"))["subjects"]
def load_replay() -> dict: return json.load(open(DATA / "replay-epochs.json"))

def stream_epochs(subject: dict, epoch_sec: float = 5, step_sec: float | None = None):
    """Yield (index, seconds reached, epoch) one by one."""
    step = step_sec or epoch_sec
    for i, e in enumerate(subject["epochs"]): yield i, (i + 1) * step, e

def eeg_stats_at(replay: dict, sub: dict, upto: int, ref_all: list) -> dict:
    w = channel_weights(replay); ref = build_reference(ref_all, sub["id"]); est = EegEstimator()
    n = max(0, min(upto + 1, len(sub["epochs"]))); eps = sub["epochs"][:n]; history, logs = [], []
    for i, e in enumerate(eps):
        f = compute_band_features(e, w); logs.append(f["log_theta_alpha"]); st = est.push(f["log_theta_alpha"])
        history.append({"t": (i + 1) * 5, "log": f["log_theta_alpha"], "p_slow": st["p_slow"]})
    if not n:
        return {"epochs_seen": 0, "theta_alpha_ratio": None, "log_theta_alpha": None, "p_slow": None, "eeg_slow_flag": None, "region_z": None,
                "region_z_smoothed": None, "region_theta_alpha": None, "band_powers": None, "history": history,
                "tests": run_hypothesis_suite(ref, {"log_global": None, "epoch_logs": []})}
    win = window_ratio(eps, WINDOW); z = region_z_scores(win["region_ta"], ref); zs = smooth_regions(z)
    use = eps[-WINDOW:]; wsum = sum(w[r] for r in REGIONS)
    bp = {b: sum(sum(e[r][bi] * w[r] for r in REGIONS) / wsum for e in use) / len(use) for bi, b in enumerate(BANDS)}
    lg = math.log(win["global_ta"])
    return {"epochs_seen": n, "theta_alpha_ratio": win["global_ta"], "log_theta_alpha": lg, "p_slow": est.state()["p_slow"], "eeg_slow_flag": lg > SLOW_CUT_LOG,
            "region_z": z, "region_z_smoothed": zs, "region_theta_alpha": win["region_ta"], "band_powers": bp, "history": history,
            "tests": run_hypothesis_suite(ref, {"log_global": lg, "epoch_logs": logs[-WINDOW:]})}
