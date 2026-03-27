export type TargetKind = "skill" | "repo_workflow" | "product_skill";
export type ExperimentStatus =
  | "draft"
  | "queued"
  | "running"
  | "blocked"
  | "completed"
  | "failed"
  | "cancelled";
export type RoundKind = "baseline" | "candidate";
export type RoundStatus = "queued" | "running" | "verifying" | "kept" | "discarded" | "failed";
export type MetricDirection = "higher" | "lower";
export type FailureKind = "benchmark" | "agent" | "workspace" | "stale" | "validation" | "unknown";

export interface BenchmarkConfig {
  command: string;
  metricName: string;
  unit: string;
  direction: MetricDirection;
  metricRegex?: string | null;
}

export interface EvalCase {
  label: string;
  expected?: string | null;
}

export interface EvalPlanRecord {
  rawText: string;
  cases: EvalCase[];
  benchmarkNotes?: string | null;
}

export interface ScorecardCriterion {
  key: string;
  label: string;
  kind:
    | "benchmark_success"
    | "metric_present"
    | "metric_improved"
    | "agent_response_nonempty"
    | "manual_note";
  passed: boolean | null;
  note?: string | null;
}

export interface ScorecardResult {
  rawText: string;
  criteria: ScorecardCriterion[];
  totalPassed: number;
  totalApplicable: number;
  regressionFlags: string[];
  notes: string[];
}

export interface ArtifactRecord {
  kind: "benchmark-log" | "agent-summary" | "issue-comment" | "notes";
  label: string;
  content: string;
}

export interface MetricResult {
  name: string;
  unit: string;
  direction: MetricDirection;
  value: number | null;
  parsedFrom: "regex" | "duration_ms" | "none";
  exitCode: number;
  durationMs: number;
  outputSnippet: string;
}

export interface ExperimentRecord {
  version: 2;
  id: string;
  title: string;
  companyId: string;
  projectId: string;
  workspaceId: string;
  workspacePath?: string | null;
  issueId?: string | null;
  agentId?: string | null;
  targetKind: TargetKind;
  targetRef: string;
  instructions?: string | null;
  status: ExperimentStatus;
  benchmark: BenchmarkConfig;
  evalPlan: EvalPlanRecord;
  scorecard: { rawText: string };
  roundIds: string[];
  currentRoundId?: string | null;
  bestRoundId?: string | null;
  baselineRoundId?: string | null;
  pendingRoundKind?: RoundKind | null;
  queuedAt?: string | null;
  activeLeaseKey?: string | null;
  activeLeaseAcquiredAt?: string | null;
  recoveryCount: number;
  lastError?: string | null;
  lastDeltaSummary?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RoundRecord {
  version: 2;
  id: string;
  experimentId: string;
  roundNumber: number;
  kind: RoundKind;
  status: RoundStatus;
  agentId?: string | null;
  runId?: string | null;
  candidateSummary?: string | null;
  metricResult: MetricResult;
  scoreResult: ScorecardResult;
  confidence: number;
  gitRefBefore?: string | null;
  gitRefAfter?: string | null;
  leaseKey?: string | null;
  attemptCount: number;
  failureKind?: FailureKind | null;
  artifacts: ArtifactRecord[];
  startedAt: string;
  finishedAt?: string | null;
}

export interface WorkspaceLeaseRecord {
  experimentId: string;
  leaseKey: string;
  targetKey: string;
  roundKind: RoundKind;
  acquiredAt: string;
}

export interface DashboardExperimentSummary {
  id: string;
  title: string;
  status: ExperimentStatus;
  targetKind: TargetKind;
  projectId: string;
  issueId?: string | null;
  baselineMetric?: number | null;
  bestMetric?: number | null;
  latestMetric?: number | null;
  latestDelta?: string | null;
  roundsCompleted: number;
  updatedAt: string;
}

export interface AutoresearchDashboardSummary {
  active: number;
  running: number;
  blocked: number;
  completedToday: number;
  experiments: DashboardExperimentSummary[];
}

export interface AutoresearchSettings {
  defaultTargetKind: TargetKind;
  defaultBenchmarkCommand: string;
  defaultMetricName: string;
  defaultMetricUnit: string;
  defaultMetricDirection: MetricDirection;
  defaultMetricRegex: string;
  allowedAgentIds: string[];
  retryOnRecoverableFailure: boolean;
  commentVerbosity: "full" | "compact";
  gitSafetyMode: "read-only" | "allow-agent-writes";
  maxExperimentsPerCompany: number;
  staleRunMinutes: number;
}

export interface ProjectWorkspaceOption {
  id: string;
  projectId: string;
  label: string;
  path?: string | null;
}
