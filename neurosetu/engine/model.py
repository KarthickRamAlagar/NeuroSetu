"""Four-cause model tables (version 2.0.0), the same numbers as src/engine/tables.ts.
Evidence tier of every number: dataset = counted in the 88-person study (OpenNeuro ds004504), literature = a named paper (none yet),
expert = an estimate written for this prototype. Every expert number needs clinician review before real use."""
from __future__ import annotations
import math
from dataclasses import dataclass, field

CAUSE_IDS = ["AD", "FTD", "Vascular", "Treatable"]
REGIONS = ["frontal", "central", "temporal", "parietal", "occipital"]
BANDS = ["delta", "theta", "alpha", "beta", "gamma"]
N_EFF = {"dataset": 30, "literature": 40, "expert": 12}
SLOW_CUT_RATIO = 0.6
SLOW_CUT_LOG = math.log(SLOW_CUT_RATIO)
MMSE_CUT = 24

@dataclass
class Cell:
    p: float
    level: str
    n: int | None = None
    note: str = ""

def X(p: float) -> Cell: return Cell(p, "expert")
def D(k: int, n: int, note: str) -> Cell: return Cell((k + 1) / (n + 2), "dataset", n, note)   # counted cell, smoothed so a zero count is never a hard zero

def _prior(u, m, o): return {"under65": X(u), "65to74": X(m), "75plus": X(o)}
def _row(v): return {"AD": X(v[0]), "FTD": X(v[1]), "Vascular": X(v[2]), "Treatable": X(v[3])}

@dataclass
class Cause:
    id: str; label: str; note: str; prior: dict

@dataclass
class Finding:
    id: str; group: str; label: str; cells: dict; background: Cell; test_id: str | None = None

@dataclass
class Test:
    id: str; label: str; findings: list; cost_inr: tuple; radiation: int; access: int

@dataclass
class Action:
    id: str; label: str; note: str

@dataclass
class Model:
    version: str; causes: list; findings: list; tests: list; actions: list; benefit: dict; burden: dict
    not_modelled: str = ""
    def finding(self, fid: str) -> Finding: return self._by_id[fid]
    def __post_init__(self): self._by_id = {f.id: f for f in self.findings}

def _f(id, group, label, v, bg, test_id=None): return Finding(id, group, label, _row(v), X(bg), test_id)

CAUSES = [
    Cause("AD", "Alzheimer's disease (AD)", "Memory first, then everyday tasks and getting lost.", _prior(0.12, 0.25, 0.40)),
    Cause("FTD", "Frontotemporal dementia (FTD)", "Behaviour and language change early; memory is often kept longer.", _prior(0.10, 0.05, 0.03)),
    Cause("Vascular", "Vascular (blood-vessel) cause", "Falls, slowing and mood change; often after strokes or with high blood pressure.", _prior(0.06, 0.13, 0.22)),
    Cause("Treatable", "Treatable cause", "For example low vitamin B12, an under-active thyroid, depression or medicines. Can improve with treatment.", _prior(0.15, 0.12, 0.10)),
]
FINDINGS = [
    _f("memory_loss", "symptom", "Forgets recent things", [0.90, 0.40, 0.50, 0.55], 0.15),
    _f("repeats", "symptom", "Repeats questions or stories", [0.75, 0.25, 0.30, 0.25], 0.05),
    _f("gets_lost", "symptom", "Gets lost in familiar places", [0.55, 0.15, 0.25, 0.10], 0.02),
    _f("confusion", "symptom", "Confused about time or place", [0.40, 0.30, 0.40, 0.45], 0.05),
    _f("mood", "symptom", "Mood or behaviour change", [0.35, 0.85, 0.45, 0.65], 0.10),
    _f("sleep", "symptom", "Sleep trouble", [0.25, 0.30, 0.25, 0.55], 0.15),
    _f("daily_tasks", "symptom", "Struggles with everyday tasks", [0.60, 0.50, 0.55, 0.30], 0.03),
    _f("language", "symptom", "Trouble finding words", [0.35, 0.60, 0.25, 0.10], 0.05),
    _f("falls", "symptom", "Falls or slow walking", [0.10, 0.10, 0.55, 0.15], 0.05),
    _f("hallucinations", "symptom", "Sees things that are not there", [0.10, 0.10, 0.10, 0.05], 0.01),
    _f("stroke_htn", "history", "Stroke, or long-standing high blood pressure", [0.25, 0.20, 0.70, 0.20], 0.25),
    Finding("MMSE_low", "measure", "MMSE below 24",
            {"AD": X(0.80), "FTD": D(14, 23, "14 of 23 in the study"), "Vascular": X(0.60), "Treatable": X(0.35)}, D(0, 29, "0 of 29 healthy controls"), "mmse"),
    Finding("EEG_slow", "measure", "EEG slowing (theta / alpha above 0.6)",
            {"AD": D(24, 36, "24 of 36 in the study"), "FTD": D(12, 23, "12 of 23 in the study"), "Vascular": X(0.50), "Treatable": X(0.20)}, D(2, 29, "2 of 29 healthy controls"), "eeg"),
    _f("lab_reversible", "measure", "Blood test shows a reversible cause (low B12, thyroid, sugar, salt)", [0.08, 0.06, 0.10, 0.85], 0.05, "blood"),
    _f("ct_atrophy", "scan", "CT: brain shrinkage beyond age", [0.55, 0.50, 0.40, 0.10], 0.15, "ct_head"),
    _f("ct_infarct", "scan", "CT: old strokes or small-vessel change", [0.20, 0.15, 0.75, 0.10], 0.15, "ct_head"),
    _f("ct_structural", "scan", "CT: fluid build-up, bleed or mass", [0.03, 0.03, 0.05, 0.35], 0.02, "ct_head"),
    _f("mri_hippo", "scan", "MRI: shrinking of the memory area (hippocampus)", [0.80, 0.30, 0.35, 0.08], 0.12, "mri_brain"),
    _f("mri_frontotemporal", "scan", "MRI: shrinking at front and sides of the brain", [0.15, 0.80, 0.15, 0.05], 0.05, "mri_brain"),
    _f("mri_vascular", "scan", "MRI: white-matter damage or old strokes", [0.30, 0.20, 0.90, 0.15], 0.25, "mri_brain"),
    _f("mri_structural", "scan", "MRI: fluid build-up, clot or mass", [0.03, 0.03, 0.05, 0.40], 0.02, "mri_brain"),
    _f("spect_tp", "scan", "SPECT: low blood flow at back and sides", [0.75, 0.15, 0.25, 0.10], 0.10, "spect"),
    _f("spect_frontal", "scan", "SPECT: low blood flow at the front", [0.15, 0.75, 0.20, 0.10], 0.08, "spect"),
    _f("pet_tp", "scan", "PET: low sugar use at back and sides", [0.85, 0.20, 0.25, 0.10], 0.08, "pet"),
    _f("pet_frontal", "scan", "PET: low sugar use at the front", [0.15, 0.85, 0.20, 0.10], 0.06, "pet"),
]
TESTS = [
    Test("mmse", "MMSE memory test (10 minutes)", ["MMSE_low"], (0, 0), 0, 1),
    Test("blood", "Blood tests: B12, thyroid, sugar, salt", ["lab_reversible"], (300, 900), 0, 1),
    Test("eeg", "EEG (brain waves, 20 minutes)", ["EEG_slow"], (800, 2500), 0, 2),
    Test("ct_head", "CT scan of the head", ["ct_atrophy", "ct_infarct", "ct_structural"], (1500, 4000), 2, 2),
    Test("mri_brain", "MRI of the brain", ["mri_hippo", "mri_frontotemporal", "mri_vascular", "mri_structural"], (4000, 9000), 0, 3),
    Test("spect", "SPECT scan (brain blood flow)", ["spect_tp", "spect_frontal"], (8000, 15000), 2, 3),
    Test("pet", "PET scan (brain sugar use)", ["pet_tp", "pet_frontal"], (15000, 30000), 3, 3),
]
ACTIONS = [
    Action("monitor", "Watch and review", "No tests now. Review again in about 3 months."),
    Action("basic_tests", "Basic tests first", "Blood tests for treatable causes (for example vitamin B12 and thyroid), blood pressure and a mood check; targeted EEG if not done."),
    Action("refer", "Refer to a specialist", "A neurologist or memory clinic, with brain imaging."),
]
BENEFIT = {
    "AD": {"monitor": -40, "basic_tests": -10, "refer": 30}, "FTD": {"monitor": -40, "basic_tests": -15, "refer": 35},
    "Vascular": {"monitor": -30, "basic_tests": -5, "refer": 25}, "Treatable": {"monitor": -50, "basic_tests": 40, "refer": 20},
}
BURDEN = {"monitor": 0, "basic_tests": -3, "refer": -12}
MODEL = Model("2.0.0", CAUSES, FINDINGS, TESTS, ACTIONS, BENEFIT, BURDEN,
              "Lewy body dementia, normal-pressure hydrocephalus and other rarer causes are not modelled. A finding such as hallucinations can point to them.")
CAUSE_LABEL = {**{c.id: c.label for c in CAUSES}, "None": "None of these"}

def age_band(age: float) -> str:
    return "under65" if age < 65 else "65to74" if age < 75 else "75plus"
