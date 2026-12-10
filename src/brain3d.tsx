import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { REGIONS, type Region } from "./types";
import { logRgb, divergeRgb, isSlow } from "./brainViews";

/** Real cortical surface: FreeSurfer fsaverage5 pial mesh (average adult brain template), both hemispheres. */
export interface Mesh { pos: Float32Array; idx: Uint32Array; sulc: Float32Array; region: Uint8Array; nbr: Uint32Array[]; }
let meshPromise: Promise<Mesh> | null = null;
export function loadMesh(): Promise<Mesh> {
  meshPromise ??= (async () => {
    const get = async (f: string) => (await fetch(`./data/brain/${f}`)).arrayBuffer();
    const [p, i, s, r] = await Promise.all([get("pos.f32"), get("idx.u32"), get("sulc.f32"), get("region.u8")]);
    const m: Mesh = { pos: new Float32Array(p), idx: new Uint32Array(i), sulc: new Float32Array(s), region: new Uint8Array(r), nbr: [] };
    const n = m.region.length, sets: Set<number>[] = Array.from({ length: n }, () => new Set());
    for (let f = 0; f < m.idx.length; f += 3) { const a = m.idx[f], b = m.idx[f + 1], c = m.idx[f + 2]; sets[a].add(b).add(c); sets[b].add(a).add(c); sets[c].add(a).add(b); }
    m.nbr = sets.map((x) => Uint32Array.from(x));
    return m;
  })().catch((e) => { meshPromise = null; throw e; });
  return meshPromise;
}

export type RegionVals = Record<Region, number>;
export type Mode = "slowing" | "difference";

const diverge = divergeRgb;

/** Smooth the per-region value over the surface so colours blend across region borders. */
function vertexValues(m: Mesh, v: RegionVals): Float32Array {
  const n = m.region.length; let a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = v[REGIONS[m.region[i]]];
  for (let it = 0; it < 14; it++) { for (let i = 0; i < n; i++) { const nb = m.nbr[i]; let s = a[i] * 2; for (let k = 0; k < nb.length; k++) s += a[nb[k]]; b[i] = s / (nb.length + 2); } [a, b] = [b, a]; }
  return a;
}

function paint(geo: THREE.BufferGeometry, m: Mesh, vals: RegionVals | null, mode: Mode) {
  const n = m.region.length, col = new Float32Array(n * 3), vv = vals ? vertexValues(m, vals) : null;
  for (let i = 0; i < n; i++) {
    const g = 0.80 - 0.10 * Math.max(-1.2, Math.min(1.2, m.sulc[i])) / 1.2, base = [g, g * 0.97, g * 0.95];   // gyri light, sulci a little darker
    let c = base;
    if (vv) { const [r, gg, b] = mode === "slowing" ? logRgb(vv[i]) : diverge(vv[i]); c = [base[0] * 0.12 + (r / 255) * 0.88, base[1] * 0.12 + (gg / 255) * 0.88, base[2] * 0.12 + (b / 255) * 0.88]; }
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
}


/* ---- region markers: one pin and one label per region and hemisphere, drawn on the lateral surface ---- */
export interface Anchor { region: Region; p: THREE.Vector3; n: THREE.Vector3 }
export function computeAnchors(m: Mesh, pos: Float32Array, nrm: ArrayLike<number>): Anchor[] {
  const out: Anchor[] = [];
  for (let r = 0; r < REGIONS.length; r++) for (const sign of [-1, 1]) {
    let maxX = 0, cy = 0, cz = 0, k = 0;
    for (let i = 0; i < m.region.length; i++) if (m.region[i] === r && Math.sign(pos[i * 3]) === sign) { maxX = Math.max(maxX, Math.abs(pos[i * 3])); cy += pos[i * 3 + 1]; cz += pos[i * 3 + 2]; k++; }
    if (!k) continue; cy /= k; cz /= k;
    let best = -1, bd = 1e18;
    for (let i = 0; i < m.region.length; i++) if (m.region[i] === r && Math.sign(pos[i * 3]) === sign && Math.abs(pos[i * 3]) > 0.55 * maxX) { const d = (pos[i * 3 + 1] - cy) ** 2 + (pos[i * 3 + 2] - cz) ** 2; if (d < bd) { bd = d; best = i; } }
    if (best >= 0) out.push({ region: REGIONS[r], p: new THREE.Vector3(pos[best * 3], pos[best * 3 + 1], pos[best * 3 + 2]), n: new THREE.Vector3(nrm[best * 3], nrm[best * 3 + 1], nrm[best * 3 + 2]) });
  }
  return out;
}
function drawLabel(cv: HTMLCanvasElement, region: Region, v: number | undefined, mode: Mode) {
  const g = cv.getContext("2d")!; g.clearRect(0, 0, cv.width, cv.height);
  const aff = v !== undefined && (mode === "slowing" ? isSlow(v) : v > 0.7), col = aff ? "#b91c1c" : "#1d4f91";
  g.fillStyle = "rgba(255,255,255,.95)"; g.strokeStyle = col; g.lineWidth = aff ? 6 : 3;
  const w = cv.width, h = cv.height, r = 22; g.beginPath(); g.moveTo(r, 3); g.arcTo(w - 3, 3, w - 3, h - 3, r); g.arcTo(w - 3, h - 3, 3, h - 3, r); g.arcTo(3, h - 3, 3, 3, r); g.arcTo(3, 3, w - 3, 3, r); g.closePath(); g.fill(); g.stroke();
  g.textAlign = "center"; g.fillStyle = "#173b57"; g.font = "bold 40px system-ui, sans-serif"; g.fillText(region[0].toUpperCase() + region.slice(1), w / 2, 48);
  g.fillStyle = col; g.font = "bold 36px system-ui, sans-serif";
  const t = v === undefined ? "–" : mode === "difference" ? `${v >= 0 ? "+" : ""}${v.toFixed(2)}` : `${aff ? "▲ slowed " : "normal "}${v.toFixed(2)}`;
  g.fillText(t, w / 2, 94);
}
export interface Markers { group: THREE.Group; update: (vals: RegionVals | null, mode: Mode) => void }
export function makeMarkers(anchors: Anchor[]): Markers {
  const group = new THREE.Group(), items = anchors.map((a) => {
    const cv = document.createElement("canvas"); cv.width = 300; cv.height = 112; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true }));
    sp.scale.set(40, 15, 1); sp.position.copy(a.p).addScaledVector(a.n, 27); sp.renderOrder = 5;
    const pin = new THREE.Mesh(new THREE.SphereGeometry(3.2, 12, 12), new THREE.MeshBasicMaterial({ color: 0x1d4f91 })); pin.position.copy(a.p).addScaledVector(a.n, 1.5);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a.p.clone().addScaledVector(a.n, 1.5), a.p.clone().addScaledVector(a.n, 22)]), new THREE.LineBasicMaterial({ color: 0x334155 }));
    group.add(sp, pin, line); return { a, cv, tex, pin };
  });
  return { group, update: (vals, mode) => items.forEach((it) => { const v = vals?.[it.a.region]; drawLabel(it.cv, it.a.region, v, mode); it.tex.needsUpdate = true; const aff = v !== undefined && (mode === "slowing" ? isSlow(v) : v > 0.7); (it.pin.material as THREE.MeshBasicMaterial).color.set(v === undefined ? 0x94a3b8 : aff ? 0xb91c1c : 0x1d4f91); }) };
}

export type ViewName = "left" | "right" | "top" | "front" | "back";
const VIEW_POS: Record<ViewName, [number, number, number]> = { left: [-1, 0.05, 0], right: [1, 0.05, 0], top: [0, 1, 0.001], front: [0, 0.05, -1], back: [0, 0.05, 1] };

export interface Sync { listeners: Set<(p: THREE.Vector3, u: THREE.Vector3) => void>; }
export const newSync = (): Sync => ({ listeners: new Set() });

export function BrainView({ vals, mode, title, sub, sync, view, resetKey, testId }: { vals: RegionVals | null; mode: Mode; title: string; sub?: string; sync: Sync; view: ViewName; resetKey: number; testId?: string }) {
  const host = useRef<HTMLDivElement>(null), st = useRef<{ mk: Markers; geo: THREE.BufferGeometry; mesh: Mesh; cam: THREE.PerspectiveCamera; ctl: OrbitControls; setView: (v: ViewName) => void } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const nAff = vals ? REGIONS.filter((r) => (mode === "slowing" ? isSlow(vals[r]) : vals[r] > 0.7)).length : 0;
  useEffect(() => {
    let dead = false, raf = 0, renderer: THREE.WebGLRenderer | null = null, ro: ResizeObserver | null = null, unsub: (() => void) | null = null;
    (async () => {
      try {
        const m = await loadMesh(); if (dead || !host.current) return;
        const el = host.current, W = () => el.clientWidth || 300, H = () => el.clientHeight || 300;
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(W(), H()); el.appendChild(renderer.domElement);
        const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, W() / H(), 1, 2000);
        const geo = new THREE.BufferGeometry(), pos = new Float32Array(m.pos.length);
        for (let i = 0; i < m.pos.length; i += 3) { pos[i] = m.pos[i]; pos[i + 1] = m.pos[i + 2]; pos[i + 2] = -m.pos[i + 1]; }   // x = side, y = up, -z = front
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setIndex(new THREE.BufferAttribute(m.idx, 1)); geo.computeVertexNormals(); paint(geo, m, null, "slowing");
        scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.0, flatShading: false })));
        const mk = makeMarkers(computeAnchors(m, pos, geo.attributes.normal.array)); scene.add(mk.group);
        scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 0.85)); const dl = new THREE.DirectionalLight(0xffffff, 0.9); scene.add(dl); const dl2 = new THREE.DirectionalLight(0xffffff, 0.35); scene.add(dl2);
        const ctl = new OrbitControls(cam, renderer.domElement); ctl.enablePan = false; ctl.enableDamping = false; ctl.minDistance = 150; ctl.maxDistance = 600;
        const D = 380, setView = (v: ViewName) => { const p = VIEW_POS[v]; cam.position.set(p[0] * D, p[1] * D, p[2] * D); cam.up.set(0, 1, 0); if (v === "top") cam.up.set(0, 0, -1); ctl.target.set(0, 0, 0); ctl.update(); };
        setView(view); let applying = false;
        const light = () => { dl.position.copy(cam.position).add(new THREE.Vector3(-120, 160, 60)); dl2.position.copy(cam.position).add(new THREE.Vector3(150, -50, 40)); };
        ctl.addEventListener("change", () => { light(); if (!applying) sync.listeners.forEach((f) => f(cam.position, cam.up)); });
        const on = (p: THREE.Vector3, u: THREE.Vector3) => { applying = true; cam.position.copy(p); cam.up.copy(u); ctl.update(); light(); applying = false; };
        sync.listeners.add(on); unsub = () => sync.listeners.delete(on);
        const draw = () => { renderer!.render(scene, cam); raf = requestAnimationFrame(draw); }; draw();
        ro = new ResizeObserver(() => { renderer!.setSize(W(), H()); cam.aspect = W() / H(); cam.updateProjectionMatrix(); }); ro.observe(el);
        st.current = { mk, geo, mesh: m, cam, ctl, setView }; light(); paint(geo, m, vals, mode); mk.update(vals, mode);
      } catch (e) { if (!dead) setErr(String((e as Error).message ?? e)); }
    })();
    return () => { dead = true; cancelAnimationFrame(raf); unsub?.(); ro?.disconnect(); if (renderer) { renderer.dispose(); renderer.domElement.remove(); } st.current = null; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { const s = st.current; if (s) { paint(s.geo, s.mesh, vals, mode); (s.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true; s.mk.update(vals, mode); } }, [vals, mode]);
  useEffect(() => { st.current?.setView(view); }, [view, resetKey]);
  return (
    <figure className="brain-panel" data-testid={testId}>
      <figcaption><b>{title}</b>{sub && <small>{sub}</small>}{vals && <span className={`brain-badge ${nAff ? "bad" : "ok"}`}>{mode === "slowing" ? (nAff ? `${nAff} of 5 regions slowed` : "no region slowed") : (nAff ? `${nAff} of 5 regions clearly higher` : "no clear difference")}</span>}</figcaption>
      <div ref={host} className="brain-host" role="img" aria-label={`${title}. Drag to rotate.`} />
      {err && <div className="callout bad">3D view needs WebGL: {err}</div>}
    </figure>
  );
}

/** Offscreen picture of the brain for the report: same colours and labels as the on-screen 3D view. Returns a PNG data URL. */
export async function snapshotBrain(vals: RegionVals | null, mode: Mode, view: ViewName, W = 640, H = 520): Promise<string> {
  const m = await loadMesh(), renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
  try {
    renderer.setSize(W, H); renderer.setPixelRatio(1); renderer.setClearColor(0xffffff, 1);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, W / H, 1, 2000), geo = new THREE.BufferGeometry(), pos = new Float32Array(m.pos.length);
    for (let i = 0; i < m.pos.length; i += 3) { pos[i] = m.pos[i]; pos[i + 1] = m.pos[i + 2]; pos[i + 2] = -m.pos[i + 1]; }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setIndex(new THREE.BufferAttribute(m.idx, 1)); geo.computeVertexNormals(); paint(geo, m, vals, mode);
    scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 })));
    const mk = makeMarkers(computeAnchors(m, pos, geo.attributes.normal.array)); mk.update(vals, mode); scene.add(mk.group);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 0.85)); const dl = new THREE.DirectionalLight(0xffffff, 0.9); const p = VIEW_POS[view], D = 285;
    cam.position.set(p[0] * D, p[1] * D, p[2] * D); cam.up.set(0, view === "top" ? 0 : 1, view === "top" ? -1 : 0); cam.lookAt(0, 0, 0); dl.position.copy(cam.position).add(new THREE.Vector3(-120, 160, 60)); scene.add(dl);
    renderer.render(scene, cam); return renderer.domElement.toDataURL("image/png");
  } finally { renderer.dispose(); }
}
