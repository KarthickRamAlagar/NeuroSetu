import type { AgeBand, CauseId, Hard, Model, Soft } from "../types";
import { Overrides, inferPosterior, joint, marginals, meanParams } from "./bnEngine";

export interface Driver { findingId: string; /** change in each cause's probability when this finding is removed (so: with minus without) */ delta: Record<CauseId, number>; /** biggest absolute change */ strength: number; topCause: CauseId }
/** Leave-one-out: remove each known finding in turn and see how every cause probability moves. delta = P(with) - P(without). */
export function leaveOneOutSensitivity(m: Model, band: AgeBand, hard: Hard, soft: Soft, ov: Overrides = {}): Driver[] {
  const params = meanParams(m, band, ov), full = marginals(m, joint(m, params, hard, soft));
  const out: Driver[] = [];
  const ids = [...Object.keys(hard), ...Object.keys(soft).filter((k) => !(k in hard))];
  for (const id of ids) {
    const h2 = { ...hard }, s2 = { ...soft }; delete h2[id]; delete s2[id];
    const without = marginals(m, joint(m, params, h2, s2));
    const delta = {} as Record<CauseId, number>; let best: CauseId = m.causes[0].id, strength = 0;
    for (const c of m.causes) { delta[c.id] = full[c.id] - without[c.id]; if (Math.abs(delta[c.id]) > strength) { strength = Math.abs(delta[c.id]); best = c.id; } }
    out.push({ findingId: id, delta, strength, topCause: best });
  }
  return out.sort((a, b) => b.strength - a.strength);
}
/** What-if: the same inference with some findings forced to present / absent / unknown. `null` removes the finding. */
export function runWhatIf(m: Model, band: AgeBand, hard: Hard, soft: Soft, overrides: Record<string, boolean | null>, ov: Overrides = {}) {
  const h2 = { ...hard }, s2 = { ...soft };
  for (const [id, v] of Object.entries(overrides)) { delete h2[id]; delete s2[id]; if (v !== null) h2[id] = v; }
  return inferPosterior(m, band, h2, s2, { overrides: ov, draws: 100 });
}
