import type { Band, BandVec, EpochPower, HypothesisResult, RefSubject, Region, RegionValues, ReplayFile } from "../types";
import { BANDS, REGIONS } from "../types";
import { chi2Sf, fSf, mean, normCdf, sd, tP, variance, zP } from "./dist";
import { SLOW_CUT_LOG } from "./tables";

/* ---------------- features of one 5 s epoch ---------------- */
export interface BandFeatures {
  bandPowers: Record<Band, number>;            // all channels together (microvolt^2)
  relative: Record<Band, number>;              // share of the 0.5-45 Hz power
  thetaAlpha: number; logThetaAlpha: number;   // global ratio and its natural log
  regionThetaAlpha: RegionValues;
  regionLog: RegionValues;
}
/** Band powers and slowing metric for one epoch. `weights` = number of channels per region (so the global ratio equals the channel average). */
export function computeBandFeatures(epoch: EpochPower, weights: Record<Region, number>): BandFeatures {
  const bp = {} as Record<Band, number>; let wsum = 0;
  BANDS.forEach((b) => (bp[b] = 0));
  for (const r of REGIONS) { wsum += weights[r]; BANDS.forEach((b, i) => (bp[b] += epoch[r][i] * weights[r])); }
  BANDS.forEach((b) => (bp[b] /= wsum));
  const total = BANDS.reduce((a, b) => a + bp[b], 0);
  const relative = {} as Record<Band, number>; BANDS.forEach((b) => (relative[b] = bp[b] / total));
  const regionThetaAlpha = {} as RegionValues, regionLog = {} as RegionValues;
  for (const r of REGIONS) { regionThetaAlpha[r] = epoch[r][1] / epoch[r][2]; regionLog[r] = Math.log(regionThetaAlpha[r]); }
  const ta = bp.theta / bp.alpha;
  return { bandPowers: bp, relative, thetaAlpha: ta, logThetaAlpha: Math.log(ta), regionThetaAlpha, regionLog };
}
export function channelWeights(f: ReplayFile): Record<Region, number> {
  const w = {} as Record<Region, number>; for (const r of REGIONS) w[r] = f.channelsByRegion[r].length; return w;
}
/** Average of the last `window` epochs' band power, then the ratio of means (same definition as the 88-person reference table). */
export function windowRatio(epochs: EpochPower[], window = 30): { regionTA: RegionValues; globalTA: number } {
  const use = epochs.slice(-window);
  const regionTA = {} as RegionValues;
  for (const r of REGIONS) regionTA[r] = use.reduce((a, e) => a + e[r][1], 0) / use.reduce((a, e) => a + e[r][2], 0);
  return { regionTA, globalTA: use.reduce((a, e) => a + REGIONS.reduce((s, r) => s + e[r][1], 0), 0) / use.reduce((a, e) => a + REGIONS.reduce((s, r) => s + e[r][2], 0), 0) };
}

/* ---------------- control reference (Visit 1 baseline needs no earlier visit) ---------------- */
export interface Reference {
  subjects: RefSubject[];
  control: { region: Record<Region, { mean: number; sd: number }>; global: { mean: number; sd: number }; n: number };
}
/** Control reference of log(theta/alpha), per region and global. `excludeId` leaves a streamed person out of their own reference. */
export function buildReference(subjects: RefSubject[], excludeId?: string): Reference {
  const ctl = subjects.filter((s) => s.group === "control" && s.id !== excludeId);
  const region = {} as Reference["control"]["region"];
  for (const r of REGIONS) { const xs = ctl.map((s) => Math.log(s.ta[r])); region[r] = { mean: mean(xs), sd: sd(xs) }; }
  const g = ctl.map((s) => Math.log(s.global));
  return { subjects: subjects.filter((s) => s.id !== excludeId), control: { region, global: { mean: mean(g), sd: sd(g) }, n: ctl.length } };
}
/** z-score of each region's log(theta/alpha) against the healthy control reference. */
export function regionZScores(regionTA: RegionValues, ref: Reference): RegionValues {
  const z = {} as RegionValues;
  for (const r of REGIONS) z[r] = (Math.log(regionTA[r]) - ref.control.region[r].mean) / ref.control.region[r].sd;
  return z;
}

/* ---------------- hypothesis tests ---------------- */
const logGlobal = (s: RefSubject[], g: string) => s.filter((x) => (g === "impaired" ? x.group !== "control" : x.group === g)).map((x) => Math.log(x.global));

/** One-way ANOVA F test on equal-or-unequal group sizes (classic pooled version). */
export function oneWayAnova(groups: number[][]): { F: number; df1: number; df2: number; p: number; eta2: number } {
  const all = groups.flat(), grand = mean(all), k = groups.length, N = all.length;
  const ssb = groups.reduce((a, g) => a + g.length * (mean(g) - grand) ** 2, 0);
  const ssw = groups.reduce((a, g) => a + g.reduce((s, v) => s + (v - mean(g)) ** 2, 0), 0);
  const df1 = k - 1, df2 = N - k, F = ssb / df1 / (ssw / df2);
  return { F, df1, df2, p: fSf(F, df1, df2), eta2: ssb / (ssb + ssw) };
}
/** Welch two-sample t test (unequal variances), two-sided. */
export function welchT(a: number[], b: number[]): { t: number; df: number; p: number; diff: number } {
  const va = variance(a) / a.length, vb = variance(b) / b.length, t = (mean(a) - mean(b)) / Math.sqrt(va + vb);
  const df = (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1));
  return { t, df, p: tP(t, df), diff: mean(a) - mean(b) };
}
/** Large-sample two-sample z check using the sample variances. */
export function twoSampleZ(a: number[], b: number[]): { z: number; p: number } {
  const z = (mean(a) - mean(b)) / Math.sqrt(variance(a) / a.length + variance(b) / b.length);
  return { z, p: zP(z) };
}
/** Pearson chi-square on a table of counts (rows = groups, columns = categories). */
export function chiSquareTable(table: number[][]): { chi2: number; df: number; p: number; expected: number[][]; cramersV: number } {
  const rs = table.map((r) => r.reduce((a, b) => a + b, 0)), cs = table[0].map((_, j) => table.reduce((a, r) => a + r[j], 0)), n = rs.reduce((a, b) => a + b, 0);
  const expected = table.map((_, i) => cs.map((c) => (rs[i] * c) / n));
  let chi2 = 0; table.forEach((r, i) => r.forEach((o, j) => (chi2 += (o - expected[i][j]) ** 2 / expected[i][j])));
  const df = (table.length - 1) * (table[0].length - 1);
  return { chi2, df, p: chi2Sf(chi2, df), expected, cramersV: Math.sqrt(chi2 / (n * Math.min(table.length - 1, table[0].length - 1))) };
}
const fmtP = (p: number) => (p < 0.0001 ? "< 0.0001" : p.toFixed(4));
export const formatP = fmtP;

export interface PatientInput { logGlobal: number | null; epochLogs: number[]; regionZ: RegionValues | null; mmseLow: boolean | null; eegSlow: boolean | null }
/**
 * z, t, ANOVA and chi-square results for the current state. Group tests use the 88-person reference table;
 * "this person" tests compare the streamed recording with the control (and group) reference.
 */
export function runHypothesisSuite(ref: Reference, patient: PatientInput) {
  const subs = ref.subjects, ctl = logGlobal(subs, "control"), ad = logGlobal(subs, "AD"), ftd = logGlobal(subs, "FTD"), imp = logGlobal(subs, "impaired");
  const zTest: HypothesisResult[] = [], tTest: HypothesisResult[] = [], anova: HypothesisResult[] = [], chiSquare: HypothesisResult[] = [];
  // --- z tests
  if (patient.logGlobal !== null) {
    const zc = (patient.logGlobal - mean(ctl)) / sd(ctl);
    zTest.push({ name: "z: this person vs healthy controls", statistic: zc, df: "-", p: zP(zc), note: `Global log(theta/alpha) ${patient.logGlobal.toFixed(2)} against control mean ${mean(ctl).toFixed(2)} (sd ${sd(ctl).toFixed(2)}, n=${ctl.length}).` });
    for (const [name, g] of [["AD", ad], ["FTD", ftd]] as const) {
      const z = (patient.logGlobal - mean(g)) / sd(g);
      zTest.push({ name: `z: this person vs ${name} group`, statistic: z, df: "-", p: zP(z), note: `Distance from the ${name} group mean (${mean(g).toFixed(2)}, sd ${sd(g).toFixed(2)}, n=${g.length}). A small |z| means the recording looks like that group.` });
    }
  }
  const tz = twoSampleZ(imp, ctl);
  zTest.push({ name: "z: impaired (AD+FTD) vs control, large-sample check", statistic: tz.z, df: "-", p: tz.p, note: `Group means ${mean(imp).toFixed(2)} vs ${mean(ctl).toFixed(2)} on log(theta/alpha).` });
  // --- t tests
  const wt = welchT(imp, ctl);
  tTest.push({ name: "Welch t: impaired (AD+FTD) vs control", statistic: wt.t, df: wt.df.toFixed(1), p: wt.p, note: `Difference in mean log(theta/alpha) = ${wt.diff.toFixed(2)} (n=${imp.length} vs ${ctl.length}).` });
  const wa = welchT(ad, ftd);
  tTest.push({ name: "Welch t: AD vs FTD", statistic: wa.t, df: wa.df.toFixed(1), p: wa.p, note: "Shows how weak the separation between AD and FTD is on this one feature." });
  if (patient.epochLogs.length >= 3) {
    const e = patient.epochLogs, t = (mean(e) - mean(ctl)) / (sd(e) / Math.sqrt(e.length));
    tTest.push({ name: "one-sample t: streamed epochs vs control mean", statistic: t, df: String(e.length - 1), p: tP(t, e.length - 1), note: `${e.length} epochs of one person. Epochs next to each other are not independent, so treat the p-value as a rough guide only.` });
  }
  // --- ANOVA
  const an = oneWayAnova([ad, ftd, ctl]);
  anova.push({ name: "One-way ANOVA: log(theta/alpha) across AD, FTD, Control", statistic: an.F, df: `${an.df1}, ${an.df2}`, p: an.p, note: `Effect size eta-squared = ${an.eta2.toFixed(2)}. Groups differ on the feature; this alone does not show who is AD and who is FTD.`, detail: `means ${mean(ad).toFixed(2)} / ${mean(ftd).toFixed(2)} / ${mean(ctl).toFixed(2)}` });
  // --- chi-square on discrete findings (counted from the same table)
  const cnt = (g: string, f: (s: RefSubject) => boolean) => { const xs = subs.filter((s) => s.group === g); const k = xs.filter(f).length; return [k, xs.length - k]; };
  const slow = (s: RefSubject) => s.global > Math.exp(SLOW_CUT_LOG), low = (s: RefSubject) => s.mmse < 24;
  const tSlow = ["AD", "FTD", "control"].map((g) => cnt(g, slow)), tLow = ["AD", "FTD", "control"].map((g) => cnt(g, low));
  const c1 = chiSquareTable(tSlow), c2 = chiSquareTable(tLow);
  chiSquare.push({ name: "chi-square: EEG_slow by group", statistic: c1.chi2, df: String(c1.df), p: c1.p, note: `Counts present / absent: AD ${tSlow[0][0]}/${tSlow[0][1]}, FTD ${tSlow[1][0]}/${tSlow[1][1]}, Control ${tSlow[2][0]}/${tSlow[2][1]}. Cramer's V ${c1.cramersV.toFixed(2)}.` });
  chiSquare.push({ name: "chi-square: MMSE below 24 by group", statistic: c2.chi2, df: String(c2.df), p: c2.p, note: `Counts present / absent: AD ${tLow[0][0]}/${tLow[0][1]}, FTD ${tLow[1][0]}/${tLow[1][1]}, Control ${tLow[2][0]}/${tLow[2][1]}. Expected counts are small in places, so read with care.` });
  return { zTest, tTest, anova, chiSquare };
}
export const normalCdf = normCdf;
export type { BandVec };
