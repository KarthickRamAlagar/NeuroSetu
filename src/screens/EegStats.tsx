import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../store";
import { Gate, Stat, fmt, go, pct } from "../ui";
import { LineChart, BandBars, ScalpMap } from "../charts";
import { eegStatsAt } from "../engine/streamState";
import { SPEEDS } from "../engine/epochStreamer";
import { SLOW_CUT_LOG } from "../engine/tables";
import { formatP } from "../engine/statsEngine";
import { REGIONS, BANDS, type HypothesisResult } from "../types";

function TestTable({ title, rows, expl }: { title: string; rows: HypothesisResult[]; expl: string }) {
  return (
    <section className="card"><h3 style={{ marginTop: 0 }}>{title}</h3><p className="muted">{expl}</p>
      <table><thead><tr><th>Test</th><th className="num">Statistic</th><th className="num">df</th><th className="num">p</th></tr></thead><tbody>
        {rows.map((r) => <tr key={r.name}><td><b>{r.name}</b><br /><small className="muted">{r.note}</small></td><td className="num">{fmt(r.statistic)}</td><td className="num">{r.df}</td><td className="num">{formatP(r.p)}</td></tr>)}
        {!rows.length && <tr><td colSpan={4} className="muted">Appears once epochs are streaming.</td></tr>}</tbody></table></section>
  );
}

export default function EegStats() {
  const { session, update, data } = useApp();
  const [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(2);
  const sub = useMemo(() => data?.replay.subjects.find((s) => s.id === session.sampleSubjectId) ?? null, [data, session.sampleSubjectId]);
  const e = session.eegStats, n = sub?.epochs.length ?? 0, idxRef = useRef(e.currentEpochIndex);
  idxRef.current = e.currentEpochIndex;

  const seek = (to: number) => {
    if (!data || !sub) return;
    update((s) => ({ ...s, eegStats: eegStatsAt(data.replay, sub, Math.min(n - 1, Math.max(-1, to)), data.reference, { visit1Baseline: s.eegStats.visit1Baseline, previousBaseline: s.eegStats.previousBaseline }) }));
  };
  useEffect(() => {
    if (!playing || !sub) return;
    const t = setInterval(() => { if (idxRef.current >= n - 1) { setPlaying(false); return; } seek(idxRef.current + 1); }, SPEEDS[speed].ms);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, speed, sub?.id]);
  useEffect(() => () => setPlaying(false), []);

  const choose = (id: string) => { setPlaying(false); update((s) => ({ ...s, sampleSubjectId: id, eegStats: { ...s.eegStats, currentEpochIndex: -1, epochsSeen: 0, thetaAlphaRatio: null, logThetaAlpha: null, pSlow: null, eegSlowFlag: null, regionZScores: null, regionZSmoothed: null, regionThetaAlpha: null, bandPowers: null, history: [] } })); };
  const markBaseline = () => { if (e.regionZScores && e.logThetaAlpha !== null) update((s) => ({ ...s, eegStats: { ...s.eegStats, visit1Baseline: { savedAt: new Date().toISOString(), regionZScores: e.regionZScores!, logThetaAlpha: e.logThetaAlpha! } } })); };
  const rel = e.bandPowers ? (() => { const t = BANDS.reduce((a, b) => a + e.bandPowers![b], 0); return BANDS.map((b) => ({ label: b, value: e.bandPowers![b] / t })); })() : [];
  const first = session.visitNumber === 1, prev = e.previousBaseline;

  return (
    <Gate>
      <h1>EEG and statistics</h1>
      <p className="muted">A recorded EEG is replayed one 5-second epoch at a time, as if it were arriving from a headset. Each epoch updates the slowing ratio, five regional z-scores, and the statistical tests.</p>
      <section className="card">
        <div className="row">
          <label htmlFor="rec" style={{ margin: 0 }}>Recording</label>
          <select id="rec" style={{ maxWidth: 360 }} value={session.sampleSubjectId ?? ""} onChange={(ev) => choose(ev.target.value)}>
            <option value="" disabled>Choose a sample recording…</option>
            {data?.replay.subjects.map((s) => <option key={s.id} value={s.id}>{s.id} · age {s.age} · recorded label {s.group}</option>)}
          </select>
          <span className="pill">Public dataset stream, not a live patient</span>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="primary" disabled={!sub || e.currentEpochIndex >= n - 1} onClick={() => setPlaying((p) => !p)} data-testid="play">{playing ? "Pause" : "Play"}</button>
          <button disabled={!sub || playing || e.currentEpochIndex >= n - 1} onClick={() => seek(e.currentEpochIndex + 1)} data-testid="step">Step epoch</button>
          <button disabled={!sub || playing || e.currentEpochIndex >= n - 1} onClick={() => seek(e.currentEpochIndex + 6)} title="Move on by 30 seconds">+30 s</button>
          <button disabled={!sub} onClick={() => { setPlaying(false); seek(-1); }} data-testid="reset">Reset</button>
          <span className="spacer" />
          <label htmlFor="spd" style={{ margin: 0 }}>Speed</label>
          <select id="spd" value={speed} onChange={(ev) => setSpeed(Number(ev.target.value))} style={{ width: 210 }}>{SPEEDS.map((s, i) => <option key={s.label} value={i}>{s.label}</option>)}</select>
        </div>
        <div className="stats" aria-live="polite" data-testid="eeg-stats">
          <Stat label="Epoch" value={e.epochsSeen ? `${e.epochsSeen} / ${n}` : `0 / ${n}`} />
          <Stat label="Recording time" value={`${e.epochsSeen * 5} s`} />
          <Stat label="theta / alpha ratio" value={fmt(e.thetaAlphaRatio)} />
          <Stat label="log(theta / alpha)" value={fmt(e.logThetaAlpha)} />
          <Stat label="pSlow (live estimate)" value={e.pSlow === null ? "–" : pct(e.pSlow, 0)} />
          <Stat label="EEG_slow flag" value={e.eegSlowFlag === null ? "–" : e.eegSlowFlag ? "present" : "absent"} />
        </div>
        <p className="muted" style={{ margin: 0 }}>Flag rule: theta/alpha above 0.6, which is log(theta/alpha) above {SLOW_CUT_LOG.toFixed(2)}. The yes/no flag is shown, and the continuous pSlow goes into the network as soft evidence. Ratios use the last 30 epochs.</p>
      </section>
      <div className="grid g2">
        <section className="card"><h2>log(theta / alpha) per epoch</h2><LineChart yDomain={[-3, 3]} yLabel="log(theta/alpha)" xLabel="recording time (s)" hLines={[{ y: SLOW_CUT_LOG, label: "cut" }]} series={[{ name: "epoch", color: "#1d4f91", points: e.history.map((h) => [h.t, h.log]) }]} /></section>
        <section className="card"><h2>pSlow: chance the true average is above the cut</h2><LineChart yDomain={[0, 1]} yLabel="pSlow" xLabel="recording time (s)" hLines={[{ y: 0.5, label: "50%" }]} series={[{ name: "pSlow", color: "#b45309", points: e.history.map((h) => [h.t, h.pSlow]) }]} /></section>
      </div>
      <div className="grid g2">
        <section className="card"><h2>Band power (share of 0.5–45 Hz)</h2>{rel.length ? <BandBars rel={rel} /> : <p className="muted">Press Play or Step to start.</p>}<small className="muted">delta 0.5–4, theta 4–8, alpha 8–13, beta 13–30, gamma 30–45 Hz (Welch).</small></section>
        <section className="card">
          <h2>Five scalp regions: z against healthy controls</h2>
          <div className="row" style={{ justifyContent: "space-around" }}><ScalpMap z={e.regionZScores} title="raw z" /><ScalpMap z={e.regionZSmoothed} title="smoothed by MRF" /></div>
          <table style={{ marginTop: 10 }}><thead><tr><th>Region</th><th className="num">theta/alpha</th><th className="num">z (raw)</th><th className="num">z (smoothed)</th>{prev && <th className="num">change since Visit 1</th>}</tr></thead>
            <tbody>{REGIONS.map((r) => <tr key={r}><td>{r}</td><td className="num">{fmt(e.regionThetaAlpha?.[r])}</td><td className="num">{fmt(e.regionZScores?.[r])}</td><td className="num">{fmt(e.regionZSmoothed?.[r])}</td>{prev && <td className="num">{e.regionZScores ? fmt(e.regionZScores[r] - prev.regionZScores[r]) : "–"}</td>}</tr>)}</tbody></table>
          <small className="muted">z = (log ratio of this region − control mean) / control SD. The person streamed is left out of their own control reference.</small>
        </section>
      </div>
      <section className="card subtle">
        <h2>Visit {session.visitNumber} baseline</h2>
        {first ? <>
          <p>This is a first visit. The EEG is compared with the healthy control reference, so no earlier visit is needed. Mark the current values as the <b>Visit 1 baseline</b>; they are saved on this device with the report and used for before/after changes on Visit 2 and later.</p>
          <div className="row"><button onClick={markBaseline} disabled={e.epochsSeen < 6} data-testid="mark-baseline">Mark as Visit 1 baseline</button>{e.epochsSeen < 6 && <span className="muted">Needs at least 6 epochs (30 s).</span>}{e.visit1Baseline && <span className="pill">Baseline marked: log ratio {fmt(e.visit1Baseline.logThetaAlpha)}</span>}</div>
        </> : <p>Earlier Visit 1 baseline found for this clinic code (saved {prev?.savedAt.slice(0, 10)}, log ratio {fmt(prev?.logThetaAlpha)}). The table above shows the change in regional z-scores since then.</p>}
      </section>
      <h2 style={{ marginTop: 20 }}>Hypothesis tests</h2>
      <div className="grid g2">
        <TestTable title="z tests" rows={e.hypothesisTests.zTest} expl="How far this recording sits from each group, and a large-sample group check." />
        <TestTable title="t tests" rows={e.hypothesisTests.tTest} expl="Welch two-sample tests on the 88-person table, and one-sample t on the streamed epochs." />
        <TestTable title="One-way ANOVA" rows={e.hypothesisTests.anova} expl="Do AD, FTD and control differ on log(theta/alpha)?" />
        <TestTable title="Chi-square on counts" rows={e.hypothesisTests.chiSquare} expl="Are discrete findings (EEG_slow, MMSE below 24) spread differently across groups?" />
      </div>
      <div className="callout warn">Group tests use one hospital, 88 people. A significant difference between groups does not prove accuracy for one person, and p-values on streamed epochs ignore that neighbouring epochs are alike.</div>
      <div className="actions"><button onClick={() => go("/intake")}>Back</button><button className="primary" onClick={() => go("/brain-mapping")} data-testid="eeg-next">Continue to Brain Mapping</button></div>
    </Gate>
  );
}
