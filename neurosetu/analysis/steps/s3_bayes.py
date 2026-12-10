"""E. Conditional probability and Bayes' theorem

Run through neurosetu.analysis.run (shared namespace: CSV, FIGS, RESULTS, df, R, rng ...).

## E. Probabilistic reasoning: conditional probability and Bayes' theorem

**Interpretation (probability).** Sensitivity is 61% and specificity 93%, so LR+ = 8.8 and LR- = 0.42. How high the posterior is depends strongly on the prior: with the sample prior (67% impaired) a slowed EEG gives 95%; with an illustrative 10% prior it gives 50%. The 5% to 30% priors are illustrations, not measured prevalence.
"""
s_ad, s_ftd, s_c = R['slow_table']['AD'][1], R['slow_table']['FTD'][1], R['slow_table']['control'][1]
n_imp = 36 + 23; sens_k = s_ad + s_ftd; spec_k = 29 - s_c
sens, spec = sens_k / n_imp, spec_k / 29
R['screen'] = dict(sens=sens, sens_ci=[float(x) for x in proportion_confint(sens_k, n_imp, method='wilson')], sens_k=sens_k, n_imp=n_imp,
                   spec=spec, spec_ci=[float(x) for x in proportion_confint(spec_k, 29, method='wilson')], spec_k=spec_k,
                   lr_pos=sens / (1 - spec), lr_neg=(1 - sens) / spec, prevalence_sample=n_imp / 88)
def post(prior, sens=sens, spec=spec, positive=True):
    if positive: return sens * prior / (sens * prior + (1 - spec) * (1 - prior))
    return (1 - sens) * prior / ((1 - sens) * prior + spec * (1 - prior))
R['bayes_table'] = [dict(prior=p, post_slow=post(p), post_not_slow=post(p, positive=False)) for p in [0.05, 0.10, 0.20, 0.30, n_imp / 88]]
# Beta(1,1) posterior for P(slow | group)
R['beta_post'] = {g: dict(mean=(R['slow_table'][g][1] + 1) / (sum(R['slow_table'][g]) + 2),
                          lo=float(stats.beta.ppf(.025, R['slow_table'][g][1] + 1, R['slow_table'][g][0] + 1)),
                          hi=float(stats.beta.ppf(.975, R['slow_table'][g][1] + 1, R['slow_table'][g][0] + 1))) for g in GROUPS}
# P(group | slow) inside the sample (prior = sample mix 36/23/29)
tot_slow = s_ad + s_ftd + s_c
R['group_given_slow'] = {'AD': s_ad / tot_slow, 'FTD': s_ftd / tot_slow, 'control': s_c / tot_slow}
R['group_given_not_slow'] = {g: R['slow_table'][g][0] / (88 - tot_slow) for g in GROUPS}
fig, ax = plt.subplots(1, 2, figsize=(10, 3.5))
pg = np.linspace(.01, .95, 200)
ax[0].plot(pg, [post(p) for p in pg], color='#B2182B', lw=2.2, label='after a slowed EEG'); ax[0].plot(pg, [post(p, positive=False) for p in pg], color='#0072B2', lw=2.2, label='after a normal-ratio EEG')
ax[0].plot(pg, pg, color='#888', ls='--', lw=1, label='no test (prior)'); ax[0].set_xlabel('Prior probability of impairment (before the EEG)'); ax[0].set_ylabel('Posterior probability'); ax[0].legend(frameon=False, fontsize=9)
ax[0].set_title('Bayes update of impairment probability', fontsize=10)
x = np.linspace(0, 1, 400)
for g in GROUPS:
    k, n = R['slow_table'][g][1], sum(R['slow_table'][g]); ax[1].plot(x, stats.beta.pdf(x, k + 1, n - k + 1), color=COL[g], lw=2.2, label=f'{g}  ({k}/{n})')
ax[1].set_xlabel('P(EEG slowed | group)'); ax[1].set_ylabel('density'); ax[1].legend(frameon=False, fontsize=9); ax[1].set_title('Beta posterior, uniform prior', fontsize=10)
plt.tight_layout(); plt.savefig(f'{FIGS}/fig5_bayes.png'); plt.show()
print(R['screen']); print(R['bayes_table'])
