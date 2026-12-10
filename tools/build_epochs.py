"""Build real 5 s epoch band powers for the replay, from public OpenNeuro ds004504 .set files.
Usage: python3 tools/build_epochs.py <wave_dir> public/data
Only band-power numbers are stored (no raw signal). Source: Miltiadous et al. 2023, CC0."""
import sys, json, glob, os, numpy as np, mne
from scipy.signal import welch
mne.set_log_level('ERROR')
wave, out = sys.argv[1], sys.argv[2]
REG = {'frontal':['Fp1','Fp2','F3','F4','F7','F8','Fz'],'central':['C3','C4','Cz'],
       'temporal':['T3','T4','T5','T6'],'parietal':['P3','P4','Pz'],'occipital':['O1','O2']}
BANDS = [('delta',0.5,4),('theta',4,8),('alpha',8,13),('beta',13,30),('gamma',30,45)]
part = {}
for line in open(os.path.join(wave,'participants.tsv')).read().strip().split('\n')[1:]:
    p = line.split('\t'); part[p[0]] = dict(sex=p[1], age=int(p[2]), group={'A':'AD','F':'FTD','C':'control'}[p[3]], mmse=int(p[4]))
subs = []
for f in sorted(glob.glob(os.path.join(wave,'*_eeg.set'))):
    sid = os.path.basename(f).split('_')[0]
    raw = mne.io.read_raw_eeglab(f, preload=True); raw.pick('eeg')
    raw.filter(0.5, 45.0); raw.set_eeg_reference('average', projection=False)  # same steps as the 88-person feature table
    fs = raw.info['sfreq']; X = raw.get_data() * 1e6  # volts -> microvolts
    n = int(5*fs); eps = []; rejected = 0
    for k in range(X.shape[1]//n):
        seg = X[:, k*n:(k+1)*n]
        if np.ptp(seg, axis=1).max() > 300:  # artifact rule (same as the 88-person table): peak-to-peak above 300 uV
            rejected += 1; continue
        fr, P = welch(seg, fs=fs, nperseg=int(2*fs), noverlap=int(fs), axis=1)
        e = {}
        for r, chs in REG.items():
            idx = [raw.ch_names.index(c) for c in chs]
            e[r] = [float(np.trapezoid(P[idx][:, (fr>=lo)&(fr<hi)].mean(0), fr[(fr>=lo)&(fr<hi)])) for _,lo,hi in BANDS]
        eps.append(e)
    subs.append(dict(id=sid, **part[sid], fs=fs, channels=raw.ch_names, epochs=eps, rejected=rejected))
    print(sid, part[sid]['group'], len(eps), 'epochs kept,', rejected, 'rejected')
json.dump(dict(source='OpenNeuro ds004504 (Miltiadous et al. 2023, CC0). 5 s epochs, Welch band power per scalp region, absolute uV^2.',
               bands=[b[0] for b in BANDS], regions=list(REG), channelsByRegion=REG, subjects=subs),
          open(os.path.join(out,'replay-epochs.json'),'w'), separators=(',',':'))
