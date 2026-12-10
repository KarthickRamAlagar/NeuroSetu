import { useApp } from "../store";
import { Gate, Tier } from "../ui";
import { MODEL, N_EFF, ageBand } from "../engine/tables";
import { meanParams } from "../engine/bnEngine";
import { cellInterval90 } from "../engine/dist";
import { CAUSE_IDS, type Cell } from "../types";
import { PageNav, useBase } from "./shared";

/** One editable table cell with its evidence tier and 90% range. Shared by the CPT page and the workspace Node tab. */
export function useCellEditor() {
  const { session, update } = useApp();
  const ov = session.whatIf.cptOverrides;
  const set = (key: string, base: number, v: string) => update((s) => { const o = { ...s.whatIf.cptOverrides }; const x = Number(v); if (v === "" || !Number.isFinite(x) || Math.abs(x - base) < 1e-9) delete o[key]; else o[key] = Math.min(0.999, Math.max(0.001, x)); return { ...s, whatIf: { ...s.whatIf, cptOverrides: o } }; });
  const cellView = (key: string, c: Cell, extra?: string) => {
    const [lo, hi] = cellInterval90(c.p, c.n ?? N_EFF[c.level]), cur = ov[key];
    return <td key={key} title={c.note ?? ""}><input aria-label={key} type="number" step="0.01" min="0.001" max="0.999" style={{ width: 68, padding: "3px 5px", borderColor: cur !== undefined ? "#d97706" : undefined }} value={cur !== undefined ? cur : Number(c.p.toFixed(3))} onChange={(e) => set(key, c.p, e.target.value)} />
      <br /><Tier level={c.level} /> <small className="muted">{lo.toFixed(2)}–{hi.toFixed(2)}</small>{extra}</td>;
  };
  return { cellView, ov, edits: Object.keys(ov).length, band: ageBand(session.intake.age ?? 66), resetAll: () => update((s) => ({ ...s, whatIf: { ...s.whatIf, cptOverrides: {} } })) };
}

export function CptTables({ embedded = false }: { embedded?: boolean }) {
  const { cellView, edits, band, resetAll } = useCellEditor();
  return (
    <>
      {!embedded && <p className="muted">Each cell shows its evidence tier and a 90% Beta range (effective sample size: dataset 30 or counted n, literature 40, expert 12). You can type a new value to test its effect; this changes only this session on screen and never the saved model tables. Edited cells are outlined.</p>}
      <div className="row"><b>{edits}</b> edited cell{edits === 1 ? "" : "s"}<button disabled={!edits} onClick={resetAll}>Reset all edits</button></div>
      <h3>Prior chance of each cause (age band {band})</h3>
      <table><thead><tr>{MODEL.causes.map((c) => <th key={c.id}>{c.id}</th>)}</tr></thead><tbody><tr>{MODEL.causes.map((c) => cellView(`prior.${c.id}`, { ...c.prior[band], p: meanParams(MODEL, band).prior[c.id] }))}</tr></tbody></table>
      <h3>Chance of each finding when one cause is present alone (noisy-OR) and with no cause (background)</h3>
      <div style={{ overflowX: "auto" }}><table><thead><tr><th>Finding</th>{CAUSE_IDS.map((c) => <th key={c}>{c}</th>)}<th>Background</th></tr></thead><tbody>
        {MODEL.findings.map((f) => <tr key={f.id}><td style={{ minWidth: 150 }}>{f.label}</td>{CAUSE_IDS.map((c) => cellView(`${f.id}.${c}`, f.cells[c]))}{cellView(`${f.id}.bg`, f.background)}</tr>)}</tbody></table></div>
      <p className="muted">Only a clinician or administrator should change the saved table, after review. This prototype has no edit workflow for that yet.</p>
    </>
  );
}

export default function CptEditor() {
  useBase();
  return (
    <Gate>
      <h1>CPT editor</h1>
      <CptTables />
      <PageNav back="/belief-network" next="/d-separation" nextLabel="d-Separation" testId="cpt-next" />
    </Gate>
  );
}

