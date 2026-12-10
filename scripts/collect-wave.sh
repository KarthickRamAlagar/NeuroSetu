#!/usr/bin/env bash
# Copies the 9 streamed recordings (preprocessed copy in ds004504/derivatives) into data/wave and rebuilds public/data/replay-epochs.json.
# Run after fetch-datasets.sh:   bash scripts/collect-wave.sh      (needs Python:  pip install mne scipy numpy)
set -e; RAW="${DATA_DIR:-data/raw}"; mkdir -p data/wave
for s in 020 028 029 037 046 055 067 072 083; do
  f="$RAW/ds004504/derivatives/sub-${s}/eeg/sub-${s}_task-eyesclosed_eeg.set"
  if [ -f "$f" ]; then cp "$f" data/wave/; else echo "!! missing $f (run fetch-datasets.sh first)"; exit 1; fi
done
cp "$RAW/ds004504/participants.tsv" data/wave/participants.tsv
python tools/build_epochs.py data/wave public/data
echo "replay-epochs.json rebuilt from the downloaded files."
