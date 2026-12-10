import { useMemo, useState } from "react";
import { useApp } from "../store";
import { Gate, fmt, go } from "../ui";
import { ScalpMap } from "../charts";
import { REGIONS, type Region } from "../types";
import { Brain2D, Legend, logCss, statusOf, type RegionLog } from "../brainViews";
import { BrainView, newSync, type RegionVals, type ViewName } from "../brain3d";
import { SLOW_CUT_LOG } from "../engine/tables";

const cap = (r: string) => r[0].toUpperCase() + r.slice(1);
type Cmp = "this" | "AD" | "FTD";

export default function BrainMapping() {
  const { session, data } = useApp(), e = session.eegStats;
  const [tab, setTab] = useState<"3d" | "2d">("3d"), [sel, setSel] = useState<Region | null>(null), [cmp, setCmp] = useState<Cmp>("this"), [view, setView] = useState<ViewName>("left"), [reset, setReset] = useState(0);
  const sync = useMemo(newSync, []);
  const logs: RegionLog = e.regionThetaAlpha ? (Object.fromEntries(REGIONS.map((r) => [r, Math.log(e.regionThetaAlpha![r])])) as Record<Region, number>) : null;
  const groupMean = (g: "AD" | "FTD" | "control"): RegionVals | null => {
    const rows = data?.reference.filter((s) => s.group === g) ?? []; if (!rows.length) return null;
    return Object.fromEntries(REGIONS.map((r) => [r, rows.reduce((a, s) => a + Math.log(s.ta[r]), 0) / rows.length])) as RegionVals;
  };
  const healthy = useMemo(() => groupMean("control"), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const ad = useMemo(() => groupMean("AD"), [data]), ftd = useMemo(() => groupMean("FTD"), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const right: RegionVals | null = cmp === "this" ? logs : cmp === "AD" ? ad : ftd;
  const diff: RegionVals | null = right && healthy ? (Object.fromEntries(REGIONS.map((r) => [r, right[r] - healthy[r]])) as RegionVals) : null;
  const rightTitle = cmp === "this" ? "This recording" : cmp === "AD" ? "Alzheimer's group average" : "Frontotemporal group average";
  const rightSub = cmp === "this" ? (session.sampleSubjectId ? `${session.sampleSubjectId}, ${e.epochsSeen} epochs streamed` : "no recording chosen") : `average of ${cmp === "AD" ? 36 : 23} people`;
  const worst = diff ? [...REGIONS].sort((a, b) => diff[b] - diff[a])[0] : null;
  return (
    <Gate>
      <h1>Brain mapping</h1>
      <p className="muted">Where on the scalp the slowing is strongest, drawn on a real brain surface, and how it compares with healthy people. Colours show each region's log(theta/alpha) from the EEG, spread onto the nearest cortex. Blue = healthy pattern, orange/red = slowed. A pin and label on each region shows its value and whether it is slowed. It is a scalp-region picture, not source localisation.</p>
      {!logs && cmp === "this" && <div className="callout warn">No EEG streamed yet. Go to EEG & Stats and press Play or Step, then come back. The healthy and group views below already work.</div>}
      <section className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="seg" role="tablist" aria-label="View"><button role="tab" aria-selected={tab === "3d"} className={tab === "3d" ? "on" : ""} onClick={() => setTab("3d")} data-testid="tab-3d">3D compare</button><button role="tab" aria-selected={tab === "2d"} className={tab === "2d" ? "on" : ""} onClick={() => setTab("2d")} data-testid="tab-2d">2D</button></div>
          <div className="row"><label htmlFor="cmp" style={{ margin: 0 }}>Compare healthy with</label><select id="cmp" value={cmp} onChange={(ev) => setCmp(ev.target.value as Cmp)} style={{ width: 240 }} data-testid="cmp"><option value="this">This recording</option><option value="AD">Alzheimer's group average</option><option value="FTD">Frontotemporal group average</option></select></div>
        </div>
        {tab === "3d" ? <>
          <div className="brain-grid" data-testid="brain3d">
            <BrainView vals={healthy} mode="slowing" title="Healthy controls" sub="average of 29 people" sync={sync} view={view} resetKey={reset} testId="b-healthy" />
            <BrainView vals={right} mode="slowing" title={rightTitle} sub={rightSub} sync={sync} view={view} resetKey={reset} testId="b-right" />
            <BrainView vals={diff} mode="difference" title="Difference" sub="selected minus healthy (log units)" sync={sync} view={view} resetKey={reset} testId="b-diff" />
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            {(["left", "right", "top", "front", "back"] as ViewName[]).map((v) => <button key={v} className={view === v ? "on-btn" : ""} onClick={() => { setView(v); setReset((x) => x + 1); }}>{cap(v)}</button>)}
            <small className="muted">Drag to turn any brain; all three turn together. Scroll to zoom.</small>
          </div>
          <div className="legends"><div><Legend /></div><div className="legend"><b>Difference from healthy</b><span className="ramp" style={{ background: "linear-gradient(90deg,rgb(37,99,200),rgb(247,247,243),rgb(220,70,20))" }} /><span className="ends"><small>lower than healthy</small><small>same</small><small>higher (slower)</small></span></div></div>
          <small className="muted">Surface: FreeSurfer average adult cortex (fsaverage5), the same healthy template for all three. Only the EEG colours differ; this is not each person's own MRI, so it shows function (EEG rhythm), not shrinkage of the brain.</small>
        </> : <>
          <div className="brain-grid" data-testid="brain2d">
            <Brain2D logs={healthy} selected={sel} onSelect={setSel} title="Healthy controls" sub="average of 29 people" />
            <Brain2D logs={right} selected={sel} onSelect={setSel} title={rightTitle} sub={rightSub} />
            <Brain2D logs={diff} selected={sel} onSelect={setSel} mode="difference" title="Difference" sub="selected minus healthy (log units)" />
          </div>
          <div className="legends"><div><Legend /></div><div className="legend"><b>Difference from healthy</b><span className="ramp" style={{ background: "linear-gradient(90deg,rgb(37,99,200),rgb(247,247,243),rgb(220,70,20))" }} /><span className="ends"><small>lower than healthy</small><small>same</small><small>higher (slower)</small></span></div></div>
          <small className="muted">Red outline and "▲ slowed" = the region is above the slowing cut-off. Click a region to highlight it in the table.</small>
        </>}
      </section>
      <div className="grid g2">
        <section className="card">
          <h2>Regional spectral breakdown</h2>
          <table data-testid="region-table"><thead><tr><th>Region</th><th className="num">Healthy log</th><th className="num">Selected log</th><th className="num">Difference</th><th>This recording against cut-off</th></tr></thead>
            <tbody>{REGIONS.map((r) => { const ratio = e.regionThetaAlpha?.[r]; return (
              <tr key={r} className={sel === r ? "hl" : ""} onClick={() => setSel(sel === r ? null : r)} style={{ cursor: "pointer" }}>
                <td><b>{cap(r)}</b></td><td className="num">{fmt(healthy?.[r])}</td><td className="num">{right ? <span className="sw" style={{ background: logCss(right[r], 0.7) }}>{fmt(right[r])}</span> : "–"}</td><td className="num">{fmt(diff?.[r])}</td>
                <td>{ratio === undefined || ratio === null ? "–" : statusOf(ratio)}</td></tr>); })}</tbody></table>
          {worst && diff && <div className="callout warn">Largest rise over healthy: {worst} (+{diff[worst].toFixed(2)} log units). The cut-off for slowing is log {SLOW_CUT_LOG.toFixed(2)}.</div>}
        </section>
        <section className="card">
          <h2>Scalp electrodes: five regions (10-20 system)</h2>
          <div className="row pair" style={{ justifyContent: "space-around", flexWrap: "nowrap" }}><ScalpMap z={e.regionZScores} title="z against healthy controls" /><ScalpMap z={e.regionZSmoothed} title="after MRF smoothing" /></div>
        </section>
      </div>
      <div className="actions"><button onClick={() => go("/eeg-stats")}>Back to EEG & Stats</button><button className="primary" onClick={() => go("/workspace")} data-testid="brain-next">Continue to Probability workspace</button></div>
    </Gate>
  );
}
