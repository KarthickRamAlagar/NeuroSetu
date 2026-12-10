"""F. PGM 1: discrete Bayesian network (pgmpy) with inference queries

Run through neurosetu.analysis.run (shared namespace: CSV, FIGS, RESULTS, df, R, rng ...).

## F. PGM component 1: a discrete Bayesian network
Variables: **Group** (control / FTD / AD), **Age** band, **MMSE** band, and three EEG evidence nodes: **Frontal**, **Temporal**, **Posterior** (parietal and occipital together), each *slow* when theta/alpha > 0.6.
First we test whether the three EEG nodes are independent given the diagnosis (the simplest "naive" graph). They are not, so we compare structures with BIC.

**Interpretation (Bayesian network).** The three EEG nodes stay dependent given Group (all p < 0.0001), so the naive graph is wrong and the chain Frontal to Temporal to Posterior is added; BIC confirms it (-397.6 to -370.6). Age to Group gets no support from BIC. All three EEG regions slow gives P(AD) = 70%, P(control) = 0.7%; all three normal still leaves P(control) at only 62%. Changing the prior strength from 1 to 20 changes P(AD) from 70.9% to 68.6%.
"""
from pgmpy.models import DiscreteBayesianNetwork as BN
from pgmpy.estimators import BayesianEstimator, BIC, BDeu
from pgmpy.inference import VariableElimination
d = pd.DataFrame({'Group': df.group.values,
    'Age': pd.cut(df.age, [0, 59, 69, 200], labels=['<60', '60-69', '70+']).astype(str).values,
    'MMSE': pd.cut(df.mmse, [-1, 17, 23, 31], labels=['<18', '18-23', '24+']).astype(str).values,
    'Frontal': np.where(df.ta_frontal > CUT, 'slow', 'ok'), 'Temporal': np.where(df.ta_temporal > CUT, 'slow', 'ok'),
    'Posterior': np.where(np.sqrt(df.ta_parietal * df.ta_occipital) > CUT, 'slow', 'ok')})
STATES = {'Group': GROUPS, 'Age': ['<60', '60-69', '70+'], 'MMSE': ['<18', '18-23', '24+'], 'Frontal': ['ok', 'slow'], 'Temporal': ['ok', 'slow'], 'Posterior': ['ok', 'slow']}
# (1) Age and diagnosis: chi-square
R['chi2_age_group'] = dict(zip(['chi2', 'p', 'dof'], [float(x) for x in stats.chi2_contingency(pd.crosstab(d.Group, d.Age))[:3]]))
# (2) EEG nodes given Group: stratified chi-square (sum over groups)
ci = {}
for a, b in [('Frontal', 'Temporal'), ('Frontal', 'Posterior'), ('Temporal', 'Posterior')]:
    tot = dof_ = 0
    for g, sub in d.groupby('Group'):
        t = pd.crosstab(sub[a], sub[b])
        if t.shape == (2, 2): c, p, dd, _ = stats.chi2_contingency(t, correction=False); tot += c; dof_ += dd
    ci[f'{a}-{b}'] = dict(chi2=float(tot), dof=int(dof_), p=float(stats.chi2.sf(tot, dof_)))
R['ci_given_group'] = ci
# (3) candidate structures, scored on the data
cands = {
 'M0 naive (Group -> every evidence node)': [('Age', 'Group'), ('Group', 'MMSE'), ('Group', 'Frontal'), ('Group', 'Temporal'), ('Group', 'Posterior')],
 'M1 chain (add Frontal -> Temporal -> Posterior)': [('Age', 'Group'), ('Group', 'MMSE'), ('Group', 'Frontal'), ('Group', 'Temporal'), ('Group', 'Posterior'), ('Frontal', 'Temporal'), ('Temporal', 'Posterior')],
 'M2 chain, Age left unconnected': [('Group', 'MMSE'), ('Group', 'Frontal'), ('Group', 'Temporal'), ('Group', 'Posterior'), ('Frontal', 'Temporal'), ('Temporal', 'Posterior')],
}
R['structures'] = {}
for name, edges in cands.items():
    m = BN(edges); m.add_node('Age'); R['structures'][name] = dict(bic=float(BIC(d).score(m)), bdeu=float(BDeu(d, equivalent_sample_size=5).score(m)), edges=len(edges))
print(json.dumps(R['ci_given_group'], indent=1)); print(json.dumps(R['structures'], indent=1)); print(R['chi2_age_group'])

EDGES = cands['M1 chain (add Frontal -> Temporal -> Posterior)']
def fit(train, edges=EDGES, ess=5):
    m = BN(edges); est = BayesianEstimator(m, train[list(m.nodes())].reset_index(drop=True), state_names={n: STATES[n] for n in m.nodes()})
    m.add_cpds(*[est.estimate_cpd(n, prior_type='BDeu', equivalent_sample_size=ess) for n in m.nodes()]); return m
model = fit(d)
assert model.check_model()
cpd = {}
for node in model.nodes():
    c = model.get_cpds(node); cpd[node] = dict(variables=c.variables, values=np.round(c.values, 4).tolist(), state_names={k: list(v) for k, v in c.state_names.items()})
R['cpds'] = cpd
ve = VariableElimination(model)
def q(evidence, model_ve=ve):
    r = model_ve.query(['Group'], evidence=evidence, show_progress=False); return {s: float(v) for s, v in zip(r.state_names['Group'], r.values)}
R['prior_group'] = q({})
R['queries'] = {
  'Q1 frontal and temporal and posterior all slow': q({'Frontal': 'slow', 'Temporal': 'slow', 'Posterior': 'slow'}),
  'Q2 all three EEG regions normal': q({'Frontal': 'ok', 'Temporal': 'ok', 'Posterior': 'ok'}),
  'Q3 only frontal slow': q({'Frontal': 'slow', 'Temporal': 'ok', 'Posterior': 'ok'}),
  'Q4 EEG all slow plus MMSE 18-23': q({'Frontal': 'slow', 'Temporal': 'slow', 'Posterior': 'slow', 'MMSE': '18-23'}),
  'Q5 MMSE 24+ and EEG all normal': q({'MMSE': '24+', 'Frontal': 'ok', 'Temporal': 'ok', 'Posterior': 'ok'}),
  'Q6 MMSE 24+ and EEG all slow (conflicting)': q({'MMSE': '24+', 'Frontal': 'slow', 'Temporal': 'slow', 'Posterior': 'slow'}),
}
# prior shift: the same evidence, but a screening-population prior (illustration: 10% impaired, split FTD:AD as in the sample)
def reweight(post, prior_new):
    w = {g: prior_new[g] * post[g] / R['prior_group'][g] for g in GROUPS}; z = sum(w.values()); return {g: w[g] / z for g in GROUPS}
PRI10 = {'control': 0.90, 'FTD': 0.10 * 23 / 59, 'AD': 0.10 * 36 / 59}
ks = list(R['queries'])
R['prior_shift'] = dict(prior=PRI10, all_slow=reweight(R['queries'][ks[0]], PRI10), all_normal=reweight(R['queries'][ks[1]], PRI10))
# the same Q1 under different prior strengths (sensitivity of the CPD estimate)
R['prior_sensitivity'] = {}
for ess in [1, 5, 20]:
    mm = fit(d, ess=ess); R['prior_sensitivity'][ess] = q({'Frontal': 'slow', 'Temporal': 'slow', 'Posterior': 'slow'}, VariableElimination(mm))
# d-separation facts read from the graph
R['dsep'] = {
  'MMSE _||_ Frontal | Group': not model.is_dconnected('MMSE', 'Frontal', observed=['Group']),
  'Age _||_ MMSE | Group': not model.is_dconnected('Age', 'MMSE', observed=['Group']),
  'Age _||_ Frontal | Group': not model.is_dconnected('Age', 'Frontal', observed=['Group']),
  'Frontal _||_ Posterior | Temporal, Group': not model.is_dconnected('Frontal', 'Posterior', observed=['Temporal', 'Group']),
  'Frontal _||_ Posterior | Group (should be False)': not model.is_dconnected('Frontal', 'Posterior', observed=['Group']),
}
for k, v in R['queries'].items(): print(k, {a: round(b, 3) for a, b in v.items()})
print(R['prior_group']); print(R['prior_sensitivity']); print(R['dsep'])

# Draw the network
import matplotlib.patches as mp
pos = {'Age': (0, 1.6), 'Group': (2.1, 1.6), 'MMSE': (4.6, 3.2), 'Frontal': (4.6, 2.1), 'Temporal': (4.6, 1.0), 'Posterior': (4.6, -.1)}
fig, ax = plt.subplots(figsize=(7.2, 4.2)); ax.axis('off'); ax.set_xlim(-1, 5.9); ax.set_ylim(-.7, 3.8)
P = {}
for n, (x, y) in pos.items():
    c = '#B2182B' if n == 'Group' else ('#0072B2' if n in ('Frontal', 'Temporal', 'Posterior') else '#666')
    P[n] = mp.Ellipse((x, y), 1.5, .62, fc='white', ec=c, lw=2, zorder=2); ax.add_patch(P[n]); ax.text(x, y, n, ha='center', va='center', fontsize=10.5, color='#222', weight='bold', zorder=3)
for a_, b_ in EDGES:
    ax.annotate('', xy=pos[b_], xytext=pos[a_], arrowprops=dict(arrowstyle='-|>', color='#444', lw=1.6, patchA=P[a_], patchB=P[b_], shrinkA=2, shrinkB=2, mutation_scale=16), zorder=1)
ax.text(5.35, 1.55, 'chain edges\n(added after the\nindependence test)', fontsize=8, color='#555', va='center')
plt.savefig(f'{FIGS}/fig6_bn.png'); plt.show()
