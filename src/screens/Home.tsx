import { useEffect, useState } from "react";
import { useApp } from "../store";
import { Icon, Logo, go } from "../ui";
import { buildBatchCsv, download, listSessions } from "../engine/exportService";
import { MODEL } from "../engine/tables";
import type { ScreeningSession } from "../types";

const TILES = [
  { icon: "intake", t: "1 · Intake", d: "Age, sex, MMSE and findings. Unknown stays unknown." },
  { icon: "eeg", t: "2 · EEG", d: "A real recording plays in 5-second epochs: slowing, z-scores, tests." },
  { icon: "belief", t: "3 · Workspace", d: "A Netica-style network: enter findings, watch every cause move, with a range." },
  { icon: "influence", t: "4 · Decision", d: "Expected utility, value of a further test and a what-if lab, in the same workspace." },
];

export default function Home() {
  const { data, dataError, db, start, started, session, update, offlineReady, loadSession, newPatient } = useApp();
  const [pick, setPick] = useState<string | null>(null), [saved, setSaved] = useState<ScreeningSession[]>([]);
  const subjects = data?.replay.subjects ?? [];
  useEffect(() => { if (db) listSessions(db).then((l) => setSaved([...l].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))))).catch(() => setSaved([])); }, [db]);
  const begin = (id: string | null) => {
    start(id);
    const s = subjects.find((x) => x.id === id);
    if (!s) update((x) => ({ ...x, patientCode: `PT-${String(saved.length + 1).padStart(3, "0")}` }));   // next patient number
    if (s) update((x) => ({ ...x, patientCode: `DEMO-${s.id}`, intake: { ...x.intake, age: s.age, sex: s.sex, mmseScore: s.mmse } }));
    go("/intake");
  };
  const nEpochs = subjects.reduce((a, s) => a + s.epochs.length, 0);
  return (
    <>
      <section className="hero-home">
        <div className="hero-text">
          <div className="hero-logo"><Logo size={56} /></div>
          <h1>Screen for cognitive decline with probabilities you can explain</h1>
          <p>NeuroSetu reads a recorded EEG together with age, MMSE and clinical findings, and gives each possible cause a chance with an honest range. Then it helps decide: monitor, run basic tests, or refer. It works offline on this device.</p>
          <div className="row">
            <button className="primary big" disabled={!data || !pick} onClick={() => begin(pick)} data-testid="start-top">Start screening session</button>
            {started && <button className="big" onClick={() => go("/intake")}>Continue current patient{session.patientCode ? ` (${session.patientCode})` : ""}</button>}
            {started && <button className="big" onClick={() => { newPatient(); setPick(null); }} data-testid="new-patient-top">New patient</button>}
          </div>
          {!pick && <small className="muted">Choose a sample recording below to begin.</small>}
        </div>
        <div className="hero-stats" data-testid="syscheck">
          <div className="kpi"><b>{data ? data.reference.length : "…"}</b><span>people in the reference table</span><small>{dataError ? "not available" : "36 AD · 23 FTD · 29 control"}</small></div>
          <div className="kpi"><b>{data ? subjects.length : "…"}</b><span>recordings ready to replay</span><small>{data ? `${nEpochs} epochs of 5 s` : ""}</small></div>
          <div className="kpi"><b>{offlineReady ? "Ready" : "First load"}</b><span>offline copy</span><small>{db ? "local storage ready" : "local storage unavailable"}</small></div>
        </div>
      </section>

      <div className="home-grid">
        <section className="card">
          <h2>Choose a sample recording</h2>
          <p className="muted">With no EEG headset, a real recorded person from the public ds004504 dataset is replayed one 5-second epoch at a time. The recorded group is shown for reviewers.</p>
          <div className="pick" role="radiogroup" aria-label="Sample recordings">
            {subjects.map((s) => (
              <button key={s.id} role="radio" aria-checked={pick === s.id} className={pick === s.id ? "on" : ""} onClick={() => setPick(s.id)}>
                <b>{s.id}</b><span className={`grp ${s.group}`}>{s.group}</span><small>Age {s.age}, {s.sex === "F" ? "female" : "male"} · MMSE {s.mmse} · {s.epochs.length} epochs</small>
              </button>))}
          </div>
          <div className="actions"><span className="muted">Nothing is saved until you reach the Report.</span>
            <div className="row"><button onClick={() => begin(null)}>Start without a recording</button><button className="primary" disabled={!data || !pick} onClick={() => begin(pick)} data-testid="start">Start screening session</button></div></div>
        </section>
        <section className="card">
          <h2>Patients on this device ({saved.length})</h2>
          {saved.length ? <>
            <div className="table-scroll"><table className="patients" data-testid="patients"><thead><tr><th>Patient</th><th className="num">Visit</th><th className="num">Age</th><th>Most likely</th><th>Action</th><th /></tr></thead><tbody>
              {saved.slice(0, 12).map((s) => { const top = Object.entries(s.pgmInference?.posteriors ?? {}).filter(([k]) => k !== "None").sort((a, b) => b[1] - a[1])[0], act = MODEL.actions.find((a) => a.id === s.decision?.recommendedAction);
                return <tr key={s.sessionId}><td><b>{s.patientCode || "no code"}</b></td><td className="num">{s.visitNumber}</td><td className="num">{s.intake?.age ?? "?"}</td><td>{top ? `${top[0]} ${(top[1] * 100).toFixed(0)}%` : "–"}</td><td>{act?.label ?? "–"}</td><td><button className="mini" onClick={() => { loadSession(s); go("/report"); }}>Open</button></td></tr>; })}</tbody></table></div>
            <div className="row"><button onClick={() => download("neurosetu-patients.csv", buildBatchCsv(saved), "text/csv")} data-testid="dl-batch">Download all patients (CSV)</button></div>
          </> : <p className="muted">No saved patients yet. A patient is saved when you open the Report.</p>}
          <h3>Good to know</h3>
          <ul className="know"><li>Ages 44–79, eyes closed: that is the range the cut-offs were set on.</li><li>Four causes are modelled: Alzheimer's, frontotemporal, vascular, treatable.</li><li>Expert-estimated numbers are marked and need clinician review.</li></ul>
        </section>
      </div>

      <h2 className="sec">How a screening runs</h2>
      <div className="tiles">{TILES.map((t) => <div className="tile" key={t.t}><Icon name={t.icon} size={26} /><b>{t.t}</b><span>{t.d}</span></div>)}</div>
    </>
  );
}
