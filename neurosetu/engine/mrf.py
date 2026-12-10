"""Gaussian Markov random field over five scalp regions (undirected). Port of mrfEngine.ts."""
from __future__ import annotations
import numpy as np
from .model import REGIONS

REGION_EDGES = [(0, 1), (1, 3), (3, 4), (0, 2), (1, 2), (2, 3), (2, 4)]

def propagate_scalp_mrf(vals, edges=REGION_EDGES, iterations=50, lam=1.0, tau=1.0) -> list[float]:
    """Gauss-Seidel: every region becomes the weighted average of its own measurement and its neighbours."""
    n = len(vals); nb = [[] for _ in range(n)]
    for a, b in edges: nb[a].append(b); nb[b].append(a)
    x = list(vals)
    for _ in range(iterations):
        for i in range(n):
            s = sum(x[j] for j in nb[i]); x[i] = (tau * vals[i] + lam * s) / (tau + lam * len(nb[i]))
    return x

def solve_scalp_mrf(vals, edges=REGION_EDGES, lam=1.0, tau=1.0) -> list[float]:
    """Exact minimiser of the same energy: (tau I + lambda L) x = tau y."""
    n = len(vals); A = np.eye(n) * tau
    for a, b in edges:
        A[a, a] += lam; A[b, b] += lam; A[a, b] -= lam; A[b, a] -= lam
    return list(np.linalg.solve(A, tau * np.asarray(vals, float)))

def smooth_regions(z: dict, iterations: int = 50) -> dict:
    out = propagate_scalp_mrf([z[r] for r in REGIONS], iterations=iterations)
    return dict(zip(REGIONS, out))
