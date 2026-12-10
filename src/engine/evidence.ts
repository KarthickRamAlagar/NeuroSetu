import type { Hard, ScreeningSession, Soft } from "../types";
import { MMSE_CUT } from "./tables";

/**
 * Turns the session into evidence for the network.
 * - Findings the user marked present / absent are hard evidence; unknown ones are left out (marginalised).
 * - MMSE score below 24 gives MMSE_low (hard), above gives absent.
 * - EEG_slow: if set by hand it is hard evidence; otherwise the live pSlow from the epoch stream goes in as SOFT evidence.
 * - what-if overrides (Decision screen) replace any of the above for that finding.
 */
export function buildEvidence(s: ScreeningSession, opts: { withOverrides?: boolean } = {}): { hard: Hard; soft: Soft } {
  const hard: Hard = {}, soft: Soft = {};
  for (const [id, v] of Object.entries(s.intake.findings)) { if (v === "present") hard[id] = true; else if (v === "absent") hard[id] = false; }
  if (s.intake.mmseScore !== null && s.intake.findings.MMSE_low === undefined) hard.MMSE_low = s.intake.mmseScore < MMSE_CUT;
  if (s.intake.mmseScore !== null && s.intake.findings.MMSE_low === "unknown") hard.MMSE_low = s.intake.mmseScore < MMSE_CUT;
  if (!("EEG_slow" in hard) && s.eegStats.pSlow !== null && s.eegStats.epochsSeen > 0) soft.EEG_slow = Math.min(0.999, Math.max(0.001, s.eegStats.pSlow));
  if (opts.withOverrides) {
    for (const [id, v] of Object.entries(s.whatIf.findingOverrides)) {
      delete hard[id]; delete soft[id];
      if (v === "present") hard[id] = true; else if (v === "absent") hard[id] = false;
    }
  }
  return { hard, soft };
}
