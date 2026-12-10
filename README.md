# NeuroSetu: terminal prototype and Colab notebook (branch `terminal-prototype`)

Python version of the NeuroSetu probability engine plus the term-project statistical analysis. **Research prototype. Not a medical diagnosis.**
Real data only: OpenNeuro ds004504 (CC0), 88 people. It gives the same numbers as the web prototype for the same input (`tests/test_engine_vs_ts.py` checks 9 decimals).
Every `screen`, `new`, `batch`, `analysis` and `all` run writes **one results PDF** and prints its full path.

## Set up (once)

```bash
git clone -b terminal-prototype --single-branch https://github.com/KarthickRamAlagar/NeuroSetu.git NeuroSetu-terminal
cd NeuroSetu-terminal
python -m venv .venv
source .venv/Scripts/activate          # Windows Git Bash. Linux / macOS: source .venv/bin/activate
pip install -r requirements.txt
python -m pytest -q                    # 15 tests, about 40 seconds
```

Python 3.10 or newer.

## How to run each workflow

| # | Workflow | Command | What you get |
|---|---|---|---|
| 1 | See the recorded people | `python -m neurosetu samples` | Table of the 9 real recordings (group, age, sex, MMSE, epochs) |
| 2 | **New patient (interactive)** | `python -m neurosetu new` | Asks for patient code, a number 1 to 9 for a recorded person (or 0 to type values), age, MMSE, sex, findings; prints the result, writes the PDF, then offers the next patient |
| 3 | Screen one recorded person | `python -m neurosetu screen --sample sub-020` | Posterior with 90% range, drivers, decision, tests, PDF, `session.json`, `session.csv` |
| 4 | Screen without the person's MMSE | `python -m neurosetu screen --sample sub-020 --no-mmse` | Same, using EEG only |
| 5 | Screen typed values (no recording) | `python -m neurosetu screen --age 66 --mmse 21 --pslow 0.88` | The worked example: AD 71.8% (40 to 93%) |
| 6 | Mark findings | add `-f MMSE_low=present -f lab_reversible=absent` to `screen` | Findings enter as hard evidence; unmarked findings stay unknown |
| 7 | Use only the first N epochs | `python -m neurosetu screen --sample sub-020 --epochs 30` | Result as it stood after 30 epochs (150 s) |
| 8 | **Several new patients at once** | `python -m neurosetu batch --samples sub-020,sub-037,sub-029` (or `--all-samples`) | One PDF with a summary table and one case per patient |
| 9 | **List everyone screened** | `python -m neurosetu patients` | Table: patient, visit, time, recording, age, MMSE, pSlow, most likely cause, action |
| 10 | Export the patient list | `python -m neurosetu patients --csv patients.csv` | CSV with all posteriors |
| 11 | One patient's details | `python -m neurosetu patients --show PT-001` | Posterior, action and the PDF path |
| 12 | Next visit of a patient | `python -m neurosetu screen --patient PT-001 --sample sub-020` | Visit 2 of PT-001 (a code used before becomes the next visit) |
| 13 | Watch the EEG stream | `python -m neurosetu stream --sample sub-020 --every 10` | Epoch by epoch: theta/alpha, log ratio, pSlow, flag |
| 14 | Independence check | `python -m neurosetu dsep AD FTD --given EEG_slow=present` | d-separation answer, numeric check, explaining away |
| 15 | Which test is worth doing | `python -m neurosetu tests --age 66 --mmse 21` | EVSI, chance the action changes, net value, EVPI |
| 16 | What-if | `python -m neurosetu whatif --age 66 --mmse 21 --set lab_reversible=present` | Posterior now and after the change |
| 17 | Scalp network | `python -m neurosetu mrf --sample sub-020` | Raw z, iterative smoothing, exact solve per region |
| 18 | Term-project analysis | `python -m neurosetu analysis` | EDA, Unit I tests, Bayes, Bayesian network, leave-one-out, Markov network, figures, `results.json`, PDF |
| 19 | Query the Bayesian network | `python -m neurosetu infer Frontal=slow Temporal=slow Posterior=slow` | P(Group given the evidence) |
| 20 | Everything in one go | `python -m neurosetu all` | All of the above and one PDF (about 30 seconds) |
| 21 | List finding names | `python -m neurosetu findings` | Ids to use with `-f` |
| 22 | Google Colab | open `notebooks/NeuroSetu_Colab.ipynb`, run from the top, upload the zip when asked | Same analysis in the browser |

### Options for `screen`, `new`, `batch`, `analysis`, `all`

| Option | Meaning |
|---|---|
| `--out FOLDER` | Where the PDF, plots, JSON, CSV and `patients.json` go (default `outputs/`) |
| `--open` | Open the PDF when it is ready |
| `--no-pdf` | Skip the PDF |
| `--seed N` | Random seed for the 90% ranges (default 7) |
| `--patient CODE` | Patient code (default: next free PT-001, PT-002, ...) |

### What is in the PDF for each patient

Intake, EEG stream plot, band power, region z-scores, scalp map, **brain map** (2D lateral view, healthy against this recording, with "slowed" marks), **3D cortex** with a pin and label on each region, posterior with 90% range, drivers, decision, value of further tests, independence check, statistical tests and a plain-words summary.

## Layout

```
neurosetu/engine/     model tables, noisy-OR network, decision (EVSI, EVPI), MRF, estimator, stats, stream, session
neurosetu/analysis/   term-project steps s0_load ... s6_mrf and the runner
neurosetu/cli.py      the commands above
neurosetu/case_plots.py, report_pdf.py   pictures and the PDF
data/                 88-person table, 9 replay recordings, brain surface (data/brain) and lateral brain picture (data/assets)
notebooks/            NeuroSetu_Colab.ipynb
tests/                pytest, including a fixture dumped from the TypeScript engine
```

## Honest limits

- 88 people, one hospital; AD and FTD cannot be separated well by EEG slowing; sub-029 style "right" answers are chosen examples, not performance (see leave-one-out in the analysis).
- Table cells tagged `expert` and all benefit / cost points are provisional and not reviewed by a clinician.
- Lewy body dementia and normal-pressure hydrocephalus are not modelled.
- The 3D brain picture is an average adult cortex template; only the EEG colours differ.

The web version of this engine is on the `web-prototype` branch.
