"""Builds notebooks/NeuroSetu_Colab.ipynb (the single Google Colab notebook). Run: python tools/build_colab.py"""
import nbformat as nbf
nb = nbf.v4.new_notebook(); C = []
md = lambda s: C.append(nbf.v4.new_markdown_cell(s.strip())); code = lambda s: C.append(nbf.v4.new_code_cell(s.strip()))

md("""
# NeuroSetu: the whole prototype in one notebook
**Screening decision-support prototype. Not a medical diagnosis.** Real data only: OpenNeuro ds004504 (CC0), 88 people (36 AD, 23 FTD, 29 healthy controls).

This notebook runs the **same code** as the terminal commands (`python -m neurosetu ...`) and the web app's probability engine:

| Part | What it does |
|---|---|
| 1 | Set up (install, load the package) |
| 2 | **Screening flow**: intake, EEG stream, posterior with 90% range, decision, report |
| 3 | Explain: independence (d-separation), drivers, what-if, scalp Markov network |
| 4 | **Term-project analysis**: exploratory statistics, Unit I tests, Bayes, Bayesian network (pgmpy), Markov network, plots |
| 5 | Ask the Bayesian network a question (`infer`) |
| 6 | One results PDF (tables, plots, decision, analysis) and download |

Run the cells from top to bottom. Part 4 takes about 30 seconds.
""")
md("## 1. Set up")
code("""
# Install the one extra package (pgmpy). Colab already has numpy, pandas, scipy, statsmodels, scikit-learn, matplotlib.
!pip -q install pgmpy
""")
code("""
# Get the project folder. In Colab: upload neurosetu-probability.zip when asked (first run only).
import os, sys, pathlib
def _here(): return pathlib.Path('neurosetu/__init__.py').exists()
if not _here() and pathlib.Path('../neurosetu/__init__.py').exists(): os.chdir('..')          # opened from the notebooks/ folder
if not _here():
    try:
        from google.colab import files
        print('Choose neurosetu-probability.zip'); up = files.upload()
        import zipfile; zipfile.ZipFile(next(iter(up))).extractall('.')
        if pathlib.Path('neurosetu-probability/neurosetu').exists(): os.chdir('neurosetu-probability')
    except ImportError:
        raise SystemExit('Run this notebook from the project folder (the one that contains the neurosetu/ folder).')
sys.path.insert(0, os.getcwd())
import warnings; warnings.filterwarnings('ignore')
import matplotlib.pyplot as plt, numpy as np
from neurosetu.engine.model import MODEL, REGIONS, CAUSE_LABEL
print('Ready. Model version', MODEL.version, '| folder:', os.getcwd())
""")
md("""
## 2. Screening flow
Pick a recorded person (their real EEG replays epoch by epoch), or type an age and findings by hand.
`sample = 'none'` means: use only what you type.
""")
code("""
#@title Intake  { run: "auto" }
from neurosetu.engine.stream import load_replay, load_reference, eeg_stats_at
RP, REF = load_replay(), load_reference()
print(f"{'id':<9}{'group':<9}{'age':>4}{'MMSE':>6}{'epochs':>8}")
for s in RP['subjects']: print(f"{s['id']:<9}{s['group']:<9}{s['age']:>4}{s['mmse']:>6}{len(s['epochs']):>8}")
""")
code("""
sample = 'sub-020'  #@param ['none','sub-020','sub-028','sub-029','sub-037','sub-046','sub-055','sub-067','sub-072','sub-083']
age = 66  #@param {type:"number"}
mmse = -1  #@param {type:"number"}
use_sample_mmse = True  #@param {type:"boolean"}
epochs_to_use = 0  #@param {type:"integer"}
protocol = 'eyes_closed_10_20'  #@param ['eyes_closed_10_20','eyes_open_10_20','photic_activation','other_device']
# findings: 'present', 'absent' or leave out (unknown). Names: see the list printed below.
findings = {'memory_loss': 'present', 'repeats': 'present'}  #@param {type:"raw"}

from neurosetu.engine.session import Session, analyse, text_report, build_json, build_csv
from neurosetu.engine.guardrails import evaluate_guardrails
S = Session(age=age, protocol_tag=protocol, findings=dict(findings), mmse=None if mmse < 0 else mmse)
if sample != 'none':
    sub = next(x for x in RP['subjects'] if x['id'] == sample); S.sample_subject_id = sub['id']; S.age = sub['age']; S.sex = sub['sex']
    if use_sample_mmse and mmse < 0: S.mmse = sub['mmse']
    upto = (epochs_to_use - 1) if epochs_to_use > 0 else len(sub['epochs']) - 1
    S.eeg = eeg_stats_at(RP, sub, upto, REF)
print('Guardrails:', evaluate_guardrails(S.age, S.protocol_tag)['warnings'] or 'no warnings')
print('Finding names:', ', '.join(f.id for f in MODEL.findings))
""")
md("### 2a. EEG stream: how the live estimate settles")
code("""
if sample != 'none':
    st = eeg_stats_at(RP, sub, len(sub['epochs']) - 1, REF); h = st['history']
    fig, ax = plt.subplots(1, 2, figsize=(10, 3.3))
    ax[0].plot([x['t'] for x in h], [x['log'] for x in h], color='#999', lw=1, label='each 5 s epoch'); ax[0].axhline(np.log(0.6), color='#222', ls='--', lw=1)
    ax[0].set_xlabel('seconds'); ax[0].set_ylabel('log(theta/alpha)'); ax[0].legend(frameon=False); ax[0].set_title(f"{sub['id']} ({sub['group']}): epochs")
    ax[1].plot([x['t'] for x in h], [x['p_slow'] for x in h], color='#B2182B', lw=2); ax[1].set_ylim(0, 1.02); ax[1].set_xlabel('seconds'); ax[1].set_ylabel('pSlow'); ax[1].set_title('Live Bayesian estimate of EEG slowing')
    plt.tight_layout(); plt.show()
else: print('No recording chosen.')
""")
md("### 2b. Posterior, decision and report")
code("""
A = analyse(S)
print(text_report(S, A))
""")
code("""
# Posterior with 90% ranges
labels = [CAUSE_LABEL[c.id].split(' (')[0] for c in MODEL.causes] + ['None of these']
rs = [A['posterior']['causes'][c.id] for c in MODEL.causes] + [A['posterior']['none']]
m = np.array([r['mean'] for r in rs]); lo = m - np.array([r['lo'] for r in rs]); hi = np.array([r['hi'] for r in rs]) - m
fig, ax = plt.subplots(figsize=(6.6, 3)); y = np.arange(len(rs))[::-1]
ax.barh(y, m, color='#ddd', height=.55); ax.errorbar(m, y, xerr=[lo, hi], fmt='o', color='#222', capsize=4)
for yy, v in zip(y, m): ax.text(1.02, yy, f'{v*100:.0f}%', va='center', fontweight='bold')
ax.set_yticks(y); ax.set_yticklabels(labels); ax.set_xlim(0, 1.12); ax.set_xlabel('Posterior probability (bar) with 90% range (line)')
ax.spines[['top', 'right']].set_visible(False); plt.tight_layout(); plt.show()
""")
code("""
# Save the same files the web app exports
os.makedirs('outputs', exist_ok=True)
open('outputs/session.json', 'w').write(build_json(S, A)); open('outputs/session.csv', 'w').write(build_csv(S, A)); print('saved outputs/session.json and outputs/session.csv')
""")
md("""
## 3. Explain the numbers
**Independence (d-separation):** in the network, are two nodes independent? The graph answer and the numeric answer are compared.
""")
code("""
from neurosetu.engine.bn import mean_params, d_separation_report
x, y = 'AD', 'FTD'                 #@param {type:"string"}
given_ = {'EEG_slow': True}        #@param {type:"raw"}
r = d_separation_report(MODEL, mean_params(MODEL, A['band']), x, y, given_)
print(r['text']); print('graph d-separated:', r['d_separated'], '| numbers independent:', r['numerically_independent'], '| agree:', r['agree'], '| explaining away:', r['explaining_away_active'])
""")
code("""
# What-if: force findings present / absent / unknown (None) and see the posterior move
from neurosetu.engine.explain import run_what_if
whatif = {'lab_reversible': True}  #@param {type:"raw"}
after = run_what_if(MODEL, A['band'], A['hard'], A['soft'], whatif)
print(f"{'cause':<34}{'now':>8}{'after':>8}    90% range after")
for c in MODEL.causes:
    print(f"{c.label:<34}{A['posterior']['causes'][c.id]['mean']*100:>7.1f}%{after['causes'][c.id]['mean']*100:>7.1f}%    [{after['causes'][c.id]['lo']*100:.0f}% - {after['causes'][c.id]['hi']*100:.0f}%]")
""")
code("""
# Which test is worth doing next? (value of information; net = EVSI - cost - radiation - travel points)
import pandas as pd
T = pd.DataFrame(A['decision']['tests'])[['label', 'evsi', 'change_prob', 'info_bits', 'net', 'done']].round(2); T['label'] = T.label.str[:46]; display(T)
print('EVPI (value of perfect information):', round(A['decision']['evpi'], 2), 'points')
""")
code("""
# Scalp Markov network: smoothing the five region z-scores
from neurosetu.engine.mrf import propagate_scalp_mrf, solve_scalp_mrf
if S.eeg and S.eeg.get('region_z'):
    v = [S.eeg['region_z'][r] for r in REGIONS]; it, ex = propagate_scalp_mrf(v), solve_scalp_mrf(v)
    print(pd.DataFrame({'raw z': v, 'smoothed (50 iterations)': it, 'exact': ex}, index=REGIONS).round(2))
""")
md("""
## 4. Term-project analysis (exploratory statistics, Unit I, Bayes, Bayesian network, Markov network)
Runs the seven analysis steps on the 88-person table. Plots appear below each step; every number is saved to `outputs/results.json`.
""")
code("""
from neurosetu.analysis.run import run_steps
NS = run_steps(['s0_load', 's1_eda'], show=True)
""")
code("NS = run_steps(['s2_unit1'], show=True, ns=NS)")
code("NS = run_steps(['s3_bayes'], show=True, ns=NS)")
code("NS = run_steps(['s4_bn'], show=True, ns=NS)")
code("NS = run_steps(['s5_eval'], show=True, ns=NS)   # leave-one-person-out: refits the network 88 times")
code("NS = run_steps(['s6_mrf'], show=True, ns=NS)")
md("## 5. Ask the Bayesian network a question")
code("""
# Evidence: Age <60 / 60-69 / 70+ ; MMSE <18 / 18-23 / 24+ ; Frontal, Temporal, Posterior: ok / slow
evidence = {'Frontal': 'slow', 'Temporal': 'slow', 'Posterior': 'slow', 'MMSE': '18-23'}  #@param {type:"raw"}
res = NS['q'](evidence)
for g, p in sorted(res.items(), key=lambda kv: -kv[1]): print(f'{g:<8}{p*100:6.1f}%  ' + '#' * round(p * 40))
""")
md("## 6. One results PDF and download\nThe PDF holds the case tables, every plot, the statistical results, the decision and the analysis. It is the same PDF the terminal commands write.")
code("""
from neurosetu.cli import _make_case, _dsep_for
from neurosetu.report_pdf import build_pdf
case = _make_case(S, A, 'Screening case' + (f': {S.sample_subject_id}' if S.sample_subject_id else ''), 'Colab notebook', 'case_', 'outputs', _dsep_for(A))
pdf = build_pdf('outputs/NeuroSetu_Results_colab.pdf', 'Colab notebook', [case], NS['R'], 'outputs/figs')
print('PDF saved:', pdf.resolve())
""")
code("""
import shutil; shutil.make_archive('neurosetu_outputs', 'zip', 'outputs')
try:
    from google.colab import files; files.download('outputs/NeuroSetu_Results_colab.pdf'); files.download('neurosetu_outputs.zip')
except ImportError: print('Saved neurosetu_outputs.zip')
""")
nb['cells'] = C; nb['metadata'] = {'kernelspec': {'display_name': 'Python 3', 'language': 'python', 'name': 'python3'}, 'colab': {'name': 'NeuroSetu_Colab.ipynb', 'provenance': []}}
nbf.write(nb, 'notebooks/NeuroSetu_Colab.ipynb'); print('cells', len(C))
