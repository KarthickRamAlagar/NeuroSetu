import { useEffect, useState } from "react";
import { useApp } from "./store";
import { Icon, LEGACY, Logo, ROUTES, go } from "./ui";
import Home from "./screens/Home";
import Intake from "./screens/Intake";
import EegStats from "./screens/EegStats";
import BrainMapping from "./screens/BrainMapping";
import Workspace from "./screens/Workspace";
import Report from "./screens/Report";

const useRoute = () => {
  const get = () => (location.hash.replace(/^#/, "") || "/").split("?")[0];
  const [r, setR] = useState(get());
  useEffect(() => { const f = () => setR(get()); window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, []);
  return r;
};

const PAGES: Record<string, JSX.Element> = {
  "/": <Home />, "/intake": <Intake />, "/eeg-stats": <EegStats />, "/brain-mapping": <BrainMapping />, "/workspace": <Workspace />, "/report": <Report />,
};

/** One vertical sidebar for navigation and status. All pages read and update one ScreeningSession held in the app store. */
export default function WizardApp() {
  const route = useRoute(), { online, offlineReady, started, newPatient, session } = useApp(), [open, setOpen] = useState(false);
  useEffect(() => { if (LEGACY[route]) location.replace(`#${LEGACY[route]}`); }, [route]);
  const idx = Math.max(0, ROUTES.findIndex((r) => r.path === route));
  useEffect(() => { document.title = `${ROUTES[idx].label} · NeuroSetu`; setOpen(false); }, [idx]);
  const [furthest, setFurthest] = useState(0);
  useEffect(() => { setFurthest((f) => Math.max(f, idx)); }, [idx]);
  const done = (i: number) => started && i < Math.max(furthest, idx) && i !== idx;
  const groups = Array.from(new Set(ROUTES.map((r) => r.group)));
  return (
    <div className="app">
      <aside className={`side ${open ? "open" : ""}`} aria-label="Main menu">
        <div className="side-top">
          <a className="brand" href="#/"><Logo /><span>NeuroSetu<small>Neuroscience screening</small></span></a>
          <button className="menu-btn" aria-expanded={open} aria-label="Menu" onClick={() => setOpen((o) => !o)}>☰ Menu</button>
        </div>
        <nav>
          {groups.map((g) => (
            <div className="nav-group" key={g}>
              <div className="nav-title">{g}</div>
              {ROUTES.map((r, i) => r.group === g && (
                <a key={r.path} href={`#${r.path}`} className={i === idx ? "on" : ""} aria-current={i === idx ? "page" : undefined}>
                  <Icon name={r.icon} /><span>{r.label}</span>{done(i) && <em aria-label="done">✓</em>}
                </a>))}
            </div>))}
        </nav>
        <div className="side-foot">
          <span className={`chip ${online ? "warn" : "ok"}`} data-testid="offline-chip">{online ? "Online · nothing is sent" : "Offline · fully working"}</span>
          <span className={`chip ${offlineReady ? "ok" : ""}`} data-testid="sw-chip">{offlineReady ? "Offline copy ready" : "Offline copy: first load"}</span>
          {started && <span className="chip">Visit {session.visitNumber}{session.patientCode ? ` · ${session.patientCode}` : ""}</span>}
          {started && <button className="mini" data-testid="new-patient" onClick={() => { if (confirm("Start a new patient? The screen will be cleared. Reports already saved (opened in Report) stay on this device.")) { newPatient(); go("/"); } }}>New patient</button>}
          <small>Version 1.4</small>
        </div>
      </aside>
      <div className="main">
        <main className={`shell${ROUTES[idx].path === "/workspace" ? " wide" : ""}`}>{PAGES[ROUTES[idx].path]}
          <footer className="foot">Data: public recordings (OpenNeuro ds004504, CC0) held on this device · No cloud, no sensors, no subscriptions.</footer>
        </main>
      </div>
    </div>
  );
}
