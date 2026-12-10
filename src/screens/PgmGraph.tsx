import { useEffect, useMemo, useState } from "react";
import { useApp } from "../store";
import { Gate, Tier, fmt, go, pct } from "../ui";
import { DagView, ProbBars, ScalpMap } from "../charts";
import { analyse, applyAnalysis, overridesOf } from "../engine/analysis";
import { MODEL, N_EFF, SHORT, FINDING_BY_ID, ageBand } from "../engine/tables";
import { dSeparationReport, meanParams } from "../engine/bnEngine";
import { REGION_EDGES, propagateScalpMRF, solveScalpMRF, fromRegionValues, toRegionValues } from "../engine/mrfEngine";
import { cellInterval90 } from "../engine/dist";
import { CAUSE_IDS, type Cell } from "../types";

const NODE_OPTIONS = [...MODEL.causes.map((c) => ({ id: c.id as string, label: `${c.id} (cause)` })), ...MODEL.findings.map((f) => ({ id: f.id, label: f.label }))];

function CptEditor() {
  const { session, update } = useApp();
  const band = ageBand(session.intake.age ?? 66), ov = session.whatIf.cptOverrides;
  const set = (key: string, base: number, v: string) => update((s) => { const o = { ...s.whatIf.cptOverrides }; const x = Number(v); if (v === "" || !Number.isFinite(x) || Math.abs(x - base) < 1e-9) delete o[key]; else o[key] = Math.min(0.999, Math.max(0.001, x)); return { ...s, whatIf: { ...s.whatIf, cptOverrides: o } }; });
  const cellView = (key: string, c: Cell, extra?: string) => {
    const [lo, hi] = cellInterval90(c.p, c.n ?? N_EFF[c.level]), cur = ov[key];
    return <td key={key} title={c.note ?? ""}><input aria-label={key} type="number" step="0.01" min="0.001" max="0.999" style={{ width: 68, padding: "3px 5px", borderColor: cur !== undefined ? "#d97706" : undefined }} value={cur !== undefined ? cur : Number(c.p.toFixed(3))} onChange={(e) => set(key, c.p, e.target.value)} />
      <br /><Tier level={c.level} /> <small className="muted">{lo.toFixed(2)}–{hi.toFixed(2)}</small>{extra}</td>;
  };
  const edits = Object.keys(ov).length;
  return (
    <details className="card">
      <summary>Conditional probability tables (CPT editor, what-if only)</summary>
      <p className="muted">Each cell shows its evidence tier and a 90% Beta range (effective sample size: dataset 30 or counted n, literature 40, expert 12). You can type a new value to test its effect; this changes only this session on screen and never the saved model tables. Edited cells are outlined.</p>
      <div className="row"><b>{edits}</b> edited cell{edits === 1 ? "" : "s"}<button disabled={!edits} onClick={() => update((s) => ({ ...s, whatIf: { ...s.whatIf, cptOverrides: {} } }))}>Reset all edits</button></div>
      <h3>Prior chance of each cause (age band {band})</h3>
      <table><thead><tr>{MODEL.causes.map((c) => <th key={c.id}>{c.id}</th>)}</tr></thead><tbody><tr>{MODEL.causes.map((c) => cellView(`prior.${c.id}`, { ...c.prior[band], p: meanParams(MODEL, band).prior[c.id] }))}</tr></tbody></table>
      <h3>Chance of each finding when one cause is present alone (noisy-OR) and with no cause (background)</h3>
      <div style={{ overflowX: "auto" }}><table><thead><tr><th>Finding</th>{CAUSE_IDS.map((c) => <th key={c}>{c}</th>)}<th>Background</th></tr></thead><tbody>
        {MODEL.findings.map((f) => <tr key={f.id}><td style={{ minWidth: 180 }}>{f.label}</td>{CAUSE_IDS.map((c) => cellView(`${f.id}.${c}`, f.cells[c]))}{cellView(`${f.id}.bg`, f.background)}</tr>)}</tbody></table></div>
      <p className="muted">Only a clinician or administrator should change the saved table, after review. This prototype has no edit workflow for that yet.</p>
    </details>
  );
}

export default function PgmGraph() {
  const { session, update } = useApp();
  const an = useMemo(() => analyse(session), [session.intake, session.eegStats.pSlow, session.eegStats.epochsSeen, session.whatIf.cptOverrides, session.whatIf.priorScale, session.whatIf.settings]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { update((s) => applyAnalysis(s, an)); }, [an]); // eslint-disable-line react-hooks/exhaustive-deps
  const [x, setX] = useState("AD"), [y, setY] = useState("Vascular"), [given, setGiven] = useState<Record<string, boolean>>({});
  const [k, setK] = useState(30);
  const params = useMemo(() => meanParams(MODEL, an.band, overridesOf(session)), [an.band, session.whatIf]); // eslint-disable-line react-hooks/exhaustive-deps
  const report = useMemo(() => dSeparationReport(MODEL, params, x, y, given), [params, x, y, given]);
  useEffect(() => { update((s) => ({ ...s, pgmInference: { ...s.pgmInference, dSeparationCheck: report } })); }, [report]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = [...MODEL.causes.map((c) => ({ label: SHORT[c.id], ...an.posterior.causes[c.id] })), { label: SHORT.None, ...an.posterior.none, muted: true }];
  const shown = new Set<string>(["EEG_slow", "MMSE_low", "lab_reversible", ...Object.keys(an.hard), ...Object.keys(an.soft)]);
  const dagFindings = MODEL.findings.filter((f) => shown.has(f.id)).map((f) => ({ id: f.id, label: f.label, state: (f.id in an.hard ? (an.hard[f.id] ? "present" : "absent") : f.id in an.soft ? "soft" : "unknown") as "present" | "absent" | "soft" | "unknown", q: an.soft[f.id] }));
  const z = session.eegStats.regionZScores, smooth = z ? toRegionValues(propagateScalpMRF(fromRegionValues(z), REGION_EDGES, k)) : null, exact = z ? toRegionValues(solveScalpMRF(fromRegionValues(z))) : null;
  const toggle = (id: string) => setGiven((g) => { const n = { ...g }; if (id in n) delete n[id]; else n[id] = true; return n; });

  return (
    <Gate>
      <h1>Screen 5 · Probabilistic graph</h1>
      <p className="muted">The directed Bayesian network turns findings into cause probabilities (Bayes' rule, exact over the 16 cause combinations). The undirected field spreads EEG evidence between neighbouring scalp regions.</p>
      <div className="cols">
        <section className="card">
          <h2>Posterior chance of each cause, with 90% range</h2>
          <ProbBars rows={rows} />
          <p className="muted">Bars show the point value, whiskers the 90% range from Beta draws of every table number. Prior for this age band: {MODEL.causes.map((c) => `${c.id} ${pct(an.prior.causes[c.id].mean, 0)}`).join(", ")}.</p>
          <div className="callout">{an.soft.EEG_slow !== undefined ? <>EEG_slow enters as <b>soft evidence</b>: live pSlow = {pct(an.soft.EEG_slow, 0)} after {session.eegStats.epochsSeen} epochs.</> : "EEG_slow is not used yet (no epochs streamed, or set on Intake)."}{" "}{an.posterior.unknown.length} of {MODEL.findings.length} findings are unknown and left out of the calculation (not counted as "no").</div>
          <div className="callout warn">{MODEL.notModelled}</div>
        </section>
        <section className="card"><h2>Directed network</h2><DagView causes={CAUSE_IDS.map((c) => ({ id: c, p: an.posterior.causes[c].mean }))} findings={dagFindings} /><small className="muted">Each cause points to every finding (noisy-OR links with a background leak). Solid = known, dashed = unknown. Causes are independent until a shared finding is known.</small></section>
      </div>
      <section className="card" data-testid="dsep">
        <h2>Independence checker: graph (d-separation) against the numbers</h2>
        <div className="grid g3">
          <div><label htmlFor="dx">Variable X</label><select id="dx" value={x} onChange={(e) => setX(e.target.value)}>{NODE_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></div>
          <div><label htmlFor="dy">Variable Y</label><select id="dy" value={y} onChange={(e) => setY(e.target.value)}>{NODE_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></div>
          <div><label>Quick cases</label><div className="row"><button onClick={() => { setX("AD"); setY("Vascular"); setGiven({}); }}>AD, Vascular, nothing known</button><button onClick={() => { setX("AD"); setY("Vascular"); setGiven({ EEG_slow: true }); }}>…given EEG_slow</button></div></div>
        </div>
        <label>Known (given) findings</label>
        <div className="row" style={{ gap: 6 }}>{["EEG_slow", "MMSE_low", "lab_reversible", "memory_loss", "stroke_htn", "mri_hippo"].map((id) => <label key={id} style={{ display: "inline-flex", gap: 6, margin: 0, fontWeight: 400, border: "1px solid var(--line)", borderRadius: 6, padding: "3px 8px", background: id in given ? "var(--accent-soft)" : "#fff" }}><input type="checkbox" checked={id in given} onChange={() => toggle(id)} />{FINDING_BY_ID[id].label}</label>)}</div>
        <div className="stats" style={{ marginTop: 12 }}>
          <div className="stat"><b>{report.dSeparated ? "d-separated" : "connected"}</b><span>Graph says (I(G))</span></div>
          <div className="stat"><b>{report.numericallyIndependent ? "independent" : "dependent"}</b><span>Numbers say (I(P)), gap {report.maxGap.toExponential(1)}</span></div>
          <div className="stat"><b>{report.agree ? "Agree" : "Differ"}</b><span>Graph vs numbers</span></div>
          <div className="stat"><b>{report.explainingAwayActive ? "Active" : "No"}</b><span>Explaining away</span></div>
        </div>
        <div className={`callout ${report.explainingAwayActive ? "" : ""}`} data-testid="dsep-text">{report.text}</div>
      </section>
      <section className="card">
        <h2>Five-region Markov random field (undirected)</h2>
        <div className="grid g2">
          <div className="row" style={{ justifyContent: "space-around" }}><ScalpMap z={z} title="raw z" /><ScalpMap z={smooth} title={`after ${k} MRF iterations`} /></div>
          <div>
            <label htmlFor="k">Smoothing iterations: {k}</label><input id="k" type="range" min={0} max={50} value={k} onChange={(e) => setK(Number(e.target.value))} />
            <p className="muted">Edges join neighbouring regions: frontal–central, central–parietal, parietal–occipital, frontal–temporal, central–temporal, temporal–parietal, temporal–occipital. Each iteration moves a region toward the average of its own reading and its neighbours', which smooths a lone noisy region and keeps broad (diffuse) slowing visible.</p>
            {exact && z && <small className="muted">Exact solution of the same model: {fmt(exact.frontal)} / {fmt(exact.central)} / {fmt(exact.temporal)} / {fmt(exact.parietal)} / {fmt(exact.occipital)} (frontal, central, temporal, parietal, occipital). Regions that are not neighbours are independent given their neighbours.</small>}
            {!z && <p className="muted">No EEG streamed yet. Go back to EEG & Stats and press Play or Step.</p>}
          </div>
        </div>
      </section>
      <CptEditor />
      <div className="actions"><button onClick={() => go("/brain-mapping")}>Back</button><button className="primary" onClick={() => go("/decision")} data-testid="pgm-next">Continue to Decision</button></div>
    </Gate>
  );
}
