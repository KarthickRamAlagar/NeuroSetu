"""One screening session: intake, evidence, full analysis, exports. Port of session.ts, evidence.ts, analysis.ts, exportService.ts (JSON and CSV)."""
from __future__ import annotations
import csv, io, json, time, random, string
from dataclasses import dataclass, field, asdict
from .bn import Overrides, infer_posterior
from .decision import DEFAULT_SETTINGS, evaluate_influence_diagram
from .explain import leave_one_out
from .guardrails import evaluate_guardrails
from .model import MODEL, MMSE_CUT, SLOW_CUT_RATIO, age_band
from .stats import format_p

NOTICE = "Screening decision-support prototype. Not a medical diagnosis and not an emergency tool. Probabilities and ranges are for review by a qualified clinician."
PROVISIONAL = ("The benefit and cost points behind the decision (and every table cell tagged expert) are provisional estimates written for this prototype. "
               "They have not been reviewed by a clinician or the neurosurgeon, and must be before any real use.")

@dataclass
class Session:
    patient_code: str = ""
    visit_number: int = 1
    age: float | None = None
    sex: str = ""
    protocol_tag: str = "eyes_closed_10_20"
    mmse: float | None = None
    findings: dict = field(default_factory=dict)        # id -> "present" | "absent" | "unknown"
    sample_subject_id: str | None = None
    eeg: dict | None = None                              # output of stream.eeg_stats_at
    prior_scale: dict = field(default_factory=lambda: {c.id: 1.0 for c in MODEL.causes})
    cpt_overrides: dict = field(default_factory=dict)
    settings: dict = field(default_factory=lambda: dict(DEFAULT_SETTINGS))
    finding_overrides: dict = field(default_factory=dict)
    session_id: str = field(default_factory=lambda: "S-" + format(int(time.time()), "x") + "-" + "".join(random.choices(string.ascii_lowercase + string.digits, k=4)))

def build_evidence(s: Session, with_overrides: bool = False) -> tuple[dict, dict]:
    """Present/absent findings are hard evidence; unknown are left out. MMSE < 24 gives MMSE_low. EEG_slow: hand-set = hard, otherwise p_slow from the stream = soft."""
    hard, soft = {}, {}
    for fid, v in s.findings.items():
        if v == "present": hard[fid] = True
        elif v == "absent": hard[fid] = False
    if s.mmse is not None and s.findings.get("MMSE_low") in (None, "unknown"): hard["MMSE_low"] = s.mmse < MMSE_CUT
    e = s.eeg
    if "EEG_slow" not in hard and e and e.get("p_slow") is not None and e["epochs_seen"] > 0:
        soft["EEG_slow"] = min(0.999, max(0.001, e["p_slow"]))
    if with_overrides:
        for fid, v in s.finding_overrides.items():
            hard.pop(fid, None); soft.pop(fid, None)
            if v == "present": hard[fid] = True
            elif v == "absent": hard[fid] = False
    return hard, soft

def overrides_of(s: Session) -> Overrides: return Overrides(s.prior_scale, s.cpt_overrides)

def analyse(s: Session, with_overrides: bool = False, seed: int = 7) -> dict:
    """Everything the screens and exports show, computed in one place so numbers never disagree."""
    band = age_band(s.age if s.age is not None else 66)
    hard, soft = build_evidence(s, with_overrides); ov = overrides_of(s)
    return {"band": band, "hard": hard, "soft": soft,
            "posterior": infer_posterior(MODEL, band, hard, soft, seed=seed, overrides=ov),
            "decision": evaluate_influence_diagram(MODEL, band, hard, soft, s.settings, ov),
            "drivers": leave_one_out(MODEL, band, hard, soft, ov),
            "prior": infer_posterior(MODEL, band, {}, {}, draws=50, seed=seed, overrides=ov)}

def build_json(s: Session, a: dict | None = None) -> str:
    a = a or analyse(s)
    sess = asdict(s)
    return json.dumps({"notice": NOTICE, "model_version": MODEL.version, "session": sess,
                       "analysis": {"age_band": a["band"], "hard_evidence": a["hard"], "soft_evidence": a["soft"], "posterior": a["posterior"],
                                    "leave_one_out": a["drivers"], "actions": a["decision"]["decision"], "tests": a["decision"]["tests"], "evpi": a["decision"]["evpi"]}}, indent=2, default=str)

def build_csv(s: Session, a: dict | None = None) -> str:
    a = a or analyse(s); rows = [["section", "key", "value", "low90", "high90"]]
    rows += [["session", "sessionId", s.session_id], ["session", "patientCode", s.patient_code], ["session", "visitNumber", s.visit_number],
             ["session", "age", s.age if s.age is not None else ""], ["session", "sex", s.sex], ["session", "protocol", s.protocol_tag], ["session", "mmse", s.mmse if s.mmse is not None else ""]]
    e = s.eeg or {}
    rows += [["eeg", "epochsSeen", e.get("epochs_seen", 0)], ["eeg", "thetaAlpha", e.get("theta_alpha_ratio") or ""], ["eeg", "logThetaAlpha", e.get("log_theta_alpha") or ""], ["eeg", "pSlow", e.get("p_slow") if e.get("p_slow") is not None else ""]]
    if e.get("region_z"):
        for r, v in e["region_z"].items(): rows.append(["eeg_region_z", r, f"{v:.3f}"])
    for k, r in a["posterior"]["causes"].items(): rows.append(["posterior", k, f"{r['mean']:.4f}", f"{r['lo']:.4f}", f"{r['hi']:.4f}"])
    n = a["posterior"]["none"]; rows.append(["posterior", "None", f"{n['mean']:.4f}", f"{n['lo']:.4f}", f"{n['hi']:.4f}"])
    for d in a["drivers"]: rows.append(["leave_one_out", d["finding_id"], d["top_cause"], f"{d['delta'][d['top_cause']]:.4f}"])
    dec = a["decision"]
    for k, v in dec["decision"]["utilities"].items(): rows.append(["expected_utility", k, f"{v:.2f}"])
    for t in dec["tests"]: rows.append(["evsi", t["test_id"], f"{t['evsi']:.2f}", "", f"{t['net']:.2f}"])
    rows += [["decision", "recommended", dec["decision"]["best"]], ["decision", "evpi", f"{dec['evpi']:.2f}"]]
    buf = io.StringIO(); csv.writer(buf, lineterminator="\n").writerows(rows); return buf.getvalue()

def text_report(s: Session, a: dict | None = None) -> str:
    """Plain-text report for the terminal (the app's PDF report, in text)."""
    a = a or analyse(s); pct = lambda x: f"{x*100:5.1f}%"; L = []
    L += ["=" * 74, "NeuroSetu screening report (offline, terminal prototype)", "=" * 74, NOTICE, ""]
    L += [f"Session {s.session_id} | patient {s.patient_code or '-'} | visit {s.visit_number}",
          f"Age {s.age if s.age is not None else '-'} (prior band {a['band']}) | MMSE {s.mmse if s.mmse is not None else 'not entered'} | protocol {s.protocol_tag}"]
    g = evaluate_guardrails(s.age, s.protocol_tag)
    L += [f"WARNING: {w}" for w in g["warnings"]] or ["No age or protocol warnings."]
    e = s.eeg
    L += ["", "1. EEG result"]
    if e and e.get("band_powers"):
        L.append(f"   theta/alpha {e['theta_alpha_ratio']:.2f} | log {e['log_theta_alpha']:.2f} | cut ratio {SLOW_CUT_RATIO} | EEG_slow flag: {'PRESENT' if e['eeg_slow_flag'] else 'absent'} | pSlow {pct(e['p_slow'])} after {e['epochs_seen']} epochs")
        L.append("   region z (raw -> smoothed by MRF): " + ", ".join(f"{r} {e['region_z'][r]:+.2f}->{e['region_z_smoothed'][r]:+.2f}" for r in e["region_z"]))
    else: L.append("   No EEG epochs streamed.")
    L += ["", "2. Posterior (90% range from Beta redraws)"]
    for c in MODEL.causes:
        r = a["posterior"]["causes"][c.id]; L.append(f"   {c.label:<34}{pct(r['mean'])}   [{pct(r['lo'])} - {pct(r['hi'])}]")
    n = a["posterior"]["none"]; L.append(f"   {'None of these':<34}{pct(n['mean'])}   [{pct(n['lo'])} - {pct(n['hi'])}]")
    L.append(f"   Unknown findings left out (not counted as 'no'): {len(a['posterior']['unknown'])}")
    L += ["", "3. Biggest drivers (finding removed -> shift)"]
    for d in a["drivers"][:8]:
        f = MODEL.finding(d["finding_id"]) if d["finding_id"] in {x.id for x in MODEL.findings} else None
        L.append(f"   {(f.label if f else d['finding_id'])[:50]:<52}{d['top_cause']:<10}{d['delta'][d['top_cause']]*100:+.1f} points")
    dec = a["decision"]; best = next(x for x in MODEL.actions if x.id == dec["decision"]["best"])
    L += ["", "4. Decision", f"   RECOMMENDED: {best.label}" + (" (close call)" if dec["decision"]["close_call"] else "")]
    for x in MODEL.actions: L.append(f"   {x.label:<28}{dec['decision']['utilities'][x.id]:8.1f} points")
    nb = dec["next_best"]
    nb_text = (nb["label"] + " (EVSI %.1f, net %.1f)" % (nb["evsi"], nb["net"])) if nb else "none is worth its cost now"
    L.append(f"   Next best test: {nb_text}. EVPI {dec['evpi']:.1f} points.")
    for t in [t for t in dec["tests"] if not t["done"]][:6]: L.append(f"      {t['label'][:50]:<52}EVSI {t['evsi']:6.2f}  net {t['net']:7.2f}")
    if e and e.get("tests"):
        L += ["", "5. Statistical tests (88-person reference table)"]
        for grp in ("z_test", "t_test", "anova", "chi_square"):
            for r in e["tests"][grp]: L.append(f"   {r['name']}: {r['statistic']:.2f} (df {r['df']}), p {format_p(r['p'])}")
    L += ["", "6. Limits", "   " + PROVISIONAL, "   " + MODEL.not_modelled, "=" * 74]
    return "\n".join(L)
