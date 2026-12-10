# NeuroSetu

Offline EEG and probabilistic screening for cognitive decline (Alzheimer's disease, frontotemporal dementia, vascular and treatable causes).
A Bayesian network turns EEG slowing, age, MMSE and clinical findings into a probability with a 90% range for each cause, then compares actions (monitor, basic tests, refer) by expected utility.

**Research prototype. Not a medical diagnosis.** Real data only: OpenNeuro ds004504 (CC0), 88 people.

## One repository, one branch per prototype

| Branch | Prototype | What it is | Start here |
|---|---|---|---|
| [`web-prototype`](../../tree/web-prototype) | Web app (React + Vite + TypeScript) | Six screens, Netica-style probability workspace, 2D and 3D brain maps, PDF/JSON/CSV report, works offline | `git checkout web-prototype` and read its README |
| [`terminal-prototype`](../../tree/terminal-prototype) | Terminal package and Colab notebook (Python) | Same engine in Python (matches the web app to 9 decimals), new-patient flow, batch screening, one results PDF per run, the term-project analysis | `git checkout terminal-prototype` and read its README |

`main` holds only this overview. Each prototype branch is self-contained: clone, switch branch, follow that branch's README.

## Get a prototype

```bash
git clone https://github.com/KarthickRamAlagar/NeuroSetu.git
cd NeuroSetu
git checkout web-prototype        # or: git checkout terminal-prototype
```

Or clone one branch only:

```bash
git clone -b web-prototype --single-branch https://github.com/KarthickRamAlagar/NeuroSetu.git NeuroSetu-web
git clone -b terminal-prototype --single-branch https://github.com/KarthickRamAlagar/NeuroSetu.git NeuroSetu-terminal
```

## Quick run

| Prototype | Install once | Run |
|---|---|---|
| Web | `npm install` | `npm run dev`, then open http://localhost:5190 |
| Terminal | `python -m venv .venv`, activate it (`source .venv/Scripts/activate` on Git Bash), `pip install -r requirements.txt` | `python -m neurosetu new` |

### Other ways to run the terminal prototype

| What you want | Command |
|---|---|
| Screen one recorded person (main flow) | `python -m neurosetu screen --sample sub-020` |
| Screen typed values, no recording | `python -m neurosetu screen --age 66 --mmse 21 --pslow 0.88` |
| Screen several patients, one PDF | `python -m neurosetu batch --all-samples` |
| Everything in one go, one PDF | `python -m neurosetu all` |
| Statistical analysis only | `python -m neurosetu analysis` |
| Watch the EEG stream | `python -m neurosetu stream --sample sub-020` |
| List everyone screened | `python -m neurosetu patients` |
| List the recorded people | `python -m neurosetu samples` |

Add `--open` to open the results PDF when it is ready. The full workflow tables are in each branch's README.

The two prototypes give the same probabilities for the same input (checked by a test that compares the Python engine with a dump from the TypeScript engine).

## Limits

88 people from one hospital; AD and FTD cannot be separated well by EEG slowing alone; benefit and cost points and every table cell tagged `expert` are provisional and not reviewed by a clinician. Lewy body dementia and normal-pressure hydrocephalus are not modelled.
