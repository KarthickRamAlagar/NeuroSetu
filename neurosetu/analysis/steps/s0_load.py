"""Load the 88-person table and set up

Run through neurosetu.analysis.run (shared namespace: CSV, FIGS, RESULTS, df, R, rng ...).

# NeuroSetu: EEG slowing, probability and a Bayesian network for dementia screening
**26DS632 Statistical Modelling and Probabilistic Graphical Models: end-semester term project**

Data: OpenNeuro **ds004504** (Miltiadous et al. 2023, CC0), 88 people: 36 Alzheimer's disease (AD), 23 frontotemporal dementia (FTD), 29 healthy controls. Eyes-closed resting EEG, 19 channels.
The file `ds004504_regional_ratios.csv` holds one theta/alpha power ratio per scalp region per person (Welch band power, 4 s epochs, 0.5-45 Hz, average reference), made by the NeuroSetu pipeline from the real recordings. Age and MMSE come from the dataset's participants file.

**To run:** keep `ds004504_regional_ratios.csv` in the same folder (in Google Colab, upload it, then run `!pip install pgmpy` once). Needs Python 3.10+, pandas, SciPy, statsmodels, scikit-learn, matplotlib, pgmpy 1.x.

Nothing in this notebook is simulated. Run all cells from top to bottom; it writes `results.json` and the figures in `figs/`.
"""
import json, warnings, numpy as np, pandas as pd
warnings.filterwarnings('ignore')
import matplotlib
import matplotlib.pyplot as plt
from scipy import stats
from statsmodels.stats.multitest import multipletests
from statsmodels.stats.proportion import proportion_confint
from statsmodels.stats.multicomp import pairwise_tukeyhsd
rng = np.random.default_rng(26)
R = {}                                   # every number used in the report goes here
GROUPS = ['control', 'FTD', 'AD']
COL = {'control': '#0072B2', 'FTD': '#E69F00', 'AD': '#B2182B'}   # colour-blind safe, validated
REG = ['frontal', 'central', 'temporal', 'parietal', 'occipital']
plt.rcParams.update({'font.size': 10, 'axes.spines.top': False, 'axes.spines.right': False,
                     'axes.edgecolor': '#555', 'axes.labelcolor': '#222', 'xtick.color': '#222', 'ytick.color': '#222',
                     'figure.dpi': 110, 'savefig.dpi': 200, 'savefig.bbox': 'tight'})
df = pd.read_csv(CSV)
df['log_global'] = np.log(df.global_ta)
for r in REG: df['log_' + r] = np.log(df['ta_' + r])
df['impaired'] = (df.group != 'control').astype(int)
CUT = 0.6                                 # slowing rule used in the app: theta/alpha > 0.6
df['slow'] = (df.global_ta > CUT).astype(int)
df.head()
