/** Shared types. One ScreeningSession object is read and updated by all six screens. */
export type Level = "dataset" | "literature" | "expert";
export type AgeBand = "under65" | "65to74" | "75plus";
export const CAUSE_IDS = ["AD", "FTD", "Vascular", "Treatable"] as const;
export type CauseId = (typeof CAUSE_IDS)[number];
export const REGIONS = ["frontal", "central", "temporal", "parietal", "occipital"] as const;
export type Region = (typeof REGIONS)[number];
export const BANDS = ["delta", "theta", "alpha", "beta", "gamma"] as const;
export type Band = (typeof BANDS)[number];
export type Tri = "present" | "absent" | "unknown";
export type ActionId = "monitor" | "basic_tests" | "refer";

export interface Cell { p: number; level: Level; /** people behind the number, for dataset cells */ n?: number; note?: string }
export interface CauseDef { id: CauseId; label: string; note: string; prior: Record<AgeBand, Cell> }
export interface FindingDef {
  id: string; group: "symptom" | "history" | "measure" | "scan"; label: string; testId?: string;
  cells: Record<CauseId, Cell>; background: Cell;
}
export interface TestDef { id: string; label: string; findings: string[]; costInr: [number, number]; radiation: number; access: number }
export interface ActionDef { id: ActionId; label: string; note: string }
export interface Model {
  version: string; causes: CauseDef[]; findings: FindingDef[]; tests: TestDef[]; actions: ActionDef[];
  benefit: Record<CauseId, Record<ActionId, number>>; burden: Record<ActionId, number>; notModelled: string;
}
/** Hard evidence: finding id -> true/false. Unknown findings are simply absent. Soft evidence: finding id -> chance the finding is present. */
export type Hard = Record<string, boolean>;
export type Soft = Record<string, number>;

export interface Range { mean: number; lo: number; hi: number }
export interface PosteriorResult { causes: Record<CauseId, Range>; none: Range; unknown: string[]; evidenceCount: number }

export interface HypothesisResult { name: string; statistic: number; df: string; p: number; note: string; detail?: string }

export interface RegionValues { frontal: number; central: number; temporal: number; parietal: number; occipital: number }
export type BandVec = [number, number, number, number, number]; // delta, theta, alpha, beta, gamma power
export type EpochPower = Record<Region, BandVec>;

export interface ReplaySubject {
  id: string; sex: string; age: number; group: "AD" | "FTD" | "control"; mmse: number; fs: number; rejected: number; epochs: EpochPower[];
}
export interface ReplayFile { source: string; bands: string[]; regions: string[]; channelsByRegion: Record<Region, string[]>; subjects: ReplaySubject[] }
export interface RefSubject { id: string; age: number; mmse: number; group: "AD" | "FTD" | "control"; ta: RegionValues; global: number }

export interface ScreeningSession {
  sessionId: string; patientCode: string; visitNumber: number; offlineMode: boolean; createdAt: string; consentGiven: boolean;
  sampleSubjectId: string | null;
  intake: {
    age: number | null; sex: string; protocolTag: string; guardrailWarnings: string[]; mmseScore: number | null;
    findings: Record<string, Tri>;
  };
  eegStats: {
    currentEpochIndex: number; epochsSeen: number; thetaAlphaRatio: number | null; logThetaAlpha: number | null;
    pSlow: number | null; eegSlowFlag: boolean | null; regionZScores: RegionValues | null; regionZSmoothed: RegionValues | null;
    regionThetaAlpha: RegionValues | null;
    bandPowers: Record<Band, number> | null;
    history: { t: number; log: number; pSlow: number }[];
    hypothesisTests: { zTest: HypothesisResult[]; tTest: HypothesisResult[]; anova: HypothesisResult[]; chiSquare: HypothesisResult[] };
    visit1Baseline: { savedAt: string; regionZScores: RegionValues; logThetaAlpha: number } | null;
    previousBaseline: { savedAt: string; regionZScores: RegionValues; logThetaAlpha: number } | null;
  };
  pgmInference: {
    posteriors: Record<string, number>; uncertainty90: Record<string, [number, number]>;
    dSeparationCheck: DSepReport | null;
  };
  whatIf: { priorScale: Record<CauseId, number>; cptOverrides: Record<string, number>; settings: DecisionSettings; findingOverrides: Record<string, Tri> };
  decision: { recommendedAction: ActionId | null; expectedUtilities: Record<string, number>; evsiByTest: Record<string, number>; evpi: number | null; closeCall: boolean };
}
export interface DSepReport { queryPair: [string, string]; given: string[]; dSeparated: boolean; numericallyIndependent: boolean; agree: boolean; explainingAwayActive: boolean; maxGap: number; text: string }
export interface DecisionSettings { pointsPerThousandInr: number; pointsPerRadiation: number; pointsPerTier: number; facilityTier: 1 | 2 | 3 }
