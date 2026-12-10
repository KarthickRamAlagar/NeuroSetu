import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { RefSubject, ReplayFile, ScreeningSession } from "./types";
import { newSession } from "./session";
import { openDb } from "./engine/exportService";

export interface DataBundle { replay: ReplayFile; reference: RefSubject[] }
interface Ctx {
  session: ScreeningSession; started: boolean; update: (f: (s: ScreeningSession) => ScreeningSession) => void;
  start: (subjectId: string | null) => void; reset: () => void; newPatient: () => void; loadSession: (s: ScreeningSession) => void;
  data: DataBundle | null; dataError: string | null; db: IDBDatabase | null; online: boolean; offlineReady: boolean;
}
const C = createContext<Ctx | null>(null);
export const useApp = () => { const c = useContext(C); if (!c) throw new Error("no provider"); return c; };
const KEY = "neuro-screening-session";
const load = (): ScreeningSession | null => { try { const t = sessionStorage.getItem(KEY); return t ? JSON.parse(t) : null; } catch { return null; } };

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<ScreeningSession>(() => load() ?? newSession());
  const [started, setStarted] = useState<boolean>(() => !!load());
  const [data, setData] = useState<DataBundle | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [db, setDb] = useState<IDBDatabase | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [offlineReady, setOfflineReady] = useState(false);
  const first = useRef(true);

  useEffect(() => {
    Promise.all([fetch("./data/replay-epochs.json").then((r) => r.json()), fetch("./data/reference-subjects.json").then((r) => r.json())])
      .then(([replay, ref]) => setData({ replay, reference: ref.subjects })).catch((e) => setDataError(String(e)));
    openDb().then(setDb).catch(() => setDb(null));
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener("online", up); window.addEventListener("offline", down);
    if ("serviceWorker" in navigator && location.protocol !== "file:" && !import.meta.env.DEV) {
      navigator.serviceWorker.register("./sw.js").then(() => navigator.serviceWorker.ready).then(() => setOfflineReady(true)).catch(() => setOfflineReady(false));
    }
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);
  useEffect(() => { if (first.current) { first.current = false; return; } try { sessionStorage.setItem(KEY, JSON.stringify(session)); } catch { /* storage may be blocked; the app still works */ } }, [session]);

  const update = useCallback((f: (s: ScreeningSession) => ScreeningSession) => setSession((s) => f(s)), []);
  const start = useCallback((subjectId: string | null) => {
    const s = newSession(); s.sampleSubjectId = subjectId; s.intake.protocolTag = "eyes_closed_10_20";
    setSession(s); setStarted(true);
  }, []);
  const reset = useCallback(() => { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } setSession(newSession()); setStarted(false); }, []);
  /** Next patient: keeps the saved reports, clears everything on screen, and waits at Home for a new recording to be chosen. */
  const newPatient = useCallback(() => { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } setSession(newSession()); setStarted(false); }, []);
  const loadSession = useCallback((s: ScreeningSession) => { setSession(s); setStarted(true); }, []);
  const v = useMemo(() => ({ session, started, update, start, reset, newPatient, loadSession, data, dataError, db, online, offlineReady }), [session, started, update, start, reset, newPatient, loadSession, data, dataError, db, online, offlineReady]);
  return <C.Provider value={v}>{children}</C.Provider>;
}
