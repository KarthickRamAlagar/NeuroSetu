import { useEffect, useMemo } from "react";
import { useApp } from "../store";
import { go } from "../ui";
import { analyse, applyAnalysis } from "../engine/analysis";

/** Base analysis for the recorded evidence; keeps the shared session in step so every workspace page and the Report agree. */
export function useBase() {
  const { session, update } = useApp(), w = session.whatIf;
  const an = useMemo(() => analyse(session), [session.intake, session.eegStats.pSlow, session.eegStats.epochsSeen, w.cptOverrides, w.priorScale, w.settings]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { update((s) => applyAnalysis(s, an)); }, [an]); // eslint-disable-line react-hooks/exhaustive-deps
  return an;
}
export function useLive() {
  const { session } = useApp(), w = session.whatIf;
  return useMemo(() => analyse(session, { withOverrides: true }), [session.intake, session.eegStats.pSlow, session.eegStats.epochsSeen, w]); // eslint-disable-line react-hooks/exhaustive-deps
}
export const PageNav = ({ back, next, nextLabel, testId }: { back: string; next: string; nextLabel: string; testId: string }) => (
  <div className="actions"><button onClick={() => go(back)}>Back</button><button className="primary" onClick={() => go(next)} data-testid={testId}>Continue to {nextLabel}</button></div>
);
