import { useEffect, useMemo, useState } from "react";
import { useApp } from "../store";
import { Gate, Seg, Tier, go, pct } from "../ui";
import { MODEL, FINDING_BY_ID } from "../engine/tables";
import { joint, meanParams, pFinding } from "../engine/bnEngine";
import { overridesOf } from "../engine/analysis";
import { DEFAULT_SETTINGS } from "../engine/neticaEngine";
import { CAUSE_IDS, type CauseId, type Tri } from "../types";
import { useBase, useLive } from "./shared";
import { CptTables, useCellEditor } from "./CptEditor";
import { DecisionCards } from "./Decision";
import { VoiCard } from "./ValueOfInformation";
import DSeparation from "./DSeparation";
import ScalpMrf from "./ScalpMrf";
import WhatIf from "./WhatIf";

type Tab = "node" | "decision" | "independence" | "whatif" | "mrf";
const TABS: { id: Tab; label: string }[] = [
  { id: "node", label: "Node" }, { id: "decision", label: "Decision" }, { id: "independence", label: "Independence" }, { id: "whatif", label: "What-if" }, { id: "mrf", label: "Scalp MRF" },
];
const GROUP_TITLE: Record<string, string> = { symptom: "Symptoms", history: "History and risk", measure: "Measures", scan: "Scan reports" };
const tabFromHash = (): Tab => { const t = /[?&]tab=(\w+)/.exec(location.hash)?.[1]; return (TABS.find((x) => x.id === t)?.id ?? "node") as Tab; };

/* ---------- canvas geometry (one fixed drawing, scaled to fit) ---------- */
const W = 700, CAUSE_W = 160, CAUSE_GAP = 20, CAUSE_Y = 8, COL_W = 220, COL_GAP = 20, V_GAP = 10, HEAD_H = 26, ROW = 22, TITLE_H = 24, NODE_H = TITLE_H + 2 * ROW + 4, FIND_Y0 = CAUSE_Y + NODE_H + 78;
interface Place { id: string; x: number; y: number; w: number }
function layout() {
  const causes: Place[] = CAUSE_IDS.map((id, i) => ({ id, x: i * (CAUSE_W + CAUSE_GAP), y: CAUSE_Y, w: CAUSE_W }));
  const heads: { group: string; y: number }[] = [], finds: Place[] = [];
  let y = FIND_Y0;
  for (const g of ["symptom", "history", "measure", "scan"]) {
    const list = MODEL.findings.filter((f) => f.group === g); if (!list.length) continue;
    heads.push({ group: g, y }); y += HEAD_H;
    list.forEach((f, i) => finds.push({ id: f.id, x: (i % 3) * (COL_W + COL_GAP), y: y + Math.floor(i / 3) * (NODE_H + V_GAP), w: COL_W }));
    y += Math.ceil(list.length / 3) * (NODE_H + V_GAP) + 6;
  }
  return { causes, heads, finds, H: y };
}
const LAYOUT = layout();

interface Row { key: string; label: string; p: number; on?: boolean; click?: () => void; testId?: string }
function NodeBox({ x, y, w, title, right, rows, selected, kind, tint, onSelect, testId }: {
  x: number; y: number; w: number; title: string; right?: string; rows: Row[]; selected: boolean; kind: "cause" | "finding"; tint?: boolean; onSelect: () => void; testId: string;
}) {
  const h = TITLE_H + rows.length * ROW + 4, trackX = 58, trackW = w - trackX - 48, short = title.length > 27 ? title.slice(0, 26) + "…" : title;
  return (
    <g transform={`translate(${x},${y})`} data-testid={testId} className={`nx-node ${kind}${selected ? " sel" : ""}${tint ? " ev" : ""}`}>
      <rect className="nx-box" width={w} height={h} rx={kind === "cause" ? 8 : 14} />
      <g onClick={onSelect} role="button" tabIndex={0} aria-label={`${title}: select`} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(); } }} style={{ cursor: "pointer" }}>
        <rect className="nx-head" width={w} height={TITLE_H} rx={kind === "cause" ? 8 : 14} /><rect className="nx-headfix" y={TITLE_H - 8} width={w} height={8} />
        <text x={kind === "cause" ? 10 : 12} y={16} className="nx-title">{short}<title>{title}</title></text>
        {right && <text x={w - 10} y={16} textAnchor="end" className="nx-right">{right}</text>}
      </g>
      {rows.map((r, i) => {
        const ry = TITLE_H + 2 + i * ROW;
        return (
          <g key={r.key} transform={`translate(0,${ry})`} className={`nx-row${r.on ? " on" : ""}${r.click ? " click" : ""}`} data-testid={r.testId}
            role={r.click ? "button" : undefined} aria-pressed={r.click ? !!r.on : undefined} tabIndex={r.click ? 0 : undefined} aria-label={r.click ? `${title}: ${r.label}` : undefined}
            onClick={r.click ? () => { r.click!(); } : undefined} onKeyDown={r.click ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); r.click!(); } } : undefined}>
            <rect className="nx-rowbg" x={3} width={w - 6} height={ROW - 1} rx={4} />
            <text x={10} y={15} className="nx-state">{r.label}</text>
            <rect className="nx-track" x={trackX} y={6} width={trackW} height={10} rx={3} />
            <rect className="nx-fill" x={trackX} y={6} width={Math.max(r.p > 0 ? 1 : 0, trackW * r.p)} height={10} rx={3} />
            <text x={w - 8} y={15} textAnchor="end" className="nx-pct">{r.p >= 0.9995 ? "100%" : r.p < 0.0005 ? "0%" : `${(r.p * 100).toFixed(r.p < 0.1 ? 1 : 0)}%`}</text>
          </g>);
      })}
    </g>
  );
}

export default function Workspace() {
  const { session, update } = useApp(); useBase(); const live = useLive();
  const [tab, setTab] = useState<Tab>(tabFromHash), [sel, setSel] = useState<string>("AD"), [view, setView] = useState<"directed" | "moral">("directed");
  useEffect(() => { const f = () => setTab(tabFromHash()); window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, []);
  const w = session.whatIf, band = live.band;
  const dirty = Object.keys(w.findingOverrides).length > 0 || CAUSE_IDS.some((c) => w.priorScale[c] !== 1) || JSON.stringify(w.settings) !== JSON.stringify(DEFAULT_SETTINGS);

  // chance that each finding is present, given everything known (posterior predictive, exact over the 16 cause combinations)
  const pred = useMemo(() => {
    const params = meanParams(MODEL, band, overridesOf(session)), j = joint(MODEL, params, live.hard, live.soft), out: Record<string, number> = {};
    for (const f of MODEL.findings) { let t = 0; for (let s = 0; s < j.states; s++) t += j.p[s] * pFinding(MODEL, params, f.id, s); out[f.id] = t; }
    return out;
  }, [band, live.hard, live.soft, session.whatIf]); // eslint-disable-line react-hooks/exhaustive-deps

  const setF = (id: string, v: Tri) => update((s) => ({ ...s, intake: { ...s.intake, findings: { ...s.intake.findings, [id]: v } } }));
  const recorded = (id: string): Tri => session.intake.findings[id] ?? "unknown";
  const known = Object.keys(live.hard).length + Object.keys(live.soft).length;
  const flip = (id: string, want: "present" | "absent") => setF(id, recorded(id) === want ? "unknown" : want);
  const pick = (id: string) => { setSel(id); };

  const edges = useMemo(() => LAYOUT.finds.flatMap((fp) => LAYOUT.causes.map((cp) => ({ c: cp, f: fp }))), []);
  const selIsCause = (CAUSE_IDS as readonly string[]).includes(sel);

  return (
    <Gate>
      <div className="nx">
        <div className="nx-top">
          <div><h1>Probability workspace</h1>
            <p className="muted">A Netica-style view of the Bayesian network. Click Yes or No on any finding to enter it; every belief bar updates at once. Click a node's title to inspect its tables on the right.</p></div>
        </div>
        <div className="nx-tools" role="toolbar" aria-label="Network tools">
          <label className="nx-view">View
            <select value={view} onChange={(e) => setView(e.target.value as "directed" | "moral")} data-testid="nx-view" aria-label="Network view">
              <option value="directed">Directed network</option><option value="moral">Moral graph (undirected)</option>
            </select></label>
          <button onClick={() => update((s) => ({ ...s, intake: { ...s.intake, findings: {} } }))} disabled={!Object.keys(session.intake.findings).length} data-testid="nx-clear">Clear findings</button>
          <button onClick={() => update((s) => ({ ...s, whatIf: { priorScale: { AD: 1, FTD: 1, Vascular: 1, Treatable: 1 }, cptOverrides: {}, settings: { ...DEFAULT_SETTINGS }, findingOverrides: {} } }))} disabled={!dirty}>Reset what-if</button>
          <span className="spacer" />
          <span className="nx-legend"><i className="lg ev" /> evidence entered <i className="lg" /> not known (chance shown)</span>
        </div>
        {dirty && <div className="callout warn" role="status">What-if is active: the workspace shows your changes. The Report uses the recorded evidence (with your table, prior and cost settings).</div>}
        <div className="nx-main">
          <section className="nx-canvas card" aria-label="Bayesian network canvas">
            <svg viewBox={`0 0 ${W} ${LAYOUT.H}`} className="nx-svg" role="group" aria-label="Network: four causes and their findings" data-testid="nx-canvas">
              <defs><marker id="nx-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#9aa5b4" /></marker><marker id="nx-ah2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#1d4f91" /></marker></defs>
              {view === "moral" && LAYOUT.causes.flatMap((a, i) => LAYOUT.causes.slice(i + 1).map((b) => <path key={a.id + b.id} className="nx-marry" d={`M${a.x + a.w / 2},${a.y} C${a.x + a.w / 2},${a.y - 8} ${b.x + b.w / 2},${a.y - 8} ${b.x + b.w / 2},${b.y}`} />))}
              <g className="nx-edges">{edges.map(({ c, f }) => {
                const hot = sel === c.id || sel === f.id, x1 = c.x + c.w / 2, y1 = c.y + TITLE_H + 2 * ROW + 4, x2 = f.x + f.w / 2, y2 = f.y;
                return <line key={c.id + f.id} className={hot ? "hot" : ""} x1={x1} y1={y1} x2={x2} y2={y2 - (view === "directed" ? 1 : 0)} markerEnd={view === "directed" ? (hot ? "url(#nx-ah2)" : "url(#nx-ah)") : undefined} />;
              })}</g>
              {LAYOUT.heads.map((h) => <text key={h.group} x={0} y={h.y + 16} className="nx-group">{GROUP_TITLE[h.group]}</text>)}
              {LAYOUT.causes.map((p) => { const lr = live.posterior.causes[p.id as CauseId];
                return <NodeBox key={p.id} {...p} title={p.id} right={`${(lr.lo * 100).toFixed(0)}–${(lr.hi * 100).toFixed(0)}%`} kind="cause" testId={`node-${p.id}`} selected={sel === p.id} onSelect={() => pick(p.id)}
                  rows={[{ key: "p", label: "Present", p: lr.mean, testId: `bar-${p.id}-present` }, { key: "a", label: "Absent", p: 1 - lr.mean }]} />; })}
              {LAYOUT.finds.map((p) => {
                const f = FINDING_BY_ID[p.id], h = live.hard[p.id], sf = live.soft[p.id], yes = h === undefined ? (sf !== undefined ? sf : pred[p.id]) : h ? 1 : 0;
                const has = h !== undefined, soft = !has && sf !== undefined, over = p.id in w.findingOverrides;
                return <NodeBox key={p.id} {...p} title={f.label} kind="finding" testId={`node-${p.id}`} selected={sel === p.id} tint={has || soft} right={over ? "what-if" : soft ? "soft" : undefined} onSelect={() => pick(p.id)}
                  rows={[
                    { key: "y", label: "Yes", p: yes, on: has && h === true, testId: `state-${p.id}-yes`, click: () => { pick(p.id); flip(p.id, "present"); } },
                    { key: "n", label: "No", p: 1 - yes, on: has && h === false, testId: `state-${p.id}-no`, click: () => { pick(p.id); flip(p.id, "absent"); } },
                  ]} />;
              })}
            </svg>
            <small className="muted">Cause nodes show the chance each cause is present with its 90% range. Finding nodes show the chance of Yes given everything entered. Unknown is left out of the calculation, never counted as No. Lines run from each cause to every finding (noisy-OR with a background chance).</small>
          </section>

          <aside className="nx-panel" aria-label="Inspector">
            <nav className="nx-tabs" role="tablist" aria-label="Workspace panels">
              {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)} data-testid={`tab-${t.id}`}>{t.label}</button>)}
            </nav>
            <div className="nx-pane" role="tabpanel">
              {tab === "node" && <NodePane id={sel} isCause={selIsCause} setF={setF} recorded={recorded} pred={pred} live={live} />}
              {tab === "decision" && <><DecisionCards embedded /><VoiCard /></>}
              {tab === "independence" && <DSeparation embedded />}
              {tab === "whatif" && <WhatIf embedded />}
              {tab === "mrf" && <ScalpMrf embedded />}
            </div>
          </aside>
        </div>
        <div className="nx-status" role="status">
          <span className="ok">Compiled · exact over 16 cause combinations</span><span>{MODEL.causes.length} causes · {MODEL.findings.length} findings · {MODEL.causes.length * MODEL.findings.length} links</span>
          <span data-testid="nx-known">{known} finding{known === 1 ? "" : "s"} entered{live.posterior.unknown.length ? `, ${live.posterior.unknown.length} unknown` : ""}</span>
          <span className="spacer" /><span>Best action now: <b>{MODEL.actions.find((a) => a.id === live.decision.decision.best)!.label}</b></span>
        </div>
        <div className="actions"><button onClick={() => go("/brain-mapping")}>Back to Brain Mapping</button><button className="primary" onClick={() => go("/report")} data-testid="ws-next">Continue to Report</button></div>
      </div>
    </Gate>
  );
}

/* ---------- Node tab: what the selected node is, its tables, and the reason its number moved ---------- */
function NodePane({ id, isCause, setF, recorded, pred, live }: { id: string; isCause: boolean; setF: (id: string, v: Tri) => void; recorded: (id: string) => Tri; pred: Record<string, number>; live: ReturnType<typeof useLive> }) {
  const { cellView, band } = useCellEditor();
  if (isCause) {
    const c = MODEL.causes.find((x) => x.id === id)!, r = live.posterior.causes[id as CauseId], pr = live.prior.causes[id as CauseId];
    return (
      <div data-testid="node-pane">
        <h2>{c.label}</h2><p className="muted">{c.note}</p>
        <div className="stats"><div className="stat"><b>{pct(r.mean, 1)}</b><span>chance present now (90%: {pct(r.lo, 0)}–{pct(r.hi, 0)})</span></div><div className="stat"><b>{pct(pr.mean, 1)}</b><span>before any finding (age band {band})</span></div></div>
        <h3>Prior and how strongly it points at each finding</h3>
        <div style={{ overflowX: "auto" }}><table><thead><tr><th>Cell</th><th>Chance</th></tr></thead><tbody>
          <tr><td>Prior</td>{cellView(`prior.${id}`, { ...c.prior[band], p: meanParams(MODEL, band).prior[id] })}</tr>
          {MODEL.findings.map((f) => <tr key={f.id}><td style={{ minWidth: 150 }}>{f.label}<small className="muted"> given {id} alone</small></td>{cellView(`${f.id}.${id}`, f.cells[id as CauseId])}</tr>)}
        </tbody></table></div>
        <details><summary>All tables</summary><CptTables embedded /></details>
      </div>);
  }
  const f = FINDING_BY_ID[id], rec = recorded(id), drv = live.drivers.find((d) => d.findingId === id);
  return (
    <div data-testid="node-pane">
      <h2>{f.label}</h2>
      <p className="muted">{GROUP_TITLE[f.group]}{f.testId ? ` · from the test "${MODEL.tests.find((t) => t.id === f.testId)?.label ?? f.testId}"` : ""}</p>
      <label>Your entry</label><Seg label={f.label} value={rec} onChange={(v) => setF(id, v)} />
      {id === "MMSE_low" && <small className="muted"> When left on Unknown, the MMSE score from Intake is used.</small>}
      {id === "EEG_slow" && <small className="muted"> When left on Unknown, the live EEG chance (soft evidence) is used.</small>}
      <div className="stats"><div className="stat"><b>{pct(live.hard[id] !== undefined ? (live.hard[id] ? 1 : 0) : live.soft[id] ?? pred[id], 1)}</b><span>chance of Yes{id in live.hard ? " (entered)" : id in live.soft ? " (soft evidence)" : " (predicted from the causes)"}</span></div></div>
      {drv && <div className="callout"><b>Why it matters.</b> Removing this finding would change: {CAUSE_IDS.map((c) => `${c} ${(drv.delta[c] * 100 >= 0 ? "+" : "") + (drv.delta[c] * 100).toFixed(1)} pts`).join(", ")} (with minus without).</div>}
      <h3>Chance of this finding when one cause is present alone</h3>
      <table><thead><tr>{CAUSE_IDS.map((c) => <th key={c}>{c}</th>)}<th>Background</th></tr></thead><tbody><tr>{CAUSE_IDS.map((c) => cellView(`${id}.${c}`, f.cells[c]))}{cellView(`${id}.bg`, f.background)}</tr></tbody></table>
      <small className="muted">Evidence tier: <Tier level="dataset" /> counted from the study, <Tier level="literature" /> from published work, <Tier level="expert" /> an unreviewed expert estimate. Typing a new value tests its effect on this screen only.</small>
    </div>);
}
