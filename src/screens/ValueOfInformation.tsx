import { Gate, Stat, fmt, pct } from "../ui";
import { PageNav } from "./shared";
import { useDecisionState } from "./decisionState";

export function VoiCard() {
  const { dec } = useDecisionState();
  return (
      <section className="card">
        <div className="stats"><Stat label="Best next test (net of cost)" value={dec.nextBest ? dec.nextBest.label.split(" (")[0].slice(0, 22) : "none worth it"} /><Stat label="EVPI: value of perfect information" value={`${dec.evpi.toFixed(1)} pts`} /></div>
        <table data-testid="evsi"><thead><tr><th>Test</th><th className="num">EVSI</th><th className="num">Cost ₹</th><th className="num">Radiation</th><th className="num">Changes action</th><th className="num">Net</th></tr></thead><tbody>
          {dec.tests.map((t) => <tr key={t.testId} style={t === dec.nextBest ? { background: "var(--accent-soft)" } : undefined}><td>{t === dec.nextBest ? "★ " : ""}{t.label}{t.done && <small className="muted"> · already known</small>}{t.needsTravel && <small className="muted"> · needs travel</small>}</td><td className="num">{fmt(t.evsi, 1)}</td><td className="num">{t.costInr.toLocaleString("en-IN")}</td><td className="num">{t.radiation}</td><td className="num">{t.done ? "–" : pct(t.changeProb, 0)}</td><td className="num">{fmt(t.net, 1)}</td></tr>)}</tbody></table>
        <small className="muted">EVSI = expected best utility after the test − best utility now. Net = EVSI − (cost, radiation and travel penalties). Above zero means the test is worth doing. No test can beat EVPI.</small>
      </section>
  );
}

export default function ValueOfInformation() {
  return (
    <Gate>
      <h1>Value of information</h1>
      <p className="muted">Before ordering another test, ask whether it can change the decision enough to be worth its cost, radiation and travel. EVSI is the gain from one test; EVPI is the most any test could ever give.</p>
      <VoiCard />
      <PageNav back="/workspace" next="/report" nextLabel="Report" testId="voi-next" />
    </Gate>
  );
}
