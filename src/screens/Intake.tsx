import { useState } from "react";
import { useApp } from "../store";
import { Gate, Seg, go, pct } from "../ui";
import { MODEL } from "../engine/tables";
import { PROTOCOL_TAGS, evaluateGuardrails } from "../engine/intakeGuardrails";
import { getVisits } from "../engine/exportService";
import type { FindingDef, Tri } from "../types";

const GROUPS: { title: string; hint: string; filter: (f: FindingDef) => boolean; open?: boolean }[] = [
  { title: "Symptoms and history", hint: "Reported by the patient or family.", filter: (f) => f.group === "symptom" || f.group === "history", open: true },
  { title: "Lab and EEG report (optional)", hint: "Leave EEG slowing on Unknown to use the live EEG stream on the next screen.", filter: (f) => f.id === "EEG_slow" || f.id === "lab_reversible", open: true },
  { title: "Imaging report (optional)", hint: "Enter what the radiologist's report says. The model reads the report, not the picture.", filter: (f) => f.group === "scan" },
];

export default function Intake() {
  const { session, update, db } = useApp();
  const [busy, setBusy] = useState(false);
  const it = session.intake, g = evaluateGuardrails(it.age, it.protocolTag);
  const setF = (id: string, v: Tri) => update((s) => ({ ...s, intake: { ...s.intake, findings: { ...s.intake.findings, [id]: v } } }));
  const ready = session.consentGiven && !g.blocked && (session.patientCode.trim().length > 0);
  const next = async () => {
    setBusy(true);
    let visitNumber = 1, prev = null as null | { savedAt: string; regionZScores: never; logThetaAlpha: number };
    try {
      if (db && session.patientCode) {
        const v = await getVisits(db, session.patientCode.trim());
        if (v.length) { visitNumber = Math.max(...v.map((x) => x.visitNumber)) + 1; const b = v[0]; prev = { savedAt: b.savedAt, regionZScores: b.regionZScores as never, logThetaAlpha: b.logThetaAlpha }; }
      }
    } catch { /* storage unavailable: treat as a first visit */ }
    update((s) => ({ ...s, patientCode: s.patientCode.trim(), visitNumber, intake: { ...s.intake, guardrailWarnings: g.warnings }, eegStats: { ...s.eegStats, previousBaseline: prev as never } }));
    setBusy(false); go("/eeg-stats");
  };
  return (
    <Gate needData={false}>
      <h1>Intake</h1>
      <p className="muted">Age and recording conditions are checked first, because the prior chances and the EEG cut-offs depend on them. "Unknown" is a real answer: it is left out of the calculation, never counted as "no".</p>
      <div className="cols">
        <div>
          <section className="card">
            <h2>Patient and consent</h2>
            <label htmlFor="code">Clinic code <span className="hint">(no names; for example the clinic code and a running number)</span></label>
            <input id="code" type="text" value={session.patientCode} onChange={(e) => update((s) => ({ ...s, patientCode: e.target.value }))} placeholder="e.g. TN-PHC-0042" autoComplete="off" />
            <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontWeight: 400, marginTop: 12 }}>
              <input type="checkbox" checked={session.consentGiven} onChange={(e) => update((s) => ({ ...s, consentGiven: e.target.checked }))} style={{ marginTop: 4 }} />
              <span>The patient (or guardian) has been told that this is a research and screening aid, not a diagnosis, that data stay on this device, and has agreed to take part.</span>
            </label>
            <div className="grid g2">
              <div><label htmlFor="age">Age (years)</label><input id="age" type="number" min={18} max={110} value={it.age ?? ""} onChange={(e) => update((s) => ({ ...s, intake: { ...s.intake, age: e.target.value === "" ? null : Number(e.target.value) } }))} /></div>
              <div><label htmlFor="sex">Sex</label><select id="sex" value={it.sex} onChange={(e) => update((s) => ({ ...s, intake: { ...s.intake, sex: e.target.value } }))}><option value="">Select…</option><option value="F">Female</option><option value="M">Male</option><option value="O">Other / not stated</option></select></div>
            </div>
            <label htmlFor="proto">Recording condition / protocol</label>
            <select id="proto" value={it.protocolTag} onChange={(e) => update((s) => ({ ...s, intake: { ...s.intake, protocolTag: e.target.value } }))}>{PROTOCOL_TAGS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
            <label htmlFor="mmse">MMSE score <span className="hint">(0–30, optional; below 24 counts as "MMSE low")</span></label>
            <input id="mmse" type="number" min={0} max={30} value={it.mmseScore ?? ""} onChange={(e) => update((s) => ({ ...s, intake: { ...s.intake, mmseScore: e.target.value === "" ? null : Math.min(30, Math.max(0, Number(e.target.value))) } }))} />
          </section>
          {GROUPS.map((gr) => (
            <details key={gr.title} className="card" open={gr.open}>
              <summary>{gr.title}</summary><p className="muted" style={{ marginTop: 4 }}>{gr.hint}</p>
              {MODEL.findings.filter(gr.filter).map((f) => <div className="finding" key={f.id}><span className="t">{f.label}</span><Seg label={f.label} value={it.findings[f.id] ?? "unknown"} onChange={(v) => setF(f.id, v)} /></div>)}
            </details>))}
        </div>
        <aside>
          <section className="card" aria-live="polite" data-testid="guardrails">
            <h2>Guardrails</h2>
            {g.blocked ? <div className="callout warn">{g.warnings[0]}</div> : g.warnings.length ? g.warnings.map((w, i) => <div key={i} className="callout warn">{w}</div>) : <div className="callout">Age and recording condition match the reference data.</div>}
            <h3>Prior chances for this age</h3>
            {g.priors ? <table><thead><tr><th>Cause</th><th className="num">P(cause | age)</th></tr></thead><tbody>
              {MODEL.causes.map((c) => <tr key={c.id}><td>{c.label}</td><td className="num">{pct(g.priors![c.id], 0)}</td></tr>)}</tbody></table> : <p className="muted">Enter an age to see them.</p>}
            {g.ageBand && <p className="muted">Age band: {g.ageBand === "under65" ? "under 65" : g.ageBand === "65to74" ? "65–74" : "75 and over"}.</p>}
          </section>
          <section className="card subtle"><h3>Visit</h3><p className="muted">If this clinic code was saved before, the earlier Visit 1 baseline is loaded when you continue, so before/after changes can be shown.</p></section>
        </aside>
      </div>
      <div className="actions"><button onClick={() => go("/")}>Back</button><div className="row">{!ready && <span className="muted">Needs a clinic code, consent and an age.</span>}<button className="primary" disabled={!ready || busy} onClick={next} data-testid="intake-next">Continue to EEG & Stats</button></div></div>
    </Gate>
  );
}
