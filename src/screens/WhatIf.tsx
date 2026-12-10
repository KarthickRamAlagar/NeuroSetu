import { Gate } from "../ui";
import { MODEL } from "../engine/tables";
import { SENSITIVITY_NOTES } from "../engine/exportService";
import { DEFAULT_SETTINGS } from "../engine/neticaEngine";
import { CAUSE_IDS, type CauseId } from "../types";
import { PageNav } from "./shared";
import { useDecisionState } from "./decisionState";
import { UtilityBars } from "./Decision";

const KEY_FINDINGS = ["MMSE_low", "EEG_slow", "lab_reversible"];
export default function WhatIf({ embedded = false }: { embedded?: boolean }) {
  const { w, setW, setSet, dirty, Pick } = useDecisionState();
  return (
    <Gate>
      {!embedded && <h1>What-if lab</h1>}
      <p className="muted">Change a finding, a prior or a cost weight and watch the best action move. Nothing here changes the record; the Report uses the recorded evidence.</p>
      {dirty && <div className="callout warn" role="status">What-if is active: the numbers below use your changes.</div>}
      <div className={embedded ? "" : "cols"}>
        <div>
          <UtilityBars />
          <section className="card">
            <h2>What-if: findings</h2>
            {KEY_FINDINGS.map((id) => <Pick key={id} id={id} />)}
            <details><summary>More findings</summary>{MODEL.findings.filter((f) => !KEY_FINDINGS.includes(f.id)).map((f) => <Pick key={f.id} id={f.id} />)}</details>
          </section>
        </div>
        <section className="card">
          <h2>What-if: priors and costs</h2>
          <h3>Prior chance multiplier</h3>
          {CAUSE_IDS.map((c: CauseId) => <div key={c}><label htmlFor={`ps-${c}`} style={{ marginTop: 4 }}>{c}: × {w.priorScale[c].toFixed(2)}</label><input id={`ps-${c}`} type="range" min={0.25} max={3} step={0.05} value={w.priorScale[c]} onChange={(e) => setW((x) => ({ ...x, priorScale: { ...x.priorScale, [c]: Number(e.target.value) } }))} /></div>)}
          <h3>Cost weights</h3>
          <label htmlFor="c1">Points lost per ₹1,000 of test cost: {w.settings.pointsPerThousandInr}</label><input id="c1" type="range" min={0} max={8} step={0.5} value={w.settings.pointsPerThousandInr} onChange={(e) => setSet("pointsPerThousandInr", Number(e.target.value))} />
          <label htmlFor="c2">Points lost per radiation level: {w.settings.pointsPerRadiation}</label><input id="c2" type="range" min={0} max={5} step={0.5} value={w.settings.pointsPerRadiation} onChange={(e) => setSet("pointsPerRadiation", Number(e.target.value))} />
          <label htmlFor="c3">Points lost per level of travel: {w.settings.pointsPerTier}</label><input id="c3" type="range" min={0} max={6} step={0.5} value={w.settings.pointsPerTier} onChange={(e) => setSet("pointsPerTier", Number(e.target.value))} />
          <label htmlFor="c4">This clinic's level</label><select id="c4" value={w.settings.facilityTier} onChange={(e) => setSet("facilityTier", Number(e.target.value))}><option value={1}>1 · primary health centre</option><option value={2}>2 · district hospital</option><option value={3}>3 · tertiary centre</option></select>
          <div className="row" style={{ marginTop: 10 }}><button onClick={() => setW((x) => ({ ...x, priorScale: { AD: 1, FTD: 1, Vascular: 1, Treatable: 1 }, settings: { ...DEFAULT_SETTINGS }, findingOverrides: {} }))} disabled={!dirty}>Reset what-if</button></div>
        </section>
      </div>
      <details className="card"><summary>Assumptions and sensitivity</summary>{SENSITIVITY_NOTES.map((t, i) => <p key={i}>{t}</p>)}</details>
      {!embedded && <PageNav back="/workspace" next="/report" nextLabel="Report" testId="whatif-next" />}
    </Gate>
  );
}
