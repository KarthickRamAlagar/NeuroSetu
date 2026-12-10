import type { ScreeningSession } from "./types";
import { DEFAULT_SETTINGS } from "./engine/neticaEngine";

export function newSession(visitNumber = 1): ScreeningSession {
  return {
    sessionId: `S-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, patientCode: "", visitNumber, offlineMode: true, createdAt: new Date().toISOString(), consentGiven: false, sampleSubjectId: null,
    intake: { age: null, sex: "", protocolTag: "eyes_closed_10_20", guardrailWarnings: [], mmseScore: null, findings: {} },
    eegStats: { currentEpochIndex: -1, epochsSeen: 0, thetaAlphaRatio: null, logThetaAlpha: null, pSlow: null, eegSlowFlag: null, regionZScores: null, regionZSmoothed: null, regionThetaAlpha: null, bandPowers: null, history: [],
      hypothesisTests: { zTest: [], tTest: [], anova: [], chiSquare: [] }, visit1Baseline: null, previousBaseline: null },
    pgmInference: { posteriors: {}, uncertainty90: {}, dSeparationCheck: null },
    whatIf: { priorScale: { AD: 1, FTD: 1, Vascular: 1, Treatable: 1 }, cptOverrides: {}, settings: { ...DEFAULT_SETTINGS }, findingOverrides: {} },
    decision: { recommendedAction: null, expectedUtilities: {}, evsiByTest: {}, evpi: null, closeCall: false },
  };
}
