#!/usr/bin/env bash
# One command: download the public datasets, pick the 9 sample recordings and rebuild the replay data.
# Run from the project root in Git Bash. Put the big files on D: (C: is nearly full):
#   DATA_DIR=/d/neurosetu-data bash scripts/setup-data.sh            LIGHT, about 3 GB
#   FULL=1 DATA_DIR=/d/neurosetu-data bash scripts/setup-data.sh     everything, about 22 GB
# With no DATA_DIR it uses /d/neurosetu-data when a D: drive exists, otherwise ./data/raw.
# Safe to re-run. Needs: node, python3 with mne, scipy, numpy (pip install mne scipy numpy).
set -eu
if [ -z "${DATA_DIR:-}" ]; then if [ -d /d ]; then DATA_DIR=/d/neurosetu-data; else DATA_DIR=data/raw; fi; fi
export DATA_DIR; mkdir -p "$DATA_DIR"
echo "Data folder: $DATA_DIR"
free_kb=$(df -k "$DATA_DIR" | awk 'NR==2{print $4}'); need=$([ "${FULL:-0}" = 1 ] && echo 24000000 || echo 3500000)
if [ "$free_kb" -lt "$need" ]; then echo "Not enough free space in $DATA_DIR (have $((free_kb/1024)) MB, need about $((need/1024)) MB). Choose another DATA_DIR."; exit 1; fi
bash scripts/fetch-datasets.sh
echo; echo "== Selecting 9 sample recordings (3 AD, 3 FTD, 3 control) and building replay epochs"
bash scripts/collect-wave.sh
echo; echo "Done. Start the app with: npm run dev"
