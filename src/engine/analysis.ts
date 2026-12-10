import type { AgeBand, ScreeningSession } from "../types";
import { MODEL, ageBand } from "./tables";
import { buildEvidence } from "./evidence";
import { inferPosterior } from "./bnEngine";
import type { Overrides } from "./bnEngine";
import { evaluateInfluenceDiagram } from "./neticaEngine";
import { leaveOneOutSensitivity } from "./explainEngine";

export const overridesOf = (s: ScreeningSession): Overrides => ({ priorScale: s.whatIf.priorScale, cpt: s.whatIf.cptOverrides });
/** Everything the screens and the exports show, computed from the session in one place so numbers never disagree. */
export function analyse(s: ScreeningSession, opts: { withOverrides?: boolean } = {}) {
  const band: AgeBand = ageBand(s.intake.age ?? 66);
  const { hard, soft } = buildEvidence(s, opts);
  const ov = overridesOf(s);
  const posterior = inferPosterior(MODEL, band, hard, soft, { overrides: ov });
  const decision = evaluateInfluenceDiagram(MODEL, band, hard, soft, s.whatIf.settings, ov);
  const drivers = leaveOneOutSensitivity(MODEL, band, hard, soft, ov);
  const prior = inferPosterior(MODEL, band, {}, {}, { overrides: ov, draws: 50 });
  return { band, hard, soft, posterior, decision, drivers, prior };
}
export type Analysis = ReturnType<typeof analyse>;
/** Copies the numbers of an analysis into the session object (the contract fields). */
export function applyAnalysis(s: ScreeningSession, a: Analysis): ScreeningSession {
  const posteriors: Record<string, number> = {}, u90: Record<string, [number, number]> = {};
  for (const [k, r] of Object.entries(a.posterior.causes)) { posteriors[k] = r.mean; u90[k] = [r.lo, r.hi]; }
  posteriors.None = a.posterior.none.mean; u90.None = [a.posterior.none.lo, a.posterior.none.hi];
  const evsi: Record<string, number> = {}; for (const t of a.decision.tests) evsi[t.testId] = t.evsi;
  return { ...s, pgmInference: { ...s.pgmInference, posteriors, uncertainty90: u90 },
    decision: { recommendedAction: a.decision.decision.best, expectedUtilities: a.decision.decision.utilities, evsiByTest: evsi, evpi: a.decision.evpi, closeCall: a.decision.decision.closeCall } };
}
