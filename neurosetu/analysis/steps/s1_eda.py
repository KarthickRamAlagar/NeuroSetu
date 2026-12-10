"""B and C. Data understanding and exploratory statistical analysis

Run through neurosetu.analysis.run (shared namespace: CSV, FIGS, RESULTS, df, R, rng ...).

## B. Data understanding and preparation

## C. Exploratory statistical analysis

**Interpretation (EDA).** The log ratio rises from controls to FTD to AD, but the groups overlap. Age looks similar across groups; MMSE separates them most clearly (all controls score 30). The raw ratio is very skewed (2.20), the log ratio is not (0.21), so tests use the log scale. Slowing is a whole-scalp shift: frontal is highest and occipital lowest in every group.
"""
R['n'] = int(len(df)); R['n_group'] = df.group.value_counts().to_dict()
R['missing_cells'] = int(df.isna().sum().sum())
R['age_range'] = [int(df.age.min()), int(df.age.max())]
summ = df.groupby('group')[['age', 'mmse', 'global_ta']].agg(['mean', 'std', 'median', 'min', 'max']).round(2)
R['summary'] = {g: {v: {s: float(summ.loc[g, (v, s)]) for s in ['mean', 'std', 'median', 'min', 'max']} for v in ['age', 'mmse', 'global_ta']} for g in GROUPS}
# outliers: Tukey fences on log(global ratio) inside each group
out = {}
for g in GROUPS:
    x = df.loc[df.group == g, 'log_global']; q1, q3 = x.quantile([.25, .75]); i = q3 - q1
    out[g] = int(((x < q1 - 1.5 * i) | (x > q3 + 1.5 * i)).sum())
R['outliers_tukey_log'] = out
R['mmse_controls_all_30'] = bool((df.loc[df.group == 'control', 'mmse'] == 30).all())
# skew: raw ratio vs log ratio
R['skew_raw'] = float(stats.skew(df.global_ta)); R['skew_log'] = float(stats.skew(df.log_global))
print(summ.to_string()); print(R['outliers_tukey_log'], R['skew_raw'], R['skew_log'])

fig, ax = plt.subplots(1, 3, figsize=(11, 3.6))
for k, (col, lab) in enumerate([('log_global', 'log(theta/alpha), whole scalp'), ('age', 'Age (years)'), ('mmse', 'MMSE score')]):
    for j, g in enumerate(GROUPS):
        y = df.loc[df.group == g, col].values; x = j + rng.uniform(-.17, .17, len(y))
        ax[k].scatter(x, y, s=16, color=COL[g], alpha=.8, edgecolor='white', linewidth=.4, zorder=3)
        ax[k].boxplot(y, positions=[j], widths=.5, showfliers=False, medianprops=dict(color='#222', lw=1.6),
                      boxprops=dict(color='#777'), whiskerprops=dict(color='#777'), capprops=dict(color='#777'))
    ax[k].set_xticks(range(3)); ax[k].set_xticklabels([f'{g}\n(n={int((df.group==g).sum())})' for g in GROUPS]); ax[k].set_ylabel(lab)
ax[0].axhline(np.log(CUT), color='#555', ls='--', lw=1); ax[0].text(2.45, np.log(CUT) + .08, 'cut-off 0.6', ha='right', color='#555', fontsize=8.5)
plt.tight_layout(); plt.savefig(f'{FIGS}/fig1_groups.png'); plt.show()

fig, ax = plt.subplots(1, 2, figsize=(8.6, 3.2))
ax[0].hist(df.global_ta, bins=25, color='#888', edgecolor='white'); ax[0].set_xlabel('theta/alpha ratio (raw)'); ax[0].set_ylabel('people'); ax[0].set_title(f"Raw: skewness {R['skew_raw']:.2f}", fontsize=10)
ax[1].hist(df.log_global, bins=25, color='#888', edgecolor='white'); ax[1].set_xlabel('log(theta/alpha)'); ax[1].set_title(f"Log scale: skewness {R['skew_log']:.2f}", fontsize=10)
plt.tight_layout(); plt.savefig(f'{FIGS}/fig2_log.png'); plt.show()

M = df.groupby('group')[['log_' + r for r in REG]].mean().loc[GROUPS]
R['region_means'] = {g: {r: float(M.loc[g, 'log_' + r]) for r in REG} for g in GROUPS}
fig, ax = plt.subplots(figsize=(6.2, 2.6))
im = ax.imshow(M.values, cmap='Oranges', aspect='auto', vmin=-2, vmax=1.2)
ax.set_xticks(range(5)); ax.set_xticklabels(REG); ax.set_yticks(range(3)); ax.set_yticklabels(GROUPS)
for i in range(3):
    for j in range(5): ax.text(j, i, f'{M.values[i, j]:.2f}', ha='center', va='center', fontsize=9, color='#222')
ax.set_title('Mean log(theta/alpha) by group and scalp region', fontsize=10); [s.set_visible(False) for s in ax.spines.values()]
plt.colorbar(im, ax=ax, fraction=.03, pad=.02); plt.tight_layout(); plt.savefig(f'{FIGS}/fig3_regions.png'); plt.show()
print(M.round(2))
