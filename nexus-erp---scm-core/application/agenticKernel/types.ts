export type DomainId =
  | 'SALES'
  | 'PLANNING'
  | 'DESIGN'
  | 'PROCUREMENT'
  | 'PRODUCTION'
  | 'FINANCE'
  | 'GOVERNANCE'
  | 'INVENTORY'
  | 'QUALITY'
  | 'INTEGRATION';

export type GateMode = 'ALLOW' | 'ADVISE_ONLY' | 'BLOCK';

export type EvidenceRef = {
  factId: string;
  eventType?: string;
  domainId?: DomainId;
};

export type TimeWindow = {
  fromIso: string;
  toIso: string;
};

export type DisturbanceEventType = 'MaterialShortage' | 'EtaChanged' | 'QualityHold' | 'ProcessDeviation' | 'NoBom' | 'SampleNotReady';

/**
 * DisturbanceEvent is the ONLY input that downstream planning/finance automation is allowed to consume.
 * It normalizes heterogeneous facts into stable, bounded signals (type, scope, severity, evidence).
 */
export type DisturbanceEvent = {
  id: string;
  type: DisturbanceEventType;
  scopeKey: string;
  severity: number; // 0..1 normalized
  evidenceRefs: EvidenceRef[];
  timeWindow: TimeWindow;
  impactRadiusHint: 'LINE' | 'WORKCENTER' | 'ORDER' | 'SKU' | 'MO';
  summary: string;
};

export type GateOutput = {
  decisionId: string;
  mode: GateMode;
  requiresArbitration: boolean;
  reason: {
    summary: string;
    evidenceRefs: EvidenceRef[];
  };
  modulation: {
    maxJobsTouched: number;
    maxTimeShiftHours: number;
    allowCrossLine: boolean;
    allowOutsource: boolean;
    softConstraintBudget: number;
  };
};

export type ScheduleSuggestion = {
  moId: string;
  assignedMachineId: string;
  assignedLineId: string;
  startDateIso: string;
  endDateIso: string;
  durationDays: number;
  capacityPerDay: number;
  note?: string;
};

export type ReplanDecisionRaw = {
  decisionId: string;
  triggerEventId: string;
  traceToken: string;
  domainId: DomainId;
  summary: string;
  touchedJobIds: string[];
  suggestions: ScheduleSuggestion[];
  evidenceRefs: EvidenceRef[];
};

export type FinalDecision = {
  decisionId: string;
  traceToken: string;
  summary: string;
  suggestions: ScheduleSuggestion[];
  gate: GateOutput;
};

export type PatchActionType = 'HoldJob' | 'MoveJob' | 'SwapSequence' | 'AssignResource' | 'SplitJob' | 'OutsourceJob';

export type PatchPrecondition = {
  kind: 'JobExists' | 'JobNotCompleted' | 'WithinHorizon';
  subjectId: string;
  value?: string | number | boolean;
};

export type PatchCompensation = {
  kind: 'RevertSchedule' | 'Noop';
  subjectId: string;
  payload?: Record<string, unknown>;
};

export type PatchAction = {
  id: string;
  type: PatchActionType;
  subjectId: string;
  payload: Record<string, unknown>;
  preconditions: PatchPrecondition[];
  compensation: PatchCompensation;
};

export type SchedulePatch = {
  patchId: string;
  traceToken: string;
  decisionId: string;
  actions: PatchAction[];
};

export type PatchApplyResult = {
  patchId: string;
  decisionId: string;
  traceToken: string;
  status: 'APPLIED' | 'ARBITRATION_REQUIRED' | 'BLOCKED';
  appliedActionCount: number;
  message: string;
};

export type OutcomeMetrics = {
  jobsTouched: number;
  maxTimeShiftHours: number;
  arbitrationTriggered: boolean;
};

export type LearningRecord = {
  recordedAtIso: string;
  disturbanceIds: string[];
  decisionId: string;
  traceToken: string;
  gate: GateOutput;
  patch: SchedulePatch;
  outcome: OutcomeMetrics;
};


























