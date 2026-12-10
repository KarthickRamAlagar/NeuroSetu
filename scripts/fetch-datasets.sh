#!/usr/bin/env bash
# Downloads every public dataset used by this project into ./data/raw (inside the project folder). No login needed.
# Run from the project root in Git Bash:
#   bash scripts/fetch-datasets.sh            LIGHT mode (default, about 3 GB): all text/metadata files of all three OpenNeuro
#                                             datasets + the 88 preprocessed eyes-closed EEG files of ds004504 + MIT-BIH ECG
#   FULL=1 bash scripts/fetch-datasets.sh     everything (about 22 GB: ds004504 5.8 GB, ds006036 2.2 GB, ds007427 14.6 GB)
#   DATA_DIR=/d/neurosetu-data bash scripts/fetch-datasets.sh    put the files on D: instead
# Safe to re-run: finished files are skipped.
set -u
RAW="${DATA_DIR:-data/raw}"; mkdir -p "$RAW"
META='participants|dataset_description|README|CHANGES|\.json$|\.tsv$'
if [ "${FULL:-0}" = "1" ]; then
  node scripts/fetch-openneuro.mjs "$RAW" ds004504 ds006036 ds007427
else
  node scripts/fetch-openneuro.mjs "$RAW" "ds004504:${META}|derivatives/.*eyesclosed_eeg\.set$" "ds006036:${META}" "ds007427:${META}"
fi
echo; echo "== PhysioNet MIT-BIH ECG records 100, 119, 207 (optional chest module, small)"
mkdir -p "$RAW/mitdb" && cd "$RAW/mitdb" && for r in 100 119 207; do for e in dat hea atr; do [ -s "$r.$e" ] || curl -fsSL -O "https://physionet.org/files/mitdb/1.0.0/$r.$e" || echo "!! missing $r.$e"; done; done
cd - >/dev/null; echo; echo "Done. Contents of $RAW:"; ls "$RAW"; du -sh "$RAW"/* 2>/dev/null
