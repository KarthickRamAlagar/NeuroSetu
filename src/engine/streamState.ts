import type { Band, RefSubject, ReplayFile, ReplaySubject, RegionValues, ScreeningSession } from "../types";
import { BANDS, REGIONS } from "../types";
import { EegEstimator } from "./estimator";
import { buildReference, channelWeights, computeBandFeatures, regionZScores, runHypothesisSuite, windowRatio } from "./statsEngine";
import { SLOW_CUT_LOG } from "./tables";
import { smoothRegions } from "./mrfEngine";

export const WINDOW = 30;
/**
 * EEG numbers after epoch `upto` (0-based) of a recorded subject. Pure function of (subject, upto), so Play, Pause, Step and Reset
 * can never disagree: the live Bayesian estimator is simply re-run from epoch 0.
 */
export function eegStatsAt(file: ReplayFile, sub: ReplaySubject, upto: number, refAll: RefSubject[], keep: Pick<ScreeningSession["eegStats"], "visit1Baseline" | "previousBaseline">): ScreeningSession["eegStats"] {
  const w = channelWeights(file), ref = buildReference(refAll, sub.id), est = new EegEstimator();
  const n = Math.max(0, Math.min(upto + 1, sub.epochs.length)), eps = sub.epochs.slice(0, n);
  const history: ScreeningSession["eegStats"]["history"] = [], logs: number[] = [];
  eps.forEach((e, i) => { const f = computeBandFeatures(e, w); logs.push(f.logThetaAlpha); const st = est.push(f.logThetaAlpha); history.push({ t: (i + 1) * 5, log: f.logThetaAlpha, pSlow: st.pSlow }); });
  const empty = { zTest: [], tTest: [], anova: [], chiSquare: [] };
  if (!n) return { currentEpochIndex: -1, epochsSeen: 0, thetaAlphaRatio: null, logThetaAlpha: null, pSlow: null, eegSlowFlag: null, regionZScores: null, regionZSmoothed: null, regionThetaAlpha: null, bandPowers: null, history, hypothesisTests: runHypothesisSuite(ref, { logGlobal: null, epochLogs: [], regionZ: null, mmseLow: null, eegSlow: null }) ?? empty, ...keep };
  const win = windowRatio(eps, WINDOW), z: RegionValues = regionZScores(win.regionTA, ref), zs = smoothRegions(z);
  const use = eps.slice(-WINDOW), bp = {} as Record<Band, number>;
  BANDS.forEach((b, bi) => (bp[b] = use.reduce((a, e) => a + REGIONS.reduce((s, r) => s + e[r][bi] * w[r], 0) / REGIONS.reduce((s, r) => s + w[r], 0), 0) / use.length));
  const lg = Math.log(win.globalTA);
  return {
    currentEpochIndex: n - 1, epochsSeen: n, thetaAlphaRatio: win.globalTA, logThetaAlpha: lg, pSlow: est.state().pSlow, eegSlowFlag: lg > SLOW_CUT_LOG,
    regionZScores: z, regionZSmoothed: zs, regionThetaAlpha: win.regionTA, bandPowers: bp, history,
    hypothesisTests: runHypothesisSuite(ref, { logGlobal: lg, epochLogs: logs.slice(-WINDOW), regionZ: z, mmseLow: null, eegSlow: lg > SLOW_CUT_LOG }),
    ...keep,
  };
}
