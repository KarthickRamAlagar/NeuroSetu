"""F2. PGM 2: Gaussian Markov network over five scalp regions, and save results.json

Run through neurosetu.analysis.run (shared namespace: CSV, FIGS, RESULTS, df, R, rng ...).

## F2. PGM component 2: a Gaussian Markov network over the five scalp regions
Scalp regions that touch each other should depend on each other directly. We centre log(theta/alpha) inside each diagnosis group (so group differences do not create dependence) and estimate the **precision matrix**. A zero in the precision matrix means *no direct edge*: the two regions are conditionally independent given the other three.

**Interpretation (Markov network).** Five of the seven scalp-neighbour edges are clearly non-zero. Frontal-temporal and temporal-parietal are not supported, and frontal-parietal (not an edge) is clearly present (0.42). Neighbouring regions are on average more strongly linked (mean 0.30) than non-neighbours (0.15), but the neighbour graph is not perfect.

## H. Limits, in one place
- Only 88 people from one study and one lab setting (eyes closed, ages 44-79). Results describe this sample; they are not national prevalence.
- Diagnosis labels come from clinicians in the original study. MMSE is part of that process, so MMSE-based evidence is partly circular.
- The theta/alpha > 0.6 rule and the age/MMSE bands were fixed before the network was fitted, but they were looked at on the same people, so in-sample sensitivity is optimistic. Leave-one-out repeats the network fit, not the cut-off choice.
- Association is not causation. In the network, the arrows from Group to the EEG nodes say "diagnosis explains the EEG pattern" for inference; they do not prove that the disease causes the rhythm change, or that the EEG rhythm shows the disease in an individual.
- Region cells are sparse (for example, control people with slowed temporal EEG: none). Dirichlet (BDeu) priors keep probabilities away from exactly 0 and 1; the sensitivity table shows how much they matter.
"""
X = df[['log_' + r for r in REG]].copy(); X = X - X.groupby(df.group).transform('mean')
S = np.cov(X.values.T, ddof=1); Theta = np.linalg.inv(S)
pc = -Theta / np.sqrt(np.outer(np.diag(Theta), np.diag(Theta))); np.fill_diagonal(pc, 1)
EDGES_MRF = [(0, 1), (1, 3), (3, 4), (0, 2), (1, 2), (2, 3), (2, 4)]       # the seven scalp-neighbour edges used in the app
adj = {tuple(sorted(e)) for e in EDGES_MRF}; n_eff = (len(X) - 3) - 3 - 3   # 88 people, minus 3 group means, minus 3 conditioning variables, minus 3 (Fisher z)
pairs = []
for i in range(5):
    for j in range(i + 1, 5):
        r = pc[i, j]; z = np.arctanh(r); se = 1 / np.sqrt(n_eff); pairs.append(dict(a=REG[i], b=REG[j], pcorr=float(r), lo=float(np.tanh(z - 1.96 * se)), hi=float(np.tanh(z + 1.96 * se)), edge=(i, j) in adj))
R['mrf_pairs'] = pairs
R['mrf_mean_abs'] = dict(edges=float(np.mean([abs(p['pcorr']) for p in pairs if p['edge']])), non_edges=float(np.mean([abs(p['pcorr']) for p in pairs if not p['edge']])))
r2 = {REG[i]: float(1 - 1 / (S[i, i] * Theta[i, i])) for i in range(5)}; R['mrf_r2'] = r2
# conditional Gaussian query: occipital given the other four regions of a typical person (all at their group-centred mean)
R['mrf_cond_sd_ratio'] = {REG[i]: float(np.sqrt(1 / Theta[i, i]) / np.sqrt(S[i, i])) for i in range(5)}
fig, ax = plt.subplots(1, 2, figsize=(9, 3.6), gridspec_kw={'width_ratios': [1.05, 1]})
im = ax[0].imshow(pc, cmap='RdBu_r', vmin=-1, vmax=1); ax[0].set_xticks(range(5)); ax[0].set_xticklabels([r[:4] for r in REG]); ax[0].set_yticks(range(5)); ax[0].set_yticklabels(REG)
for i in range(5):
    for j in range(5): ax[0].text(j, i, f'{pc[i, j]:.2f}', ha='center', va='center', fontsize=8.5, color='white' if abs(pc[i, j]) > .6 else '#222')
ax[0].set_title('Partial correlation given the other regions', fontsize=10); plt.colorbar(im, ax=ax[0], fraction=.04, pad=.02)
ang = {0: 90, 1: 18, 3: -54, 4: -126, 2: 162}; sp = {i: (np.cos(np.radians(a_)), np.sin(np.radians(a_))) for i, a_ in ang.items()}
ax[1].axis('off'); ax[1].set_xlim(-1.5, 1.5); ax[1].set_ylim(-1.35, 1.35); ax[1].set_aspect('equal')
for i, j in [(a_, b_) for a_ in range(5) for b_ in range(a_ + 1, 5)]:
    e = (i, j) in adj; r_ = pc[i, j]; sig = not (np.tanh(np.arctanh(r_) - 1.96 / np.sqrt(n_eff)) < 0 < np.tanh(np.arctanh(r_) + 1.96 / np.sqrt(n_eff)))
    if e: ax[1].plot([sp[i][0], sp[j][0]], [sp[i][1], sp[j][1]], color='#B2182B' if sig else '#e3a5ac', lw=1 + 5 * abs(r_), zorder=1, solid_capstyle='round')
    elif sig: ax[1].plot([sp[i][0], sp[j][0]], [sp[i][1], sp[j][1]], color='#555', lw=1.8, ls=(0, (4, 3)), zorder=1)
for i, (x, y_) in sp.items():
    ax[1].scatter([x], [y_], s=1100, color='white', edgecolor='#B2182B', lw=2, zorder=2); ax[1].text(x, y_, REG[i][:4], ha='center', va='center', fontsize=9, zorder=3, weight='bold')
ax[1].set_title('Markov network. Red: scalp neighbours (pale = not\nsupported). Grey dashed: strong link between non-neighbours', fontsize=8.5)
plt.tight_layout(); plt.savefig(f'{FIGS}/fig8_mrf.png'); plt.show()
print(pd.DataFrame(pairs).round(2).to_string()); print(R['mrf_mean_abs'], r2)

json.dump(R, open(RESULTS, 'w'), indent=1, default=float)
print('saved results.json with', len(R), 'entries')
