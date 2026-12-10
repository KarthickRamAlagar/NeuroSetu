import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../store";
import { Gate, Stat, Tier, fmt, go, pct } from "../ui";
import { ProbBars, ScalpMap } from "../charts";
import { analyse, applyAnalysis } from "../engine/analysis";
import { CAUSE_LABEL, FINDING_BY_ID, MODEL, SLOW_CUT_RATIO } from "../engine/tables";
import { buildResultImages, type ResultImage } from "../resultImages";
import { PROVISIONAL, SENSITIVITY_NOTES, buildCsv, buildJson, buildPdfBlob, download, saveLocalSession, saveVisitRecord } from "../engine/exportService";
import { DEFAULT_SETTINGS } from "../engine/neticaEngine";
import { BANDS, REGIONS, CAUSE_IDS } from "../types";
import { formatP } from "../engine/statsEngine";

export default function Report() {
  const { session, update, db, data, newPatient } = useApp();
  const w = session.whatIf;
  const an = useMemo(() => analyse(session), [session.intake, session.eegStats.pSlow, session.eegStats.epochsSeen, w.cptOverrides, w.priorScale, w.settings]); // eslint-disable-line react-hooks/exhaustive-deps
  const final = useMemo(() => applyAnalysis(session, an), [session, an]);
  const [saved, setSaved] = useState<string>(""), once = useRef("");
  const [imgs, setImgs] = useState<ResultImage[]>([]), [imgBusy, setImgBusy] = useState(true);
  useEffect(() => { let dead = false; setImgBusy(true); buildResultImages(session, an, data?.reference).then((l) => { if (!dead) { setImgs(l); setImgBusy(false); } }).catch(() => { if (!dead) setImgBusy(false); }); return () => { dead = true; }; }, [an, session.eegStats.history.length, session.eegStats.regionThetaAlpha, data]); // eslint-disable-line react-hooks/exhaustive-deps
  const e = session.eegStats, dec = an.decision, best = MODEL.actions.find((a) => a.id === dec.decision.best)!;
  const whatIfInUse = CAUSE_IDS.some((c) => w.priorScale[c] !== 1) || Object.keys(w.cptOverrides).length > 0 || JSON.stringify(w.settings) !== JSON.stringify(DEFAULT_SETTINGS);

  const save = async () => {
    if (!db) { setSaved("Local storage is not available in this browser, so nothing was saved. You can still download the files."); return; }
    try {
      let s = final;
      if (s.visitNumber === 1 && !s.eegStats.visit1Baseline && s.eegStats.regionZScores && s.eegStats.logThetaAlpha !== null) s = { ...s, eegStats: { ...s.eegStats, visit1Baseline: { savedAt: new Date().toISOString(), regionZScores: s.eegStats.regionZScores, logThetaAlpha: s.eegStats.logThetaAlpha } } };
      await saveLocalSession(db, s);
      if (s.eegStats.regionZScores && s.eegStats.logThetaAlpha !== null) {
        const b = s.visitNumber === 1 && s.eegStats.visit1Baseline ? s.eegStats.visit1Baseline : { savedAt: new Date().toISOString(), regionZScores: s.eegStats.regionZScores, logThetaAlpha: s.eegStats.logThetaAlpha };
        await saveVisitRecord(db, { key: `${s.patientCode}#${s.visitNumber}`, patientCode: s.patientCode, visitNumber: s.visitNumber, savedAt: b.savedAt, logThetaAlpha: b.logThetaAlpha, regionZScores: b.regionZScores as unknown as Record<string, number>, posteriors: s.pgmInference.posteriors, sessionId: s.sessionId });
        setSaved(`Saved on this device (visit ${s.visitNumber}${s.visitNumber === 1 ? ", Visit 1 baseline stored" : ""}).`);
      } else setSaved("Session saved on this device. No EEG was streamed, so no baseline was stored.");
      update(() => s);
    } catch (err) { setSaved(`Could not save: ${String(err)}`); }
  };
  useEffect(() => { if (db && once.current !== session.sessionId) { once.current = session.sessionId; void save(); } }, [db, session.sessionId]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = `screening-${session.patientCode || "session"}-v${session.visitNumber}`;
  const tiers = (id: string) => { const f = FINDING_BY_ID[id]; const cs = [...Object.values(f.cells), f.background]; return { dataset: cs.filter((c) => c.level === "dataset").length, expert: cs.filter((c) => c.level === "expert").length }; };
  const used = [...Object.keys(an.hard), ...Object.keys(an.soft)];

  return (
    <Gate>
      <h1>Result and export</h1>
      {session.intake.guardrailWarnings.map((x, i) => <div key={i} className="callout warn">{x}</div>)}
      {whatIfInUse && <div className="callout warn">Your what-if settings (prior multipliers, edited table cells or cost weights) are in use in these numbers. Reset them in the Probability workspace (What-if panel or Node tables) for the standard result.</div>}
      <section className="card" data-testid="result">
        <h2>Layer 3 · Posterior and 90% credible interval</h2>
        <div style={{ maxWidth: 720 }}><ProbBars rows={[...MODEL.causes.map((c) => ({ label: c.id, ...an.posterior.causes[c.id] })), { label: "None of these", ...an.posterior.none, muted: true }]} /></div>
        <p className="muted">Ranges are wider where numbers rest on expert estimates (effective sample 12) than on dataset counts (30). {an.posterior.unknown.length} unknown findings were left out, not counted as "no".</p>
        <div className="callout" data-testid="recommended"><b>Recommended action: {best.label}.</b> {best.note}{dec.decision.closeCall && <> <b>Close call</b>: the next best option is almost as good.</>} Next best test: <b>{dec.nextBest ? dec.nextBest.label : "none is worth its cost now"}</b>.</div>
      </section>
      <div className="grid g2">
        <section className="card">
          <h2>Layer 4 · Attribution (leave-one-out)</h2>
          <p className="muted">Remove one finding at a time and see how much the cause probabilities move.</p>
          <table><thead><tr><th>Finding</th><th>Moves most</th><th className="num">Change</th></tr></thead><tbody>
            {an.drivers.slice(0, 8).map((d) => <tr key={d.findingId}><td>{FINDING_BY_ID[d.findingId]?.label}</td><td>{d.topCause}</td><td className="num">{d.delta[d.topCause] >= 0 ? "+" : ""}{(d.delta[d.topCause] * 100).toFixed(1)} pts</td></tr>)}
            {!an.drivers.length && <tr><td colSpan={3} className="muted">No findings recorded.</td></tr>}</tbody></table>
          <h3>Evidence behind the numbers</h3>
          <table><thead><tr><th>Finding used</th><th>Counted from data</th><th>Expert estimate</th></tr></thead><tbody>
            {used.map((id) => <tr key={id}><td>{FINDING_BY_ID[id]?.label}</td><td className="num">{tiers(id).dataset} cells</td><td className="num">{tiers(id).expert} cells</td></tr>)}</tbody></table>
          <small className="muted"><Tier level="dataset" /> cells were counted in the 88-person study; <Tier level="expert" /> cells are prototype estimates awaiting clinician review.</small>
        </section>
        <section className="card">
          <h2>Layers 1 and 2 · EEG</h2>
          <div className="stats"><Stat label="Epochs streamed" value={e.epochsSeen} /><Stat label="theta / alpha" value={fmt(e.thetaAlphaRatio)} /><Stat label="log(theta/alpha)" value={fmt(e.logThetaAlpha)} /><Stat label="pSlow" value={e.pSlow === null ? "–" : pct(e.pSlow, 0)} /></div>
          <p className="muted">EEG_slow flag (ratio above {SLOW_CUT_RATIO}): {e.eegSlowFlag === null ? "no EEG" : e.eegSlowFlag ? "present" : "absent"}. Band share: {e.bandPowers ? BANDS.map((b) => `${b} ${pct(e.bandPowers![b] / BANDS.reduce((a, x) => a + e.bandPowers![x], 0), 0)}`).join(", ") : "–"}.</p>
          <div className="row" style={{ justifyContent: "space-around" }}><ScalpMap z={e.regionZScores} title="z vs controls (raw)" /><ScalpMap z={e.regionZSmoothed} title="smoothed (MRF)" /></div>
          {e.regionZScores && <table style={{ marginTop: 8 }}><thead><tr><th>Region</th><th className="num">z raw</th><th className="num">z smoothed</th></tr></thead><tbody>{REGIONS.map((r) => <tr key={r}><td>{r}</td><td className="num">{fmt(e.regionZScores![r])}</td><td className="num">{fmt(e.regionZSmoothed?.[r])}</td></tr>)}</tbody></table>}
        </section>
      </div>
      <section className="card">
        <h2>Statistical summary</h2>
        <table><thead><tr><th>Test</th><th className="num">Statistic</th><th className="num">p</th></tr></thead><tbody>
          {[...e.hypothesisTests.zTest, ...e.hypothesisTests.tTest, ...e.hypothesisTests.anova, ...e.hypothesisTests.chiSquare].map((r) => <tr key={r.name}><td>{r.name}</td><td className="num">{fmt(r.statistic)}</td><td className="num">{formatP(r.p)}</td></tr>)}</tbody></table>
        <div className="callout warn" data-testid="provisional"><b>Provisional estimates.</b> {PROVISIONAL}</div>
        <h3>Assumptions and sensitivity</h3><ul>{SENSITIVITY_NOTES.map((t, i) => <li key={i}>{t}</li>)}</ul>
        <div className="callout warn">Limits: 88 people from one hospital; AD and FTD cannot be separated well at this size. An outside check on another device (ds007427) found a large shift (median theta/alpha 0.42 against 0.20), so EEG cut-offs do not transfer blindly. Expert-tier cells need clinician review. {MODEL.notModelled}</div>
      </section>
      <section className="card" data-testid="result-images">
        <h2>All result images</h2>
        <p className="muted">Every result picture in one place. They are also placed in the PDF. Click a picture to save it as a PNG.</p>
        {imgBusy && !imgs.length && <p className="muted">Drawing pictures…</p>}
        <div className="img-grid">{imgs.map((im, k) => (
          <figure key={im.id} className={`res-img${["brain2d", "brain3d", "decision", "eeg"].includes(im.id) ? " wide" : ""}`} data-testid={`img-${im.id}`}>
            <img src={im.dataUrl} alt={im.title} onClick={() => { const a = document.createElement("a"); a.href = im.dataUrl; a.download = `${name}-${k + 1}-${im.id}.png`; a.click(); }} style={{ cursor: "pointer" }} />
            <figcaption><b>Figure {k + 1}. {im.title}.</b> {im.caption}</figcaption>
          </figure>))}</div>
        <div className="row"><button onClick={() => imgs.forEach((im, k) => setTimeout(() => { const a = document.createElement("a"); a.href = im.dataUrl; a.download = `${name}-${k + 1}-${im.id}.png`; a.click(); }, k * 250))} disabled={!imgs.length} data-testid="dl-images">Download all images (PNG)</button></div>
      </section>
      <section className="card subtle">
        <h2>Save and download</h2>
        <p>{saved || "Saving on this device…"}</p>
        <div className="row">
          <button className="primary" onClick={() => download(`${name}.pdf`, buildPdfBlob(final, an, imgs), "application/pdf")} data-testid="dl-pdf">Download PDF</button>
          <button onClick={() => download(`${name}.json`, buildJson(final, an), "application/json")} data-testid="dl-json">Download JSON</button>
          <button onClick={() => download(`${name}.csv`, buildCsv(final, an), "text/csv")} data-testid="dl-csv">Download CSV</button>
          <button onClick={save}>Save again</button>
          <button className="primary" onClick={async () => { await save(); newPatient(); go("/"); }} data-testid="next-patient">Save and start next patient</button>
        </div>
        <p className="muted">Files are built on this device. Nothing is uploaded. Next visit: use the same clinic code and the Visit 1 baseline will be loaded for before/after changes.</p>
      </section>
      <p className="muted" style={{ fontSize: ".8rem" }}>Causes: {Object.values(CAUSE_LABEL).join("; ")}.</p>
    </Gate>
  );
}
