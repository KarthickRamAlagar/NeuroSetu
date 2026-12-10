import type { EpochPower } from "../types";
export interface StreamItem { index: number; /** seconds of recording reached after this epoch */ timeSec: number; epoch: EpochPower }
/** Steps through recorded epochs one by one. epochSec is the length of each recorded piece (5 s in the stored data); stepSec is how far the clock advances per item. */
export function* createEpochIterator(eegSeries: EpochPower[], epochSec = 5, stepSec = epochSec): Generator<StreamItem> {
  for (let i = 0; i < eegSeries.length; i++) yield { index: i, timeSec: (i + 1) * stepSec, epoch: eegSeries[i] };
}
/** Playback speed to wall-clock interval: x1 = real time (one 5 s epoch every 5 s); x2.5 = every 2 s. */
export const SPEEDS = [{ label: "5 s per epoch (real time)", ms: 5000 }, { label: "2 s per epoch", ms: 2000 }, { label: "0.5 s per epoch (fast)", ms: 500 }] as const;
