# Datasets used (all public, no restricted data)

| # | Dataset | What it is | Licence | Used for in this project | Link |
|---|---|---|---|---|---|
| 1 | OpenNeuro **ds004504** | 88 people (36 AD, 23 FTD, 29 control), 19-channel 10-20 EEG, eyes closed, one hospital in Greece. Miltiadous et al. 2023 | CC0 | Core data: control reference, group tests (z, t, ANOVA, chi-square), the counted table cells (24/36, 12/23, 2/29), and the 9 streamed recordings | https://openneuro.org/datasets/ds004504 |
| 2 | OpenNeuro **ds006036** | The same 88 people recorded again (eyes open, flashing light) | CC0 | Recording-condition guardrail. No new people | https://openneuro.org/datasets/ds006036 |
| 3 | OpenNeuro **ds007427** | 44 healthy people, Neuroscan device, younger | CC0 | Outside check: median theta/alpha 0.42 vs 0.20 in the original controls (device and age shift guardrail) | https://openneuro.org/datasets/ds007427 |
| 4 | PhysioNet **MIT-BIH** (mitdb) records 100, 119, 207 | ECG recordings | PhysioNet open licence | Optional chest/ECG module (not in this v1 build) | https://physionet.org/content/mitdb/ |

## What the app actually reads (already inside the project)
- `public/data/reference-subjects.json`: one theta/alpha number per scalp region for all 88 people of ds004504.
- `public/data/replay-epochs.json`: real 5 s band-power epochs of 9 people (sub-020, 028, 029 = AD; 037, 046, 055 = control; 067, 072, 083 = FTD).
- ds006036, ds007427 and MIT-BIH are described in the app and the report, but their raw files are not read by v1.

## Download into this folder (Git Bash, from the project root; no login needed)
```bash
bash scripts/fetch-datasets.sh                 # LIGHT, about 3 GB: metadata of all 3 OpenNeuro sets + the 88 preprocessed EEG files of ds004504 + MIT-BIH ECG
FULL=1 bash scripts/fetch-datasets.sh          # everything, about 22 GB (ds004504 5.8 GB, ds006036 2.2 GB, ds007427 14.6 GB)
DATA_DIR=/d/neurosetu-data bash scripts/fetch-datasets.sh   # same, but on D: (C: is nearly full)
```
Files come straight from OpenNeuro's public storage (`https://s3.amazonaws.com/openneuro.org/<dataset>/...`). Re-running skips finished files.

Optional: rebuild the replay file from the downloaded EEG (the 9 streamed people come from `ds004504/derivatives`, the preprocessed copy):
```bash
pip install mne scipy numpy
bash scripts/collect-wave.sh
```
