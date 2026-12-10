import { useEffect, useMemo, useRef, useState } from "react";
import { REGIONS, type Region } from "./types";
import { SLOW_CUT_LOG } from "./engine/tables";

export type RegionLog = Record<Region, number> | null;

/** Blue below the slowing cut-off, near-white at the cut-off, orange above it. Returns [r,g,b]. */
export function logRgb(v: number): [number, number, number] {
  // Stronger scale: full blue 1.2 log-units below the cut-off (healthy controls sit at -1.2 to -2.1), full orange 0.9 above it (AD sits at -0.2 to +0.4).
  const t = v >= SLOW_CUT_LOG ? Math.min(1, (v - SLOW_CUT_LOG) / 0.9) : -Math.min(1, (SLOW_CUT_LOG - v) / 1.2);
  const mid = [247, 247, 243], cool = [37, 99, 200], warm = [220, 70, 20];
  const a = t >= 0 ? warm : cool, f = Math.abs(t);
  return [0, 1, 2].map((i) => Math.round(mid[i] + (a[i] - mid[i]) * f)) as [number, number, number];
}
/** Difference colour: blue (lower than healthy) - white - orange (higher). Full colour at 1.4 log units. */
export function divergeRgb(d: number): [number, number, number] {
  const t = Math.max(-1, Math.min(1, d / 1.4)), mid = [247, 247, 243], a = t >= 0 ? [220, 70, 20] : [37, 99, 200], f = Math.abs(t);
  return [0, 1, 2].map((i) => Math.round(mid[i] + (a[i] - mid[i]) * f)) as [number, number, number];
}
export const divergeCss = (d: number, a = 1) => { const [r, g, b] = divergeRgb(d); return `rgba(${r},${g},${b},${a})`; };
export const isSlow = (v: number) => v > SLOW_CUT_LOG;
export const logCss = (v: number, a = 1) => { const [r, g, b] = logRgb(v); return `rgba(${r},${g},${b},${a})`; };
export const statusOf = (ratio: number) => (ratio > 0.6 ? "Slowing above cut-off" : ratio > 0.45 ? "Near cut-off" : "Below cut-off");

export function Legend() {
  return (
    <div className="legend"><b>log(theta/alpha)</b>
      <span className="ramp" style={{ background: `linear-gradient(90deg,${logCss(SLOW_CUT_LOG - 1.2)},${logCss(SLOW_CUT_LOG)},${logCss(SLOW_CUT_LOG + 0.9)})` }} />
      <span className="ends"><small>healthy (alpha-dominant)</small><small>cut {SLOW_CUT_LOG.toFixed(2)}</small><small>slowing (affected)</small></span></div>
  );
}

/** Lateral brain illustration with five region patches. Front of the brain is on the left. Patch colour = region log ratio. */
const PATCH: Record<Region, { cx: number; cy: number; rx: number; ry: number; rot: number }> = {
  frontal: { cx: 250, cy: 230, rx: 150, ry: 150, rot: 0 },
  central: { cx: 450, cy: 130, rx: 90, ry: 120, rot: -12 },
  parietal: { cx: 610, cy: 190, rx: 105, ry: 140, rot: 10 },
  occipital: { cx: 770, cy: 300, rx: 70, ry: 120, rot: 0 },
  temporal: { cx: 470, cy: 385, rx: 170, ry: 60, rot: -10 },
};
export const PATCH2D = PATCH;
/** Lateral brain with five region patches. mode "slowing": colour = region log ratio, affected (above cut-off) regions get a thick red outline and a tag. mode "difference": colour = difference from healthy. */
export function Brain2D({ logs, selected, onSelect, mode = "slowing", title, sub }: { logs: RegionLog; selected: Region | null; onSelect: (r: Region) => void; mode?: "slowing" | "difference"; title?: string; sub?: string }) {
  const nAff = logs ? REGIONS.filter((r) => (mode === "slowing" ? isSlow(logs[r]) : logs[r] > 0.7)).length : 0;
  return (
    <figure className="brain-panel2d">
      {title && <figcaption><b>{title}</b>{sub && <small>{sub}</small>}</figcaption>}
      <svg viewBox="0 0 900 623" className="brain2d" role="img" aria-label={`${title ?? "Lateral brain"}: five coloured regions; front of the brain is on the left`}>
        <image href="./assets/brain_lateral.png" width="900" height="623" />
        {REGIONS.map((r) => { const p = PATCH[r], v = logs?.[r], aff = v !== undefined && (mode === "slowing" ? isSlow(v) : v > 0.7); return (
          <g key={r} onClick={() => onSelect(r)} style={{ cursor: "pointer" }}>
            <ellipse cx={p.cx} cy={p.cy} rx={p.rx} ry={p.ry} transform={`rotate(${p.rot} ${p.cx} ${p.cy})`} fill={v === undefined ? "rgba(180,190,200,.25)" : mode === "slowing" ? logCss(v, 0.86) : divergeCss(v, 0.86)} stroke={selected === r ? "#1d4f91" : aff ? "#b91c1c" : "rgba(30,60,90,.4)"} strokeWidth={selected === r ? 7 : aff ? 8 : 2} strokeDasharray={aff || selected === r ? "" : "8 6"} />
            <g transform={`translate(${p.cx} ${p.cy})`}>
              <rect x="-80" y="-34" width="160" height={v === undefined ? 50 : 76} rx="10" fill="#fff" stroke={aff ? "#b91c1c" : "#9fb0c3"} strokeWidth={aff ? 3 : 1.5} opacity=".96" />
              <text textAnchor="middle" y="-4" fontSize="30" fontWeight="650" fill="#173b57">{r[0].toUpperCase() + r.slice(1)}</text>
              {v !== undefined && <text textAnchor="middle" y="30" fontSize="27" fontWeight="600" fill={aff ? "#b91c1c" : "#1d4f91"}>{mode === "difference" ? `${v >= 0 ? "+" : ""}${v.toFixed(2)}` : `${aff ? "▲ slowed" : "normal"} ${v.toFixed(2)}`}</text>}
            </g>
          </g>); })}
      </svg>
      {logs && <div className={`brain-badge ${nAff ? "bad" : "ok"}`}>{nAff ? `${nAff} of 5 regions ${mode === "slowing" ? "above the slowing cut-off" : "clearly higher than healthy"}` : mode === "slowing" ? "All 5 regions below the cut-off (healthy pattern)" : "No region clearly different from healthy"}</div>}
    </figure>
  );
}

/** Schematic 3D brain: a shaded point surface you can turn with the mouse or finger. It never moves by itself. Not an MRI model. */
type Pt = { x: number; y: number; z: number; nx: number; ny: number; nz: number; r: Region | null };
function buildPoints(): Pt[] {
  const pts: Pt[] = [], N = 6500, ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const yy = 1 - (i / (N - 1)) * 2, rad = Math.sqrt(1 - yy * yy), th = i * ga;
    const x = Math.cos(th) * rad, y = yy, z = Math.sin(th) * rad;           // unit sphere: x side, y up, z back(+)/front(-)
    const g = 1 + 0.05 * Math.sin(9 * x + 5 * y) * Math.cos(7 * z + 3 * y) + 0.035 * Math.sin(13 * z + 11 * x);   // gyri-like ripple
    let X = x * g * 0.8, Y = y * g * 0.7, Z = z * g * 1.0;
    if (Y < -0.18) Y = -0.18 - (-0.18 - Y) * 0.5;                            // flatter base
    if (Y > 0.3 && Math.abs(X) < 0.07) Y -= 0.09 * (1 - Math.abs(X) / 0.07);  // longitudinal fissure
    if (Y < 0.05 && Y > -0.3 && Math.abs(X) > 0.45 && Z > -0.45 && Z < 0.45) X *= 1.1;   // temporal lobe bulge
    const u = Z, v = Y / 0.7; let r: Region;
    if (v < 0.05 && u > -0.5 && u < 0.6 && Math.abs(X) > 0.35) r = "temporal";
    else if (u < -0.3) r = "frontal"; else if (u < 0.12) r = "central"; else if (u < 0.62) r = "parietal"; else r = "occipital";
    pts.push({ x: X, y: Y, z: Z, nx: x, ny: y, nz: z, r });
  }
  for (let i = 0; i < 700; i++) {                                           // cerebellum, grey (not part of the five regions)
    const yy = 1 - (i / 699) * 2, rad = Math.sqrt(1 - yy * yy), th = i * ga;
    const x = Math.cos(th) * rad, y = yy, z = Math.sin(th) * rad;
    pts.push({ x: x * 0.42, y: -0.5 + y * 0.2, z: 0.72 + z * 0.3, nx: x, ny: y, nz: z, r: null });
  }
  return pts;
}

export function Brain3D({ logs, selected }: { logs: RegionLog; selected: Region | null }) {
  const ref = useRef<HTMLCanvasElement>(null), pts = useMemo(buildPoints, []);
  const [view, setView] = useState({ yaw: 1.07, pitch: 0.12, zoom: 1 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return; const dpr = window.devicePixelRatio || 1, W = 560, H = 400;
    c.width = W * dpr; c.height = H * dpr; const g = c.getContext("2d")!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch), S = 190 * view.zoom;
    const L = [-0.4, 0.6, 0.7];                                              // light direction (toward the viewer's upper left)
    const proj = pts.map((p) => {
      const x1 = p.x * cy + p.z * sy, z1 = -p.x * sy + p.z * cy, y2 = p.y * cp - z1 * sp, z2 = p.y * sp + z1 * cp;
      const nx1 = p.nx * cy + p.nz * sy, nz1 = -p.nx * sy + p.nz * cy, ny2 = p.ny * cp - nz1 * sp, nz2 = p.ny * sp + nz1 * cp;
      return { px: W / 2 + x1 * S, py: H / 2 - y2 * S, d: z2, lit: Math.max(0, (nx1 * L[0] + ny2 * L[1] + nz2 * L[2])), vis: nz2, p };
    }).filter((q) => q.vis > -0.25).sort((a, b) => a.d - b.d);   // keep surface facing the viewer only
    for (const q of proj) {
      const shade = 0.5 + 0.5 * q.lit, base = q.p.r ? (logs ? logRgb(logs[q.p.r]) : ([190, 198, 208] as [number, number, number])) : ([150, 140, 135] as [number, number, number]);
      const dim = selected && q.p.r !== selected ? 0.35 : 1;
      g.fillStyle = `rgba(${Math.round(base[0] * shade)},${Math.round(base[1] * shade)},${Math.round(base[2] * shade)},${dim})`;
      g.beginPath(); g.arc(q.px, q.py, 4.6 * view.zoom, 0, 6.2832); g.fill();
    }
    g.fillStyle = "#475569"; g.font = "12px system-ui"; g.fillText("Schematic shape, not an MRI.", 10, H - 10);
  }, [view, logs, selected, pts]);
  const down = (e: React.PointerEvent) => { drag.current = { x: e.clientX, y: e.clientY }; (e.target as HTMLElement).setPointerCapture(e.pointerId); };
  const move = (e: React.PointerEvent) => { if (!drag.current) return; const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y; drag.current = { x: e.clientX, y: e.clientY }; setView((v) => ({ ...v, yaw: v.yaw + dx * 0.012, pitch: Math.max(-1.3, Math.min(1.3, v.pitch + dy * 0.012)) })); };
  const preset = (yaw: number, pitch: number) => setView((v) => ({ ...v, yaw, pitch }));
  return (
    <div>
      <canvas ref={ref} className="brain3d" style={{ width: "100%", maxWidth: 560, aspectRatio: "560/400", touchAction: "none", cursor: "grab" }} onPointerDown={down} onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)} role="img" aria-label="Schematic 3D brain. Drag to turn it." data-testid="brain3d" />
      <div className="row" style={{ marginTop: 6 }}>
        <button onClick={() => preset(Math.PI / 2 + 0.0, 0.0)}>Left side</button><button onClick={() => preset(0, 1.25)}>Top</button><button onClick={() => preset(-Math.PI / 2, 0)}>Right side</button><button onClick={() => setView({ yaw: 1.07, pitch: 0.12, zoom: 1 })}>Reset</button>
        <label style={{ margin: 0 }} htmlFor="zm">Zoom</label><input id="zm" type="range" min="0.6" max="1.6" step="0.05" value={view.zoom} onChange={(e) => setView((v) => ({ ...v, zoom: Number(e.target.value) }))} style={{ width: 120 }} />
        <small className="muted">Drag to turn. It does not move by itself.</small>
      </div>
    </div>
  );
}
