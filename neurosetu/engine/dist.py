"""Seeded random numbers and small numeric helpers. The generator is a line-by-line port of the app's mulberry32 / Marsaglia-Tsang code,
so the same seed gives the same 90% ranges in the app and here."""
from __future__ import annotations
import math
from typing import Callable, Sequence
from scipy import stats as _st

M32 = 0xFFFFFFFF
Rng = Callable[[], float]

def mulberry32(seed: int) -> Rng:
    a = [seed & M32]
    def rng() -> float:
        a[0] = (a[0] + 0x6D2B79F5) & M32
        t = a[0]
        t = ((t ^ (t >> 15)) * (t | 1)) & M32
        t = t ^ ((t + (((t ^ (t >> 7)) * (t | 61)) & M32)) & M32)
        return ((t ^ (t >> 14)) & M32) / 4294967296
    return rng

def normal_draw(rng: Rng) -> float:
    u = 0.0
    while u == 0:
        u = rng()
    return math.sqrt(-2 * math.log(u)) * math.cos(2 * math.pi * rng())

def gamma_draw(k: float, rng: Rng) -> float:
    if k < 1:
        return gamma_draw(k + 1, rng) * math.pow(rng(), 1 / k)
    d = k - 1 / 3
    c = 1 / math.sqrt(9 * d)
    while True:
        while True:
            x = normal_draw(rng)
            v = 1 + c * x
            if v > 0:
                break
        v = v * v * v
        u = rng()
        if u < 1 - 0.0331 * x ** 4 or math.log(u) < 0.5 * x * x + d * (1 - v + math.log(v)):
            return d * v

def beta_draw(a: float, b: float, rng: Rng) -> float:
    x = gamma_draw(a, rng); y = gamma_draw(b, rng)
    return x / (x + y)

def quantile(sorted_xs: Sequence[float], q: float) -> float:
    pos = (len(sorted_xs) - 1) * q
    lo, hi = math.floor(pos), math.ceil(pos)
    return sorted_xs[lo] + (sorted_xs[hi] - sorted_xs[lo]) * (pos - lo)

def beta_quantile(q: float, a: float, b: float) -> float:
    return float(_st.beta.ppf(q, a, b))

def cell_interval90(p: float, n: float) -> tuple[float, float]:
    a, b = max(0.02, p * n), max(0.02, (1 - p) * n)
    return beta_quantile(0.05, a, b), beta_quantile(0.95, a, b)

def norm_cdf(x: float) -> float: return float(_st.norm.cdf(x))
def z_p(z: float) -> float: return float(2 * _st.norm.sf(abs(z)))
def t_p(t: float, df: float) -> float: return float(2 * _st.t.sf(abs(t), df))
def f_sf(f: float, d1: float, d2: float) -> float: return 1.0 if f <= 0 else float(_st.f.sf(f, d1, d2))
def chi2_sf(x: float, df: float) -> float: return float(_st.chi2.sf(x, df))

def mean(xs: Sequence[float]) -> float: return sum(xs) / len(xs)
def variance(xs: Sequence[float]) -> float:
    m = mean(xs); return sum((x - m) ** 2 for x in xs) / (len(xs) - 1)
def sd(xs: Sequence[float]) -> float: return math.sqrt(variance(xs))
