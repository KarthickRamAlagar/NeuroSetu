import { normCdf } from "./dist";
import { SLOW_CUT_LOG } from "./tables";

export interface EegState { n: number; mean: number; sd: number; pSlow: number; window: number }
/**
 * Live Bayesian window estimator of the person's average log(theta/alpha).
 * Prior: normal around ln(0.45) with prior spread s0 = 1.0 (a weak prior, worth well under one epoch). Each epoch is a normal measurement with sd 0.35.
 * Only the last 30 epochs are used. pSlow = P(true mean log(theta/alpha) > cut | epochs 1..t); it is passed on as soft evidence for EEG_slow.
 */
export class EegEstimator {
  private buf: number[] = [];
  constructor(private cut = SLOW_CUT_LOG, private window = 30, private m0 = Math.log(0.45), private s0 = 1.0, private sd = 0.35) {}
  push(logValue: number): EegState {
    this.buf.push(logValue);
    if (this.buf.length > this.window) this.buf.shift();
    return this.state();
  }
  state(): EegState {
    const n = this.buf.length, ybar = n ? this.buf.reduce((a, b) => a + b, 0) / n : 0;
    // normal prior N(m0, s0^2) on the average; each epoch is N(average, sd^2). Conjugate update by adding precisions.
    const prec = 1 / (this.s0 * this.s0) + n / (this.sd * this.sd);
    const mean = (this.m0 / (this.s0 * this.s0) + (n * ybar) / (this.sd * this.sd)) / prec, sdPost = Math.sqrt(1 / prec);
    return { n, mean, sd: sdPost, pSlow: 1 - normCdf((this.cut - mean) / sdPost), window: this.window };
  }
  reset() { this.buf = []; }
}
