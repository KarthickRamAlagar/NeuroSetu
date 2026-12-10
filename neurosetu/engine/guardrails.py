"""Checks age and recording conditions before thresholds are used. Port of intakeGuardrails.ts."""
from __future__ import annotations
import math
from .model import MODEL, age_band

REFERENCE_AGE_RANGE = (44, 79)
PROTOCOL_TAGS = {"eyes_closed_10_20": "Eyes closed, 19-channel 10-20 (matches the reference data)", "eyes_open_10_20": "Eyes open, 19-channel 10-20",
                 "photic_activation": "Photic or other activation", "other_device": "Different EEG device or channel set"}

def evaluate_guardrails(age, protocol_tag: str = "eyes_closed_10_20") -> dict:
    if age is None or not math.isfinite(age):
        return {"warnings": ["Age is needed to choose the prior chances."], "age_band": None, "priors": None, "blocked": True}
    w = []
    lo, hi = REFERENCE_AGE_RANGE
    if age < lo or age > hi:
        w.append(f"Age {age:g} is outside {lo}-{hi}, the range of the reference recordings. EEG thresholds may not apply to this person.")
    if protocol_tag != "eyes_closed_10_20":
        w.append("A different EEG device or channel set. In an outside check on another machine (ds007427) the theta/alpha median was 0.42 against 0.20 in the reference controls, so the cut-offs do not carry across devices."
                 if protocol_tag == "other_device" else "The reference recordings are eyes closed. Other conditions change alpha power, so the slowing cut-off may mislead.")
    band = age_band(age)
    return {"warnings": w, "age_band": band, "priors": {c.id: c.prior[band].p for c in MODEL.causes}, "blocked": False}
