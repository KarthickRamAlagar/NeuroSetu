import type { AgeBand, CauseId } from "../types";
import { MODEL, ageBand } from "./tables";

export const REFERENCE_AGE_RANGE: [number, number] = [44, 79];
export const PROTOCOL_TAGS = [
  { id: "eyes_closed_10_20", label: "Eyes closed, 19-channel 10-20 (matches the reference data)" },
  { id: "eyes_open_10_20", label: "Eyes open, 19-channel 10-20" },
  { id: "photic_activation", label: "Photic or other activation" },
  { id: "other_device", label: "Different EEG device or channel set" },
] as const;
export interface Guardrails { warnings: string[]; ageBand: AgeBand | null; priors: Record<CauseId, number> | null; blocked: boolean }
/**
 * Checks age and recording conditions before any thresholds are applied, and picks the age-band prior chances.
 * The reference cut-offs were set on one hospital in Greece (ages 44-79, one device, eyes closed); outside that, they may not hold.
 * Warnings never block; only a missing age does, because the prior depends on it.
 */
export function evaluateGuardrails(age: number | null, protocolTag: string): Guardrails {
  const warnings: string[] = [];
  if (age === null || !Number.isFinite(age)) return { warnings: ["Age is needed to choose the prior chances."], ageBand: null, priors: null, blocked: true };
  if (age < REFERENCE_AGE_RANGE[0] || age > REFERENCE_AGE_RANGE[1]) warnings.push(`Age ${age} is outside ${REFERENCE_AGE_RANGE[0]}-${REFERENCE_AGE_RANGE[1]}, the range of the reference recordings. EEG thresholds may not apply to this person.`);
  if (protocolTag !== "eyes_closed_10_20") {
    warnings.push(protocolTag === "other_device"
      ? "A different EEG device or channel set. In an outside check on another machine (ds007427) the theta/alpha median was 0.42 against 0.20 in the reference controls, so the cut-offs do not carry across devices."
      : "The reference recordings are eyes closed. Other conditions change alpha power, so the slowing cut-off may mislead.");
  }
  const band = ageBand(age), priors = {} as Record<CauseId, number>;
  for (const c of MODEL.causes) priors[c.id] = c.prior[band].p;
  return { warnings, ageBand: band, priors, blocked: false };
}
