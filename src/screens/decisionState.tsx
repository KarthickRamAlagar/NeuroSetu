import { useApp } from "../store";
import { MODEL } from "../engine/tables";
import { DEFAULT_SETTINGS } from "../engine/neticaEngine";
import type { ActionId, Tri } from "../types";
import { CAUSE_IDS } from "../types";
import { useBase, useLive } from "./shared";

export function useDecisionState() {
  const { session, update } = useApp();
  const w = session.whatIf;
  const base = useBase();
  const live = useLive();
  const setW = (f: (x: typeof w) => typeof w) => update((s) => ({ ...s, whatIf: f(s.whatIf) }));
  const setSet = (k: keyof typeof w.settings, v: number) => setW((x) => ({ ...x, settings: { ...x.settings, [k]: v } as typeof x.settings }));
  const dirty = Object.keys(w.findingOverrides).length > 0 || CAUSE_IDS.some((c) => w.priorScale[c] !== 1) || JSON.stringify(w.settings) !== JSON.stringify(DEFAULT_SETTINGS);
  const dec = live.decision, d = dec.decision, uVals = Object.values(d.utilities), lo = Math.min(...uVals, 0), hi = Math.max(...uVals, 0), span = hi - lo || 1;
  const label = (a: ActionId) => MODEL.actions.find((x) => x.id === a)!;
  const changed = base.decision.decision.best !== d.best;
  const effective = (id: string): string => (id in w.findingOverrides ? w.findingOverrides[id] : "recorded");
  const setOv = (id: string, v: string) => setW((x) => { const o = { ...x.findingOverrides }; if (v === "recorded") delete o[id]; else o[id] = v as Tri; return { ...x, findingOverrides: o }; });
  const Pick = ({ id }: { id: string }) => <div className="finding"><span className="t">{MODEL.findings.find((f) => f.id === id)!.label}</span>
    <select aria-label={`what-if ${id}`} style={{ width: 130 }} value={effective(id)} onChange={(e) => setOv(id, e.target.value)}><option value="recorded">As recorded</option><option value="present">Yes</option><option value="absent">No</option><option value="unknown">Unknown</option></select></div>;
  return { session, update, w, base, live, setW, setSet, dirty, dec, d, lo, span, label, changed, Pick };
}
