import type { RegionValues } from "../types";
import { REGIONS } from "../types";

/** Which scalp regions touch which (indices into REGIONS: frontal, central, temporal, parietal, occipital). */
export const REGION_EDGES: [number, number][] = [[0, 1], [1, 3], [3, 4], [0, 2], [1, 2], [2, 3], [2, 4]];

/**
 * Gaussian Markov random field over the five scalp regions (an UNDIRECTED model).
 * Energy: sum_i tau (x_i - y_i)^2 + lambda * sum_{i~j} (x_i - x_j)^2. Each iteration replaces every region by the weighted average of its own
 * measurement and its neighbours (Gauss-Seidel). After enough iterations it equals the exact minimum, solveScalpMRF().
 */
export function propagateScalpMRF(vals: number[], edges: [number, number][] = REGION_EDGES, iterations = 50, lambda = 1, tau = 1): number[] {
  const n = vals.length, nb: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of edges) { nb[a].push(b); nb[b].push(a); }
  let x = [...vals];
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < n; i++) { const s = nb[i].reduce((acc, j) => acc + x[j], 0); x[i] = (tau * vals[i] + lambda * s) / (tau + lambda * nb[i].length); }
  }
  return x;
}
/** Exact minimiser of the same energy: solve (tau I + lambda L) x = tau y. Used to check the iteration. */
export function solveScalpMRF(vals: number[], edges: [number, number][] = REGION_EDGES, lambda = 1, tau = 1): number[] {
  const n = vals.length, A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? tau : 0)));
  const rhs = vals.map((v) => tau * v);
  for (const [a, b] of edges) { A[a][a] += lambda; A[b][b] += lambda; A[a][b] -= lambda; A[b][a] -= lambda; }
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [rhs[c], rhs[p]] = [rhs[p], rhs[c]];
    for (let r = c + 1; r < n; r++) { const f = A[r][c] / A[c][c]; for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]; rhs[r] -= f * rhs[c]; }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = rhs[r]; for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k]; x[r] = s / A[r][r]; }
  return x;
}
export const toRegionValues = (a: number[]): RegionValues => ({ frontal: a[0], central: a[1], temporal: a[2], parietal: a[3], occipital: a[4] });
export const fromRegionValues = (r: RegionValues): number[] => REGIONS.map((k) => r[k]);
export function smoothRegions(z: RegionValues, iterations = 50): RegionValues { return toRegionValues(propagateScalpMRF(fromRegionValues(z), REGION_EDGES, iterations)); }
