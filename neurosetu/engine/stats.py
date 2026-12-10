"""Band features, control reference, z / Welch t / ANOVA / chi-square suite. Port of statsEngine.ts."""
from __future__ import annotations
import math
from .dist import mean, sd, variance, z_p, t_p, f_sf, chi2_sf
from .model import BANDS, REGIONS, SLOW_CUT_LOG

def channel_weights(replay: dict) -> dict:
    return {r: len(replay["channelsByRegion"][r]) for r in REGIONS}

def compute_band_features(epoch: dict, weights: dict) -> dict:
    """Band powers and slowing metric for one 5 s epoch (epoch[region] = 5 band powers)."""
    wsum = sum(weights[r] for r in REGIONS)
    bp = {b: sum(epoch[r][i] * weights[r] for r in REGIONS) / wsum for i, b in enumerate(BANDS)}
    total = sum(bp.values()); ta = bp["theta"] / bp["alpha"]
    reg = {r: epoch[r][1] / epoch[r][2] for r in REGIONS}
    return {"band_powers": bp, "relative": {b: bp[b] / total for b in BANDS}, "theta_alpha": ta, "log_theta_alpha": math.log(ta),
            "region_theta_alpha": reg, "region_log": {r: math.log(v) for r, v in reg.items()}}

def window_ratio(epochs: list, window: int = 30) -> dict:
    """Ratio of mean theta to mean alpha over the last `window` epochs (same definition as the 88-person table)."""
    use = epochs[-window:]
    reg = {r: sum(e[r][1] for e in use) / sum(e[r][2] for e in use) for r in REGIONS}
    g = sum(sum(e[r][1] for r in REGIONS) for e in use) / sum(sum(e[r][2] for r in REGIONS) for e in use)
    return {"region_ta": reg, "global_ta": g}

def build_reference(subjects: list, exclude_id: str | None = None) -> dict:
    """Control reference of log(theta/alpha) per region and global; the streamed person is left out of their own reference."""
    ctl = [s for s in subjects if s["group"] == "control" and s["id"] != exclude_id]
    region = {}
    for r in REGIONS:
        xs = [math.log(s["ta"][r]) for s in ctl]; region[r] = {"mean": mean(xs), "sd": sd(xs)}
    g = [math.log(s["global"]) for s in ctl]
    return {"subjects": [s for s in subjects if s["id"] != exclude_id], "control": {"region": region, "global": {"mean": mean(g), "sd": sd(g)}, "n": len(ctl)}}

def region_z_scores(region_ta: dict, ref: dict) -> dict:
    return {r: (math.log(region_ta[r]) - ref["control"]["region"][r]["mean"]) / ref["control"]["region"][r]["sd"] for r in REGIONS}

def _log_global(subs, g):
    return [math.log(x["global"]) for x in subs if (x["group"] != "control" if g == "impaired" else x["group"] == g)]

def one_way_anova(groups: list) -> dict:
    allv = [v for g in groups for v in g]; grand = mean(allv); k, N = len(groups), len(allv)
    ssb = sum(len(g) * (mean(g) - grand) ** 2 for g in groups); ssw = sum(sum((v - mean(g)) ** 2 for v in g) for g in groups)
    df1, df2 = k - 1, N - k; F = ssb / df1 / (ssw / df2)
    return {"F": F, "df1": df1, "df2": df2, "p": f_sf(F, df1, df2), "eta2": ssb / (ssb + ssw)}

def welch_t(a, b) -> dict:
    va, vb = variance(a) / len(a), variance(b) / len(b); t = (mean(a) - mean(b)) / math.sqrt(va + vb)
    df = (va + vb) ** 2 / (va ** 2 / (len(a) - 1) + vb ** 2 / (len(b) - 1))
    return {"t": t, "df": df, "p": t_p(t, df), "diff": mean(a) - mean(b)}

def two_sample_z(a, b) -> dict:
    z = (mean(a) - mean(b)) / math.sqrt(variance(a) / len(a) + variance(b) / len(b)); return {"z": z, "p": z_p(z)}

def chi_square_table(table: list) -> dict:
    rs = [sum(r) for r in table]; cs = [sum(r[j] for r in table) for j in range(len(table[0]))]; n = sum(rs)
    exp = [[rs[i] * c / n for c in cs] for i in range(len(table))]
    chi2 = sum((o - exp[i][j]) ** 2 / exp[i][j] for i, r in enumerate(table) for j, o in enumerate(r))
    df = (len(table) - 1) * (len(table[0]) - 1)
    return {"chi2": chi2, "df": df, "p": chi2_sf(chi2, df), "expected": exp, "cramers_v": math.sqrt(chi2 / (n * min(len(table) - 1, len(table[0]) - 1)))}

def format_p(p: float) -> str: return "< 0.0001" if p < 0.0001 else f"{p:.4f}"

def _h(name, stat, df, p, note, detail=None): return {"name": name, "statistic": stat, "df": df, "p": p, "note": note, "detail": detail}

def run_hypothesis_suite(ref: dict, patient: dict) -> dict:
    """z, t, ANOVA, chi-square. Group tests use the 88-person table; 'this person' tests compare the streamed recording to the references.
    patient = {log_global, epoch_logs, region_z, mmse_low, eeg_slow} (None where unknown)."""
    subs = ref["subjects"]; ctl, ad, ftd, imp = (_log_global(subs, g) for g in ("control", "AD", "FTD", "impaired"))
    zt, tt, an, cs = [], [], [], []
    lg = patient.get("log_global")
    if lg is not None:
        zc = (lg - mean(ctl)) / sd(ctl)
        zt.append(_h("z: this person vs healthy controls", zc, "-", z_p(zc), f"Global log(theta/alpha) {lg:.2f} against control mean {mean(ctl):.2f} (sd {sd(ctl):.2f}, n={len(ctl)})."))
        for name, g in (("AD", ad), ("FTD", ftd)):
            z = (lg - mean(g)) / sd(g)
            zt.append(_h(f"z: this person vs {name} group", z, "-", z_p(z), f"Distance from the {name} group mean ({mean(g):.2f}, sd {sd(g):.2f}, n={len(g)}). A small |z| means the recording looks like that group."))
    tz = two_sample_z(imp, ctl)
    zt.append(_h("z: impaired (AD+FTD) vs control, large-sample check", tz["z"], "-", tz["p"], f"Group means {mean(imp):.2f} vs {mean(ctl):.2f} on log(theta/alpha)."))
    wt = welch_t(imp, ctl)
    tt.append(_h("Welch t: impaired (AD+FTD) vs control", wt["t"], f"{wt['df']:.1f}", wt["p"], f"Difference in mean log(theta/alpha) = {wt['diff']:.2f} (n={len(imp)} vs {len(ctl)})."))
    wa = welch_t(ad, ftd)
    tt.append(_h("Welch t: AD vs FTD", wa["t"], f"{wa['df']:.1f}", wa["p"], "Shows how weak the separation between AD and FTD is on this one feature."))
    e = patient.get("epoch_logs") or []
    if len(e) >= 3:
        t = (mean(e) - mean(ctl)) / (sd(e) / math.sqrt(len(e)))
        tt.append(_h("one-sample t: streamed epochs vs control mean", t, str(len(e) - 1), t_p(t, len(e) - 1), f"{len(e)} epochs of one person. Epochs next to each other are not independent, so treat the p-value as a rough guide only."))
    a = one_way_anova([ad, ftd, ctl])
    an.append(_h("One-way ANOVA: log(theta/alpha) across AD, FTD, Control", a["F"], f"{a['df1']}, {a['df2']}", a["p"],
                 f"Effect size eta-squared = {a['eta2']:.2f}. Groups differ on the feature; this alone does not show who is AD and who is FTD.", f"means {mean(ad):.2f} / {mean(ftd):.2f} / {mean(ctl):.2f}"))
    def cnt(g, f):
        xs = [s for s in subs if s["group"] == g]; k = sum(1 for s in xs if f(s)); return [k, len(xs) - k]
    slow = lambda s: s["global"] > math.exp(SLOW_CUT_LOG); low = lambda s: s["mmse"] < 24
    gs = ("AD", "FTD", "control")
    t_slow = [cnt(g, slow) for g in gs]; t_low = [cnt(g, low) for g in gs]
    c1, c2 = chi_square_table(t_slow), chi_square_table(t_low)
    cs.append(_h("chi-square: EEG_slow by group", c1["chi2"], str(c1["df"]), c1["p"], f"Counts present / absent: AD {t_slow[0][0]}/{t_slow[0][1]}, FTD {t_slow[1][0]}/{t_slow[1][1]}, Control {t_slow[2][0]}/{t_slow[2][1]}. Cramer's V {c1['cramers_v']:.2f}."))
    cs.append(_h("chi-square: MMSE below 24 by group", c2["chi2"], str(c2["df"]), c2["p"], f"Counts present / absent: AD {t_low[0][0]}/{t_low[0][1]}, FTD {t_low[1][0]}/{t_low[1][1]}, Control {t_low[2][0]}/{t_low[2][1]}. Expected counts are small in places, so read with care."))
    return {"z_test": zt, "t_test": tt, "anova": an, "chi_square": cs}
