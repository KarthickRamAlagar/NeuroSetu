import { useEffect, useMemo, useState } from "react";
import { useApp } from "../store";
import { Gate } from "../ui";
import { overridesOf } from "../engine/analysis";
import { MODEL, FINDING_BY_ID } from "../engine/tables";
import { dSeparationReport, meanParams } from "../engine/bnEngine";
import { PageNav, useBase } from "./shared";

const NODE_OPTIONS = [...MODEL.causes.map((c) => ({ id: c.id as string, label: `${c.id} (cause)` })), ...MODEL.findings.map((f) => ({ id: f.id, label: f.label }))];

export default function DSeparation({ embedded = false }: { embedded?: boolean }) {
  const { session, update } = useApp(), an = useBase();
  const [x, setX] = useState("AD"), [y, setY] = useState("Vascular"), [given, setGiven] = useState<Record<string, boolean>>({});
  const params = useMemo(() => meanParams(MODEL, an.band, overridesOf(session)), [an.band, session.whatIf]); // eslint-disable-line react-hooks/exhaustive-deps
  const report = useMemo(() => dSeparationReport(MODEL, params, x, y, given), [params, x, y, given]);
  useEffect(() => { update((s) => ({ ...s, pgmInference: { ...s.pgmInference, dSeparationCheck: report } })); }, [report]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (id: string) => setGiven((g) => { const n = { ...g }; if (id in n) delete n[id]; else n[id] = true; return n; });
  return (
    <Gate>
      {!embedded && <h1>d-Separation and independence</h1>}
      <p className="muted">Pick two variables and a set of known findings. The graph rule (d-separation) says whether they are independent; the numbers from the model say the same thing, or they do not. Seeing them agree is the test that the network is built correctly.</p>
      <section className="card" data-testid="dsep">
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
        <div className="callout" data-testid="dsep-text">{report.text}</div>
      </section>
      {!embedded && <PageNav back="/workspace" next="/report" nextLabel="Report" testId="dsep-next" />}
    </Gate>
  );
}
