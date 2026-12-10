"""D. Unit I statistical analysis (Welch, ANOVA, chi-square, Fisher, Holm, Spearman)

Run through neurosetu.analysis.run (shared namespace: CSV, FIGS, RESULTS, df, R, rng ...).

## D. Unit I statistical analysis

### D7. Does slowing track severity? Rank correlation with MMSE (people with dementia only)

**Interpretation (Unit I).** AD people have about 5.5 times (95% CI 3.4 to 8.7) and FTD people about 3.3 times (2.0 to 5.5) the control theta/alpha ratio (Welch t-tests, p < 0.0001). ANOVA F(2,85) = 23.3 and the distribution-free checks agree. Tukey shows AD and FTD are not clearly different (p = 0.145). The slowing flag is strongly linked to diagnosis (chi-square p < 0.0001, Cramer's V = 0.53). All ten regional differences survive Holm correction. Age is not a confounder. Within dementia, slowing does not clearly follow MMSE (Spearman rho = -0.21, p = 0.11).
"""
def welch(a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    va, vb = a.var(ddof=1) / len(a), b.var(ddof=1) / len(b); se = np.sqrt(va + vb)
    df_ = (va + vb) ** 2 / (va ** 2 / (len(a) - 1) + vb ** 2 / (len(b) - 1))
    d = a.mean() - b.mean(); t = d / se; p = 2 * stats.t.sf(abs(t), df_); h = stats.t.ppf(.975, df_) * se
    sp = np.sqrt(((len(a) - 1) * a.var(ddof=1) + (len(b) - 1) * b.var(ddof=1)) / (len(a) + len(b) - 2))
    return dict(diff=float(d), lo=float(d - h), hi=float(d + h), t=float(t), df=float(df_), p=float(p), d=float(d / sp))

lg = {g: df.loc[df.group == g, 'log_global'].values for g in GROUPS}
# assumptions
R['shapiro_log'] = {g: float(stats.shapiro(lg[g]).pvalue) for g in GROUPS}
R['levene_log_p'] = float(stats.levene(*[lg[g] for g in GROUPS]).pvalue)
# 1. Welch t-tests with 95% CI on the log scale; ratio = exp(diff)
R['welch_AD_vs_control'] = welch(lg['AD'], lg['control']); R['welch_FTD_vs_control'] = welch(lg['FTD'], lg['control'])
for k in ['welch_AD_vs_control', 'welch_FTD_vs_control']:
    w = R[k]; w['ratio'] = float(np.exp(w['diff'])); w['ratio_lo'] = float(np.exp(w['lo'])); w['ratio_hi'] = float(np.exp(w['hi']))
# bootstrap check of AD - control
bs = [rng.choice(lg['AD'], len(lg['AD'])).mean() - rng.choice(lg['control'], len(lg['control'])).mean() for _ in range(10000)]
R['boot_AD_vs_control'] = [float(np.percentile(bs, 2.5)), float(np.percentile(bs, 97.5))]
R['mannwhitney_AD_vs_control_p'] = float(stats.mannwhitneyu(lg['AD'], lg['control']).pvalue)
# 2. One-way ANOVA across the three groups + Tukey + Kruskal-Wallis
F, p = stats.f_oneway(*[lg[g] for g in GROUPS]); allv = df.log_global.values; gm = allv.mean()
ssb = sum(len(lg[g]) * (lg[g].mean() - gm) ** 2 for g in GROUPS); sst = ((allv - gm) ** 2).sum()
R['anova_log_global'] = dict(F=float(F), p=float(p), df1=2, df2=int(len(df) - 3), eta2=float(ssb / sst))
tk = pairwise_tukeyhsd(df.log_global, df.group)
R['tukey'] = [dict(a=str(r[0]), b=str(r[1]), diff=float(r[2]), p=float(r[3]), lo=float(r[4]), hi=float(r[5])) for r in tk._results_table.data[1:]]
R['kruskal_log_global_p'] = float(stats.kruskal(*[lg[g] for g in GROUPS]).pvalue)
# 3. Is age a confounder? ANOVA on age; MMSE by group (Kruskal-Wallis, controls are all 30)
ag = [df.loc[df.group == g, 'age'].values for g in GROUPS]
Fa, pa = stats.f_oneway(*ag); R['anova_age'] = dict(F=float(Fa), p=float(pa))
R['kruskal_mmse_p'] = float(stats.kruskal(*[df.loc[df.group == g, 'mmse'].values for g in GROUPS]).pvalue)
R['corr_age_logglobal'] = dict(zip(['r', 'p'], map(float, stats.pearsonr(df.age, df.log_global))))
# 4. Chi-square: slowing flag (theta/alpha > 0.6) against diagnosis, and Fisher tests for pairs
tab = pd.crosstab(df.group, df.slow).loc[GROUPS]; tab.columns = ['not slow', 'slow']
chi2, pc, dof, exp = stats.chi2_contingency(tab.values)
R['slow_table'] = {g: [int(tab.loc[g, 'not slow']), int(tab.loc[g, 'slow'])] for g in GROUPS}
R['chi2_slow_group'] = dict(chi2=float(chi2), dof=int(dof), p=float(pc), min_expected=float(exp.min()), cramers_v=float(np.sqrt(chi2 / (len(df) * 1))))
def odds(a_s, a_n, b_s, b_n):
    o = (a_s + .5) * (b_n + .5) / ((a_n + .5) * (b_s + .5)); se = np.sqrt(1 / (a_s + .5) + 1 / (a_n + .5) + 1 / (b_s + .5) + 1 / (b_n + .5))
    return float(o), float(np.exp(np.log(o) - 1.96 * se)), float(np.exp(np.log(o) + 1.96 * se))
for g in ['AD', 'FTD']:
    n, s = R['slow_table'][g]; cn, cs = R['slow_table']['control']      # table columns are [not slow, slow]
    R['fisher_' + g] = dict(p=float(stats.fisher_exact([[s, n], [cs, cn]])[1]), odds=odds(s, n, cs, cn))
R['wilson'] = {g: [float(x) for x in proportion_confint(R['slow_table'][g][1], sum(R['slow_table'][g]), method='wilson')] for g in GROUPS}
R['p_slow'] = {g: R['slow_table'][g][1] / sum(R['slow_table'][g]) for g in GROUPS}
# 5. Region by region (Welch on log ratio), Holm-corrected over 10 tests
rows = []
for r in REG:
    for g in ['AD', 'FTD']:
        w = welch(df.loc[df.group == g, 'log_' + r], df.loc[df.group == 'control', 'log_' + r]); rows.append((r, g, w['diff'], w['p'], w['d']))
holm = multipletests([x[3] for x in rows], method='holm')[1]
R['regional'] = [dict(region=r, group=g, diff=d, p=p, holm=float(h), d=dd) for (r, g, d, p, dd), h in zip(rows, holm)]
print(json.dumps({k: R[k] for k in ['welch_AD_vs_control', 'welch_FTD_vs_control', 'anova_log_global', 'chi2_slow_group', 'fisher_AD', 'fisher_FTD']}, indent=1))

# Figure: effect sizes with 95% confidence intervals (differences in log ratio from controls)
fig, ax = plt.subplots(figsize=(6.4, 2.6))
for j, g in enumerate(['FTD', 'AD']):
    w = R['welch_' + g + '_vs_control']; ax.errorbar(w['diff'], j, xerr=[[w['diff'] - w['lo']], [w['hi'] - w['diff']]], fmt='o', color=COL[g], capsize=4, ms=7, lw=2)
    ax.text(w['hi'] + .08, j, f"x{w['ratio']:.1f}  (p={w['p']:.1e})", va='center', fontsize=9)
ax.axvline(0, color='#555', lw=1); ax.spines['left'].set_visible(False); ax.tick_params(axis='y', length=0); ax.set_yticks([0, 1]); ax.set_yticklabels(['FTD vs control', 'AD vs control']); ax.set_ylim(-.6, 1.6); ax.set_xlim(-.2, 4.2)
ax.set_xlabel('Difference in mean log(theta/alpha), 95% CI (Welch)'); plt.tight_layout(); plt.savefig(f'{FIGS}/fig4_effects.png'); plt.show()

imp = df[df.impaired == 1]
def spear(x, y):
    r, p = stats.spearmanr(x, y); bs_ = []
    for _ in range(2000):
        ix = rng.integers(0, len(x), len(x)); bs_.append(stats.spearmanr(np.asarray(x)[ix], np.asarray(y)[ix])[0])
    return dict(rho=float(r), p=float(p), lo=float(np.nanpercentile(bs_, 2.5)), hi=float(np.nanpercentile(bs_, 97.5)), n=int(len(x)))
R['spearman_mmse'] = {'AD + FTD': spear(imp.mmse, imp.log_global), 'AD': spear(df[df.group == 'AD'].mmse, df[df.group == 'AD'].log_global), 'FTD': spear(df[df.group == 'FTD'].mmse, df[df.group == 'FTD'].log_global)}
fig, ax = plt.subplots(figsize=(5.6, 3.6))
for g in ['FTD', 'AD']:
    sub = df[df.group == g]; ax.scatter(sub.mmse, sub.log_global, s=26, color=COL[g], alpha=.85, edgecolor='white', linewidth=.5, label=g, zorder=3)
ax.axhline(np.log(CUT), color='#555', ls='--', lw=1); ax.set_xlabel('MMSE score'); ax.set_ylabel('log(theta/alpha), whole scalp'); ax.legend(frameon=False, loc='upper right')
ax.set_title(f"AD and FTD only: Spearman rho = {R['spearman_mmse']['AD + FTD']['rho']:.2f}", fontsize=10)
plt.tight_layout(); plt.savefig(f'{FIGS}/fig9_severity.png'); plt.show()
print(R['spearman_mmse'])
