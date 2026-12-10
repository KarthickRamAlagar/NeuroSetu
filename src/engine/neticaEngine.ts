import type { AgeBand, ActionId, CauseId, DecisionSettings, Hard, Model, Soft, TestDef } from "../types";
import { Joint, Overrides, Params, joint, marginals, meanParams, pFinding } from "./bnEngine";

export const DEFAULT_SETTINGS: DecisionSettings = { pointsPerThousandInr: 3, pointsPerRadiation: 1.5, pointsPerTier: 2, facilityTier: 1 };

/** EU(a) = sum over causes of P(cause | e) * benefit(cause, a), minus the burden (cost) of action a. Points, not money. */
export function evaluateActions(m: Model, post: Record<CauseId, number>): Record<ActionId, number> {
  const u = {} as Record<ActionId, number>;
  for (const a of m.actions) { let t = m.burden[a.id] ?? 0; for (const c of m.causes) t += post[c.id] * m.benefit[c.id][a.id]; u[a.id] = t; }
  return u;
}
export interface Decision { utilities: Record<ActionId, number>; best: ActionId; runnerUp: ActionId; /** the best two are within 10% of the spread */ closeCall: boolean }
export function decide(m: Model, j: Joint): Decision {
  const u = evaluateActions(m, marginals(m, j));
  const sorted = (Object.entries(u) as [ActionId, number][]).sort((a, b) => b[1] - a[1]);
  const spread = sorted[0][1] - sorted[sorted.length - 1][1] || 1;
  return { utilities: u, best: sorted[0][0], runnerUp: sorted[1][0], closeCall: (sorted[0][1] - sorted[1][1]) / spread < 0.1 };
}
const entropy = (p: Float64Array) => { let h = 0; for (const x of p) if (x > 0) h -= x * Math.log2(x); return h; };

export interface TestValue {
  testId: string; label: string; /** expected extra points from knowing the answer, before cost */ evsi: number;
  changeProb: number; infoBits: number; costInr: number; radiation: number; needsTravel: boolean;
  /** EVSI minus cost, radiation and travel penalties. Above zero means worth doing. */ net: number; done: boolean;
}
/** Value of sample information of one test: EVSI = E_Y[ max_d EU(d | Y) ] - max_d EU(d), then net of cost. Findings already answered are skipped. */
export function computeEVSI(m: Model, params: Params, hard: Hard, soft: Soft, t: TestDef, st: DecisionSettings = DEFAULT_SETTINGS): TestValue {
  const j0 = joint(m, params, hard, soft), base = decide(m, j0), eu0 = base.utilities[base.best];
  const open = t.findings.filter((f) => !(f in hard) && !(f in soft) && params.cells[f]);
  const cost = (t.costInr[0] + t.costInr[1]) / 2, travel = Math.max(0, t.access - st.facilityTier);
  const penalty = (cost / 1000) * st.pointsPerThousandInr + t.radiation * st.pointsPerRadiation + travel * st.pointsPerTier;
  const head = { testId: t.id, label: t.label, costInr: cost, radiation: t.radiation, needsTravel: travel > 0 };
  if (!open.length) return { ...head, evsi: 0, changeProb: 0, infoBits: 0, net: -penalty, done: true };
  const h0 = entropy(j0.p);
  let ev = -eu0, change = 0, hAfter = 0;
  for (let o = 0; o < 1 << open.length; o++) {
    const w = new Float64Array(j0.states); let po = 0;
    for (let s = 0; s < j0.states; s++) { let l = 1; open.forEach((f, i) => { const pf = pFinding(m, params, f, s); l *= o & (1 << i) ? pf : 1 - pf; }); w[s] = j0.p[s] * l; po += w[s]; }
    if (po <= 0) continue;
    for (let s = 0; s < j0.states; s++) w[s] /= po;
    const d = decide(m, { states: j0.states, p: w });
    ev += po * d.utilities[d.best]; if (d.best !== base.best) change += po; hAfter += po * entropy(w);
  }
  return { ...head, evsi: Math.max(0, ev), changeProb: change, infoBits: Math.max(0, h0 - hAfter), net: Math.max(0, ev) - penalty, done: false };
}
/** All tests ranked: open tests first, best net value first. */
export function rankTests(m: Model, band: AgeBand, hard: Hard, soft: Soft, st: DecisionSettings = DEFAULT_SETTINGS, ov: Overrides = {}): TestValue[] {
  const params = meanParams(m, band, ov);
  return m.tests.map((t) => computeEVSI(m, params, hard, soft, t, st)).sort((a, b) => Number(a.done) - Number(b.done) || b.net - a.net);
}
/** Expected value of PERFECT information: the most any test could add. Every EVSI is at or below it. */
export function computeEVPI(m: Model, params: Params, hard: Hard, soft: Soft): number {
  const j0 = joint(m, params, hard, soft), base = decide(m, j0);
  let t = 0;
  for (let s = 0; s < j0.states; s++) { const only = new Float64Array(j0.states); only[s] = 1; const d = decide(m, { states: j0.states, p: only }); t += j0.p[s] * d.utilities[d.best]; }
  return Math.max(0, t - base.utilities[base.best]);
}
export interface DecisionReport { decision: Decision; tests: TestValue[]; evpi: number; nextBest: TestValue | null }
export function evaluateInfluenceDiagram(m: Model, band: AgeBand, hard: Hard, soft: Soft, st: DecisionSettings = DEFAULT_SETTINGS, ov: Overrides = {}): DecisionReport {
  const params = meanParams(m, band, ov), decision = decide(m, joint(m, params, hard, soft));
  const tests = rankTests(m, band, hard, soft, st, ov), nb = tests.find((t) => !t.done && t.net > 0) ?? null;
  return { decision, tests, evpi: computeEVPI(m, params, hard, soft), nextBest: nb };
}
