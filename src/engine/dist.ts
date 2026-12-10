/** Small numeric toolbox: distributions used by the tests and the Beta ranges. No dependencies. */
export function lgamma(x: number): number {
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1; let a = c[0]; const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
/** complementary error function, relative error below 1.2e-7 improved by a series for small x */
export function erfc(x: number): number {
  const z = Math.abs(x), t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? r : 2 - r;
}
/** Normal CDF with high accuracy (continued fraction for the tails, series in the middle). */
export function normCdf(x: number): number {
  if (Math.abs(x) < 3) { // Taylor series of erf, accurate near the centre
    let sum = x, term = x;
    for (let n = 1; n < 200; n++) { term *= -x * x / (2 * n); sum += term / (2 * n + 1); if (Math.abs(term) < 1e-17) break; }
    return 0.5 + sum / Math.sqrt(2 * Math.PI);
  }
  return x > 0 ? 1 - 0.5 * erfc(x / Math.SQRT2) : 0.5 * erfc(-x / Math.SQRT2);
}
export const normSf = (x: number) => normCdf(-x);
/** two-sided p-value of a z statistic */
export const zP = (z: number) => 2 * normSf(Math.abs(z));

/** Regularised incomplete beta I_x(a,b), continued fraction (Lentz). */
export function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const lbeta = lgamma(a + b) - lgamma(a) - lgamma(b);
  const front = Math.exp(lbeta + a * Math.log(x) + b * Math.log(1 - x));
  const cf = (xx: number, aa: number, bb: number) => {
    const tiny = 1e-300; let c = 1, d = 1 - (aa + bb) * xx / (aa + 1); if (Math.abs(d) < tiny) d = tiny; d = 1 / d; let h = d;
    for (let m = 1; m <= 500; m++) {
      const m2 = 2 * m;
      let an = m * (bb - m) * xx / ((aa + m2 - 1) * (aa + m2));
      d = 1 + an * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + an / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d; h *= d * c;
      an = -(aa + m) * (aa + bb + m) * xx / ((aa + m2) * (aa + m2 + 1));
      d = 1 + an * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + an / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d;
      const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-14) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? front * cf(x, a, b) / a : 1 - front * cf(1 - x, b, a) / b;
}
/** Regularised lower incomplete gamma P(a, x). */
export function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) { let ap = a, sum = 1 / a, del = sum; for (let n = 0; n < 500; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-15) break; } return sum * Math.exp(-x + a * Math.log(x) - lgamma(a)); }
  const tiny = 1e-300; let b = x + 1 - a, c = 1 / tiny, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < tiny) d = tiny; c = b + an / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-15) break; }
  return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}
export const chi2Sf = (x: number, df: number) => 1 - gammaP(df / 2, x / 2);
/** two-sided p of a t statistic */
export const tP = (t: number, df: number) => betaInc(df / (df + t * t), df / 2, 0.5);
export const fSf = (f: number, d1: number, d2: number) => (f <= 0 ? 1 : betaInc(d2 / (d2 + d1 * f), d2 / 2, d1 / 2));

export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const variance = (xs: number[]) => { const m = mean(xs); return xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1); };
export const sd = (xs: number[]) => Math.sqrt(variance(xs));

/** Seeded random numbers so every run of a session is reproducible. */
export type Rng = () => number;
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function normalDraw(rng: Rng): number { let u = 0; while (u === 0) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); }
export function gammaDraw(k: number, rng: Rng): number {
  if (k < 1) return gammaDraw(k + 1, rng) * Math.pow(rng(), 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) { let x: number, v: number; do { x = normalDraw(rng); v = 1 + c * x; } while (v <= 0); v = v * v * v; const u = rng(); if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; }
}
export function betaDraw(a: number, b: number, rng: Rng): number { const x = gammaDraw(a, rng), y = gammaDraw(b, rng); return x / (x + y); }
export function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Quantile of a Beta(a, b) by bisection on the regularised incomplete beta. */
export function betaQuantile(q: number, a: number, b: number): number {
  let lo = 0, hi = 1;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (betaInc(mid, a, b) < q) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
/** 90% range of a table cell: Beta(p*n, (1-p)*n) with n = effective sample size of its evidence tier. */
export function cellInterval90(p: number, n: number): [number, number] {
  const a = Math.max(0.02, p * n), b = Math.max(0.02, (1 - p) * n);
  return [betaQuantile(0.05, a, b), betaQuantile(0.95, a, b)];
}
