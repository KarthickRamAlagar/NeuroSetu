import { Gate } from "../ui";
import { InfluenceDiagram, ProbBars } from "../charts";
import { MODEL, SHORT } from "../engine/tables";
import { PROVISIONAL } from "../engine/exportService";
import { PageNav } from "./shared";
import { useDecisionState } from "./decisionState";

export function UtilityBars() {
  const { d, lo, span, label, changed, base } = useDecisionState();
  return (
    <section className="card" data-testid="actions">
      <h2>Expected utility of each action</h2>
      {MODEL.actions.map((a) => { const u = d.utilities[a.id], best = a.id === d.best; return (
        <div key={a.id} className={`bar-u ${best ? "best" : ""}`}><span>{best ? "★ " : ""}{a.label}</span><span className="t"><span style={{ position: "absolute", top: 0, bottom: 0, width: 1, background: "#6b7280", left: `${((0 - lo) / span) * 100}%` }} /><span className="f" style={{ left: `${((Math.min(0, u) - lo) / span) * 100}%`, width: `${(Math.abs(u) / span) * 100}%` }} /></span><b className="num" style={{ textAlign: "right" }}>{u.toFixed(1)}</b></div>); })}
      <div className="callout" data-testid="best-action"><b>Best action: {label(d.best).label}.</b> {label(d.best).note}{d.closeCall && <> <b>Close call</b> with “{label(d.runnerUp).label}”: the two are within 10% of the spread, so treat this as a judgement call.</>}</div>
      {changed && <div className="callout warn">With the what-if changes the best action is <b>{label(d.best).label}</b>; with the recorded evidence it is {label(base.decision.decision.best).label}.</div>}
      <small className="muted">EU(action) = sum over causes of P(cause | evidence) × benefit(cause, action), minus the burden of the action.</small>
    </section>
  );
}

export function DecisionCards({ embedded = false }: { embedded?: boolean }) {
  const { live, dirty } = useDecisionState();
  return (
    <>
      {!embedded && <p className="muted">A chance node (cause), an evidence node, a decision node (action) and a utility node. The diagram weighs the cause probabilities against three actions, the benefit of each action for each cause, and what each step costs. Utilities are rough points, not money.</p>}
      <div className="callout warn" data-testid="provisional"><b>Provisional.</b> {PROVISIONAL}</div>
      {dirty && <div className="callout warn" role="status">What-if is active: the numbers use your changes. The Report uses the recorded evidence (with your cost and prior settings).</div>}
      <div className={embedded ? "" : "cols"}>
        <section className="card"><h2>Influence diagram</h2><InfluenceDiagram />
          <h3>Cause probabilities used</h3>
          <ProbBars rows={[...MODEL.causes.map((c) => ({ label: SHORT[c.id], ...live.posterior.causes[c.id] })), { label: SHORT.None, ...live.posterior.none, muted: true }]} height={24} />
        </section>
        <UtilityBars />
      </div>
    </>
  );
}

export default function Decision() {
  return (
    <Gate>
      <h1>Influence diagram</h1>
      <DecisionCards />
      <PageNav back="/workspace" next="/report" nextLabel="Report" testId="decision-next" />
    </Gate>
  );
}
