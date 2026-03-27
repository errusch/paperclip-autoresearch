import { exec as execCallback } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { definePlugin, runWorker, type PluginContext, type PluginJobContext } from "@paperclipai/plugin-sdk";
import {
  DEFAULT_CONFIG,
  JOB_KEYS,
  PLUGIN_ID,
  PLUGIN_VERSION,
  STATE_KEYS,
} from "./constants.js";
import type {
  ArtifactRecord,
  AutoresearchDashboardSummary,
  AutoresearchSettings,
  BenchmarkConfig,
  DashboardExperimentSummary,
  EvalCase,
  EvalPlanRecord,
  ExperimentRecord,
  FailureKind,
  MetricDirection,
  MetricResult,
  ProjectWorkspaceOption,
  RoundKind,
  RoundRecord,
  RoundStatus,
  ScorecardCriterion,
  ScorecardResult,
  TargetKind,
  WorkspaceLeaseRecord,
} from "./contracts.js";

const exec = promisify(execCallback);
const STATE_NAMESPACE = PLUGIN_ID;

let currentContext: PluginContext | null = null;

type CreateExperimentInput = {
  companyId: string;
  projectId: string;
  workspaceId: string;
  workspacePath?: string | null;
  issueId?: string | null;
  createIssue?: boolean;
  title?: string;
  targetKind?: TargetKind;
  targetRef?: string;
  instructions?: string | null;
  agentId?: string | null;
  benchmarkCommand?: string;
  metricName?: string;
  metricUnit?: string;
  metricDirection?: MetricDirection;
  metricRegex?: string | null;
  evalPlanText?: string;
  scorecardText?: string;
};

type ExperimentActionInput = {
  companyId: string;
  experimentId: string;
};

type RoundDecisionInput = {
  companyId: string;
  experimentId: string;
  roundId: string;
};

function nowIso(): string {
  return new Date().toISOString();
}

function truncate(text: string, max = 2400): string {
  return text.length <= max ? text : `${text.slice(0, max)}\n…`;
}

async function getSettings(ctx: PluginContext): Promise<AutoresearchSettings> {
  const raw = (await ctx.config.get()) ?? {};
  return {
    defaultTargetKind: (raw.defaultTargetKind as TargetKind | undefined) ?? DEFAULT_CONFIG.defaultTargetKind,
    defaultBenchmarkCommand: String(raw.defaultBenchmarkCommand ?? DEFAULT_CONFIG.defaultBenchmarkCommand),
    defaultMetricName: String(raw.defaultMetricName ?? DEFAULT_CONFIG.defaultMetricName),
    defaultMetricUnit: String(raw.defaultMetricUnit ?? DEFAULT_CONFIG.defaultMetricUnit),
    defaultMetricDirection: (raw.defaultMetricDirection as MetricDirection | undefined) ?? DEFAULT_CONFIG.defaultMetricDirection,
    defaultMetricRegex: String(raw.defaultMetricRegex ?? DEFAULT_CONFIG.defaultMetricRegex),
    allowedAgentIds: Array.isArray(raw.allowedAgentIds)
      ? raw.allowedAgentIds.map((value) => String(value))
      : [...DEFAULT_CONFIG.allowedAgentIds],
    retryOnRecoverableFailure:
      typeof raw.retryOnRecoverableFailure === "boolean"
        ? raw.retryOnRecoverableFailure
        : DEFAULT_CONFIG.retryOnRecoverableFailure,
    commentVerbosity:
      raw.commentVerbosity === "compact" || raw.commentVerbosity === "full"
        ? raw.commentVerbosity
        : DEFAULT_CONFIG.commentVerbosity,
    gitSafetyMode:
      raw.gitSafetyMode === "read-only" || raw.gitSafetyMode === "allow-agent-writes"
        ? raw.gitSafetyMode
        : DEFAULT_CONFIG.gitSafetyMode,
    maxExperimentsPerCompany: Math.max(
      1,
      Number(raw.maxExperimentsPerCompany ?? DEFAULT_CONFIG.maxExperimentsPerCompany),
    ),
    staleRunMinutes: Math.max(1, Number(raw.staleRunMinutes ?? DEFAULT_CONFIG.staleRunMinutes)),
  };
}

function stateInput(scopeKind: "instance" | "company" | "issue", stateKey: string, scopeId?: string) {
  return {
    scopeKind,
    scopeId,
    namespace: STATE_NAMESPACE,
    stateKey,
  } as const;
}

async function getInstanceState<T>(ctx: PluginContext, key: string, fallback: T): Promise<T> {
  return (await ctx.state.get(stateInput("instance", key))) as T | null ?? fallback;
}

async function setInstanceState<T>(ctx: PluginContext, key: string, value: T): Promise<void> {
  await ctx.state.set(stateInput("instance", key), value);
}

async function getCompanyState<T>(ctx: PluginContext, companyId: string, key: string, fallback: T): Promise<T> {
  return (await ctx.state.get(stateInput("company", key, companyId))) as T | null ?? fallback;
}

async function setCompanyState<T>(ctx: PluginContext, companyId: string, key: string, value: T): Promise<void> {
  await ctx.state.set(stateInput("company", key, companyId), value);
}

async function getIssueState<T>(ctx: PluginContext, issueId: string, key: string, fallback: T): Promise<T> {
  return (await ctx.state.get(stateInput("issue", key, issueId))) as T | null ?? fallback;
}

async function setIssueState<T>(ctx: PluginContext, issueId: string, key: string, value: T): Promise<void> {
  await ctx.state.set(stateInput("issue", key, issueId), value);
}

async function registerCompany(ctx: PluginContext, companyId: string): Promise<void> {
  const index = await getInstanceState<string[]>(ctx, STATE_KEYS.companyIndex, []);
  if (!index.includes(companyId)) {
    await setInstanceState(ctx, STATE_KEYS.companyIndex, [...index, companyId]);
  }
}

async function listExperimentIds(ctx: PluginContext, companyId: string): Promise<string[]> {
  return await getCompanyState(ctx, companyId, STATE_KEYS.experimentsIndex, []);
}

async function writeExperimentIds(ctx: PluginContext, companyId: string, ids: string[]): Promise<void> {
  await setCompanyState(ctx, companyId, STATE_KEYS.experimentsIndex, ids);
}

async function getWorkspaceLeases(ctx: PluginContext, companyId: string): Promise<Record<string, WorkspaceLeaseRecord>> {
  return await getCompanyState<Record<string, WorkspaceLeaseRecord>>(ctx, companyId, STATE_KEYS.workspaceLeases, {});
}

async function setWorkspaceLeases(
  ctx: PluginContext,
  companyId: string,
  leases: Record<string, WorkspaceLeaseRecord>,
): Promise<void> {
  await setCompanyState(ctx, companyId, STATE_KEYS.workspaceLeases, leases);
}

function experimentStateKey(experimentId: string): string {
  return `autoresearch:experiment:${experimentId}`;
}

function roundStateKey(roundId: string): string {
  return `autoresearch:round:${roundId}`;
}

function buildTargetKey(experiment: Pick<ExperimentRecord, "workspaceId" | "targetKind" | "targetRef">): string {
  return [experiment.workspaceId, experiment.targetKind, experiment.targetRef || "[unset]"].join("::");
}

function buildLeaseKey(experiment: Pick<ExperimentRecord, "id" | "workspaceId" | "targetKind" | "targetRef">, roundKind: RoundKind): string {
  return `${buildTargetKey(experiment)}::${roundKind}::${experiment.id}`;
}

async function getExperiment(ctx: PluginContext, companyId: string, experimentId: string): Promise<ExperimentRecord | null> {
  return await getCompanyState<ExperimentRecord | null>(ctx, companyId, experimentStateKey(experimentId), null);
}

async function setExperiment(ctx: PluginContext, experiment: ExperimentRecord): Promise<void> {
  await setCompanyState(ctx, experiment.companyId, experimentStateKey(experiment.id), experiment);
}

async function getRound(ctx: PluginContext, companyId: string, roundId: string): Promise<RoundRecord | null> {
  return await getCompanyState<RoundRecord | null>(ctx, companyId, roundStateKey(roundId), null);
}

async function setRound(ctx: PluginContext, companyId: string, round: RoundRecord): Promise<void> {
  await setCompanyState(ctx, companyId, roundStateKey(round.id), round);
}

async function listExperiments(ctx: PluginContext, companyId: string): Promise<ExperimentRecord[]> {
  const ids = await listExperimentIds(ctx, companyId);
  const experiments = await Promise.all(ids.map((id) => getExperiment(ctx, companyId, id)));
  return experiments.filter(Boolean).sort((a, b) => b!.updatedAt.localeCompare(a!.updatedAt)) as ExperimentRecord[];
}

async function listRounds(ctx: PluginContext, companyId: string, experiment: ExperimentRecord): Promise<RoundRecord[]> {
  const rounds = await Promise.all(experiment.roundIds.map((id) => getRound(ctx, companyId, id)));
  return rounds.filter(Boolean).sort((a, b) => a!.roundNumber - b!.roundNumber) as RoundRecord[];
}

function parseBullets(raw: string): string[] {
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- ") || line.startsWith("* "))
    .map((line) => line.replace(/^[-*]\s+/, "").trim())
    .filter(Boolean);
}

function buildEvalPlan(rawText: string, benchmarkCommand: string): EvalPlanRecord {
  const cases = parseBullets(rawText).map<EvalCase>((label) => ({ label }));
  return {
    rawText,
    cases,
    benchmarkNotes: `Benchmark command: ${benchmarkCommand}`,
  };
}

function resolveFailureKind(error: unknown): FailureKind {
  const message = error instanceof Error ? error.message : String(error);
  if (/workspace/i.test(message)) return "workspace";
  if (/agent/i.test(message)) return "agent";
  if (/benchmark|metric|command/i.test(message)) return "benchmark";
  if (/stale/i.test(message)) return "stale";
  if (/baseline|candidate|lease|queued|running|cancelled|blocked/i.test(message)) return "validation";
  return "unknown";
}

function emptyMetric(benchmark: BenchmarkConfig): MetricResult {
  return {
    name: benchmark.metricName,
    unit: benchmark.unit,
    direction: benchmark.direction,
    value: null,
    parsedFrom: "none",
    exitCode: 0,
    durationMs: 0,
    outputSnippet: "",
  };
}

function makeBenchmark(input: CreateExperimentInput, settings: AutoresearchSettings): BenchmarkConfig {
  return {
    command: input.benchmarkCommand?.trim() || settings.defaultBenchmarkCommand,
    metricName: input.metricName?.trim() || settings.defaultMetricName,
    unit: input.metricUnit?.trim() || settings.defaultMetricUnit,
    direction: input.metricDirection || settings.defaultMetricDirection,
    metricRegex: input.metricRegex?.trim() || settings.defaultMetricRegex,
  };
}

function parseMetricValue(output: string, benchmark: BenchmarkConfig, durationMs: number): Pick<MetricResult, "value" | "parsedFrom"> {
  if (benchmark.metricRegex) {
    try {
      const regex = new RegExp(benchmark.metricRegex, "i");
      const match = output.match(regex);
      if (match?.[1]) {
        const parsed = Number(match[1]);
        if (Number.isFinite(parsed)) {
          return { value: parsed, parsedFrom: "regex" };
        }
      }
    } catch {
      // Ignore invalid regex and fall through.
    }
  }
  const genericMatch = output.match(/(-?\d+(?:\.\d+)?)/);
  if (genericMatch?.[1]) {
    const parsed = Number(genericMatch[1]);
    if (Number.isFinite(parsed)) {
      return { value: parsed, parsedFrom: "regex" };
    }
  }
  return { value: durationMs, parsedFrom: "duration_ms" };
}

async function resolveWorkspacePath(ctx: PluginContext, experiment: ExperimentRecord): Promise<string> {
  if (experiment.workspacePath) return experiment.workspacePath;
  const workspaces = await ctx.projects.listWorkspaces(experiment.projectId, experiment.companyId);
  const selected = workspaces.find((workspace) => workspace.id === experiment.workspaceId);
  const candidate = selected && "path" in selected ? String((selected as { path?: string }).path ?? "") : "";
  if (!candidate) {
    throw new Error("Workspace path could not be resolved for this experiment.");
  }
  experiment.workspacePath = candidate;
  return candidate;
}

async function captureGitRef(workspacePath: string): Promise<string | null> {
  try {
    const result = await exec("git rev-parse HEAD", { cwd: workspacePath, shell: "/bin/zsh", timeout: 20_000 });
    const value = result.stdout.trim();
    return value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

async function runBenchmark(workspacePath: string, benchmark: BenchmarkConfig): Promise<MetricResult> {
  const started = Date.now();
  try {
    const result = await exec(benchmark.command, {
      cwd: workspacePath,
      shell: "/bin/zsh",
      timeout: 20 * 60 * 1000,
      maxBuffer: 2 * 1024 * 1024,
    });
    const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`.trim();
    const durationMs = Date.now() - started;
    const parsed = parseMetricValue(output, benchmark, durationMs);
    return {
      name: benchmark.metricName,
      unit: benchmark.unit,
      direction: benchmark.direction,
      value: parsed.value,
      parsedFrom: parsed.parsedFrom,
      exitCode: 0,
      durationMs,
      outputSnippet: truncate(output || "[no output]", 3000),
    };
  } catch (error) {
    const durationMs = Date.now() - started;
    const err = error as { stdout?: string; stderr?: string; code?: number };
    const output = `${err.stdout ?? ""}\n${err.stderr ?? ""}`.trim() || String(error);
    const parsed = parseMetricValue(output, benchmark, durationMs);
    return {
      name: benchmark.metricName,
      unit: benchmark.unit,
      direction: benchmark.direction,
      value: parsed.value,
      parsedFrom: parsed.parsedFrom,
      exitCode: typeof err.code === "number" ? err.code : 1,
      durationMs,
      outputSnippet: truncate(output, 3000),
    };
  }
}

function compareMetric(direction: MetricDirection, baseline: number | null | undefined, candidate: number | null | undefined): boolean | null {
  if (baseline == null || candidate == null) return null;
  return direction === "higher" ? candidate > baseline : candidate < baseline;
}

function buildScoreResult(
  experiment: ExperimentRecord,
  metricResult: MetricResult,
  baselineRound: RoundRecord | null,
  candidateSummary: string | null,
): ScorecardResult {
  const manualNotes = parseBullets(experiment.scorecard.rawText);
  const criteria: ScorecardCriterion[] = [];
  criteria.push({
    key: "benchmark_success",
    label: "Benchmark command exits successfully",
    kind: "benchmark_success",
    passed: metricResult.exitCode === 0,
    note: `Exit code ${metricResult.exitCode}`,
  });
  criteria.push({
    key: "metric_present",
    label: "Metric value is available",
    kind: "metric_present",
    passed: metricResult.value != null,
    note: metricResult.value == null ? "No numeric metric was parsed." : `Parsed ${metricResult.value} ${metricResult.unit}`,
  });
  if (baselineRound) {
    const improved = compareMetric(
      experiment.benchmark.direction,
      baselineRound.metricResult.value,
      metricResult.value,
    );
    criteria.push({
      key: "metric_improved",
      label: `Metric moves in the desired direction (${experiment.benchmark.direction})`,
      kind: "metric_improved",
      passed: improved,
      note:
        improved == null
          ? "Baseline or candidate metric missing."
          : `Baseline ${baselineRound.metricResult.value ?? "—"} -> Candidate ${metricResult.value ?? "—"}`,
    });
  }
  if (experiment.agentId) {
    criteria.push({
      key: "agent_response_nonempty",
      label: "Agent produced a candidate summary",
      kind: "agent_response_nonempty",
      passed: Boolean(candidateSummary && candidateSummary.trim().length > 0),
      note: candidateSummary ? truncate(candidateSummary, 200) : "No summary received from agent.",
    });
  }
  for (const [index, note] of manualNotes.entries()) {
    criteria.push({
      key: `manual_note_${index + 1}`,
      label: note,
      kind: "manual_note",
      passed: null,
      note: "Manual review required.",
    });
  }
  const applicable = criteria.filter((criterion) => criterion.passed !== null);
  const totalPassed = applicable.filter((criterion) => criterion.passed === true).length;
  const regressionFlags = criteria
    .filter((criterion) => criterion.passed === false)
    .map((criterion) => criterion.label);
  return {
    rawText: experiment.scorecard.rawText,
    criteria,
    totalPassed,
    totalApplicable: applicable.length,
    regressionFlags,
    notes: manualNotes,
  };
}

function calculateConfidence(metricResult: MetricResult, scoreResult: ScorecardResult): number {
  const base = scoreResult.totalApplicable === 0 ? 0.5 : scoreResult.totalPassed / scoreResult.totalApplicable;
  const metricBonus = metricResult.exitCode === 0 && metricResult.value != null ? 0.15 : 0;
  return Math.max(0, Math.min(1, Number((base + metricBonus).toFixed(2))));
}

function buildArtifacts(metricResult: MetricResult, candidateSummary: string | null): ArtifactRecord[] {
  const artifacts: ArtifactRecord[] = [
    {
      kind: "benchmark-log",
      label: "Benchmark output",
      content: metricResult.outputSnippet,
    },
  ];
  if (candidateSummary) {
    artifacts.push({
      kind: "agent-summary",
      label: "Agent candidate summary",
      content: truncate(candidateSummary, 3000),
    });
  }
  return artifacts;
}

function buildDeltaSummary(
  experiment: ExperimentRecord,
  baselineRound: RoundRecord | null,
  round: RoundRecord,
): string {
  if (!baselineRound || round.metricResult.value == null || baselineRound.metricResult.value == null) {
    return `${round.kind} round recorded ${round.metricResult.value ?? "no metric"} ${round.metricResult.unit}`.trim();
  }
  const delta = round.metricResult.value - baselineRound.metricResult.value;
  const directionWord = compareMetric(experiment.benchmark.direction, baselineRound.metricResult.value, round.metricResult.value)
    ? "improved"
    : "did not improve";
  return `${directionWord}: ${baselineRound.metricResult.value} -> ${round.metricResult.value} (${delta >= 0 ? "+" : ""}${delta.toFixed(2)} ${round.metricResult.unit})`;
}

function formatMetric(metricResult: MetricResult): string {
  return `${metricResult.value ?? "—"} ${metricResult.unit}`.trim();
}

function buildDecisionLabel(round: RoundRecord): string {
  if (round.status === "kept") return "kept";
  if (round.status === "discarded") return "discarded";
  if (round.status === "verifying") return "awaiting keep/discard";
  if (round.status === "failed") return "failed";
  return round.status;
}

function buildFailureLines(round: RoundRecord): string[] {
  if (round.scoreResult.regressionFlags.length > 0) {
    return round.scoreResult.regressionFlags;
  }
  if (round.failureKind) {
    return [`Failure kind: ${round.failureKind}`];
  }
  return [];
}

async function ensureIssue(ctx: PluginContext, input: CreateExperimentInput): Promise<string | null> {
  if (input.issueId) return input.issueId;
  if (!input.createIssue) return null;
  const issue = await ctx.issues.create({
    companyId: input.companyId,
    projectId: input.projectId,
    title: input.title?.trim() || "Autoresearch experiment",
    description: `Autoresearch target: ${input.targetRef ?? "[unset]"}`,
  });
  return issue.id;
}

async function acquireWorkspaceLease(
  ctx: PluginContext,
  experiment: ExperimentRecord,
  roundKind: RoundKind,
): Promise<WorkspaceLeaseRecord> {
  const targetKey = buildTargetKey(experiment);
  const leaseKey = buildLeaseKey(experiment, roundKind);
  const leases = await getWorkspaceLeases(ctx, experiment.companyId);
  const existing = leases[targetKey];
  if (existing && existing.experimentId !== experiment.id) {
    throw new Error(`Workspace target is already leased by experiment ${existing.experimentId}.`);
  }
  const lease: WorkspaceLeaseRecord = {
    experimentId: experiment.id,
    leaseKey,
    targetKey,
    roundKind,
    acquiredAt: nowIso(),
  };
  leases[targetKey] = lease;
  await setWorkspaceLeases(ctx, experiment.companyId, leases);
  return lease;
}

async function releaseWorkspaceLease(ctx: PluginContext, experiment: ExperimentRecord): Promise<void> {
  const targetKey = buildTargetKey(experiment);
  const leases = await getWorkspaceLeases(ctx, experiment.companyId);
  const existing = leases[targetKey];
  if (existing && existing.experimentId === experiment.id) {
    delete leases[targetKey];
    await setWorkspaceLeases(ctx, experiment.companyId, leases);
  }
}

function ensureExperimentCanQueue(experiment: ExperimentRecord, roundKind: RoundKind): void {
  if (experiment.status === "cancelled") {
    throw new Error("Cancelled experiments cannot queue new rounds.");
  }
  if (experiment.currentRoundId || experiment.status === "running") {
    throw new Error("An active round is already running for this experiment.");
  }
  if (experiment.pendingRoundKind || experiment.status === "queued") {
    throw new Error("A round is already queued for this experiment.");
  }
  if (roundKind === "baseline" && experiment.baselineRoundId) {
    throw new Error("Baseline already exists for this experiment.");
  }
  if (roundKind === "candidate" && !experiment.baselineRoundId) {
    throw new Error("Candidate rounds require a completed baseline first.");
  }
}

async function queueRound(
  ctx: PluginContext,
  experiment: ExperimentRecord,
  roundKind: RoundKind,
): Promise<ExperimentRecord> {
  ensureExperimentCanQueue(experiment, roundKind);
  const lease = await acquireWorkspaceLease(ctx, experiment, roundKind);
  const updated: ExperimentRecord = {
    ...experiment,
    status: "queued",
    pendingRoundKind: roundKind,
    queuedAt: nowIso(),
    activeLeaseKey: lease.leaseKey,
    activeLeaseAcquiredAt: lease.acquiredAt,
    lastError: null,
    updatedAt: nowIso(),
  };
  await setExperiment(ctx, updated);
  return updated;
}

async function createExperimentRecord(ctx: PluginContext, input: CreateExperimentInput): Promise<ExperimentRecord> {
  const settings = await getSettings(ctx);
  const currentIds = await listExperimentIds(ctx, input.companyId);
  if (currentIds.length >= settings.maxExperimentsPerCompany) {
    throw new Error(`Max experiments reached for company (${settings.maxExperimentsPerCompany}).`);
  }

  const issueId = await ensureIssue(ctx, input);
  const benchmark = makeBenchmark(input, settings);
  const experiment: ExperimentRecord = {
    version: 2,
    id: randomUUID(),
    title: input.title?.trim() || `Autoresearch ${input.targetRef?.trim() || "experiment"}`,
    companyId: input.companyId,
    projectId: input.projectId,
    workspaceId: input.workspaceId,
    workspacePath: input.workspacePath ?? null,
    issueId,
    agentId: input.agentId ?? null,
    targetKind: input.targetKind ?? settings.defaultTargetKind,
    targetRef: input.targetRef?.trim() || "",
    instructions: input.instructions?.trim() || null,
    status: "draft",
    benchmark,
    evalPlan: buildEvalPlan(input.evalPlanText?.trim() || "", benchmark.command),
    scorecard: { rawText: input.scorecardText?.trim() || "" },
    roundIds: [],
    currentRoundId: null,
    bestRoundId: null,
    baselineRoundId: null,
    pendingRoundKind: null,
    queuedAt: null,
    activeLeaseKey: null,
    activeLeaseAcquiredAt: null,
    recoveryCount: 0,
    lastError: null,
    lastDeltaSummary: null,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };

  await registerCompany(ctx, experiment.companyId);
  await setExperiment(ctx, experiment);
  await writeExperimentIds(ctx, experiment.companyId, [experiment.id, ...currentIds]);
  if (issueId) {
    await setIssueState(ctx, issueId, STATE_KEYS.issueLink, experiment.id);
    await ctx.issues.createComment(
      issueId,
      `Autoresearch experiment created.\n\n- Target: \`${experiment.targetRef || "[unset]"}\`\n- Kind: \`${experiment.targetKind}\`\n- Benchmark: \`${experiment.benchmark.command}\``,
      experiment.companyId,
    );
  }
  return experiment;
}

async function collectAgentSummary(ctx: PluginContext, experiment: ExperimentRecord, roundKind: RoundKind): Promise<{ runId: string | null; summary: string | null }> {
  if (roundKind !== "candidate") return { runId: null, summary: null };
  if (!experiment.agentId) throw new Error("Candidate rounds require an agentId.");
  const settings = await getSettings(ctx);
  if (settings.allowedAgentIds.length > 0 && !settings.allowedAgentIds.includes(experiment.agentId)) {
    throw new Error(`Agent ${experiment.agentId} is not allowed by plugin settings.`);
  }
  const session = await ctx.agents.sessions.create(experiment.agentId, experiment.companyId, {
    reason: "Paperclip autoresearch candidate round",
  });
  const chunks: string[] = [];
  let runId: string | null = null;
  try {
    const result = await ctx.agents.sessions.sendMessage(session.sessionId, experiment.companyId, {
      prompt: [
        `You are improving a ${experiment.targetKind} target for an autoresearch round.`,
        `Target ref: ${experiment.targetRef}`,
        experiment.instructions ? `Instructions: ${experiment.instructions}` : "",
        `Eval plan:\n${experiment.evalPlan.rawText || "- No explicit eval bullets provided."}`,
        `Scorecard:\n${experiment.scorecard.rawText || "- No explicit scorecard bullets provided."}`,
        `Benchmark command: ${experiment.benchmark.command}`,
        `Goal: improve the benchmark metric "${experiment.benchmark.metricName}" (${experiment.benchmark.direction}).`,
        `Make changes in the project workspace if needed, then end with a concise summary of what changed and what still might fail.`,
      ].filter(Boolean).join("\n\n"),
      reason: "Autoresearch candidate round execution",
      onEvent: (event) => {
        if (typeof event.message === "string" && event.message.trim().length > 0) {
          chunks.push(event.message.trim());
        }
      },
    });
    runId = result.runId ?? null;
  } finally {
    await ctx.agents.sessions.close(session.sessionId, experiment.companyId);
  }
  const summary = chunks.length > 0 ? chunks.join("\n").trim() : null;
  return { runId, summary };
}

async function writeRoundComment(
  ctx: PluginContext,
  experiment: ExperimentRecord,
  round: RoundRecord,
  baselineRound: RoundRecord | null,
): Promise<void> {
  if (!experiment.issueId) return;
  const settings = await getSettings(ctx);
  const failureLines = buildFailureLines(round);
  const decision = buildDecisionLabel(round);
  const body =
    settings.commentVerbosity === "compact"
      ? [
          `Autoresearch ${round.kind} round ${round.roundNumber}: \`${round.status}\``,
          `- Latest result: ${formatMetric(round.metricResult)}`,
          baselineRound?.metricResult.value != null ? `- Baseline: ${formatMetric(baselineRound.metricResult)}` : null,
          experiment.lastDeltaSummary ? `- Delta: ${experiment.lastDeltaSummary}` : null,
          `- Decision: ${decision}`,
          `- Score: ${round.scoreResult.totalPassed}/${round.scoreResult.totalApplicable}`,
          failureLines.length > 0 ? `- Still failing: ${failureLines.join("; ")}` : null,
        ].filter(Boolean).join("\n")
      : [
          `## Autoresearch ${round.kind} round ${round.roundNumber}`,
          ``,
          `- Status: \`${round.status}\``,
          `- Latest result: \`${formatMetric(round.metricResult)}\``,
          baselineRound?.metricResult.value != null
            ? `- Baseline: \`${formatMetric(baselineRound.metricResult)}\``
            : null,
          experiment.lastDeltaSummary ? `- Delta: ${experiment.lastDeltaSummary}` : null,
          `- Decision: \`${decision}\``,
          `- Score: \`${round.scoreResult.totalPassed}/${round.scoreResult.totalApplicable}\``,
          `- Confidence: \`${round.confidence}\``,
          round.failureKind ? `- Failure kind: \`${round.failureKind}\`` : null,
          round.candidateSummary ? `` : null,
          round.candidateSummary ? `### What changed\n${truncate(round.candidateSummary, 1600)}` : null,
          failureLines.length > 0 ? `` : null,
          failureLines.length > 0
            ? `### What still fails\n${failureLines.map((item) => `- ${item}`).join("\n")}`
            : null,
        ].filter(Boolean).join("\n");
  await ctx.issues.createComment(experiment.issueId, body, experiment.companyId);
}

async function writeRecoveryComment(
  ctx: PluginContext,
  experiment: ExperimentRecord,
  message: string,
): Promise<void> {
  if (!experiment.issueId) return;
  const body = [
    `## Autoresearch recovery update`,
    ``,
    `- Status: \`${experiment.status}\``,
    `- Target: \`${experiment.targetRef || "[unset]"}\``,
    `- Recovery count: \`${experiment.recoveryCount}\``,
    `- What happened: ${message}`,
  ].join("\n");
  await ctx.issues.createComment(experiment.issueId, body, experiment.companyId);
}

async function updateExperimentAfterDecision(
  ctx: PluginContext,
  experiment: ExperimentRecord,
  round: RoundRecord,
  status: RoundStatus,
): Promise<RoundRecord> {
  const updatedRound: RoundRecord = { ...round, status };
  await setRound(ctx, experiment.companyId, updatedRound);
  let bestRoundId = experiment.bestRoundId;
  if (status === "kept") {
    bestRoundId = updatedRound.id;
  }
  const updatedExperiment: ExperimentRecord = {
    ...experiment,
    bestRoundId,
    status: "completed",
    currentRoundId: null,
    pendingRoundKind: null,
    queuedAt: null,
    activeLeaseKey: null,
    activeLeaseAcquiredAt: null,
    lastError: null,
    updatedAt: nowIso(),
  };
  await releaseWorkspaceLease(ctx, updatedExperiment);
  await setExperiment(ctx, updatedExperiment);
  await writeRoundComment(ctx, updatedExperiment, updatedRound, experiment.baselineRoundId ? await getRound(ctx, experiment.companyId, experiment.baselineRoundId) : null);
  return updatedRound;
}

async function runPendingRound(ctx: PluginContext, companyId: string, experimentId: string): Promise<RoundRecord> {
  const experiment = await getExperiment(ctx, companyId, experimentId);
  if (!experiment) throw new Error(`Experiment not found: ${experimentId}`);
  if (!experiment.pendingRoundKind) throw new Error("No pending round is queued for this experiment.");
  const pendingRoundKind = experiment.pendingRoundKind;
  const roundNumber = experiment.roundIds.length + 1;
  const roundId = randomUUID();
  const baseExperiment: ExperimentRecord = {
    ...experiment,
    status: "running",
    currentRoundId: roundId,
    queuedAt: null,
    updatedAt: nowIso(),
  };
  await setExperiment(ctx, baseExperiment);

  const workspacePath = await resolveWorkspacePath(ctx, baseExperiment);
  const gitRefBefore = await captureGitRef(workspacePath);
  const baselineRound = baseExperiment.baselineRoundId
    ? await getRound(ctx, companyId, baseExperiment.baselineRoundId)
    : null;

  const initialRound: RoundRecord = {
    version: 2,
    id: roundId,
    experimentId,
    roundNumber,
    kind: pendingRoundKind,
    status: "running",
    agentId: baseExperiment.agentId ?? null,
    runId: null,
    candidateSummary: null,
    metricResult: emptyMetric(baseExperiment.benchmark),
    scoreResult: {
      rawText: baseExperiment.scorecard.rawText,
      criteria: [],
      totalPassed: 0,
      totalApplicable: 0,
      regressionFlags: [],
      notes: [],
    },
    confidence: 0,
    gitRefBefore,
    gitRefAfter: null,
    leaseKey: baseExperiment.activeLeaseKey ?? null,
    attemptCount: 1,
    failureKind: null,
    artifacts: [],
    startedAt: nowIso(),
    finishedAt: null,
  };
  await setRound(ctx, companyId, initialRound);

  try {
    const agentResult = await collectAgentSummary(ctx, baseExperiment, pendingRoundKind);
    const metricResult = await runBenchmark(workspacePath, baseExperiment.benchmark);
    const gitRefAfter = await captureGitRef(workspacePath);
    const scoreResult = buildScoreResult(baseExperiment, metricResult, baselineRound, agentResult.summary);
    const artifacts = buildArtifacts(metricResult, agentResult.summary);
    const finalStatus: RoundStatus =
      pendingRoundKind === "baseline"
        ? "kept"
        : "verifying";
    const finalRound: RoundRecord = {
      ...initialRound,
      status: finalStatus,
      runId: agentResult.runId,
      candidateSummary: agentResult.summary,
      metricResult,
      scoreResult,
      confidence: calculateConfidence(metricResult, scoreResult),
      gitRefAfter,
      artifacts,
      finishedAt: nowIso(),
    };

    const nextExperiment: ExperimentRecord = {
      ...baseExperiment,
      status: "completed",
      currentRoundId: null,
      pendingRoundKind: null,
      queuedAt: null,
      baselineRoundId:
        pendingRoundKind === "baseline"
          ? finalRound.id
          : baseExperiment.baselineRoundId,
      bestRoundId:
        pendingRoundKind === "baseline"
          ? finalRound.id
          : baseExperiment.bestRoundId,
      roundIds: [...baseExperiment.roundIds, finalRound.id],
      activeLeaseKey: null,
      activeLeaseAcquiredAt: null,
      lastError: null,
      updatedAt: nowIso(),
      lastDeltaSummary: buildDeltaSummary(baseExperiment, baselineRound, finalRound),
    };
    await setRound(ctx, companyId, finalRound);
    await releaseWorkspaceLease(ctx, nextExperiment);
    await setExperiment(ctx, nextExperiment);
    await writeRoundComment(ctx, nextExperiment, finalRound, baselineRound);
    return finalRound;
  } catch (error) {
    const failedRound: RoundRecord = {
      ...initialRound,
      status: "failed",
      confidence: 0,
      failureKind: resolveFailureKind(error),
      artifacts: [
        {
          kind: "notes",
          label: "Failure",
          content: truncate(error instanceof Error ? error.message : String(error), 2000),
        },
      ],
      finishedAt: nowIso(),
    };
    const failedExperiment: ExperimentRecord = {
      ...baseExperiment,
      status: resolveFailureKind(error) === "workspace" ? "blocked" : "failed",
      currentRoundId: null,
      pendingRoundKind: null,
      queuedAt: null,
      roundIds: [...baseExperiment.roundIds, failedRound.id],
      activeLeaseKey: null,
      activeLeaseAcquiredAt: null,
      lastError: error instanceof Error ? error.message : String(error),
      updatedAt: nowIso(),
      lastDeltaSummary: error instanceof Error ? error.message : String(error),
    };
    await setRound(ctx, companyId, failedRound);
    await releaseWorkspaceLease(ctx, failedExperiment);
    await setExperiment(ctx, failedExperiment);
    await writeRoundComment(ctx, failedExperiment, failedRound, baselineRound);
    throw error;
  }
}

function summarizeExperiment(experiment: ExperimentRecord, rounds: RoundRecord[]): DashboardExperimentSummary {
  const baseline = experiment.baselineRoundId ? rounds.find((round) => round.id === experiment.baselineRoundId) ?? null : null;
  const best = experiment.bestRoundId ? rounds.find((round) => round.id === experiment.bestRoundId) ?? null : null;
  const latest = rounds[rounds.length - 1] ?? null;
  return {
    id: experiment.id,
    title: experiment.title,
    status: experiment.status,
    targetKind: experiment.targetKind,
    projectId: experiment.projectId,
    issueId: experiment.issueId ?? null,
    baselineMetric: baseline?.metricResult.value ?? null,
    bestMetric: best?.metricResult.value ?? null,
    latestMetric: latest?.metricResult.value ?? null,
    latestDelta: experiment.lastDeltaSummary ?? null,
    roundsCompleted: rounds.length,
    updatedAt: experiment.updatedAt,
  };
}

async function buildSummary(ctx: PluginContext, companyId: string): Promise<AutoresearchDashboardSummary> {
  const experiments = await listExperiments(ctx, companyId);
  const summaries = await Promise.all(
    experiments.map(async (experiment) => summarizeExperiment(experiment, await listRounds(ctx, companyId, experiment))),
  );
  const today = new Date().toISOString().slice(0, 10);
  const completedToday = summaries.filter((summary) => summary.updatedAt.slice(0, 10) === today).length;
  return {
    active: summaries.filter((summary) => !["completed", "cancelled"].includes(summary.status)).length,
    running: summaries.filter((summary) => summary.status === "running").length,
    blocked: summaries.filter((summary) => summary.status === "blocked" || summary.status === "failed").length,
    completedToday,
    experiments: summaries.slice(0, 12),
  };
}

async function recoverQueuedOrStaleExperiments(ctx: PluginContext, companyId: string): Promise<void> {
  const settings = await getSettings(ctx);
  const experiments = await listExperiments(ctx, companyId);
  const staleCutoff = Date.now() - settings.staleRunMinutes * 60 * 1000;
  for (const experiment of experiments) {
    if (experiment.status === "queued" && experiment.pendingRoundKind) {
      await runPendingRound(ctx, companyId, experiment.id).catch((error) => {
        ctx.logger.warn("Queued experiment recovery failed", { experimentId: experiment.id, error: String(error) });
      });
      continue;
    }
    if (experiment.status === "running" && experiment.currentRoundId) {
      const round = await getRound(ctx, companyId, experiment.currentRoundId);
      if (!round) {
        const repairedExperiment: ExperimentRecord = {
          ...experiment,
          status: "blocked",
          currentRoundId: null,
          pendingRoundKind: null,
          queuedAt: null,
          activeLeaseKey: null,
          activeLeaseAcquiredAt: null,
          recoveryCount: experiment.recoveryCount + 1,
          lastError: "Running round record was missing during recovery.",
          lastDeltaSummary: "Running round record was missing during recovery.",
          updatedAt: nowIso(),
        };
        await releaseWorkspaceLease(ctx, repairedExperiment);
        await setExperiment(ctx, repairedExperiment);
        await writeRecoveryComment(
          ctx,
          repairedExperiment,
          "Running round state was incomplete after restart, so the experiment was blocked for manual review.",
        );
        continue;
      }
      const startedAtMs = new Date(round.startedAt).getTime();
      if (Number.isFinite(startedAtMs) && startedAtMs < staleCutoff) {
        const updatedRound: RoundRecord = {
          ...round,
          status: "failed",
          failureKind: "stale",
          finishedAt: nowIso(),
          artifacts: [
            ...round.artifacts,
            {
              kind: "notes",
              label: "Recovery",
              content: `Marked stale after ${settings.staleRunMinutes} minutes without completion.`,
            },
          ],
        };
        await setRound(ctx, companyId, updatedRound);
        const blockedExperiment: ExperimentRecord = {
          ...experiment,
          status: "blocked",
          currentRoundId: null,
          pendingRoundKind: null,
          queuedAt: null,
          activeLeaseKey: null,
          activeLeaseAcquiredAt: null,
          recoveryCount: experiment.recoveryCount + 1,
          lastError: "A running round was marked stale and blocked for review.",
          updatedAt: nowIso(),
          lastDeltaSummary: "A running round was marked stale and blocked for review.",
        };
        await releaseWorkspaceLease(ctx, blockedExperiment);
        await setExperiment(ctx, blockedExperiment);
        await writeRecoveryComment(
          ctx,
          blockedExperiment,
          `A running round was marked stale after ${settings.staleRunMinutes} minute(s) without completion.`,
        );
      }
    }
  }
}

function validateActionInput<T extends { companyId?: string }>(input: T): asserts input is T & { companyId: string } {
  if (!input.companyId) throw new Error("companyId is required");
}

async function registerDataHandlers(ctx: PluginContext): Promise<void> {
  ctx.data.register("health", async () => ({
    status: "ok",
    checkedAt: nowIso(),
    message: "Paperclip autoresearch worker ready",
  }));

  ctx.data.register("plugin-config", async () => await getSettings(ctx));
  ctx.data.register("settings.get", async () => await getSettings(ctx));

  ctx.data.register("summary", async (params) => {
    validateActionInput(params);
    return await buildSummary(ctx, params.companyId);
  });

  ctx.data.register("projects", async (params) => {
    validateActionInput(params);
    return await ctx.projects.list({ companyId: params.companyId, limit: 200, offset: 0 });
  });

  ctx.data.register("workspaces", async (params) => {
    validateActionInput(params);
    const projectId = typeof params.projectId === "string" ? params.projectId : "";
    if (!projectId) return [] as ProjectWorkspaceOption[];
    const workspaces = await ctx.projects.listWorkspaces(projectId, params.companyId);
    return workspaces.map<ProjectWorkspaceOption>((workspace) => ({
      id: workspace.id,
      projectId,
      label:
        ("title" in workspace && typeof workspace.title === "string" && workspace.title.length > 0
          ? workspace.title
          : workspace.id),
      path: "path" in workspace ? String((workspace as { path?: string | null }).path ?? "") : null,
    }));
  });

  ctx.data.register("agents", async (params) => {
    validateActionInput(params);
    return await ctx.agents.list({ companyId: params.companyId, limit: 200, offset: 0 });
  });

  ctx.data.register("experiments.list", async (params) => {
    validateActionInput(params);
    const projectId = typeof params.projectId === "string" ? params.projectId : null;
    const experiments = await listExperiments(ctx, params.companyId);
    return projectId ? experiments.filter((experiment) => experiment.projectId === projectId) : experiments;
  });

  ctx.data.register("experiments.get", async (params) => {
    validateActionInput(params);
    const experimentId = typeof params.experimentId === "string" ? params.experimentId : "";
    if (!experimentId) return null;
    return await getExperiment(ctx, params.companyId, experimentId);
  });

  ctx.data.register("rounds.list", async (params) => {
    validateActionInput(params);
    const experimentId = typeof params.experimentId === "string" ? params.experimentId : "";
    if (!experimentId) return [];
    const experiment = await getExperiment(ctx, params.companyId, experimentId);
    if (!experiment) return [];
    return await listRounds(ctx, params.companyId, experiment);
  });

  ctx.data.register("issue-experiment", async (params) => {
    validateActionInput(params);
    const issueId = typeof params.issueId === "string" ? params.issueId : "";
    if (!issueId) return null;
    const experimentId = await getIssueState<string | null>(ctx, issueId, STATE_KEYS.issueLink, null);
    return experimentId ? await getExperiment(ctx, params.companyId, experimentId) : null;
  });
}

async function registerActionHandlers(ctx: PluginContext): Promise<void> {
  ctx.actions.register("experiments.create", async (params) => {
    const experiment = await createExperimentRecord(ctx, params as unknown as CreateExperimentInput);
    return experiment;
  });

  ctx.actions.register("experiments.startBaseline", async (params) => {
    const input = params as unknown as ExperimentActionInput;
    validateActionInput(input);
    const experiment = await getExperiment(ctx, input.companyId, input.experimentId);
    if (!experiment) throw new Error("Experiment not found.");
    await queueRound(ctx, experiment, "baseline");
    return await runPendingRound(ctx, input.companyId, input.experimentId);
  });

  ctx.actions.register("experiments.startCandidate", async (params) => {
    const input = params as unknown as ExperimentActionInput;
    validateActionInput(input);
    const experiment = await getExperiment(ctx, input.companyId, input.experimentId);
    if (!experiment) throw new Error("Experiment not found.");
    await queueRound(ctx, experiment, "candidate");
    return await runPendingRound(ctx, input.companyId, input.experimentId);
  });

  ctx.actions.register("rounds.keep", async (params) => {
    const input = params as unknown as RoundDecisionInput;
    validateActionInput(input);
    const experiment = await getExperiment(ctx, input.companyId, input.experimentId);
    if (!experiment) throw new Error("Experiment not found.");
    const round = await getRound(ctx, input.companyId, input.roundId);
    if (!round) throw new Error("Round not found.");
    return await updateExperimentAfterDecision(ctx, experiment, round, "kept");
  });

  ctx.actions.register("rounds.discard", async (params) => {
    const input = params as unknown as RoundDecisionInput;
    validateActionInput(input);
    const experiment = await getExperiment(ctx, input.companyId, input.experimentId);
    if (!experiment) throw new Error("Experiment not found.");
    const round = await getRound(ctx, input.companyId, input.roundId);
    if (!round) throw new Error("Round not found.");
    return await updateExperimentAfterDecision(ctx, experiment, round, "discarded");
  });

  ctx.actions.register("experiments.pause", async (params) => {
    const input = params as unknown as ExperimentActionInput;
    validateActionInput(input);
    const experiment = await getExperiment(ctx, input.companyId, input.experimentId);
    if (!experiment) throw new Error("Experiment not found.");
    const updated: ExperimentRecord = {
      ...experiment,
      status: "blocked",
      pendingRoundKind: null,
      currentRoundId: null,
      queuedAt: null,
      activeLeaseKey: null,
      activeLeaseAcquiredAt: null,
      lastError: "Paused by operator.",
      updatedAt: nowIso(),
    };
    await releaseWorkspaceLease(ctx, updated);
    await setExperiment(ctx, updated);
    return updated;
  });

  ctx.actions.register("experiments.resume", async (params) => {
    const input = params as unknown as ExperimentActionInput;
    validateActionInput(input);
    const experiment = await getExperiment(ctx, input.companyId, input.experimentId);
    if (!experiment) throw new Error("Experiment not found.");
    const nextKind: RoundKind = experiment.baselineRoundId ? "candidate" : "baseline";
    return await queueRound(ctx, experiment, nextKind);
  });

  ctx.actions.register("experiments.cancel", async (params) => {
    const input = params as unknown as ExperimentActionInput;
    validateActionInput(input);
    const experiment = await getExperiment(ctx, input.companyId, input.experimentId);
    if (!experiment) throw new Error("Experiment not found.");
    const updated: ExperimentRecord = {
      ...experiment,
      status: "cancelled",
      pendingRoundKind: null,
      currentRoundId: null,
      queuedAt: null,
      activeLeaseKey: null,
      activeLeaseAcquiredAt: null,
      lastError: "Cancelled by operator.",
      updatedAt: nowIso(),
    };
    await releaseWorkspaceLease(ctx, updated);
    await setExperiment(ctx, updated);
    return updated;
  });
}

async function registerJobs(ctx: PluginContext): Promise<void> {
  ctx.jobs.register(JOB_KEYS.tick, async (_job: PluginJobContext) => {
    const companyIds = await getInstanceState<string[]>(ctx, STATE_KEYS.companyIndex, []);
    for (const companyId of companyIds) {
      await recoverQueuedOrStaleExperiments(ctx, companyId);
    }
  });
}

const plugin = definePlugin({
  async setup(ctx) {
    currentContext = ctx;
    await registerJobs(ctx);
    await registerDataHandlers(ctx);
    await registerActionHandlers(ctx);
  },

  async onHealth() {
    const ctx = currentContext;
    if (!ctx) {
      return {
        status: "degraded",
        message: "Worker has not completed setup yet.",
      };
    }
    const companyIds = await getInstanceState<string[]>(ctx, STATE_KEYS.companyIndex, []);
    return {
      status: "ok",
      message: "Paperclip autoresearch worker is running",
      details: {
        version: PLUGIN_VERSION,
        companiesTracked: companyIds.length,
      },
    };
  },

  async onConfigChanged(newConfig) {
    currentContext?.logger.info("Autoresearch config changed", {
      configKeys: Object.keys(newConfig ?? {}),
    });
  }
});

export default plugin;
runWorker(plugin, import.meta.url);
