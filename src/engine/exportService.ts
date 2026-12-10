import { jsPDF } from "jspdf";
import type { ScreeningSession } from "../types";
import { BANDS, REGIONS } from "../types";
import { analyse, type Analysis } from "./analysis";
import { CAUSE_LABEL, FINDING_BY_ID, MODEL, SLOW_CUT_RATIO } from "./tables";
import { formatP } from "./statsEngine";

export const PROVISIONAL = "The benefit and cost points behind the decision (and every table cell tagged expert) are provisional estimates written for this prototype. They have not been reviewed by a clinician or the neurosurgeon, and must be before any real use.";
export const SENSITIVITY_NOTES = [
  "EEG slowing rule: theta/alpha above 0.6 (log below the ratio: above -0.51). This rule reproduces the counted cells AD 24/36, FTD 12/23, control 2/29. Reading it as log(theta/alpha) above 0.6 would give 16/36, 4/23 and 0/29.",
  "Review case (66 years, slow EEG, MMSE 21, labs unknown): the app computes AD about 72% (90% range about 40-93%). An earlier illustrative walkthrough quoted 68% (54-80%); the app's own calculation is the one to use.",
  "With the current provisional benefit and cost points, 'refer to a specialist' is the best action in that case and a blood panel has no net value, because its result would not change the action. If a clinician sets different points, this can change, so the recommendation is sensitive to them. Use the sliders on the Decision screen to see how.",
];
export const NOTICE = "Screening decision-support prototype. Not a medical diagnosis and not an emergency tool. Probabilities and ranges are for review by a qualified clinician.";

/* ---------------- local storage (IndexedDB) ---------------- */
const DB = "neuro-screening", STORE_S = "sessions", STORE_V = "visits";
export function openDb(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = factory.open(DB, 1);
    r.onupgradeneeded = () => { const db = r.result; db.createObjectStore(STORE_S, { keyPath: "sessionId" }); db.createObjectStore(STORE_V, { keyPath: "key" }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
const tx = <T,>(db: IDBDatabase, store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
  new Promise((res, rej) => { const t = db.transaction(store, mode), rq = f(t.objectStore(store)); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });
export const saveLocalSession = (db: IDBDatabase, s: ScreeningSession) => tx(db, STORE_S, "readwrite", (st) => st.put(s)).then(() => undefined);
export const listSessions = (db: IDBDatabase) => tx<ScreeningSession[]>(db, STORE_S, "readonly", (st) => st.getAll());
export interface VisitRecord { key: string; patientCode: string; visitNumber: number; savedAt: string; logThetaAlpha: number; regionZScores: Record<string, number>; posteriors: Record<string, number>; sessionId: string }
/** Stores the visit record (Visit 1 baseline = the first one for this patient code). */
export const saveVisitRecord = (db: IDBDatabase, r: VisitRecord) => tx(db, STORE_V, "readwrite", (st) => st.put(r)).then(() => undefined);
export async function getVisits(db: IDBDatabase, patientCode: string): Promise<VisitRecord[]> {
  const all = await tx<VisitRecord[]>(db, STORE_V, "readonly", (st) => st.getAll());
  return all.filter((v) => v.patientCode === patientCode).sort((a, b) => a.visitNumber - b.visitNumber);
}

/* ---------------- JSON and CSV ---------------- */
export function buildJson(s: ScreeningSession, a?: Analysis): string {
  const an = a ?? analyse(s);
  return JSON.stringify({ notice: NOTICE, modelVersion: MODEL.version, generatedAt: new Date().toISOString(), session: s,
    analysis: { ageBand: an.band, hardEvidence: an.hard, softEvidence: an.soft, posterior: an.posterior,
      leaveOneOut: an.drivers, actions: an.decision.decision, tests: an.decision.tests, evpi: an.decision.evpi } }, null, 2);
}
const csvCell = (v: unknown) => { const t = String(v ?? ""); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
/** Flat CSV bundle: one section per table, separated by a blank line. Opens in a spreadsheet; works for batch export by appending sessions. */
export function buildCsv(s: ScreeningSession, a?: Analysis): string {
  const an = a ?? analyse(s), rows: (string | number)[][] = [];
  rows.push(["section", "key", "value", "low90", "high90"]);
  rows.push(["session", "sessionId", s.sessionId], ["session", "patientCode", s.patientCode], ["session", "visitNumber", s.visitNumber], ["session", "age", s.intake.age ?? ""], ["session", "sex", s.intake.sex], ["session", "protocol", s.intake.protocolTag], ["session", "mmse", s.intake.mmseScore ?? ""]);
  rows.push(["eeg", "epochsSeen", s.eegStats.epochsSeen], ["eeg", "thetaAlpha", s.eegStats.thetaAlphaRatio ?? ""], ["eeg", "logThetaAlpha", s.eegStats.logThetaAlpha ?? ""], ["eeg", "pSlow", s.eegStats.pSlow ?? ""]);
  if (s.eegStats.regionZScores) for (const r of REGIONS) rows.push(["eeg_region_z", r, s.eegStats.regionZScores[r].toFixed(3)]);
  for (const [k, r] of Object.entries(an.posterior.causes)) rows.push(["posterior", k, r.mean.toFixed(4), r.lo.toFixed(4), r.hi.toFixed(4)]);
  rows.push(["posterior", "None", an.posterior.none.mean.toFixed(4), an.posterior.none.lo.toFixed(4), an.posterior.none.hi.toFixed(4)]);
  for (const d of an.drivers) rows.push(["leave_one_out", d.findingId, d.topCause, d.delta[d.topCause].toFixed(4)]);
  for (const [k, v] of Object.entries(an.decision.decision.utilities)) rows.push(["expected_utility", k, v.toFixed(2)]);
  for (const t of an.decision.tests) rows.push(["evsi", t.testId, t.evsi.toFixed(2), "", t.net.toFixed(2)]);
  rows.push(["decision", "recommended", an.decision.decision.best], ["decision", "evpi", an.decision.evpi.toFixed(2)]);
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}
export function buildBatchCsv(sessions: ScreeningSession[]): string {
  const head = ["sessionId", "patientCode", "visit", "age", "sex", "protocol", "epochs", "logThetaAlpha", "pSlow", "AD", "FTD", "Vascular", "Treatable", "None", "recommended"];
  const lines = sessions.map((s) => { const a = analyse(s); return [s.sessionId, s.patientCode, s.visitNumber, s.intake.age ?? "", s.intake.sex, s.intake.protocolTag, s.eegStats.epochsSeen, s.eegStats.logThetaAlpha?.toFixed(3) ?? "", s.eegStats.pSlow?.toFixed(3) ?? "",
    ...(["AD", "FTD", "Vascular", "Treatable"] as const).map((c) => a.posterior.causes[c].mean.toFixed(4)), a.posterior.none.mean.toFixed(4), a.decision.decision.best]; });
  return [head, ...lines].map((r) => r.map(csvCell).join(",")).join("\n");
}

/* ---------------- PDF ---------------- */
const ascii = (t: string) => t.replace(/[µμ]/g, "u").replace(/θ/g, "theta").replace(/α/g, "alpha").replace(/[–—]/g, "-").replace(/≥/g, ">=").replace(/≤/g, "<=").replace(/χ²/g, "chi-square").replace(/÷/g, "/").replace(/[^\x00-\x7f]/g, "");
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
/** Self-contained printable report, built in the browser with no network call. Returns a Blob (or ArrayBuffer in tests). */
export interface PdfImage { id: string; title: string; caption: string; dataUrl: string; w: number; h: number }
export function buildPdfDoc(s: ScreeningSession, a?: Analysis, images: PdfImage[] = []): jsPDF {
  const an = a ?? analyse(s), doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210, M = 16; let y = 18;
  const need = (h: number) => { if (y + h > 280) { doc.addPage(); y = 18; } };
  const H = (t: string) => { need(12); y += 3; doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(20, 40, 90); doc.text(ascii(t), M, y); y += 2; doc.setDrawColor(200, 205, 215); doc.line(M, y, W - M, y); y += 5; };
  const P = (t: string, o: { bold?: boolean; size?: number; color?: [number, number, number] } = {}) => { doc.setFont("helvetica", o.bold ? "bold" : "normal"); doc.setFontSize(o.size ?? 9.5); doc.setTextColor(...(o.color ?? [30, 35, 45])); const ls = doc.splitTextToSize(ascii(t), W - 2 * M); need(ls.length * 4.6); doc.text(ls, M, y); y += ls.length * 4.6 + 1; };
  const ROW = (cols: string[], xs: number[], bold = false) => { need(5); doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(9); doc.setTextColor(30, 35, 45); cols.forEach((c, i) => doc.text(ascii(c), xs[i], y)); y += 4.8; };

  doc.setFont("helvetica", "bold"); doc.setFontSize(17); doc.setTextColor(20, 40, 90); doc.text("Offline EEG and Probabilistic Screening Report", M, y); y += 7;
  P(`Session ${s.sessionId} | Patient code ${s.patientCode || "-"} | Visit ${s.visitNumber} | Created ${s.createdAt.slice(0, 19).replace("T", " ")}`, { size: 8.5, color: [90, 100, 115] });
  P(NOTICE, { bold: true, size: 9, color: [150, 30, 30] });
  P("Offline mode: all calculations ran on this device. Inputs for the EEG stream are a public recording (OpenNeuro ds004504, CC0), not a live headset.", { size: 8.5, color: [90, 100, 115] });

  H("1. Intake and guardrails");
  P(`Age ${s.intake.age ?? "-"} (prior band ${an.band}) | Sex ${s.intake.sex || "-"} | Protocol ${s.intake.protocolTag} | MMSE ${s.intake.mmseScore ?? "not entered"}${s.sampleSubjectId ? ` | Sample recording ${s.sampleSubjectId}` : ""}`);
  if (s.intake.guardrailWarnings.length) s.intake.guardrailWarnings.forEach((w) => P(`Warning: ${w}`, { color: [150, 80, 0] })); else P("No age or protocol warnings.");

  H("2. EEG result: four layers");
  const e = s.eegStats;
  P("Layer 1. Epoch and band-power vector (Welch PSD, 5 s epochs)", { bold: true });
  if (e.bandPowers) {
    const tot = BANDS.reduce((x, b) => x + e.bandPowers![b], 0);
    ROW(["Band", "Power (uV^2)", "Share"], [M, 60, 110], true);
    for (const b of BANDS) ROW([b, e.bandPowers[b].toFixed(2), pct(e.bandPowers[b] / tot)], [M, 60, 110]);
    P(`theta/alpha ${e.thetaAlphaRatio?.toFixed(2)}, log(theta/alpha) ${e.logThetaAlpha?.toFixed(2)} (cut: ratio above ${SLOW_CUT_RATIO}); EEG_slow flag ${e.eegSlowFlag ? "present" : "absent"}; pSlow ${e.pSlow !== null ? pct(e.pSlow) : "-"} after ${e.epochsSeen} epochs.`);
  } else P("No EEG epochs were streamed in this session.");
  P("Layer 2. Five-region spatial profile (z-scores against healthy controls)", { bold: true });
  if (e.regionZScores) { ROW(["Region", "theta/alpha", "z (raw)", "z (smoothed by MRF)"], [M, 55, 90, 125], true); for (const r of REGIONS) ROW([r, e.regionThetaAlpha ? e.regionThetaAlpha[r].toFixed(2) : "-", e.regionZScores[r].toFixed(2), e.regionZSmoothed ? e.regionZSmoothed[r].toFixed(2) : "-"], [M, 55, 90, 125]); }
  P("Layer 3. Posterior and 90% credible interval", { bold: true });
  ROW(["Cause", "Probability", "90% range"], [M, 85, 115], true);
  for (const c of MODEL.causes) { const r = an.posterior.causes[c.id]; ROW([CAUSE_LABEL[c.id], pct(r.mean), `${pct(r.lo)} - ${pct(r.hi)}`], [M, 85, 115]); }
  ROW(["None of these", pct(an.posterior.none.mean), `${pct(an.posterior.none.lo)} - ${pct(an.posterior.none.hi)}`], [M, 85, 115]);
  P(`Ranges come from Beta draws; effective sample sizes: dataset 30, literature 40, expert 12. Unknown findings (${an.posterior.unknown.length}) were left out, not counted as "no". ${MODEL.notModelled}`, { size: 8.5, color: [90, 100, 115] });
  P("Layer 4. Attribution and action utility", { bold: true });
  ROW(["Finding removed", "Biggest shift", "Change in probability"], [M, 85, 135], true);
  an.drivers.slice(0, 8).forEach((d) => ROW([FINDING_BY_ID[d.findingId]?.label.slice(0, 48) ?? d.findingId, d.topCause, `${d.delta[d.topCause] >= 0 ? "+" : ""}${(d.delta[d.topCause] * 100).toFixed(1)} points`], [M, 85, 135]));
  if (!an.drivers.length) P("No findings were recorded, so there is nothing to attribute.");

  H("3. Decision");
  const dec = an.decision;
  P(`Recommended action: ${MODEL.actions.find((x) => x.id === dec.decision.best)!.label}${dec.decision.closeCall ? " (close call with " + MODEL.actions.find((x) => x.id === dec.decision.runnerUp)!.label + ")" : ""}`, { bold: true });
  ROW(["Action", "Expected utility (points)"], [M, 85], true);
  MODEL.actions.forEach((x) => ROW([x.label, dec.decision.utilities[x.id].toFixed(1)], [M, 85]));
  P(`Next best test: ${dec.nextBest ? dec.nextBest.label + ` (EVSI ${dec.nextBest.evsi.toFixed(1)}, net ${dec.nextBest.net.toFixed(1)})` : "none is worth its cost now"}. EVPI (value of perfect information): ${dec.evpi.toFixed(1)} points.`);
  ROW(["Test", "EVSI", "Net of cost"], [M, 100, 130], true);
  dec.tests.filter((t) => !t.done).slice(0, 6).forEach((t) => ROW([t.label.slice(0, 55), t.evsi.toFixed(1), t.net.toFixed(1)], [M, 100, 130]));

  H("4. Statistical tests (88-person reference table)");
  for (const r of [...e.hypothesisTests.zTest, ...e.hypothesisTests.tTest, ...e.hypothesisTests.anova, ...e.hypothesisTests.chiSquare]) P(`${r.name}: ${r.statistic.toFixed(2)} (df ${r.df}), p ${formatP(r.p)}`, { size: 9 });
  H("5. Visit baseline");
  P(e.visit1Baseline ? `Visit 1 baseline saved ${e.visit1Baseline.savedAt.slice(0, 19).replace("T", " ")}: log(theta/alpha) ${e.visit1Baseline.logThetaAlpha.toFixed(2)}.` : "No baseline saved.");
  if (e.previousBaseline && e.regionZScores) P(`Change since Visit 1 (z, now minus baseline): ${REGIONS.map((r) => `${r} ${(e.regionZScores![r] - e.previousBaseline!.regionZScores[r]).toFixed(2)}`).join(", ")}.`);
  H("6. Assumptions and sensitivity (provisional)");
  P(PROVISIONAL, { bold: true, color: [150, 80, 0] });
  SENSITIVITY_NOTES.forEach((t) => P("- " + t, { size: 9 }));
  H("7. Limits");
  ["88 people from one hospital in Greece; AD versus FTD cannot be separated well at this size.",
   "An outside check on another device (ds007427) showed a large shift (median theta/alpha 0.42 against 0.20), so EEG cut-offs do not transfer blindly across devices, ages or countries.",
   "Cells not counted from the dataset are expert estimates and have not been reviewed by a clinician.",
   "Lewy body dementia and normal-pressure hydrocephalus are outside the model."].forEach((t) => P("- " + t, { size: 9 }));
  if (images.length) {
    doc.addPage(); y = 18; H("8. Result images");
    P("All result pictures of this session, in the order of the screening. Each picture is drawn from the same numbers as the tables above.", { size: 8.5, color: [90, 100, 115] });
    images.forEach((im, k) => { const iw = W - 2 * M, ih = iw * im.h / im.w; need(ih + 14); doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.setTextColor(20, 40, 90); doc.text(ascii(`Figure ${k + 1}. ${im.title}`), M, y); y += 2; doc.addImage(im.dataUrl, "PNG", M, y, iw, ih, undefined, "FAST"); y += ih + 4; P(im.caption, { size: 8, color: [90, 100, 115] }); y += 2; });
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(120, 125, 135); doc.text(ascii(`Not a diagnosis | model ${MODEL.version} | page ${i} of ${n}`), M, 290); }
  return doc;
}
export function buildPdfBlob(s: ScreeningSession, a?: Analysis, images: PdfImage[] = []): Blob { return buildPdfDoc(s, a, images).output("blob"); }
export function download(name: string, data: Blob | string, type = "text/plain") {
  const b = data instanceof Blob ? data : new Blob([data], { type }), u = URL.createObjectURL(b), l = document.createElement("a");
  l.href = u; l.download = name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000);
}
