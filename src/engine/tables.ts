import type { Cell, CauseDef, FindingDef, Model, AgeBand, CauseId, Level } from "../types";
import { CAUSE_IDS } from "../types";

/**
 * Four-cause model tables (version 2.0.0, English only).
 * Evidence tier of every number: "dataset" = counted in the 88-person study (OpenNeuro ds004504, one hospital in Greece),
 * "literature" = from a named paper (none are used yet), "expert" = an estimate written for this prototype.
 * Every expert number must be reviewed by a clinician before any real use.
 */
export const N_EFF: Record<Level, number> = { dataset: 30, literature: 40, expert: 12 };
/** EEG slowing cut: theta/alpha ratio above 0.6, i.e. log(theta/alpha) above ln 0.6 = -0.511.
 *  This is the cut that reproduces the counted cells 24/36, 12/23 and 2/29 (tested against the 88-person table). */
export const SLOW_CUT_RATIO = 0.6;
export const SLOW_CUT_LOG = Math.log(SLOW_CUT_RATIO);
export const MMSE_CUT = 24;

const X = (p: number): Cell => ({ p, level: "expert" });
/** counted cell, smoothed with +1/+2 so a count of 0 never gives a hard zero */
const D = (k: number, n: number, note: string): Cell => ({ p: (k + 1) / (n + 2), level: "dataset", n, note });
const prior = (u: number, m: number, o: number): Record<AgeBand, Cell> => ({ under65: X(u), "65to74": X(m), "75plus": X(o) });
type Row = [number, number, number, number];
const row = (v: Row): Record<CauseId, Cell> => ({ AD: X(v[0]), FTD: X(v[1]), Vascular: X(v[2]), Treatable: X(v[3]) });
const f = (id: string, group: FindingDef["group"], label: string, v: Row, bg: number, testId?: string): FindingDef => ({ id, group, label, testId, cells: row(v), background: X(bg) });

const causes: CauseDef[] = [
  { id: "AD", label: "Alzheimer's disease (AD)", note: "Memory first, then everyday tasks and getting lost.", prior: prior(0.12, 0.25, 0.40) },
  { id: "FTD", label: "Frontotemporal dementia (FTD)", note: "Behaviour and language change early; memory is often kept longer.", prior: prior(0.10, 0.05, 0.03) },
  { id: "Vascular", label: "Vascular (blood-vessel) cause", note: "Falls, slowing and mood change; often after strokes or with high blood pressure.", prior: prior(0.06, 0.13, 0.22) },
  { id: "Treatable", label: "Treatable cause", note: "For example low vitamin B12, an under-active thyroid, depression or medicines. Can improve with treatment.", prior: prior(0.15, 0.12, 0.10) },
];

const findings: FindingDef[] = [
  f("memory_loss", "symptom", "Forgets recent things", [0.90, 0.40, 0.50, 0.55], 0.15),
  f("repeats", "symptom", "Repeats questions or stories", [0.75, 0.25, 0.30, 0.25], 0.05),
  f("gets_lost", "symptom", "Gets lost in familiar places", [0.55, 0.15, 0.25, 0.10], 0.02),
  f("confusion", "symptom", "Confused about time or place", [0.40, 0.30, 0.40, 0.45], 0.05),
  f("mood", "symptom", "Mood or behaviour change", [0.35, 0.85, 0.45, 0.65], 0.10),
  f("sleep", "symptom", "Sleep trouble", [0.25, 0.30, 0.25, 0.55], 0.15),
  f("daily_tasks", "symptom", "Struggles with everyday tasks", [0.60, 0.50, 0.55, 0.30], 0.03),
  f("language", "symptom", "Trouble finding words", [0.35, 0.60, 0.25, 0.10], 0.05),
  f("falls", "symptom", "Falls or slow walking", [0.10, 0.10, 0.55, 0.15], 0.05),
  f("hallucinations", "symptom", "Sees things that are not there", [0.10, 0.10, 0.10, 0.05], 0.01),
  f("stroke_htn", "history", "Stroke, or long-standing high blood pressure", [0.25, 0.20, 0.70, 0.20], 0.25),
  {
    id: "MMSE_low", group: "measure", testId: "mmse", label: "MMSE below 24",
    // AD is an expert value: the study's AD group was all moderate-stage (36 of 36 below 24); a clinic also sees early cases.
    cells: { AD: X(0.80), FTD: D(14, 23, "14 of 23 in the study"), Vascular: X(0.60), Treatable: X(0.35) }, background: D(0, 29, "0 of 29 healthy controls"),
  },
  {
    id: "EEG_slow", group: "measure", testId: "eeg", label: "EEG slowing (theta / alpha above 0.6)",
    cells: { AD: D(24, 36, "24 of 36 in the study"), FTD: D(12, 23, "12 of 23 in the study"), Vascular: X(0.50), Treatable: X(0.20) }, background: D(2, 29, "2 of 29 healthy controls"),
  },
  f("lab_reversible", "measure", "Blood test shows a reversible cause (low B12, thyroid, sugar, salt)", [0.08, 0.06, 0.10, 0.85], 0.05, "blood"),
  f("ct_atrophy", "scan", "CT: brain shrinkage beyond age", [0.55, 0.50, 0.40, 0.10], 0.15, "ct_head"),
  f("ct_infarct", "scan", "CT: old strokes or small-vessel change", [0.20, 0.15, 0.75, 0.10], 0.15, "ct_head"),
  f("ct_structural", "scan", "CT: fluid build-up, bleed or mass", [0.03, 0.03, 0.05, 0.35], 0.02, "ct_head"),
  f("mri_hippo", "scan", "MRI: shrinking of the memory area (hippocampus)", [0.80, 0.30, 0.35, 0.08], 0.12, "mri_brain"),
  f("mri_frontotemporal", "scan", "MRI: shrinking at front and sides of the brain", [0.15, 0.80, 0.15, 0.05], 0.05, "mri_brain"),
  f("mri_vascular", "scan", "MRI: white-matter damage or old strokes", [0.30, 0.20, 0.90, 0.15], 0.25, "mri_brain"),
  f("mri_structural", "scan", "MRI: fluid build-up, clot or mass", [0.03, 0.03, 0.05, 0.40], 0.02, "mri_brain"),
  f("spect_tp", "scan", "SPECT: low blood flow at back and sides", [0.75, 0.15, 0.25, 0.10], 0.10, "spect"),
  f("spect_frontal", "scan", "SPECT: low blood flow at the front", [0.15, 0.75, 0.20, 0.10], 0.08, "spect"),
  f("pet_tp", "scan", "PET: low sugar use at back and sides", [0.85, 0.20, 0.25, 0.10], 0.08, "pet"),
  f("pet_frontal", "scan", "PET: low sugar use at the front", [0.15, 0.85, 0.20, 0.10], 0.06, "pet"),
];

export const MODEL: Model = {
  version: "2.0.0", causes, findings,
  tests: [
    { id: "mmse", label: "MMSE memory test (10 minutes)", findings: ["MMSE_low"], costInr: [0, 0], radiation: 0, access: 1 },
    { id: "blood", label: "Blood tests: B12, thyroid, sugar, salt", findings: ["lab_reversible"], costInr: [300, 900], radiation: 0, access: 1 },
    { id: "eeg", label: "EEG (brain waves, 20 minutes)", findings: ["EEG_slow"], costInr: [800, 2500], radiation: 0, access: 2 },
    { id: "ct_head", label: "CT scan of the head", findings: ["ct_atrophy", "ct_infarct", "ct_structural"], costInr: [1500, 4000], radiation: 2, access: 2 },
    { id: "mri_brain", label: "MRI of the brain", findings: ["mri_hippo", "mri_frontotemporal", "mri_vascular", "mri_structural"], costInr: [4000, 9000], radiation: 0, access: 3 },
    { id: "spect", label: "SPECT scan (brain blood flow)", findings: ["spect_tp", "spect_frontal"], costInr: [8000, 15000], radiation: 2, access: 3 },
    { id: "pet", label: "PET scan (brain sugar use)", findings: ["pet_tp", "pet_frontal"], costInr: [15000, 30000], radiation: 3, access: 3 },
  ],
  actions: [
    { id: "monitor", label: "Watch and review", note: "No tests now. Review again in about 3 months." },
    { id: "basic_tests", label: "Basic tests first", note: "Blood tests for treatable causes (for example vitamin B12 and thyroid), blood pressure and a mood check; targeted EEG if not done." },
    { id: "refer", label: "Refer to a specialist", note: "A neurologist or memory clinic, with brain imaging." },
  ],
  benefit: {
    AD: { monitor: -40, basic_tests: -10, refer: 30 }, FTD: { monitor: -40, basic_tests: -15, refer: 35 },
    Vascular: { monitor: -30, basic_tests: -5, refer: 25 }, Treatable: { monitor: -50, basic_tests: 40, refer: 20 },
  },
  burden: { monitor: 0, basic_tests: -3, refer: -12 },
  notModelled: "Lewy body dementia, normal-pressure hydrocephalus and other rarer causes are not modelled. A finding such as hallucinations can point to them.",
};
export const FINDING_BY_ID: Record<string, FindingDef> = Object.fromEntries(findings.map((x) => [x.id, x]));
export const CAUSE_LABEL: Record<string, string> = { ...Object.fromEntries(causes.map((c) => [c.id, c.label])), None: "None of these" };
export const SHORT: Record<string, string> = { AD: "AD", FTD: "FTD", Vascular: "Vascular", Treatable: "Treatable", None: "None of these" };
export const ALL_CAUSES = CAUSE_IDS;
export const ageBand = (age: number): AgeBand => (age < 65 ? "under65" : age < 75 ? "65to74" : "75plus");
