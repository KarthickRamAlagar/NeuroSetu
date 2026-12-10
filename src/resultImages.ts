import type { ScreeningSession, Region, RefSubject } from "./types";
import { BANDS, REGIONS } from "./types";
import type { Analysis } from "./engine/analysis";
import { CAUSE_LABEL, MODEL, SLOW_CUT_LOG } from "./engine/tables";
import { PATCH2D, divergeCss, isSlow, logCss } from "./brainViews";
import { snapshotBrain, type RegionVals } from "./brain3d";
import { zColour } from "./charts";

export interface ResultImage { id: string; title: string; caption: string; dataUrl: string; w: number; h: number }
const INK = "#1f2937", MUTED = "#6b7280", GRID = "#e5e7eb", BLUE = "#1d4f91", RED = "#b91c1c", AMBER = "#b45309", S = 2;

function canvas(w: number, h: number) { const c = document.createElement("canvas"); c.width = w * S; c.height = h * S; const g = c.getContext("2d")!; g.scale(S, S); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.textBaseline = "alphabetic"; return { c, g, w, h }; }
const done = (id: string, title: string, caption: string, k: { c: HTMLCanvasElement; w: number; h: number }): ResultImage => ({ id, title, caption, dataUrl: k.c.toDataURL("image/png"), w: k.w, h: k.h });
const font = (g: CanvasRenderingContext2D, px: number, bold = false) => { g.font = `${bold ? "bold " : ""}${px}px system-ui, "Segoe UI", Arial, sans-serif`; };
function title(g: CanvasRenderingContext2D, t: string, x = 14, y = 22) { g.fillStyle = INK; font(g, 15, true); g.textAlign = "left"; g.fillText(t, x, y); }

export function groupMeans(ref: RefSubject[] | undefined, grp: "control" | "AD" | "FTD"): RegionVals | null {
  const rows = (ref ?? []).filter((s) => s.group === grp); if (!rows.length) return null;
  return Object.fromEntries(REGIONS.map((r) => [r, rows.reduce((a, s) => a + Math.log(s.ta[r]), 0) / rows.length])) as RegionVals;
}

function posterior(an: Analysis) {
  const rows = [...MODEL.causes.map((c) => ({ label: CAUSE_LABEL[c.id], ...an.posterior.causes[c.id], prior: an.prior.causes[c.id].mean })), { label: "None of these", ...an.posterior.none, prior: an.prior.none.mean }];
  const k = canvas(760, 60 + rows.length * 50), g = k.g, L = 230, R = 150, X = (p: number) => L + p * (k.w - L - R);
  title(g, "Probability of each cause: prior (grey) and after the evidence (blue) with 90% range");
  [0, 0.25, 0.5, 0.75, 1].forEach((t) => { g.strokeStyle = GRID; g.beginPath(); g.moveTo(X(t), 36); g.lineTo(X(t), k.h - 24); g.stroke(); g.fillStyle = MUTED; font(g, 11); g.textAlign = "center"; g.fillText(`${t * 100}%`, X(t), k.h - 8); });
  rows.forEach((r, i) => { const y = 46 + i * 50;
    g.fillStyle = INK; font(g, 13); g.textAlign = "right"; g.fillText(r.label, L - 10, y + 22);
    g.fillStyle = "#cbd5e1"; g.fillRect(X(0), y, Math.max(1, X(r.prior) - X(0)), 12);
    g.fillStyle = BLUE; g.fillRect(X(0), y + 15, Math.max(1, X(r.mean) - X(0)), 16);
    g.strokeStyle = INK; g.lineWidth = 1.4; const cy = y + 23; g.beginPath(); g.moveTo(X(r.lo), cy); g.lineTo(X(r.hi), cy); g.moveTo(X(r.lo), cy - 5); g.lineTo(X(r.lo), cy + 5); g.moveTo(X(r.hi), cy - 5); g.lineTo(X(r.hi), cy + 5); g.stroke();
    g.textAlign = "left"; g.fillStyle = INK; font(g, 13, true); g.fillText(`${(r.mean * 100).toFixed(1)}%`, X(1) + 12, y + 22); font(g, 11); g.fillStyle = MUTED; g.fillText(`(${(r.lo * 100).toFixed(0)} to ${(r.hi * 100).toFixed(0)}), prior ${(r.prior * 100).toFixed(0)}%`, X(1) + 12, y + 38); });
  return done("posterior", "Posterior probability of each cause", "Grey bar = prior from the age band; blue bar = posterior after the evidence; line = 90% credible range.", k);
}

function eegTrace(s: ScreeningSession) {
  const h = s.eegStats.history, k = canvas(780, 280), g = k.g; title(g, `EEG stream: ${s.eegStats.epochsSeen} epochs of 5 s`);
  const panel = (x0: number, w: number, y0: number, hh: number, pts: [number, number][], lo: number, hi: number, label: string, color: string, cut?: number, cutLabel?: string) => {
    const X = (t: number) => x0 + (t / Math.max(1, pts[pts.length - 1]?.[0] ?? 1)) * w, Y = (v: number) => y0 + (1 - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * hh;
    g.strokeStyle = GRID; g.lineWidth = 1; for (let i = 0; i <= 4; i++) { const v = lo + (i / 4) * (hi - lo); g.beginPath(); g.moveTo(x0, Y(v)); g.lineTo(x0 + w, Y(v)); g.stroke(); g.fillStyle = MUTED; font(g, 10); g.textAlign = "right"; g.fillText(v.toFixed(hi - lo > 3 ? 1 : 2), x0 - 5, Y(v) + 3); }
    g.fillStyle = INK; font(g, 12, true); g.textAlign = "left"; g.fillText(label, x0, y0 - 8);
    if (cut !== undefined) { g.strokeStyle = AMBER; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(x0, Y(cut)); g.lineTo(x0 + w, Y(cut)); g.stroke(); g.setLineDash([]); g.fillStyle = AMBER; font(g, 10); g.textAlign = "right"; g.fillText(cutLabel ?? "", x0 + w - 2, Y(cut) - 4); }
    if (pts.length) { g.strokeStyle = color; g.lineWidth = 1.8; g.beginPath(); pts.forEach(([t, v], i) => (i ? g.lineTo(X(t), Y(v)) : g.moveTo(X(t), Y(v)))); g.stroke(); }
    g.fillStyle = MUTED; font(g, 10); g.textAlign = "left"; g.fillText("seconds of recording", x0, y0 + hh + 18);
  };
  if (!h.length) { g.fillStyle = MUTED; font(g, 14); g.fillText("No EEG was streamed in this session.", 14, 80); }
  else {
    const ls = h.map((p) => p.log), lo = Math.floor(Math.min(...ls, SLOW_CUT_LOG) - 0.3), hi = Math.ceil(Math.max(...ls, SLOW_CUT_LOG) + 0.3);
    panel(48, 330, 56, 180, h.map((p) => [p.t, p.log]), lo, hi, "log(theta/alpha) per epoch", BLUE, SLOW_CUT_LOG, "cut-off");
    panel(430, 330, 56, 180, h.map((p) => [p.t, p.pSlow]), 0, 1, "pSlow: chance the true average is above the cut", RED, 0.5, "50%");
  }
  return done("eeg", "EEG stream", "Left: log(theta/alpha) of each 5 s epoch against the slowing cut-off. Right: the running chance that the person's true average is above the cut-off.", k);
}

function bands(s: ScreeningSession) {
  const b = s.eegStats.bandPowers, k = canvas(600, 230), g = k.g; title(g, "Band power share (last 30 epochs)");
  if (!b) { g.fillStyle = MUTED; font(g, 14); g.fillText("No EEG band powers.", 14, 80); return done("bands", "Band power", "No EEG was streamed.", k); }
  const tot = BANDS.reduce((a, x) => a + b[x], 0);
  BANDS.forEach((x, i) => { const y = 42 + i * 36, f = b[x] / tot; g.fillStyle = INK; font(g, 13); g.textAlign = "right"; g.fillText(x, 80, y + 15); g.fillStyle = x === "delta" || x === "theta" ? AMBER : BLUE; g.fillRect(90, y, Math.max(1, f * 360), 20); g.textAlign = "left"; g.fillStyle = INK; font(g, 12); g.fillText(`${(f * 100).toFixed(1)}%  (${b[x].toFixed(2)} uV^2)`, 100 + f * 360, y + 15); });
  return done("bands", "Band power", "Share of total power in each band. Orange = slow bands (delta, theta).", k);
}

function scalp(s: ScreeningSession) {
  const k = canvas(620, 320), g = k.g, e = s.eegStats; title(g, "Scalp regions: z-score against healthy controls");
  const POS: Record<Region, [number, number]> = { frontal: [100, 46], central: [100, 100], temporal: [38, 100], parietal: [100, 154], occipital: [100, 206] };
  const one = (ox: number, z: Record<Region, number> | null, cap: string) => {
    g.save(); g.translate(ox, 44); g.strokeStyle = "#9ca3af"; g.lineWidth = 1.4; g.beginPath(); g.ellipse(100, 112, 88, 104, 0, 0, Math.PI * 2); g.stroke();
    ([[0, 1], [0, 2], [1, 2], [1, 3], [2, 3], [2, 4], [3, 4]] as [number, number][]).forEach(([a, b]) => { const p = POS[REGIONS[a]], q = POS[REGIONS[b]]; g.beginPath(); g.moveTo(p[0], p[1] + 0); g.lineTo(q[0], q[1]); g.stroke(); });
    REGIONS.forEach((r) => { const [x, y] = POS[r]; g.fillStyle = z ? zColour(z[r]) : "#f3f4f6"; g.strokeStyle = z && z[r] > 2 ? RED : "#4b5563"; g.lineWidth = z && z[r] > 2 ? 3 : 1.2; g.beginPath(); g.arc(x, y, 22, 0, Math.PI * 2); g.fill(); g.stroke(); g.fillStyle = INK; g.textAlign = "center"; font(g, 12, true); g.fillText(z ? z[r].toFixed(1) : "–", x, y + 1); font(g, 8); g.fillText(r, x, y + 13); });
    g.fillStyle = MUTED; font(g, 12); g.textAlign = "center"; g.fillText(cap, 100, 244); g.restore();
  };
  one(30, e.regionZScores, "raw z"); one(320, e.regionZSmoothed, "smoothed (Markov network)");
  return done("scalp", "Scalp region z-scores", "Five scalp regions joined by the Markov network edges. Red ring = z above 2. Front of the head is at the top.", k);
}

function loadImg(src: string) { return new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
async function brain2d(h: RegionVals | null, t: RegionVals | null, d: RegionVals | null, label: string) {
  const k = canvas(900, 280), g = k.g; title(g, "Lateral brain (front on the left): healthy, this recording, difference");
  let img: HTMLImageElement | null = null; try { img = await loadImg("./assets/brain_lateral.png"); } catch { img = null; }
  const panels: [RegionVals | null, string, "slowing" | "difference"][] = [[h, "Healthy controls", "slowing"], [t, label, "slowing"], [d, "Difference", "difference"]];
  panels.forEach(([v, name, mode], i) => { const ox = 10 + i * 295, sc = 285 / 900; g.save(); g.translate(ox, 54); g.scale(sc, sc);
    g.fillStyle = "#fff"; g.fillRect(0, 0, 900, 623); if (img) g.drawImage(img, 0, 0, 900, 623);
    REGIONS.forEach((r) => { const p = PATCH2D[r], val = v?.[r], aff = val !== undefined && (mode === "slowing" ? isSlow(val) : val > 0.7);
      g.save(); g.translate(p.cx, p.cy); g.rotate((p.rot * Math.PI) / 180); g.beginPath(); g.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2); g.fillStyle = val === undefined ? "rgba(180,190,200,.3)" : mode === "slowing" ? logCss(val, 0.86) : divergeCss(val, 0.86); g.fill(); g.lineWidth = aff ? 8 : 2; g.strokeStyle = aff ? RED : "rgba(30,60,90,.4)"; g.stroke(); g.restore();
      g.fillStyle = "rgba(255,255,255,.96)"; g.strokeStyle = aff ? RED : "#9fb0c3"; g.lineWidth = aff ? 3 : 1.5; g.beginPath(); g.roundRect(p.cx - 80, p.cy - 34, 160, val === undefined ? 50 : 76, 10); g.fill(); g.stroke();
      g.textAlign = "center"; g.fillStyle = "#173b57"; g.font = "bold 30px system-ui, sans-serif"; g.fillText(r[0].toUpperCase() + r.slice(1), p.cx, p.cy + 6);
      if (val !== undefined) { g.fillStyle = aff ? RED : BLUE; g.font = "600 27px system-ui, sans-serif"; g.fillText(mode === "difference" ? `${val >= 0 ? "+" : ""}${val.toFixed(2)}` : `${aff ? "▲ slowed" : "normal"} ${val.toFixed(2)}`, p.cx, p.cy + 40); } });
    g.restore(); g.fillStyle = INK; font(g, 13, true); g.textAlign = "left"; g.fillText(name, ox, 48); });
  return done("brain2d", "2D brain: healthy against this recording", "Colour = region log(theta/alpha); a red outline and the word 'slowed' mark regions above the cut-off. Right panel: this recording minus healthy controls.", k);
}

async function brain3d(h: RegionVals | null, t: RegionVals | null, d: RegionVals | null, label: string): Promise<ResultImage> {
  const k = canvas(900, 310), g = k.g; title(g, "3D brain with region markers (left side view)");
  const parts = await Promise.all([snapshotBrain(h, "slowing", "left", 560, 420), snapshotBrain(t, "slowing", "left", 560, 420), snapshotBrain(d, "difference", "left", 560, 420)]);
  const names = ["Healthy controls", label, "Difference (this minus healthy)"];
  for (let i = 0; i < 3; i++) { const im = await loadImg(parts[i]); g.drawImage(im, 10 + i * 295, 54, 285, 285 * 420 / 560); g.fillStyle = INK; font(g, 13, true); g.textAlign = "left"; g.fillText(names[i], 10 + i * 295, 48); }
  g.fillStyle = MUTED; font(g, 10); g.fillText("Average adult cortex template. Only the EEG colours differ; it is not the person's own MRI.", 10, 302);
  return done("brain3d", "3D brain with markers", "Same surface for all three. Blue = healthy pattern, orange/red = slowing. Each pin shows the region value and whether it is slowed.", k);
}

function drivers(an: Analysis) {
  const rows = an.drivers.slice(0, 8), k = canvas(760, 70 + Math.max(1, rows.length) * 32), g = k.g; title(g, "What drives the result: probability change when one finding is removed");
  if (!rows.length) { g.fillStyle = MUTED; font(g, 13); g.fillText("No findings were recorded.", 14, 64); return done("drivers", "Drivers", "No findings recorded.", k); }
  const mx = Math.max(0.05, ...rows.map((r) => Math.abs(r.delta[r.topCause]))), x0 = 330, W = 320;
  rows.forEach((r, i) => { const y = 44 + i * 32, v = r.delta[r.topCause], lab = (MODEL.findings.find((f) => f.id === r.findingId)?.label ?? r.findingId); g.fillStyle = INK; font(g, 12); g.textAlign = "right"; g.fillText(lab.length > 44 ? lab.slice(0, 43) + "…" : lab, x0 - 10, y + 15); g.fillStyle = v >= 0 ? BLUE : AMBER; g.fillRect(x0, y, Math.max(2, (Math.abs(v) / mx) * W), 20); g.textAlign = "left"; g.fillStyle = INK; g.fillText(`${r.topCause} ${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)} pts`, x0 + (Math.abs(v) / mx) * W + 8, y + 15); });
  return done("drivers", "What drives the result", "Leave-one-out: how much the most affected cause moves when one finding is taken away.", k);
}

function decision(an: Analysis) {
  const dec = an.decision, k = canvas(900, 330), g = k.g; title(g, "Decision: expected utility of each action, and value of further tests");
  const acts = MODEL.actions.map((a) => ({ label: a.label, u: dec.decision.utilities[a.id], best: a.id === dec.decision.best })), lo = Math.min(...acts.map((a) => a.u), 0), hi = Math.max(...acts.map((a) => a.u), 0), x0 = 190, W = 150;
  const X = (v: number) => x0 + ((v - lo) / (hi - lo || 1)) * W; g.fillStyle = INK; font(g, 12, true); g.textAlign = "left"; g.fillText("Expected utility (points)", 20, 54);
  acts.forEach((a, i) => { const y = 70 + i * 46; g.fillStyle = INK; font(g, 12); g.textAlign = "right"; g.fillText(a.label, x0 - 10, y + 15); g.fillStyle = a.best ? "#15803d" : "#94a3b8"; g.fillRect(Math.min(X(0), X(a.u)), y, Math.max(2, Math.abs(X(a.u) - X(0))), 22); g.fillStyle = INK; g.textAlign = "left"; g.fillText(`${a.u.toFixed(1)}${a.best ? "  (best)" : ""}`, Math.max(X(0), X(a.u)) + 6, y + 15); });
  g.strokeStyle = MUTED; g.beginPath(); g.moveTo(X(0), 62); g.lineTo(X(0), 70 + acts.length * 46); g.stroke();
  const ts = dec.tests.filter((t) => !t.done).slice(0, 6), tlo = Math.min(...ts.map((t) => t.net), 0), thi = Math.max(...ts.map((t) => t.net), 0.01), tx0 = 660, tW = 200, TX = (v: number) => tx0 + ((v - tlo) / (thi - tlo || 1)) * tW;
  g.fillStyle = INK; font(g, 12, true); g.textAlign = "left"; g.fillText("Net value of one more test (points)", 440, 54);
  ts.forEach((t, i) => { const y = 70 + i * 40; g.fillStyle = INK; font(g, 11); g.textAlign = "right"; g.fillText(`${t.label.length > 22 ? t.label.slice(0, 21) + "…" : t.label} (${t.net.toFixed(1)})`, tx0 - 8, y + 14); g.fillStyle = t.net > 0 ? "#15803d" : "#94a3b8"; g.fillRect(Math.min(TX(0), TX(t.net)), y, Math.max(2, Math.abs(TX(t.net) - TX(0))), 18); });
  g.fillStyle = MUTED; font(g, 11); g.textAlign = "left"; g.fillText(`EVPI (perfect information) = ${dec.evpi.toFixed(2)} points. A test is worth doing only if its net value is above zero.`, 20, k.h - 12);
  return done("decision", "Decision and value of further tests", "Green = best action / test worth its cost. Net value = expected gain minus cost, radiation and travel.", k);
}

/** Builds every result picture of the report. 3D pictures need WebGL; if it is missing they are skipped. */
export async function buildResultImages(s: ScreeningSession, an: Analysis, ref: RefSubject[] | undefined): Promise<ResultImage[]> {
  const out: ResultImage[] = [posterior(an), eegTrace(s), bands(s), scalp(s), drivers(an), decision(an)];
  const h = groupMeans(ref, "control"), e = s.eegStats;
  const t: RegionVals | null = e.regionThetaAlpha ? (Object.fromEntries(REGIONS.map((r) => [r, Math.log(e.regionThetaAlpha![r])])) as RegionVals) : null;
  const d: RegionVals | null = h && t ? (Object.fromEntries(REGIONS.map((r) => [r, t[r] - h[r]])) as RegionVals) : null;
  const label = s.sampleSubjectId ? `This recording (${s.sampleSubjectId})` : "This recording";
  if (h) { try { out.push(await brain2d(h, t, d, label)); } catch { /* skip */ } try { out.push(await brain3d(h, t, d, label)); } catch { /* WebGL missing: skip */ } }
  const order = ["posterior", "eeg", "bands", "scalp", "brain2d", "brain3d", "drivers", "decision"];
  return out.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}
