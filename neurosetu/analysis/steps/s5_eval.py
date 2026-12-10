"""F. Honest evaluation: leave-one-person-out

Run through neurosetu.analysis.run (shared namespace: CSV, FIGS, RESULTS, df, R, rng ...).

### Honest evaluation: leave-one-person-out
For each of the 88 people, the network is re-fitted on the other 87 and asked for P(Group | evidence). We compare evidence sets against the prior-only baseline. MMSE is part of how the dementia diagnosis is reached, so the "EEG only" row is the fair test of the EEG; the rows with MMSE show how much the clinical score adds but are partly circular.

**Interpretation (evaluation).** With each person left out, EEG evidence lowers the Brier score from 0.67 to 0.58 (paired gain CI -0.17 to -0.01) and the AUC for impaired against control is 0.71. The probabilities are well calibrated. EEG alone names the type poorly (2 of 23 FTD called FTD). MMSE is stronger but partly circular with the diagnosis.
"""
from sklearn.metrics import roc_auc_score
configs = {'Prior only (no evidence)': [], 'EEG slowing, 3 regions': ['Frontal', 'Temporal', 'Posterior'],
           'EEG + Age': ['Frontal', 'Temporal', 'Posterior', 'Age'], 'MMSE only': ['MMSE'], 'EEG + MMSE': ['Frontal', 'Temporal', 'Posterior', 'MMSE']}
preds = {k: np.zeros((len(d), 3)) for k in configs}
for i in range(len(d)):
    mi = fit(d.drop(index=i)); vi = VariableElimination(mi)
    for k, ev in configs.items():
        r = q({n: d.loc[i, n] for n in ev}, vi); preds[k][i] = [r[g] for g in GROUPS]
y = np.array([GROUPS.index(g) for g in d.Group]); Y = np.eye(3)[y]
def metrics(P, idx):
    P, Yy, yy = P[idx], Y[idx], y[idx]
    return dict(acc=float((P.argmax(1) == yy).mean()), brier=float(((P - Yy) ** 2).sum(1).mean()), logloss=float(-np.log(np.clip(P[np.arange(len(yy)), yy], 1e-9, 1)).mean()),
                auc=float(roc_auc_score((yy != 0).astype(int), 1 - P[:, 0])) if (len(set(yy != 0)) == 2 and not NOAUC[0]) else float('nan'))
R['loo'] = {}; NOAUC = [False]
for k, P in preds.items():
    NOAUC[0] = (k == 'Prior only (no evidence)')   # a constant prior has no ranking power; leave-one-out makes its AUC meaningless
    m = metrics(P, np.arange(88)); B = [metrics(P, rng.integers(0, 88, 88)) for _ in range(1000)]
    for s in ['acc', 'brier', 'auc']:
        v = [b[s] for b in B if not np.isnan(b[s])]; m[s + '_ci'] = [float(np.percentile(v, 2.5)), float(np.percentile(v, 97.5))] if v else None
    m = {a: (None if (isinstance(b, float) and np.isnan(b)) else b) for a, b in m.items()}
    R['loo'][k] = m
# paired bootstrap: does the EEG network beat the prior-only baseline on Brier score?
bd = []
for _ in range(2000):
    ix = rng.integers(0, 88, 88); bd.append(metrics(preds['EEG slowing, 3 regions'], ix)['brier'] - metrics(preds['Prior only (no evidence)'], ix)['brier'])
R['brier_gain_eeg_vs_prior'] = dict(mean=float(np.mean(bd)), ci=[float(np.percentile(bd, 2.5)), float(np.percentile(bd, 97.5))])
bd = []
for _ in range(2000):
    ix = rng.integers(0, 88, 88); bd.append(metrics(preds['EEG + MMSE'], ix)['brier'] - metrics(preds['MMSE only'], ix)['brier'])
R['brier_gain_eegmmse_vs_mmse'] = dict(mean=float(np.mean(bd)), ci=[float(np.percentile(bd, 2.5)), float(np.percentile(bd, 97.5))])
# reliability of P(impaired) for the EEG-only network
p_imp = 1 - preds['EEG slowing, 3 regions'][:, 0]; bins = [0, .25, .5, .75, 1.0001]; rel = []
for lo, hi in zip(bins[:-1], bins[1:]):
    mk = (p_imp >= lo) & (p_imp < hi)
    if mk.sum(): rel.append(dict(bin=f'{lo:.2f}-{min(hi, 1):.2f}', n=int(mk.sum()), predicted=float(p_imp[mk].mean()), observed=float((y[mk] != 0).mean())))
R['reliability'] = rel
conf = pd.crosstab(pd.Series([GROUPS[i] for i in y], name='actual'), pd.Series([GROUPS[i] for i in preds['EEG slowing, 3 regions'].argmax(1)], name='predicted')).reindex(index=GROUPS, columns=GROUPS, fill_value=0)
R['confusion_eeg'] = conf.values.tolist()
# worked case: one real person, predicted while that person was left out of the fit
ci_ = int(df.index[df.id == 'sub-029'][0]); ev_ = {n: str(d.loc[ci_, n]) for n in ['Age', 'MMSE', 'Frontal', 'Temporal', 'Posterior']}
R['case'] = dict(id='sub-029', truth=str(d.loc[ci_, 'Group']), age=int(df.loc[ci_, 'age']), mmse=int(df.loc[ci_, 'mmse']), evidence=ev_,
                 eeg_only=dict(zip(GROUPS, map(float, preds['EEG slowing, 3 regions'][ci_]))), eeg_mmse=dict(zip(GROUPS, map(float, preds['EEG + MMSE'][ci_]))))
print(R['case']); print(R['prior_shift'])
fig, ax = plt.subplots(1, 2, figsize=(9.2, 3.5))
ax[0].plot([0, 1], [0, 1], color='#888', ls='--', lw=1)
ax[0].plot([r['predicted'] for r in rel], [r['observed'] for r in rel], 'o-', color='#B2182B', lw=2, ms=7)
for r in rel: ax[0].annotate(f"n={r['n']}", (r['predicted'], r['observed']), textcoords='offset points', xytext=(6, -12), fontsize=8.5)
ax[0].set_xlabel('Predicted P(impaired)'); ax[0].set_ylabel('Observed share impaired'); ax[0].set_title('Calibration, leave-one-out (EEG only)', fontsize=10)
names = list(configs); br = [R['loo'][k]['brier'] for k in names]
ax[1].barh(range(len(names)), br, color=['#999', '#B2182B', '#B2182B', '#0072B2', '#0072B2'], height=.55); ax[1].set_yticks(range(len(names))); ax[1].set_yticklabels(names, fontsize=9); ax[1].invert_yaxis()
for i, b in enumerate(br): ax[1].text(b + .01, i, f'{b:.2f}', va='center', fontsize=9)
ax[1].set_xlabel('Brier score (lower is better)'); ax[1].set_title('Leave-one-out probability error', fontsize=10)
plt.tight_layout(); plt.savefig(f'{FIGS}/fig7_eval.png'); plt.show()
for k, v in R['loo'].items(): print(k, {a: (round(b, 3) if isinstance(b, float) else b) for a, b in v.items() if a in ('acc', 'brier', 'logloss', 'auc')})
print(rel); print(conf)
