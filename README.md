# NeuroSetu: web prototype (branch `web-prototype`)

Offline EEG and probabilistic screening in the browser. **Research prototype. Not a medical diagnosis.**
React 18 + Vite + TypeScript. Nothing is sent anywhere: a real recorded EEG (OpenNeuro ds004504, CC0) is replayed on the device, the engines run in the browser, reports are built locally, and a service worker keeps it working with no network.

## Set up and run

```bash
git clone -b web-prototype --single-branch https://github.com/KarthickRamAlagar/NeuroSetu.git NeuroSetu-web
cd NeuroSetu-web
npm install
npm run dev            # http://localhost:5190
```

| Task | Command | Notes |
|---|---|---|
| Development server | `npm run dev` | port 5190, reachable on the local network |
| Production build (adds the offline service worker) | `npm run build` | output in `dist/` |
| Run the built app | `npm run preview` | port 5191; use this for the offline copy and for sharing |
| Unit tests (engines only) | `npm test` | 44 tests |
| Browser walk-through of every screen | `npm run e2e` | needs `npm run build` first and Playwright |
| Open from another network | `npm run preview`, then forward port 5191 (VS Code "Ports", or `cloudflared tunnel --url http://localhost:5191`) | `allowedHosts` is already enabled; the service worker needs https or localhost |
| Rebuild the replay data from the raw dataset | `DATA_DIR=/d/neurosetu-data bash scripts/setup-data.sh` | about 3 GB; needs `pip install mne scipy numpy` |

## How to run each workflow

| # | Workflow | Where | What you do | What you get |
|---|---|---|---|---|
| 1 | Start a screening | Home `#/` | Click one of the sample recordings (sub-020 is AD, sub-037 is control), then **Start screening session** | Session opens at Intake with the person's real age, sex and MMSE |
| 2 | Start without a recording | Home | **Start without a recording** | Empty session; a patient code PT-001, PT-002, ... is suggested |
| 3 | Intake | `#/intake` | Clinic code, tick the consent box, age, sex, MMSE, mark each symptom Yes / No / Unknown, then **Continue** | Age band sets the prior; guardrail warnings if age or protocol is outside the range the cut-offs were set on |
| 4 | EEG and statistics | `#/eeg-stats` | **Play**, **Step** or **+30 s** | Live theta/alpha, pSlow, band power, five region z-scores, z / Welch t / ANOVA / chi-square tests |
| 5 | Brain mapping, 3D | `#/brain-mapping` → 3D compare | Choose what to compare with healthy (this recording, AD average, FTD average); Left / Right / Top / Front / Back; drag to turn | Three brains (healthy, selected, difference) with a pin and label on each region: value, normal or slowed |
| 6 | Brain mapping, 2D | `#/brain-mapping` → 2D | Click a region to highlight it in the table | Three lateral brains; red outline and "slowed" tag on every region above the cut-off |
| 7 | Probability workspace | `#/workspace` | Click **Yes** or **No** on a finding box to enter evidence; click again to clear; **Moral graph** switch | Belief bars for four causes with 90% ranges; every finding's chance updates |
| 8 | Node tables | Workspace → **Node** tab | Select a node; edit a table cell | Cell source (dataset / expert) and range; posterior recomputed |
| 9 | Independence check | Workspace → **Independence** tab | Pick two nodes and the evidence given | d-separation answer, numeric check, explaining away |
| 10 | Scalp network | Workspace → **Scalp MRF** tab | Open the tab | Raw and smoothed region z-scores on the Markov network |
| 11 | Decision and value of information | Workspace → **Decision** tab | Move the cost / radiation / facility sliders | Expected utility of monitor, basic tests, refer; EVSI per test; EVPI |
| 12 | What-if | Workspace → **What-if** tab | Change prior multipliers or evidence | New posterior next to the old one; **Reset** returns to the standard result |
| 13 | Report | `#/report` | Open the page (it saves the session on this device automatically) | Posterior, attribution, EEG layers, statistics, limits, **All result images** |
| 14 | Download results | Report → Save and download | **Download PDF**, **Download JSON**, **Download CSV**; click a picture for a PNG, or **Download all images** | PDF with a "Result images" section (8 figures), JSON, CSV |
| 15 | Next patient | Report → **Save and start next patient**, or sidebar **New patient** | Click, then pick a recording on Home | Screen cleared; the saved report stays |
| 16 | Patient list | Home → **Patients on this device** | **Open** a patient; **Download all patients (CSV)** | Code, visit, age, most likely cause, action |
| 17 | Next visit of the same patient | Intake | Use the same clinic code | Visit 2 with the Visit 1 baseline loaded; change since Visit 1 shown on EEG and Report |
| 18 | Work offline | Any page | Turn the network off and reload | App, PDF and exports still work |

Older page addresses (`#/belief-network`, `#/decision`, `#/what-if`, ...) still work and open the matching workspace tab.

## Layout

```
src/screens/      Home, Intake, EegStats, BrainMapping, Workspace, Report (and the panels inside the workspace)
src/engine/       pure TypeScript engines: epoch streamer, stats, estimator, noisy-OR network, MRF, influence diagram, explanations, export
src/brainViews.tsx, src/brain3d.tsx   2D and 3D brain, region markers, colour scale
src/resultImages.ts                   draws the report pictures
public/data/      reference-subjects.json (88 people), replay-epochs.json (9 recordings), brain/ (fsaverage5 surface)
e2e/run.mjs       browser walk-through (49 checks)
```

## Honest limits

- EEG_slow = theta/alpha above 0.6 (log above -0.51); this rule reproduces the counted cells AD 24/36, FTD 12/23, control 2/29.
- Cells not counted from the dataset and all benefit / cost points are expert estimates, marked in the app and not reviewed by a clinician.
- 88 people, one hospital; AD and FTD are weakly separated; another recording system (ds007427) showed a large shift, so cut-offs do not transfer blindly.
- The 3D brain is an average adult cortex template. Only the EEG colours differ; it is not the patient's own MRI and shows function, not shrinkage.
- Not included: Tamil interface, sign-in and audit log, server sync, loading your own EEG file.

See `DATASETS.md` for data sources. The terminal and Colab version of this engine is on the `terminal-prototype` branch.
