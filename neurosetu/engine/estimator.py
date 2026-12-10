"""Live Bayesian window estimator of the person's average log(theta/alpha). Port of estimator.ts.
Prior N(ln 0.45, 1.0^2); each epoch ~ N(average, 0.35^2); last 30 epochs only; pSlow = P(average > cut)."""
from __future__ import annotations
import math
from .dist import norm_cdf
from .model import SLOW_CUT_LOG

class EegEstimator:
    def __init__(self, cut=SLOW_CUT_LOG, window=30, m0=math.log(0.45), s0=1.0, sd=0.35):
        self.cut, self.window, self.m0, self.s0, self.sd, self.buf = cut, window, m0, s0, sd, []
    def push(self, log_value: float) -> dict:
        self.buf.append(log_value)
        if len(self.buf) > self.window: self.buf.pop(0)
        return self.state()
    def state(self) -> dict:
        n = len(self.buf); ybar = sum(self.buf) / n if n else 0.0
        prec = 1 / self.s0 ** 2 + n / self.sd ** 2
        mean = (self.m0 / self.s0 ** 2 + n * ybar / self.sd ** 2) / prec; sd_post = math.sqrt(1 / prec)
        return {"n": n, "mean": mean, "sd": sd_post, "p_slow": 1 - norm_cdf((self.cut - mean) / sd_post), "window": self.window}
    def reset(self): self.buf = []
