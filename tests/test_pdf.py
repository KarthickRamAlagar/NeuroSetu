"""The results PDF is built for a screening case (fast; the full analysis PDF is exercised by `python -m neurosetu all`)."""
from pathlib import Path
from neurosetu import case_plots as cp
from neurosetu.cli import _make_case, _dsep_for
from neurosetu.engine.session import Session, analyse
from neurosetu.report_pdf import build_pdf

def test_case_pdf(tmp_path):
    s = Session(age=66, mmse=21); s.eeg = {"epochs_seen": 30, "p_slow": 0.88, "band_powers": None, "tests": None}
    a = analyse(s, seed=7); c = _make_case(s, a, "Case", "pytest", "case_", tmp_path, _dsep_for(a))
    pdf = build_pdf(tmp_path / "r.pdf", "pytest", [c], None, tmp_path / "figs")
    assert pdf.exists() and pdf.stat().st_size > 20000
    assert abs(a["posterior"]["causes"]["AD"]["mean"] - 0.718) < 0.001   # the slides' worked example (72%)


def test_new_patient_flow(tmp_path):
    """A new patient gets the next code; the same code becomes the next visit; the log lists everyone; case pictures include the brain maps."""
    import argparse
    from neurosetu import cli
    ns = lambda **k: argparse.Namespace(**{**dict(patient="", age=None, mmse=None, sex="", protocol="eyes_closed_10_20", sample="sub-020", no_mmse=False, epochs=None, finding=None, pslow=None, seed=7, out=str(tmp_path), no_pdf=True, open=False, json=None, csv=None), **k})
    cli.cmd_screen(ns()); cli.cmd_screen(ns(sample="sub-037")); cli.cmd_screen(ns(patient="PT-001"))
    L = cli._load_patients(tmp_path)
    assert [p["patient_code"] for p in L] == ["PT-001", "PT-002", "PT-001"] and [p["visit"] for p in L] == [1, 1, 2]
    for f in ("case_brain2d.png", "case_brain3d.png", "case_scalp.png", "case_bands.png", "case_posterior.png", "case_decision.png"): assert (tmp_path / "figs" / f).exists(), f
    cli.cmd_patients(argparse.Namespace(out=str(tmp_path), show=None, csv=str(tmp_path / "p.csv"))); assert (tmp_path / "p.csv").exists()
