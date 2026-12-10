import type { ReactNode } from "react";
import type { Level, Tri } from "./types";
import { useApp } from "./store";

export const ROUTES = [
  { path: "/", label: "Home", group: "Screening", icon: "home" }, { path: "/intake", label: "Intake", group: "Screening", icon: "intake" },
  { path: "/eeg-stats", label: "EEG & Stats", group: "Screening", icon: "eeg" }, { path: "/brain-mapping", label: "Brain Mapping", group: "Screening", icon: "brain" },
  { path: "/workspace", label: "Probability workspace", group: "Netica workspace", icon: "belief" }, { path: "/report", label: "Report", group: "Output", icon: "report" },
] as const;
/** Older page addresses still work: each one opens the workspace on the matching panel. */
export const LEGACY: Record<string, string> = {
  "/belief-network": "/workspace?tab=node", "/cpt-editor": "/workspace?tab=node", "/d-separation": "/workspace?tab=independence", "/scalp-mrf": "/workspace?tab=mrf",
  "/decision": "/workspace?tab=decision", "/value-of-information": "/workspace?tab=decision", "/what-if": "/workspace?tab=whatif",
};
export const ICONS: Record<string, string> = {
  home: "M3 11l9-8 9 8v10H3z", intake: "M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h4", eeg: "M2 12h4l2-7 4 14 3-9 2 2h5",
  brain: "M12 4a4 4 0 0 0-4 4 3 3 0 0 0-2 5 3 3 0 0 0 3 5h6a3 3 0 0 0 3-5 3 3 0 0 0-2-5 4 4 0 0 0-4-4z M12 4v14",
  belief: "M7.5 7.5L11 16.5 M16.5 7.5L13 16.5 M8 6h8 M4 4h4v4H4z M16 4h4v4h-4z M10 16h4v4h-4z", cpt: "M3 5h18v14H3z M3 10h18 M9 5v14", dsep: "M3 9h4v6H3z M17 9h4v6h-4z M7 12h3 M14 12h3 M12 5v14",
  mrf: "M12 3l8 6-3 10H7L4 9z M12 3v8 M4 9l8 2 M20 9l-8 2 M7 19l5-8 M17 19l-5-8", influence: "M3 4h6v4H3z M15 2l4 4-4 4-4-4z M9 17h6v4H9z M9 6h2 M13 9l-1 8 M6 8l4 9",
  voi: "M4 20V10 M10 20V4 M16 20v-7 M22 20H2", whatif: "M4 6h16 M4 12h16 M4 18h16 M8 4v4 M15 10v4 M10 16v4", report: "M6 3h9l4 4v14H6z M9 12h7 M9 16h7",
};
export const Logo = ({ size = 38 }: { size?: number }) => <img src="./favicon.svg" width={size} height={size} alt="" style={{ display: "block" }} />;
export const Icon = ({ name, size = 18 }: { name: string; size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>;
export const go = (path: string) => { location.hash = path; window.scrollTo(0, 0); };

export function Seg({ value, onChange, label }: { value: Tri; onChange: (v: Tri) => void; label: string }) {
  const opts: [Tri, string][] = [["present", "Yes"], ["absent", "No"], ["unknown", "Unknown"]];
  return <div className="seg" role="group" aria-label={label}>{opts.map(([v, t]) => <button key={v} type="button" className={value === v ? "on" : ""} aria-pressed={value === v} onClick={() => onChange(v)}>{t}</button>)}</div>;
}
export const Tier = ({ level }: { level: Level }) => <span className={`tier ${level}`}>{level}</span>;
export const Stat = ({ label, value }: { label: string; value: ReactNode }) => <div className="stat"><b>{value}</b><span>{label}</span></div>;

/** Wraps a screen that needs a started session and loaded data. */
export function Gate({ children, needData = true }: { children: ReactNode; needData?: boolean }) {
  const { started, data, dataError } = useApp();
  if (dataError) return <div className="callout bad">Local reference data could not be loaded: {dataError}</div>;
  if (!started) return <div className="card"><h2>No session yet</h2><p>Start a screening from the Home screen first.</p><button className="primary" onClick={() => go("/")}>Go to Home</button></div>;
  if (needData && !data) return <div className="card"><p>Loading local reference tables…</p></div>;
  return <>{children}</>;
}
export const fmt = (x: number | null | undefined, d = 2) => (x === null || x === undefined || !Number.isFinite(x) ? "–" : x.toFixed(d));
export const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
