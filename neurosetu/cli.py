"""Terminal front end. Every screen of the web app is a command here.
  python -m neurosetu samples                     list the 9 recorded people
  python -m neurosetu findings                    list the findings you can mark present / absent
  python -m neurosetu new                         NEW PATIENT: asks each item (numbered list of recorded people), screens, saves PDF, offers the next patient
  python -m neurosetu patients [--csv F] [--show PT-001]   everyone screened on this machine
  python -m neurosetu batch --samples sub-020,sub-029      several new patients, one PDF with a summary table
  python -m neurosetu screen --sample sub-020     full flow: intake -> EEG stream -> posterior -> decision -> report
  python -m neurosetu stream --sample sub-020     epoch-by-epoch EEG playback (pSlow rises as epochs arrive)
  python -m neurosetu dsep AD FTD --given EEG_slow=yes
  python -m neurosetu tests --age 70 --finding MMSE_low=present
  python -m neurosetu whatif --age 70 --mmse 21 --set lab_reversible=present
  python -m neurosetu mrf --sample sub-020        scalp-region smoothing (Gauss-Seidel vs exact)
  python -m neurosetu analysis [--steps ...]      term-project analysis: EDA, Unit I, Bayes, BN, MRF, figures, results.json
  python -m neurosetu infer Frontal=slow Temporal=slow Posterior=slow     query the pgmpy network
  python -m neurosetu all                         everything above in one go
  screen, analysis and all each end by printing the full path of ONE results PDF (tables, plots, decision, analysis).
  Add --open to open the PDF, --out FOLDER to choose where files go, --no-pdf to skip it.
"""
from __future__ import annotations
import argparse, json, sys
from pathlib import Path
from .engine.bn import Overrides, d_separation_report, infer_posterior, mean_params
from .engine.decision import DEFAULT_SETTINGS, rank_tests
from .engine.explain import run_what_if
from .engine.guardrails import PROTOCOL_TAGS, evaluate_guardrails
from .engine.model import CAUSE_LABEL, MODEL, REGIONS, age_band
from .engine.mrf import propagate_scalp_mrf, solve_scalp_mrf
from .engine.session import Session, analyse, build_csv, build_json, text_report
from .engine.stream import eeg_stats_at, load_reference, load_replay
from .paths import OUT
import datetime as _dt
import json as _json

def _kv(items, allow=("present", "absent", "unknown")) -> dict:
    out = {}
    for it in items or []:
        if "=" not in it: sys.exit(f"Use name=value (for example MMSE_low=present). Got: {it}")
        k, v = it.split("=", 1); v = {"yes": "present", "no": "absent", "true": "present", "false": "absent", "1": "present", "0": "absent"}.get(v.lower(), v.lower())
        if k not in {f.id for f in MODEL.findings}: sys.exit(f"Unknown finding '{k}'. Run: python -m neurosetu findings")
        if v not in allow: sys.exit(f"Value for {k} must be one of {', '.join(allow)}")
        out[k] = v
    return out

def _find(replay, sid):
    for s in replay["subjects"]:
        if s["id"] == sid: return s
    sys.exit(f"No recording '{sid}'. Run: python -m neurosetu samples")

def _session(a) -> Session:
    s = Session(patient_code=getattr(a, "patient", "") or "", age=getattr(a, "age", None), mmse=getattr(a, "mmse", None), sex=getattr(a, "sex", "") or "",
                protocol_tag=getattr(a, "protocol", "eyes_closed_10_20"))
    s.findings = _kv(getattr(a, "finding", None))
    if getattr(a, "pslow", None) is not None:   # typed EEG evidence: chance the EEG is slowed (soft evidence)
        s.eeg = {"epochs_seen": 1, "p_slow": a.pslow, "band_powers": None, "tests": None}
    if getattr(a, "sample", None):
        rp = load_replay(); sub = _find(rp, a.sample); ref = load_reference()
        s.sample_subject_id = sub["id"]
        if s.age is None: s.age = sub["age"]
        if s.mmse is None and not getattr(a, "no_mmse", False): s.mmse = sub["mmse"]
        s.sex = s.sex or sub["sex"]
        upto = (a.epochs - 1) if getattr(a, "epochs", None) else len(sub["epochs"]) - 1
        s.eeg = eeg_stats_at(rp, sub, upto, ref)
    return s

def _stamp(): return _dt.datetime.now().strftime("%Y%m%d_%H%M%S")

def _make_case(s, an, title, command, prefix, out_dir, dsep=None) -> dict:
    """Draw the case plots into out_dir/figs and return what the PDF needs."""
    from . import case_plots as cp
    figs = Path(out_dir) / "figs"; figs.mkdir(parents=True, exist_ok=True)
    if s.eeg and s.eeg.get("history"):
        cp.plot_stream(s.eeg["history"], s.sample_subject_id or "recording", str(figs / f"{prefix}stream.png"))
        cp.plot_regions(s.eeg["region_z"], s.eeg["region_z_smoothed"], str(figs / f"{prefix}regions.png"))
        cp.plot_scalp(s.eeg["region_z"], s.eeg["region_z_smoothed"], str(figs / f"{prefix}scalp.png"))
        if s.eeg.get("band_powers"): cp.plot_bands(s.eeg["band_powers"], str(figs / f"{prefix}bands.png"))
        lg = cp.region_logs(s.eeg)
        if lg:
            lab = f"This recording ({s.sample_subject_id})" if s.sample_subject_id else "This recording"
            cp.plot_brain2d(lg, lab, str(figs / f"{prefix}brain2d.png")); cp.plot_brain3d(lg, lab, str(figs / f"{prefix}brain3d.png"))
    cp.plot_posterior(an["posterior"], str(figs / f"{prefix}posterior.png"), an["prior"]); cp.plot_decision(an["decision"], str(figs / f"{prefix}decision.png"))
    if an["drivers"]: cp.plot_drivers(an["drivers"], str(figs / f"{prefix}drivers.png"))
    return {"session": s, "analysis": an, "title": title, "command": command, "prefix": prefix, "dsep": dsep}

def _finish(a, kind, command, cases=None, R=None, out_dir=None):
    """Write the one PDF for this run and say clearly where it is."""
    if getattr(a, "no_pdf", False): return None
    from .report_pdf import build_pdf
    out = Path(out_dir or getattr(a, "out", None) or OUT); out.mkdir(parents=True, exist_ok=True)
    pdf = build_pdf(out / f"NeuroSetu_Results_{kind}_{_stamp()}.pdf", command, cases, R, out / "figs")
    bar = "=" * 74
    print(f"\n{bar}\n  RESULTS PDF (statistics, plots, decision and analysis):\n  {pdf.resolve()}\n  Plots and data files are in: {out.resolve()}\n{bar}")
    if getattr(a, "open", False):
        import os, subprocess
        try: os.startfile(str(pdf))
        except AttributeError: subprocess.run(["open" if sys.platform == "darwin" else "xdg-open", str(pdf)])
    return pdf

def _dsep_for(an):
    return d_separation_report(MODEL, mean_params(MODEL, an["band"]), "AD", "FTD", {"EEG_slow": True})

# ------------------------------------------------------------------ patients: a log of everyone screened on this machine
def _pfile(out) -> Path: return Path(out or OUT) / "patients.json"
def _load_patients(out) -> list:
    f = _pfile(out)
    try: return _json.loads(f.read_text()) if f.exists() else []
    except Exception: return []
def _next_code(out) -> str:
    codes = {p["patient_code"] for p in _load_patients(out)}; n = len(codes) + 1
    while f"PT-{n:03d}" in codes: n += 1
    return f"PT-{n:03d}"
def _log_patient(out, s, an, pdf) -> dict:
    """Append one line per screened patient to outputs/patients.json (this is the terminal's 'patients on this device' list)."""
    top = max(MODEL.causes, key=lambda c_: an["posterior"]["causes"][c_.id]["mean"]); rec = {
        "patient_code": s.patient_code, "visit": s.visit_number, "when": _dt.datetime.now().isoformat(timespec="seconds"), "sample": s.sample_subject_id, "age": s.age, "sex": s.sex, "mmse": s.mmse,
        "p_slow": (s.eeg or {}).get("p_slow"), "top_cause": top.id, "top_p": round(an["posterior"]["causes"][top.id]["mean"], 4),
        "posterior": {c_.id: round(an["posterior"]["causes"][c_.id]["mean"], 4) for c_ in MODEL.causes}, "action": an["decision"]["decision"]["best"], "pdf": str(pdf) if pdf else None}
    L = _load_patients(out); L.append(rec); f = _pfile(out); f.parent.mkdir(parents=True, exist_ok=True); f.write_text(_json.dumps(L, indent=1)); return rec
def _assign_patient(s, out):
    """New patient gets the next code (PT-001, PT-002, ...). A code that was screened before becomes the next visit of that patient."""
    if not s.patient_code: s.patient_code = _next_code(out)
    s.visit_number = 1 + sum(1 for p in _load_patients(out) if p["patient_code"] == s.patient_code)

def cmd_samples(a):
    rp = load_replay(); print(f"{rp['source']}\n")
    print(f"{'id':<9}{'group':<9}{'age':>4}{'sex':>4}{'MMSE':>6}{'epochs':>8}{'rejected':>9}")
    for s in rp["subjects"]: print(f"{s['id']:<9}{s['group']:<9}{s['age']:>4}{s['sex']:>4}{s['mmse']:>6}{len(s['epochs']):>8}{s['rejected']:>9}")

def cmd_findings(a):
    print(f"{'id':<20}{'group':<9}label")
    for f in MODEL.findings: print(f"{f.id:<20}{f.group:<9}{f.label}")

def cmd_screen(a):
    s = _session(a); g = evaluate_guardrails(s.age, s.protocol_tag)
    if g["blocked"]: sys.exit(g["warnings"][0] + " Use --age or --sample.")
    out = Path(a.out or OUT); out.mkdir(parents=True, exist_ok=True); _assign_patient(s, out)
    an = analyse(s, seed=a.seed); print(f"Patient {s.patient_code}, visit {s.visit_number}\n"); print(text_report(s, an))
    jpath, cpath = Path(a.json) if a.json else out / "session.json", Path(a.csv) if a.csv else out / "session.csv"
    jpath.write_text(build_json(s, an)); cpath.write_text(build_csv(s, an)); print(f"\nSession JSON: {jpath.resolve()}\nSession CSV:  {cpath.resolve()}")
    cmd = "python -m neurosetu screen " + " ".join(sys.argv[2:]) if len(sys.argv) > 2 else "python -m neurosetu screen"
    case = _make_case(s, an, f"Patient {s.patient_code} (visit {s.visit_number})" + (f": {s.sample_subject_id}" if s.sample_subject_id else ""), cmd, "case_", out, _dsep_for(an))
    pdf = _finish(a, "screen", cmd, cases=[case], out_dir=out)
    _log_patient(out, s, an, pdf); print(f"Logged in {_pfile(out).resolve()}   (list everyone: python -m neurosetu patients)")

def cmd_patients(a):
    L = _load_patients(a.out)
    if not L: print("No patients yet. Screen one with:  python -m neurosetu new   (or screen --sample sub-020)"); return
    if a.show:
        rows = [p for p in L if p["patient_code"] == a.show]
        if not rows: sys.exit(f"No patient '{a.show}'. Codes: " + ", ".join(sorted({p['patient_code'] for p in L})))
        for p in rows:
            print(f"{p['patient_code']} visit {p['visit']}  {p['when']}\n  sample {p['sample'] or 'none'} | age {p['age']} | MMSE {p['mmse']} | pSlow {p['p_slow'] if p['p_slow'] is None else round(p['p_slow'], 3)}")
            print("  posterior: " + ", ".join(f"{k} {v*100:.1f}%" for k, v in p["posterior"].items()) + f"\n  action: {p['action']}\n  PDF: {p['pdf']}")
        return
    print(f"{'patient':<9}{'visit':>6}  {'when':<20}{'sample':<9}{'age':>5}{'MMSE':>6}{'pSlow':>7}  {'most likely':<16}action")
    for p in L: print(f"{p['patient_code']:<9}{p['visit']:>6}  {p['when']:<20}{(p['sample'] or '-'):<9}{('-' if p['age'] is None else format(p['age'], 'g')):>5}{('-' if p['mmse'] is None else format(p['mmse'], 'g')):>6}{('-' if p['p_slow'] is None else format(p['p_slow'], '.2f')):>7}  {p['top_cause'] + ' ' + format(p['top_p']*100, '.0f') + '%':<16}{p['action']}")
    if a.csv:
        import csv
        with open(a.csv, "w", newline="") as f:
            w = csv.writer(f); w.writerow(["patient_code", "visit", "when", "sample", "age", "sex", "mmse", "p_slow", "AD", "FTD", "Vascular", "Treatable", "action", "pdf"])
            for p in L: w.writerow([p["patient_code"], p["visit"], p["when"], p["sample"], p["age"], p["sex"], p["mmse"], p["p_slow"], *[p["posterior"].get(k) for k in ("AD", "FTD", "Vascular", "Treatable")], p["action"], p["pdf"]])
        print(f"\nCSV written: {Path(a.csv).resolve()}")

def _ask(q, default=""):
    t = input(f"{q}" + (f" [{default}]" if default else "") + ": ").strip(); return t or default

def cmd_new(a):
    """Interactive new-patient flow: asks for each item, shows the numbered list of recorded people, screens, saves the PDF, then offers the next patient."""
    rp = load_replay(); out = Path(a.out or OUT)
    while True:
        print("\n" + "=" * 74 + "\nNEW PATIENT\n" + "=" * 74)
        code = _ask("Patient code", _next_code(out))
        print("\nRecorded people (real EEG replayed):")
        for i, s in enumerate(rp["subjects"], 1): print(f"  {i}) {s['id']}  {s['group']:<8} age {s['age']}  MMSE {s['mmse']}  {len(s['epochs'])} epochs")
        print("  0) none (type the values yourself)")
        k = _ask("Pick a number", "0")
        sample = rp["subjects"][int(k) - 1]["id"] if k.isdigit() and 1 <= int(k) <= len(rp["subjects"]) else None
        sub = _find(rp, sample) if sample else None
        age = _ask("Age", str(sub["age"]) if sub else ""); mmse = _ask("MMSE (blank = not entered)", str(sub["mmse"]) if sub else "")
        sex = _ask("Sex (F/M, optional)", sub["sex"] if sub else "")
        pslow = None if sample else (_ask("Chance the EEG is slowed, 0 to 1 (blank = no EEG)") or None)
        fl = _ask("Findings, like MMSE_low=present,lab_reversible=absent (blank = none; python -m neurosetu findings lists them)")
        ns = argparse.Namespace(patient=code, age=float(age) if age else None, mmse=float(mmse) if mmse else None, sex=sex, protocol="eyes_closed_10_20", sample=sample, no_mmse=not mmse and bool(sample), epochs=None,
                                finding=[x.strip() for x in fl.split(",") if x.strip()] or None, pslow=float(pslow) if pslow else None, seed=7, out=a.out, no_pdf=a.no_pdf, open=a.open, json=None, csv=None)
        cmd_screen(ns)
        if _ask("\nScreen the next patient? (y/n)", "y").lower().startswith("n"): break
    print("\nAll patients today:\n"); cmd_patients(argparse.Namespace(out=a.out, show=None, csv=None))

def cmd_batch(a):
    """Several new patients in one go: one PDF with a summary table and one case per patient."""
    rp = load_replay(); out = Path(a.out or OUT); out.mkdir(parents=True, exist_ok=True)
    ids = [s["id"] for s in rp["subjects"]] if a.all_samples else [x.strip() for x in (a.samples or "").split(",") if x.strip()]
    if not ids: sys.exit("Give --samples sub-020,sub-029 or --all-samples")
    cases, summary, cmd = [], [], "python -m neurosetu batch " + " ".join(sys.argv[2:])
    for i, sid in enumerate(ids, 1):
        ns = argparse.Namespace(patient="", age=None, mmse=None, sex="", protocol="eyes_closed_10_20", sample=sid, no_mmse=False, epochs=None, finding=None, pslow=None, seed=7); s = _session(ns); _assign_patient(s, out)
        an = analyse(s, seed=7); case = _make_case(s, an, f"Patient {s.patient_code}: recording {sid}", cmd, f"p{i}_", out, _dsep_for(an)); cases.append(case)
        top = max(MODEL.causes, key=lambda c_: an["posterior"]["causes"][c_.id]["mean"]); act = next(x for x in MODEL.actions if x.id == an["decision"]["decision"]["best"]).label
        summary.append([s.patient_code, sid, f"{s.age:g}", "-" if s.mmse is None else f"{s.mmse:g}", f"{(s.eeg or {}).get('p_slow', 0)*100:.0f}%", f"{top.id} {an['posterior']['causes'][top.id]['mean']*100:.0f}%", act])
        _log_patient(out, s, an, None); print(f"  {s.patient_code}  {sid:<8} {summary[-1][5]:<10} {act}")
    from .report_pdf import build_pdf
    pdf = build_pdf(out / f"NeuroSetu_Results_batch_{_stamp()}.pdf", cmd, cases, None, out / "figs", summary=summary)
    bar = "=" * 74; print(f"\n{bar}\n  BATCH RESULTS PDF ({len(cases)} patients):\n  {pdf.resolve()}\n{bar}")

def cmd_stream(a):
    rp = load_replay(); sub = _find(rp, a.sample); ref = load_reference(); n = len(sub["epochs"])
    print(f"{sub['id']}  group {sub['group']}  age {sub['age']}  MMSE {sub['mmse']}  ({n} epochs of 5 s)\n")
    print(f"{'epoch':>6}{'time':>7}{'theta/alpha':>13}{'log':>8}{'pSlow':>8}  flag")
    for k in range(0, n, a.every):
        st = eeg_stats_at(rp, sub, k, ref)
        print(f"{k+1:>6}{(k+1)*5:>6}s{st['theta_alpha_ratio']:>13.2f}{st['log_theta_alpha']:>8.2f}{st['p_slow']*100:>7.1f}%  {'SLOW' if st['eeg_slow_flag'] else 'ok'}")
    st = eeg_stats_at(rp, sub, n - 1, ref)
    print(f"\nFinal ({n} epochs): ratio {st['theta_alpha_ratio']:.2f}, pSlow {st['p_slow']*100:.1f}%")

def cmd_dsep(a):
    ids = {c.id for c in MODEL.causes} | {f.id for f in MODEL.findings}
    for x in (a.x, a.y):
        if x not in ids: sys.exit(f"Unknown node '{x}'.")
    given = {k: v == "present" for k, v in _kv(a.given, ("present", "absent")).items()}
    r = d_separation_report(MODEL, mean_params(MODEL, a.band), a.x, a.y, given)
    print(r["text"]); print(f"\nGraph says d-separated: {r['d_separated']} | numbers say independent: {r['numerically_independent']} | agree: {r['agree']} | explaining away: {r['explaining_away_active']}")

def cmd_tests(a):
    s = _session(a); an = analyse(s, seed=a.seed); dec = an["decision"]
    print(f"Age band {an['band']} | best action now: {dec['decision']['best']} | EVPI {dec['evpi']:.2f}\n")
    print(f"{'test':<48}{'EVSI':>8}{'change%':>9}{'bits':>7}{'net':>9}")
    for t in dec["tests"]: print(f"{t['label'][:46]:<48}{t['evsi']:>8.2f}{t['change_prob']*100:>8.1f}%{t['info_bits']:>7.2f}{t['net']:>9.2f}" + ("   (already known)" if t["done"] else ""))
    print("\nNet = EVSI minus cost, radiation and travel points. A test is worth doing only when net > 0.")

def cmd_whatif(a):
    s = _session(a); an = analyse(s, seed=a.seed); ov = {k: (True if v == "present" else False if v == "absent" else None) for k, v in _kv(a.set).items()}
    after = run_what_if(MODEL, an["band"], an["hard"], an["soft"], ov)
    print(f"{'cause':<34}{'now':>8}{'after what-if':>16}")
    for c in MODEL.causes:
        print(f"{c.label:<34}{an['posterior']['causes'][c.id]['mean']*100:>7.1f}%{after['causes'][c.id]['mean']*100:>9.1f}%  [{after['causes'][c.id]['lo']*100:.0f}-{after['causes'][c.id]['hi']*100:.0f}]")

def cmd_mrf(a):
    s = _session(a); z = s.eeg["region_z"]; v = [z[r] for r in REGIONS]
    it, ex = propagate_scalp_mrf(v), solve_scalp_mrf(v)
    print(f"{'region':<10}{'raw z':>8}{'smoothed (50 it)':>18}{'exact':>8}")
    for i, r in enumerate(REGIONS): print(f"{r:<10}{v[i]:>8.2f}{it[i]:>18.2f}{ex[i]:>8.2f}")

def cmd_analysis(a):
    from .analysis.run import STEPS, run_steps
    steps = a.steps or STEPS
    if steps[0] != "s0_load": steps = ["s0_load"] + steps
    ns = run_steps(steps, out_dir=a.out)
    print(f"\nDone. Figures and results.json are in: {Path(a.out or OUT).resolve()}")
    if "s6_mrf" in steps and "s5_eval" in steps: _finish(a, "analysis", "python -m neurosetu analysis", R=ns["R"], out_dir=a.out)
    else: print("(PDF is written only when all steps run.)")

def cmd_infer(a):
    from .analysis.run import infer
    ev = {}
    for it in a.evidence:
        k, v = it.split("=", 1); ev[k] = v
    ok = {"Age": ["<60", "60-69", "70+"], "MMSE": ["<18", "18-23", "24+"], "Frontal": ["ok", "slow"], "Temporal": ["ok", "slow"], "Posterior": ["ok", "slow"]}
    for k, v in ev.items():
        if k not in ok or v not in ok[k]: sys.exit(f"Evidence {k}={v} not allowed. Allowed: " + "; ".join(f"{n}: {', '.join(x)}" for n, x in ok.items()))
    r = infer(ev); print("P(Group | " + (", ".join(f"{k}={v}" for k, v in ev.items()) or "no evidence") + ")")
    for g, p in sorted(r.items(), key=lambda kv: -kv[1]): print(f"  {g:<8}{p*100:6.1f}%  " + "#" * round(p * 40))

def cmd_all(a):
    import argparse
    out = Path(a.out or OUT)
    a.sample = "sub-020"; a.epochs = None; a.finding = None; a.age = a.mmse = a.pslow = None; a.sex = ""; a.patient = ""; a.protocol = "eyes_closed_10_20"; a.json = a.csv = None; a.seed = 7; a.no_mmse = False
    s1 = _session(a); an1 = analyse(s1, seed=7); print(text_report(s1, an1)); d1 = _dsep_for(an1)
    print("\n" + "#" * 74 + "\n"); a.every = 20; cmd_stream(a)
    print("\n" + "#" * 74 + "\n"); a.x, a.y, a.given, a.band = "AD", "FTD", ["EEG_slow=present"], "65to74"; cmd_dsep(a)
    print("\n" + "#" * 74 + "\n"); cmd_mrf(a)
    # the worked example from the final slides: age 66, slow EEG (pSlow 0.88), MMSE 21
    b = argparse.Namespace(patient="", age=66.0, mmse=21.0, sex="", protocol="eyes_closed_10_20", finding=None, pslow=0.88, sample=None, seed=7)
    s2 = _session(b); an2 = analyse(s2, seed=7)
    print("\n" + "#" * 74 + "\nWorked example from the final slides: age 66, pSlow 0.88, MMSE 21\n"); print(text_report(s2, an2))
    out.mkdir(parents=True, exist_ok=True)
    (out / "session.json").write_text(build_json(s1, an1)); (out / "session.csv").write_text(build_csv(s1, an1))
    print("\n" + "#" * 74 + "\n"); a.steps, a.out = None, str(out)
    from .analysis.run import STEPS, run_steps
    ns = run_steps(STEPS, out_dir=out)
    print("\n" + "#" * 74 + "\n"); a.evidence = ["Frontal=slow", "Temporal=slow", "Posterior=slow"]; cmd_infer(a)
    cmd = "python -m neurosetu all"
    cases = [_make_case(s1, an1, "Case 1: recorded person sub-020 (real EEG replayed)", cmd, "case1_", out, d1),
             _make_case(s2, an2, "Case 2: worked example from the final slides (age 66, slow EEG, MMSE 21)", cmd, "case2_", out, _dsep_for(an2))]
    _finish(a, "all", cmd, cases=cases, R=ns["R"], out_dir=out)

def main(argv=None):
    p = argparse.ArgumentParser(prog="python -m neurosetu", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = p.add_subparsers(dest="cmd", required=True)
    def intake(q):
        q.add_argument("--sample", help="a recorded person, for example sub-020 (python -m neurosetu samples)"); q.add_argument("--epochs", type=int, help="use only the first N epochs of the recording")
        q.add_argument("--age", type=float); q.add_argument("--mmse", type=float); q.add_argument("--sex", default=""); q.add_argument("--patient", default="")
        q.add_argument("--no-mmse", action="store_true", help="with --sample: do not use the person's MMSE"); q.add_argument("--protocol", default="eyes_closed_10_20", choices=list(PROTOCOL_TAGS))
        q.add_argument("--finding", "-f", action="append", metavar="ID=present|absent|unknown", help="repeat for each finding"); q.add_argument("--seed", type=int, default=7); q.add_argument("--pslow", type=float, help="typed chance (0-1) that the EEG is slowed, used as soft evidence when no recording is chosen")
        q.add_argument("--out", help="folder for the PDF, plots and data files (default: outputs/)"); q.add_argument("--no-pdf", action="store_true"); q.add_argument("--open", action="store_true", help="open the PDF when done")
    sp.add_parser("samples").set_defaults(f=cmd_samples); sp.add_parser("findings").set_defaults(f=cmd_findings)
    q = sp.add_parser("screen", help="full screening flow and report"); intake(q); q.add_argument("--json"); q.add_argument("--csv"); q.set_defaults(f=cmd_screen)
    q = sp.add_parser("new", help="interactive new-patient flow (asks every item, then offers the next patient)"); q.add_argument("--out"); q.add_argument("--no-pdf", action="store_true"); q.add_argument("--open", action="store_true"); q.set_defaults(f=cmd_new)
    q = sp.add_parser("patients", help="list everyone screened on this machine"); q.add_argument("--out"); q.add_argument("--csv", help="also write the list to this CSV file"); q.add_argument("--show", metavar="PT-001"); q.set_defaults(f=cmd_patients)
    q = sp.add_parser("batch", help="screen several recorded people as new patients, one PDF"); q.add_argument("--samples", help="comma list, for example sub-020,sub-029,sub-037"); q.add_argument("--all-samples", action="store_true"); q.add_argument("--out"); q.set_defaults(f=cmd_batch)
    q = sp.add_parser("stream"); q.add_argument("--sample", required=True); q.add_argument("--every", type=int, default=10); q.set_defaults(f=cmd_stream)
    q = sp.add_parser("dsep"); q.add_argument("x"); q.add_argument("y"); q.add_argument("--given", action="append", metavar="ID=present|absent"); q.add_argument("--band", default="65to74", choices=["under65", "65to74", "75plus"]); q.set_defaults(f=cmd_dsep)
    q = sp.add_parser("tests", help="value of information of each test"); intake(q); q.set_defaults(f=cmd_tests)
    q = sp.add_parser("whatif"); intake(q); q.add_argument("--set", action="append", metavar="ID=present|absent|unknown"); q.set_defaults(f=cmd_whatif)
    q = sp.add_parser("mrf"); intake(q); q.set_defaults(f=cmd_mrf)
    q = sp.add_parser("analysis", help="term-project analysis"); q.add_argument("--steps", nargs="*", help="s1_eda s2_unit1 s3_bayes s4_bn s5_eval s6_mrf"); q.add_argument("--out"); q.add_argument("--no-pdf", action="store_true"); q.add_argument("--open", action="store_true"); q.set_defaults(f=cmd_analysis)
    q = sp.add_parser("infer", help="query the pgmpy Bayesian network"); q.add_argument("evidence", nargs="*", metavar="Node=state"); q.set_defaults(f=cmd_infer)
    q = sp.add_parser("all", help="everything, and one results PDF"); q.add_argument("--out"); q.add_argument("--no-pdf", action="store_true"); q.add_argument("--open", action="store_true"); q.set_defaults(f=cmd_all)
    a = p.parse_args(argv); a.f(a)

if __name__ == "__main__": main()
