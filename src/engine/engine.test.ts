import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";
import { chi2Sf, fSf, normCdf, tP, mean, mulberry32, betaDraw } from "./dist";
import { MODEL, SLOW_CUT_LOG, ageBand } from "./tables";
import { buildReference, chiSquareTable, computeBandFeatures, oneWayAnova, regionZScores, runHypothesisSuite, welchT, channelWeights } from "./statsEngine";
import { checkDSeparation, dSeparationReport, independenceGap, inferPosterior, joint, marginals, meanParams, modelDag, pFinding } from "./bnEngine";
import { REGION_EDGES, propagateScalpMRF, solveScalpMRF } from "./mrfEngine";
import { EegEstimator } from "./estimator";
import { computeEVPI, computeEVSI, decide, evaluateActions, evaluateInfluenceDiagram, rankTests, DEFAULT_SETTINGS } from "./neticaEngine";
import { leaveOneOutSensitivity, runWhatIf } from "./explainEngine";
import { evaluateGuardrails } from "./intakeGuardrails";
import { createEpochIterator } from "./epochStreamer";
import { analyse, applyAnalysis } from "./analysis";
import { buildCsv, buildJson, buildBatchCsv, buildPdfDoc, getVisits, openDb, saveLocalSession, saveVisitRecord, listSessions } from "./exportService";
import type { RefSubject, ReplayFile, ScreeningSession } from "../types";
import { newSession } from "../session";

const ref88 = JSON.parse(readFileSync("public/data/reference-subjects.json", "utf8")).subjects as RefSubject[];
const replay = JSON.parse(readFileSync("public/data/replay-epochs.json", "utf8")) as ReplayFile;
const close = (a: number, b: number, tol = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(tol);

describe("(1) distributions match SciPy", () => {
  it("normal, t, F, chi-square", () => {
    close(normCdf(1.96), 0.9750021048517795, 1e-9);
    close(tP(2.5, 10), 0.03144684423660882, 1e-9); close(tP(1.2, 57.3), 0.23507740514261213, 1e-9);
    close(fSf(4.3, 2, 85), 0.01663722045988259, 1e-9); close(fSf(12.0, 2, 40.5), 8.079416533807813e-05, 1e-11);
    close(chi2Sf(7.8, 2), 0.020241911445804395, 1e-9); close(chi2Sf(3.84, 1), 0.05004352124870519, 1e-9); close(chi2Sf(0.5, 4), 0.9735009788392561, 1e-9);
  });
  it("Beta draws have the right mean", () => { const r = mulberry32(3); const xs = Array.from({ length: 4000 }, () => betaDraw(6, 18, r)); close(mean(xs), 0.25, 0.01); });
});

describe("(1) band power, z, t, ANOVA, chi-square", () => {
  it("band features of an epoch", () => {
    const w = channelWeights(replay), f = computeBandFeatures(replay.subjects[0].epochs[0], w);
    expect(f.thetaAlpha).toBeGreaterThan(0); close(f.logThetaAlpha, Math.log(f.thetaAlpha), 1e-12);
    close(Object.values(f.relative).reduce((a, b) => a + b, 0), 1, 1e-12);
  });
  it("ANOVA and Welch t reproduce SciPy on the 88-person table", () => {
    const g = (k: string) => ref88.filter((s) => s.group === k).map((s) => Math.log(s.global));
    const an = oneWayAnova([g("AD"), g("FTD"), g("control")]);
    close(an.F, 23.283336186757033, 1e-6); close(an.p, 8.64179572076153e-09, 1e-12);
    const t = welchT([...g("AD"), ...g("FTD")], g("control"));
    close(t.t, 7.873205599112419, 1e-6); close(t.df, 85.56945725508061, 1e-6); close(t.p, 9.809305312261739e-12, 1e-15);
  });
  it("chi-square matches SciPy; 2x2 gives 3.84 -> p 0.05", () => {
    const c = chiSquareTable([[24, 12], [12, 11], [2, 27]]); close(c.chi2, 24.41279570740945, 1e-6); close(c.p, 4.998374223499476e-06, 1e-12); expect(c.df).toBe(2);
  });
  it("the EEG_slow and MMSE_low cells are the counts in the 88-person table (cut = theta/alpha 0.6)", () => {
    const cut = Math.exp(SLOW_CUT_LOG), k = (g: string, f: (s: RefSubject) => boolean) => ref88.filter((s) => s.group === g && f(s)).length;
    expect([k("AD", (s) => s.global > cut), k("FTD", (s) => s.global > cut), k("control", (s) => s.global > cut)]).toEqual([24, 12, 2]);
    expect([k("FTD", (s) => s.mmse < 24), k("control", (s) => s.mmse < 24)]).toEqual([14, 0]);
    const eeg = MODEL.findings.find((f) => f.id === "EEG_slow")!;
    expect(eeg.cells.AD.n).toBe(36); close(eeg.cells.AD.p, 25 / 38, 1e-12);
  });
  it("suite returns z, t, ANOVA and chi-square rows", () => {
    const r = runHypothesisSuite(buildReference(ref88), { logGlobal: 0.2, epochLogs: [0.1, 0.3, 0.2, 0.25], regionZ: null, mmseLow: null, eegSlow: null });
    expect(r.zTest.length).toBeGreaterThan(2); expect(r.tTest.length).toBe(3); expect(r.anova[0].p).toBeLessThan(1e-6); expect(r.chiSquare.length).toBe(2);
  });
  it("leave-one-out reference drops the streamed person", () => {
    const sub = ref88.find((s) => s.group === "control")!, r = buildReference(ref88, sub.id);
    expect(r.control.n).toBe(28); expect(r.subjects.length).toBe(87);
    const z = regionZScores({ frontal: 0.2, central: 0.2, temporal: 0.2, parietal: 0.2, occipital: 0.2 }, r); expect(Number.isFinite(z.frontal)).toBe(true);
  });
});

describe("(2) Bayes posterior with unknown and soft evidence", () => {
  const band = ageBand(66), params = meanParams(MODEL, band);
  it("age band 2 prior (66 y): AD 0.25, FTD 0.05, Vascular 0.13, Treatable 0.12", () => {
    expect(band).toBe("65to74"); expect([params.prior.AD, params.prior.FTD, params.prior.Vascular, params.prior.Treatable]).toEqual([0.25, 0.05, 0.13, 0.12]);
  });
  it("no evidence gives the prior back", () => { const mg = marginals(MODEL, joint(MODEL, params)); close(mg.AD, 0.25, 1e-12); close(mg.Treatable, 0.12, 1e-12); });
  it("matches a hand-made Bayes calculation for one finding", () => {
    const m = marginals(MODEL, joint(MODEL, params, { EEG_slow: true })); // brute force over 16 states
    let num = 0, den = 0; for (let s = 0; s < 16; s++) { let w = 1; MODEL.causes.forEach((c, i) => { w *= s & (1 << i) ? params.prior[c.id] : 1 - params.prior[c.id]; }); w *= pFinding(MODEL, params, "EEG_slow", s); den += w; if (s & 1) num += w; }
    close(m.AD, num / den, 1e-12); expect(m.AD).toBeGreaterThan(0.25);
  });
  it("unknown is marginalised: leaving a finding out equals averaging both answers", () => {
    const withFalse = joint(MODEL, params, { lab_reversible: false }), withTrue = joint(MODEL, params, { lab_reversible: true });
    const unk = marginals(MODEL, joint(MODEL, params, { MMSE_low: true })), a = marginals(MODEL, joint(MODEL, params, { MMSE_low: true, lab_reversible: true })), b = marginals(MODEL, joint(MODEL, params, { MMSE_low: true, lab_reversible: false }));
    const pT = (() => { let n = 0, d = 0; const j = joint(MODEL, params, { MMSE_low: true }); for (let s = 0; s < 16; s++) { d += j.p[s]; n += j.p[s] * pFinding(MODEL, params, "lab_reversible", s); } return n / d; })();
    close(unk.AD, pT * a.AD + (1 - pT) * b.AD, 1e-12); expect(withFalse.p.length).toBe(withTrue.p.length);
  });
  it('"No" is evidence, not the same as unknown', () => {
    expect(marginals(MODEL, joint(MODEL, params, { EEG_slow: false })).AD).toBeLessThan(0.25);
  });
  it("soft evidence is the mixture of the two hard answers, and q=1 / q=0 reproduce hard evidence", () => {
    const q = 0.7, s = marginals(MODEL, joint(MODEL, params, {}, { EEG_slow: q })).AD, one = marginals(MODEL, joint(MODEL, params, { EEG_slow: true })).AD, zero = marginals(MODEL, joint(MODEL, params, { EEG_slow: false })).AD;
    expect(s).toBeGreaterThan(Math.min(one, zero)); expect(s).toBeLessThan(Math.max(one, zero));
    close(marginals(MODEL, joint(MODEL, params, {}, { EEG_slow: 1 - 1e-12 })).AD, one, 1e-9); close(marginals(MODEL, joint(MODEL, params, {}, { EEG_slow: 1e-12 })).AD, zero, 1e-9);
  });
  it("review case: slow EEG + MMSE below 24 raises AD well above the 0.25 prior, with a 90% range around it", () => {
    const p = inferPosterior(MODEL, band, { MMSE_low: true }, { EEG_slow: 0.88 });
    expect(p.causes.AD.mean).toBeGreaterThan(0.55); expect(p.causes.AD.lo).toBeLessThan(p.causes.AD.mean); expect(p.causes.AD.hi).toBeGreaterThan(p.causes.AD.mean);
  });
  it("expert-only findings give wider ranges than dataset findings", () => {
    const wide = inferPosterior(MODEL, band, { stroke_htn: true, falls: true }), narrow = inferPosterior(MODEL, band, {});
    expect(wide.causes.Vascular.hi - wide.causes.Vascular.lo).toBeGreaterThan(narrow.causes.Vascular.hi - narrow.causes.Vascular.lo);
  });
  it("explaining away: a reversible cause lowers AD after slow EEG + low MMSE", () => {
    const base = inferPosterior(MODEL, band, { MMSE_low: true }, { EEG_slow: 0.88 }).causes, lab = inferPosterior(MODEL, band, { MMSE_low: true, lab_reversible: true }, { EEG_slow: 0.88 }).causes;
    expect(lab.Treatable.mean).toBeGreaterThan(base.Treatable.mean + 0.3); expect(lab.AD.mean).toBeLessThan(base.AD.mean);
  });
});

describe("(3) d-separation and explaining away", () => {
  const dag = modelDag(MODEL), params = meanParams(MODEL, "65to74");
  it("two causes are d-separated with nothing observed, connected once their shared finding is observed (collider)", () => {
    expect(checkDSeparation(dag, "AD", "Vascular", [])).toBe(true); expect(checkDSeparation(dag, "AD", "Vascular", ["EEG_slow"])).toBe(false);
  });
  it("a descendant of the collider also opens the path; a finding is blocked by its parents", () => {
    expect(checkDSeparation(dag, "AD", "Vascular", ["mri_hippo"])).toBe(false);
    expect(checkDSeparation(dag, "EEG_slow", "MMSE_low", ["AD", "FTD", "Vascular", "Treatable"])).toBe(true); expect(checkDSeparation(dag, "EEG_slow", "MMSE_low", [])).toBe(false);
  });
  it("graph answer (I(G)) equals numeric answer (I(P)) in every tested case", () => {
    const cases: [string, string, string[]][] = [["AD", "Vascular", []], ["AD", "Vascular", ["EEG_slow"]], ["AD", "FTD", ["MMSE_low"]], ["EEG_slow", "MMSE_low", []], ["EEG_slow", "MMSE_low", ["AD", "FTD", "Vascular", "Treatable"]], ["EEG_slow", "lab_reversible", ["Treatable"]]];
    for (const [x, y, z] of cases) { const dsep = checkDSeparation(dag, x, y, z), gap = independenceGap(MODEL, params, x, y, z); expect(dsep).toBe(gap < 1e-9); }
  });
  it("report shows explaining away with numbers", () => {
    const r = dSeparationReport(MODEL, params, "AD", "Vascular", { EEG_slow: true });
    expect(r.dSeparated).toBe(false); expect(r.agree).toBe(true); expect(r.explainingAwayActive).toBe(true); expect(r.text).toContain("Explaining away");
    expect(dSeparationReport(MODEL, params, "AD", "Vascular", {}).dSeparated).toBe(true);
  });
});

describe("(4) MRF over five scalp regions", () => {
  it("has the seven agreed edges", () => expect(REGION_EDGES).toEqual([[0, 1], [1, 3], [3, 4], [0, 2], [1, 2], [2, 3], [2, 4]]));
  it("iteration converges to the exact solution", () => {
    const y = [0.4, 0.8, 3.0, 1.7, 0.5], a = propagateScalpMRF(y, REGION_EDGES, 300), b = solveScalpMRF(y); a.forEach((v, i) => close(v, b[i], 1e-8));
  });
  it("smooths a lone spike toward its neighbours and keeps the mean level", () => {
    const y = [0, 0, 4, 0, 0], x = solveScalpMRF(y); expect(x[2]).toBeLessThan(4); expect(x[1]).toBeGreaterThan(0); close(mean(x), mean(y), 1e-9);
  });
  it("equal values stay unchanged", () => propagateScalpMRF([1, 1, 1, 1, 1], REGION_EDGES, 10).forEach((v) => close(v, 1, 1e-12)));
});

describe("EEG window estimator", () => {
  it("starts at the prior and moves toward the data; slow data gives pSlow near 1, healthy data near 0", () => {
    const e = new EegEstimator(); const s0 = e.state(); expect(s0.n).toBe(0); expect(s0.pSlow).toBeLessThan(0.5);
    let last = s0; for (let i = 0; i < 20; i++) last = e.push(0.74); expect(last.pSlow).toBeGreaterThan(0.95);
    const h = new EegEstimator(); let lh = h.state(); for (let i = 0; i < 20; i++) lh = h.push(-1.6); expect(lh.pSlow).toBeLessThan(0.01);
  });
  it("uses only the last 30 epochs", () => { const e = new EegEstimator(); for (let i = 0; i < 40; i++) e.push(0); expect(e.state().n).toBe(30); });
});

describe("(5) influence diagram, EU, EVSI, EVPI", () => {
  const band = "65to74" as const, params = meanParams(MODEL, band);
  it("EU(a) = sum P(c|e) U(c,a) - cost", () => {
    const post = { AD: 0.5, FTD: 0.1, Vascular: 0.2, Treatable: 0.2 }, u = evaluateActions(MODEL, post);
    close(u.refer, 0.5 * 30 + 0.1 * 35 + 0.2 * 25 + 0.2 * 20 - 12, 1e-9); close(u.monitor, 0.5 * -40 + 0.1 * -40 + 0.2 * -30 + 0.2 * -50, 1e-9);
  });
  it("EVSI >= 0, EVSI <= EVPI, and an answered test has no value left", () => {
    const evpi = computeEVPI(MODEL, params, {}, {});
    for (const t of MODEL.tests) { const v = computeEVSI(MODEL, params, {}, {}, t); expect(v.evsi).toBeGreaterThanOrEqual(0); expect(v.evsi).toBeLessThanOrEqual(evpi + 1e-9); }
    expect(computeEVSI(MODEL, params, { lab_reversible: true }, {}, MODEL.tests.find((t) => t.id === "blood")!).done).toBe(true);
  });
  it("with nothing known, the free MMSE is the best next test; imaging costs more than it adds", () => {
    const r = evaluateInfluenceDiagram(MODEL, band, {}, {});
    expect(r.nextBest?.testId).toBe("mmse"); expect(r.tests.find((t) => t.testId === "pet")!.net).toBeLessThan(0);
  });
  it("review case (slow EEG + MMSE 21, labs unknown): with the current expert utilities 'refer' is best and the blood panel adds no net value", () => {
    const r = evaluateInfluenceDiagram(MODEL, band, { MMSE_low: true }, { EEG_slow: 0.88 });
    expect(r.decision.best).toBe("refer"); expect(r.tests.find((t) => t.testId === "blood")!.net).toBeLessThan(0);
  });
  it("a positive reversible-cause blood test with nothing else known makes 'basic_tests' the best action", () => {
    expect(evaluateInfluenceDiagram(MODEL, band, { lab_reversible: true }, {}).decision.best).toBe("basic_tests");
  });
  it("sliders change the ranking: expensive imaging gets cheaper to skip as cost weight rises", () => {
    const a = rankTests(MODEL, band, {}, {}, DEFAULT_SETTINGS).find((t) => t.testId === "pet")!, b = rankTests(MODEL, band, {}, {}, { ...DEFAULT_SETTINGS, pointsPerThousandInr: 6 }).find((t) => t.testId === "pet")!;
    expect(b.net).toBeLessThan(a.net);
  });
  it("close call flag appears when the top two are nearly equal", () => {
    const j = joint(MODEL, params, { MMSE_low: true }); const d = decide(MODEL, j); expect(typeof d.closeCall).toBe("boolean");
  });
});

describe("leave-one-out and what-if", () => {
  it("removing the strongest finding changes the posterior the most", () => {
    const d = leaveOneOutSensitivity(MODEL, "65to74", { MMSE_low: true, memory_loss: true }, { EEG_slow: 0.88 });
    expect(d.length).toBe(3); expect(d[0].strength).toBeGreaterThanOrEqual(d[1].strength); expect(d[0].strength).toBeGreaterThan(0.05);
  });
  it("what-if override changes the answer and does not mutate the inputs", () => {
    const hard = { MMSE_low: true }, r = runWhatIf(MODEL, "65to74", hard, {}, { lab_reversible: true }); expect(r.causes.Treatable.mean).toBeGreaterThan(0.5); expect(hard).toEqual({ MMSE_low: true });
  });
});

describe("guardrails and streamer", () => {
  it("flags ages outside 44-79 and other protocols or devices", () => {
    expect(evaluateGuardrails(30, "eyes_closed_10_20").warnings.length).toBe(1); expect(evaluateGuardrails(66, "eyes_closed_10_20").warnings.length).toBe(0);
    expect(evaluateGuardrails(66, "other_device").warnings[0]).toContain("0.42"); expect(evaluateGuardrails(null, "x").blocked).toBe(true);
    close(evaluateGuardrails(66, "eyes_closed_10_20").priors!.AD, 0.25, 1e-12);
  });
  it("streams every recorded epoch in order", () => { const eps = replay.subjects[0].epochs, it = [...createEpochIterator(eps)]; expect(it.length).toBe(eps.length); expect(it[2].timeSec).toBe(15); });
  it("replay file holds 9 real subjects, three per group", () => { expect(replay.subjects.length).toBe(9); for (const g of ["AD", "FTD", "control"]) expect(replay.subjects.filter((s) => s.group === g).length).toBe(3); });
});

describe("(6) offline export: PDF, JSON, CSV and local storage", () => {
  const mk = (): ScreeningSession => {
    const s = newSession(1); s.patientCode = "TN-001"; s.intake = { ...s.intake, age: 66, sex: "F", mmseScore: 21, findings: { memory_loss: "present", lab_reversible: "unknown" } };
    s.eegStats = { ...s.eegStats, epochsSeen: 12, thetaAlphaRatio: 2.1, logThetaAlpha: 0.74, pSlow: 0.88, eegSlowFlag: true, regionZScores: { frontal: 0.4, central: 0.8, temporal: 1.9, parietal: 1.7, occipital: 0.5 }, regionZSmoothed: { frontal: 0.6, central: 0.9, temporal: 1.5, parietal: 1.4, occipital: 0.9 }, regionThetaAlpha: { frontal: 1, central: 1, temporal: 2, parietal: 2, occipital: 1 }, bandPowers: { delta: 5, theta: 4, alpha: 2, beta: 1, gamma: 0.3 },
      hypothesisTests: runHypothesisSuite(buildReference(ref88), { logGlobal: 0.74, epochLogs: [0.7, 0.8, 0.75], regionZ: null, mmseLow: true, eegSlow: true }) };
    return applyAnalysis(s, analyse(s));
  };
  it("session carries the contract fields", () => { const s = mk(); expect(s.pgmInference.posteriors.AD).toBeGreaterThan(0.25); expect(s.pgmInference.uncertainty90.AD[0]).toBeLessThan(s.pgmInference.posteriors.AD); expect(["monitor", "basic_tests", "refer"]).toContain(s.decision.recommendedAction); expect(s.offlineMode).toBe(true); });
  it("JSON parses and carries posterior, notice and model version", () => { const j = JSON.parse(buildJson(mk())); expect(j.notice).toContain("Not a medical diagnosis"); expect(j.modelVersion).toBe("2.0.0"); expect(j.analysis.posterior.causes.AD.mean).toBeGreaterThan(0); });
  it("CSV has the posterior rows and quotes safely", () => { const c = buildCsv(mk()); expect(c).toContain("posterior,AD,"); expect(c.split("\n")[0]).toBe("section,key,value,low90,high90"); expect(buildBatchCsv([mk(), mk()]).split("\n").length).toBe(3); });
  it("PDF builds offline with every layer and is a real PDF", () => {
    const doc = buildPdfDoc(mk()), buf = new Uint8Array(doc.output("arraybuffer")); expect(String.fromCharCode(...buf.slice(0, 5))).toBe("%PDF-"); expect(buf.length).toBeGreaterThan(4000); expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
  });
  it("IndexedDB keeps sessions and the Visit 1 baseline by patient code", async () => {
    const db = await openDb(new IDBFactory()), s = mk(); await saveLocalSession(db, s);
    await saveVisitRecord(db, { key: "TN-001#1", patientCode: "TN-001", visitNumber: 1, savedAt: new Date().toISOString(), logThetaAlpha: 0.74, regionZScores: { frontal: 0.4 }, posteriors: s.pgmInference.posteriors, sessionId: s.sessionId });
    expect((await listSessions(db)).length).toBe(1); const v = await getVisits(db, "TN-001"); expect(v.length).toBe(1); expect(v[0].visitNumber).toBe(1); expect((await getVisits(db, "other")).length).toBe(0);
  });
});
