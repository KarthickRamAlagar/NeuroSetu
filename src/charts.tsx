import type { RegionValues } from "./types";
import { REGIONS } from "./types";
import { REGION_EDGES } from "./engine/mrfEngine";

const INK = "#1f2937", MUTED = "#6b7280", GRID = "#e5e7eb", BLUE = "#1d4f91", AMBER = "#b45309";

/** Simple line chart. Thin lines, light grid, direct labels, optional reference lines. */
export function LineChart({ series, hLines = [], yDomain, height = 170, yLabel, xLabel }: {
  series: { name: string; color: string; points: [number, number][]; dash?: string }[]; hLines?: { y: number; label: string }[]; yDomain: [number, number]; height?: number; yLabel: string; xLabel: string;
}) {
  const W = 520, H = height, L = 44, R = 10, T = 10, B = 32;
  const xs = series.flatMap((s) => s.points.map((p) => p[0])), x1 = Math.max(10, ...xs, 1);
  const X = (x: number) => L + (x / x1) * (W - L - R), Y = (y: number) => T + (1 - (y - yDomain[0]) / (yDomain[1] - yDomain[0])) * (H - T - B);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => yDomain[0] + f * (yDomain[1] - yDomain[0]));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${yLabel} over ${xLabel}`} className="chart">
      {ticks.map((t, i) => <g key={i}><line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} stroke={GRID} /><text x={L - 6} y={Y(t) + 3} textAnchor="end" fontSize="10" fill={MUTED}>{t.toFixed(yDomain[1] - yDomain[0] > 3 ? 1 : 2)}</text></g>)}
      {hLines.map((h) => <g key={h.label}><line x1={L} x2={W - R} y1={Y(h.y)} y2={Y(h.y)} stroke={AMBER} strokeDasharray="4 3" /><text x={W - R - 2} y={Y(h.y) - 4} textAnchor="end" fontSize="10" fill={AMBER}>{h.label}</text></g>)}
      {series.map((s) => s.points.length > 0 && <polyline key={s.name} fill="none" stroke={s.color} strokeWidth="1.8" strokeDasharray={s.dash} strokeLinejoin="round" points={s.points.map(([x, y]) => `${X(x)},${Y(Math.min(yDomain[1], Math.max(yDomain[0], y)))}`).join(" ")} />)}
      {series.map((s) => { const p = s.points[s.points.length - 1]; return p ? <circle key={s.name} cx={X(p[0])} cy={Y(Math.min(yDomain[1], Math.max(yDomain[0], p[1])))} r="3.5" fill={s.color} stroke="#fff" strokeWidth="1.5" /> : null; })}
      <text x={L} y={H - 8} fontSize="10" fill={MUTED}>{xLabel}</text><text x={12} y={T + 8} fontSize="10" fill={MUTED} transform={`rotate(-90 12 ${T + 8})`} textAnchor="end">{yLabel}</text>
      <text x={W - R} y={H - 8} textAnchor="end" fontSize="10" fill={MUTED}>0 – {x1} s</text>
    </svg>
  );
}

/** Horizontal bars with a 90% whisker and the numbers written out, so colour is never the only cue. */
export function ProbBars({ rows, height = 28 }: { rows: { label: string; mean: number; lo: number; hi: number; muted?: boolean }[]; height?: number }) {
  const W = 560, L = 128, R = 120, H = rows.length * height + 22, X = (p: number) => L + p * (W - L - R);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Posterior probability of each cause with 90% range" className="chart">
      {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t}><line x1={X(t)} x2={X(t)} y1={4} y2={H - 18} stroke={GRID} /><text x={X(t)} y={H - 5} textAnchor="middle" fontSize="10" fill={MUTED}>{t * 100}%</text></g>)}
      {rows.map((r, i) => { const cy = 4 + i * height + height / 2; return (
        <g key={r.label}>
          <text x={L - 8} y={cy + 4} textAnchor="end" fontSize="12" fill={INK}>{r.label}</text>
          <rect x={X(0)} y={cy - 7} width={Math.max(1, X(r.mean) - X(0))} height="14" rx="3" fill={r.muted ? "#94a3b8" : BLUE} />
          <line x1={X(r.lo)} x2={X(r.hi)} y1={cy} y2={cy} stroke={INK} strokeWidth="1.4" /><line x1={X(r.lo)} x2={X(r.lo)} y1={cy - 5} y2={cy + 5} stroke={INK} strokeWidth="1.4" /><line x1={X(r.hi)} x2={X(r.hi)} y1={cy - 5} y2={cy + 5} stroke={INK} strokeWidth="1.4" />
          <text x={W - R + 8} y={cy + 4} fontSize="12" fill={INK}>{(r.mean * 100).toFixed(1)}%  <tspan fill={MUTED} fontSize="10.5">({(r.lo * 100).toFixed(0)}–{(r.hi * 100).toFixed(0)})</tspan></text>
        </g>); })}
    </svg>
  );
}

/** Diverging colour: negative = blue, zero = light grey, positive = amber. Numbers are always printed inside the node. */
export function zColour(z: number): string {
  const t = Math.max(-3, Math.min(3, z)) / 3, mix = (a: number[], b: number[], f: number) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
  const mid = [243, 244, 246], cool = [96, 140, 200], warm = [214, 120, 40];
  const c = t >= 0 ? mix(mid, warm, t) : mix(mid, cool, -t);
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
const POS: Record<string, [number, number]> = { frontal: [100, 32], central: [100, 86], temporal: [38, 86], parietal: [100, 140], occipital: [100, 192] };
/** Top-view scalp: five region nodes joined by the undirected MRF edges. */
export function ScalpMap({ z, title }: { z: RegionValues | null; title: string }) {
  return (
    <figure className="scalp">
      <svg viewBox="0 0 200 224" role="img" aria-label={title}>
        <ellipse cx="100" cy="112" rx="88" ry="104" fill="#fff" stroke="#9ca3af" strokeWidth="1.4" /><path d="M92 8 L100 -2 L108 8" fill="none" stroke="#9ca3af" strokeWidth="1.4" />
        {REGION_EDGES.map(([a, b], i) => { const p = POS[REGIONS[a]], q = POS[REGIONS[b]]; return <line key={i} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke="#9ca3af" strokeWidth="1.3" />; })}
        {REGIONS.map((r) => { const [x, y] = POS[r]; return (
          <g key={r}><circle cx={x} cy={y} r="22" fill={z ? zColour(z[r]) : "#f3f4f6"} stroke="#4b5563" strokeWidth="1.2" />
            <text x={x} y={y + 1} textAnchor="middle" fontSize="12" fontWeight="600" fill={INK}>{z ? z[r].toFixed(1) : "–"}</text>
            <text x={x} y={y + 13} textAnchor="middle" fontSize="8" fill={INK}>{r}</text></g>); })}
      </svg>
      <figcaption>{title}</figcaption>
    </figure>
  );
}

export function BandBars({ rel }: { rel: { label: string; value: number }[] }) {
  return (
    <div className="bands">{rel.map((b) => (
      <div key={b.label} className="band-row"><span className="band-name">{b.label}</span><span className="band-track"><span className="band-fill" style={{ width: `${Math.max(1, b.value * 100)}%` }} /></span><span className="band-val">{(b.value * 100).toFixed(1)}%</span></div>
    ))}</div>
  );
}

/** Directed graph: causes on the left, findings on the right, every finding has all four causes as parents. Filled = known, outline = unknown. */
export function DagView({ causes, findings }: { causes: { id: string; p: number }[]; findings: { id: string; label: string; state: "present" | "absent" | "soft" | "unknown"; q?: number }[] }) {
  const W = 540, rowH = 40, H = Math.max(causes.length, findings.length) * rowH + 16;
  const cy = (i: number, n: number) => 8 + (H - 16) * ((i + 0.5) / n), cw = 130, fx = 300, fw = 236;
  const tag = (f: { state: string; q?: number }) => (f.state === "soft" ? ` ~${((f.q ?? 0) * 100).toFixed(0)}%` : f.state === "absent" ? " (no)" : f.state === "present" ? " (yes)" : " (?)");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Directed Bayesian network: four causes point to each finding" className="chart">
      {causes.flatMap((c, i) => findings.map((f, j) => <line key={`${c.id}-${f.id}`} x1={4 + cw} y1={cy(i, causes.length)} x2={fx} y2={cy(j, findings.length)} stroke={f.state === "unknown" ? "#e5e7eb" : "#9ca3af"} strokeWidth="1" />))}
      {causes.map((c, i) => <g key={c.id}><rect x={4} y={cy(i, causes.length) - 15} width={cw} height="30" rx="6" fill="#eaf1fb" stroke={BLUE} /><text x={4 + cw / 2} y={cy(i, causes.length) + 4} textAnchor="middle" fontSize="13" fill={INK}>{c.id} · {(c.p * 100).toFixed(0)}%</text></g>)}
      {findings.map((f, j) => { const known = f.state !== "unknown"; const t = f.label.length > 30 ? f.label.slice(0, 29) + "…" : f.label; return (
        <g key={f.id}><rect x={fx} y={cy(j, findings.length) - 15} width={fw} height="30" rx="15" fill={known ? (f.state === "absent" ? "#e5e7eb" : "#dbeafe") : "#fff"} stroke={known ? INK : "#9ca3af"} strokeDasharray={known ? undefined : "3 3"} />
          <text x={fx + fw / 2} y={cy(j, findings.length) + 4} textAnchor="middle" fontSize="11.5" fill={INK}>{t}{tag(f)}</text></g>); })}
    </svg>
  );
}

/** Influence diagram: chance nodes (cause C, evidence E), one decision D, one utility U. */
export function InfluenceDiagram() {
  const arrow = (x1: number, y1: number, x2: number, y2: number) => <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#4b5563" strokeWidth="1.5" markerEnd="url(#ah)" />;
  return (
    <svg viewBox="0 0 560 150" role="img" aria-label="Influence diagram: cause C and evidence E are chance nodes, D is the decision, U is the utility" className="chart">
      <defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#4b5563" /></marker></defs>
      <ellipse cx="70" cy="40" rx="58" ry="24" fill="#eaf1fb" stroke={BLUE} /><text x="70" y="38" textAnchor="middle" fontSize="12" fill={INK}>C: cause</text><text x="70" y="52" textAnchor="middle" fontSize="9.5" fill={MUTED}>chance</text>
      <ellipse cx="70" cy="112" rx="58" ry="24" fill="#eaf1fb" stroke={BLUE} /><text x="70" y="110" textAnchor="middle" fontSize="12" fill={INK}>E: evidence</text><text x="70" y="124" textAnchor="middle" fontSize="9.5" fill={MUTED}>chance</text>
      <rect x="225" y="88" width="170" height="48" rx="4" fill="#fef3c7" stroke={AMBER} /><text x="310" y="108" textAnchor="middle" fontSize="12" fill={INK}>D: action</text><text x="310" y="123" textAnchor="middle" fontSize="9" fill={MUTED}>monitor · basic tests · refer</text>
      <polygon points="490,28 540,64 490,100 440,64" fill="#dcfce7" stroke="#15803d" /><text x="490" y="62" textAnchor="middle" fontSize="12" fill={INK}>U</text><text x="490" y="76" textAnchor="middle" fontSize="9.5" fill={MUTED}>utility</text>
      {arrow(70, 64, 70, 88)}{arrow(128, 112, 225, 112)}{arrow(395, 100, 452, 82)}{arrow(128, 36, 442, 52)}
    </svg>
  );
}
