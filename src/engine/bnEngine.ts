import type { AgeBand, CauseId, DSepReport, Hard, Model, PosteriorResult, Range, Soft } from "../types";
import { CAUSE_IDS } from "../types";
import { N_EFF } from "./tables";
import { betaDraw, mulberry32, quantile } from "./dist";

/** Numbers actually used for one calculation: prior per cause, and for each finding the chance when ONE cause is present alone plus the background (leak). */
export interface Params { prior: Record<string, number>; cells: Record<string, { alone: Record<string, number>; bg: number }> }
export interface Overrides { priorScale?: Partial<Record<CauseId, number>>; cpt?: Record<string, number> }
const clip = (p: number) => Math.min(0.999, Math.max(0.001, p));

/** Tables taken at face value. Optional what-if overrides: prior scale per cause, and single cell values keyed "finding.cause", "finding.bg" or "prior.cause". */
export function meanParams(m: Model, band: AgeBand, ov: Overrides = {}): Params {
  const prior: Record<string, number> = {};
  for (const c of m.causes) prior[c.id] = clip(ov.cpt?.[`prior.${c.id}`] ?? c.prior[band].p * (ov.priorScale?.[c.id] ?? 1));
  const cells: Params["cells"] = {};
  for (const f of m.findings) {
    const alone: Record<string, number> = {};
    for (const c of m.causes) alone[c.id] = clip(ov.cpt?.[`${f.id}.${c.id}`] ?? f.cells[c.id].p);
    cells[f.id] = { alone, bg: clip(ov.cpt?.[`${f.id}.bg`] ?? f.background.p) };
  }
  return { prior, cells };
}
const nOf = (c: { level: keyof typeof N_EFF; n?: number }) => c.n ?? N_EFF[c.level];
/** One imagined version of every table number, drawn from a Beta curve whose width depends on the evidence tier (dataset 30, literature 40, expert 12). */
export function sampleParams(m: Model, band: AgeBand, rng: () => number, ov: Overrides = {}): Params {
  const base = meanParams(m, band, ov);
  const draw = (p: number, n: number) => clip(betaDraw(Math.max(0.02, p * n), Math.max(0.02, (1 - p) * n), rng));
  const prior: Record<string, number> = {};
  for (const c of m.causes) prior[c.id] = draw(base.prior[c.id], nOf(c.prior[band]));
  const cells: Params["cells"] = {};
  for (const f of m.findings) {
    const alone: Record<string, number> = {};
    for (const c of m.causes) alone[c.id] = draw(base.cells[f.id].alone[c.id], nOf(f.cells[c.id]));
    cells[f.id] = { alone, bg: draw(base.cells[f.id].bg, nOf(f.background)) };
  }
  return { prior, cells };
}

/** Noisy-OR: chance the finding is present given which causes are present (bitmask over m.causes). */
export function pFinding(m: Model, params: Params, id: string, state: number): number {
  const row = params.cells[id];
  let miss = 1 - row.bg;
  m.causes.forEach((c, i) => {
    if (state & (1 << i)) miss *= 1 - Math.max(0, 1 - (1 - row.alone[c.id]) / (1 - row.bg));
  });
  return 1 - miss;
}

export interface Joint { states: number; p: Float64Array }
/**
 * Exact posterior over all 2^4 = 16 combinations of causes (Bayes' rule). Causes are independent before evidence.
 * A finding that is neither in `hard` nor in `soft` is UNKNOWN: it is not multiplied in, which equals summing over both of its answers.
 * "No" (hard false) is real evidence. Soft evidence q = chance the finding is present (virtual evidence).
 */
export function joint(m: Model, params: Params, hard: Hard = {}, soft: Soft = {}): Joint {
  const S = 1 << m.causes.length, p = new Float64Array(S);
  let z = 0;
  for (let s = 0; s < S; s++) {
    let w = 1;
    m.causes.forEach((c, i) => { const q = params.prior[c.id]; w *= s & (1 << i) ? q : 1 - q; });
    for (const [id, v] of Object.entries(hard)) { if (!params.cells[id]) continue; const pf = pFinding(m, params, id, s); w *= v ? pf : 1 - pf; }
    for (const [id, q] of Object.entries(soft)) { if (!params.cells[id] || id in hard) continue; const pf = pFinding(m, params, id, s); w *= q * pf + (1 - q) * (1 - pf); }
    p[s] = w; z += w;
  }
  for (let s = 0; s < S; s++) p[s] /= z;
  return { states: S, p };
}
export function marginals(m: Model, j: Joint): Record<CauseId, number> {
  const out = {} as Record<CauseId, number>;
  m.causes.forEach((c, i) => { let t = 0; for (let s = 0; s < j.states; s++) if (s & (1 << i)) t += j.p[s]; out[c.id] = t; });
  return out;
}
export const noneProb = (j: Joint) => j.p[0];

export interface PosteriorOpts { draws?: number; seed?: number; overrides?: Overrides }
/** Posterior chance of each cause with a 90% range. The point value uses the table as written; the range comes from redrawing every table number. */
export function inferPosterior(m: Model, band: AgeBand, hard: Hard = {}, soft: Soft = {}, opts: PosteriorOpts = {}): PosteriorResult {
  const draws = opts.draws ?? 300, rng = mulberry32(opts.seed ?? 7), ov = opts.overrides ?? {};
  const j0 = joint(m, meanParams(m, band, ov), hard, soft);
  const mean = marginals(m, j0), meanNone = noneProb(j0);
  const per: Record<string, number[]> = Object.fromEntries(m.causes.map((c) => [c.id, [] as number[]]));
  const none: number[] = [];
  for (let d = 0; d < draws; d++) {
    const j = joint(m, sampleParams(m, band, rng, ov), hard, soft);
    const mg = marginals(m, j);
    for (const c of m.causes) per[c.id].push(mg[c.id]);
    none.push(noneProb(j));
  }
  const range = (xs: number[], mu: number): Range => { const s = [...xs].sort((a, b) => a - b); return { mean: mu, lo: Math.min(mu, quantile(s, 0.05)), hi: Math.max(mu, quantile(s, 0.95)) }; };
  const causes = {} as Record<CauseId, Range>;
  for (const c of m.causes) causes[c.id] = range(per[c.id], mean[c.id]);
  const known = new Set([...Object.keys(hard), ...Object.keys(soft)]);
  return { causes, none: range(none, meanNone), unknown: m.findings.map((f) => f.id).filter((id) => !known.has(id)), evidenceCount: known.size };
}

/* ---------------- graph logic: d-separation (I(G)) against numeric independence (I(P)) ---------------- */

export interface Dag { nodes: string[]; parents: Record<string, string[]> }
/** The model's graph: four cause nodes, and every finding has all four causes as parents. */
export function modelDag(m: Model): Dag {
  const nodes = [...m.causes.map((c) => c.id as string), ...m.findings.map((f) => f.id)];
  const parents: Record<string, string[]> = {};
  for (const c of m.causes) parents[c.id] = [];
  for (const f of m.findings) parents[f.id] = m.causes.map((c) => c.id);
  return { nodes, parents };
}
/** d-separation by the moral ancestral graph test: X and Y are d-separated by Z iff they are not connected after (1) keeping only ancestors of X, Y, Z, (2) marrying parents, (3) dropping directions and removing Z. */
export function checkDSeparation(dag: Dag, x: string, y: string, z: string[]): boolean {
  const keep = new Set<string>([x, y, ...z]);
  const stack = [...keep];
  while (stack.length) { const n = stack.pop()!; for (const p of dag.parents[n] ?? []) if (!keep.has(p)) { keep.add(p); stack.push(p); } }
  const adj = new Map<string, Set<string>>();
  const link = (a: string, b: string) => { if (a === b) return; if (!adj.has(a)) adj.set(a, new Set()); if (!adj.has(b)) adj.set(b, new Set()); adj.get(a)!.add(b); adj.get(b)!.add(a); };
  for (const n of keep) { const ps = (dag.parents[n] ?? []).filter((p) => keep.has(p)); for (const p of ps) link(n, p); for (let i = 0; i < ps.length; i++) for (let k = i + 1; k < ps.length; k++) link(ps[i], ps[k]); }
  const blocked = new Set(z);
  if (blocked.has(x) || blocked.has(y)) return true;
  const seen = new Set([x]); const q = [x];
  while (q.length) { const n = q.shift()!; if (n === y) return false; for (const nb of adj.get(n) ?? []) if (!seen.has(nb) && !blocked.has(nb)) { seen.add(nb); q.push(nb); } }
  return true;
}

/** Exact joint table over the chosen nodes (causes and/or findings, all binary); other nodes are summed out. Index bit i = value of nodes[i]. */
export function jointOver(m: Model, params: Params, nodes: string[]): Float64Array {
  const k = nodes.length, out = new Float64Array(1 << k);
  const causeIdx = nodes.map((n) => m.causes.findIndex((c) => c.id === n));
  const S = 1 << m.causes.length;
  for (let s = 0; s < S; s++) {
    let w = 1;
    m.causes.forEach((c, i) => { const q = params.prior[c.id]; w *= s & (1 << i) ? q : 1 - q; });
    for (let a = 0; a < 1 << k; a++) {
      let ok = true, wa = w;
      for (let i = 0; i < k && ok; i++) {
        const v = (a >> i) & 1;
        if (causeIdx[i] >= 0) { if (!!(s & (1 << causeIdx[i])) !== !!v) ok = false; }
        else { const pf = pFinding(m, params, nodes[i], s); wa *= v ? pf : 1 - pf; }
      }
      if (ok) out[a] += wa;
    }
  }
  return out;
}
/** Largest gap |P(x,y|z) - P(x|z)P(y|z)| over all values of z; zero means X and Y are independent given Z in the numbers. */
export function independenceGap(m: Model, params: Params, x: string, y: string, z: string[]): number {
  const nodes = [x, y, ...z], j = jointOver(m, params, nodes), k = nodes.length;
  let gap = 0;
  for (let zv = 0; zv < 1 << z.length; zv++) {
    const cell = (xv: number, yv: number) => j[xv | (yv << 1) | (zv << 2)];
    const pz = cell(0, 0) + cell(1, 0) + cell(0, 1) + cell(1, 1);
    if (pz < 1e-12) continue;
    for (let xv = 0; xv < 2; xv++) for (let yv = 0; yv < 2; yv++) {
      const pxy = cell(xv, yv) / pz, px = (cell(xv, 0) + cell(xv, 1)) / pz, py = (cell(0, yv) + cell(1, yv)) / pz;
      gap = Math.max(gap, Math.abs(pxy - px * py));
    }
  }
  void k; return gap;
}
/** P(x=1 | z = zvals) from the exact joint, optionally also fixing y=1. */
function condProb(m: Model, params: Params, x: string, z: Record<string, boolean>, yFixed?: string): number {
  const ids = Object.keys(z), nodes = [x, ...(yFixed ? [yFixed] : []), ...ids], j = jointOver(m, params, nodes);
  let num = 0, den = 0;
  for (let a = 0; a < j.length; a++) {
    let ok = true; ids.forEach((id, i) => { const bit = (a >> (i + 1 + (yFixed ? 1 : 0))) & 1; if (!!bit !== z[id]) ok = false; });
    if (yFixed && !((a >> 1) & 1)) ok = false;
    if (!ok) continue;
    den += j[a]; if (a & 1) num += j[a];
  }
  return num / den;
}
export const isCause = (id: string): id is CauseId => (CAUSE_IDS as readonly string[]).includes(id);

/** Full report for the independence checker: graph answer, numeric answer, and the explaining-away effect when two causes share an observed child. */
export function dSeparationReport(m: Model, params: Params, x: string, y: string, given: Record<string, boolean>): DSepReport {
  const z = Object.keys(given), dag = modelDag(m);
  const dSep = checkDSeparation(dag, x, y, z);
  const gap = independenceGap(m, params, x, y, z);
  const numeric = gap < 1e-9;
  let explain = false, text: string;
  const label = `${x} and ${y}`;
  if (isCause(x) && isCause(y) && z.length > 0) {
    const pBefore = condProb(m, params, x, given), pAfter = condProb(m, params, x, given, y);
    explain = !dSep && pAfter < pBefore - 1e-9;
    text = dSep
      ? `${label} are d-separated given [${z.join(", ")}] in the graph, and the numbers agree (gap ${gap.toExponential(1)}).`
      : `${label} are NOT d-separated given [${z.join(", ")}]: the shared finding links them. Explaining away: P(${x} | evidence) = ${(pBefore * 100).toFixed(1)}%, but once ${y} is also known to be present it falls to ${(pAfter * 100).toFixed(1)}%.`;
  } else if (isCause(x) && isCause(y)) {
    text = `${label} are independent before any evidence: no path joins them without a shared child. Graph and numbers agree (gap ${gap.toExponential(1)}). Observe a shared finding to see explaining away.`;
  } else {
    text = dSep ? `${label} are d-separated given [${z.join(", ") || "nothing"}].` : `${label} are connected given [${z.join(", ") || "nothing"}] (numeric gap ${gap.toExponential(2)}).`;
  }
  return { queryPair: [x, y], given: z, dSeparated: dSep, numericallyIndependent: numeric, agree: dSep === numeric, explainingAwayActive: explain, maxGap: gap, text };
}
