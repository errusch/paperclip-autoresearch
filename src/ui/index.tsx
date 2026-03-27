import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  useHostContext,
  usePluginAction,
  usePluginData,
  type PluginDetailTabProps,
  type PluginPageProps,
  type PluginSettingsPageProps,
  type PluginWidgetProps,
} from "@paperclipai/plugin-sdk/ui";
import { DEFAULT_CONFIG, EXPERIMENT_TEMPLATES, PLUGIN_ID } from "../constants.js";
import type {
  AutoresearchDashboardSummary,
  AutoresearchSettings,
  ExperimentRecord,
  ProjectWorkspaceOption,
  RoundRecord,
  TargetKind,
} from "../contracts.js";

type ProjectRecord = { id: string; title?: string | null; name?: string | null };
type AgentRecord = { id: string; name?: string | null; title?: string | null; model?: string | null; status?: string | null };

const pageStyle: CSSProperties = {
  display: "grid",
  gap: 16,
  padding: 16,
};

const cardStyle: CSSProperties = {
  border: "1px solid color-mix(in oklab, var(--border) 88%, transparent)",
  borderRadius: 16,
  padding: 16,
  background:
    "linear-gradient(180deg, color-mix(in oklab, var(--card) 96%, white) 0%, color-mix(in oklab, var(--card) 100%, black) 100%)",
  boxShadow: "0 1px 0 rgba(255,255,255,0.04) inset",
};

const subtleCardStyle: CSSProperties = {
  ...cardStyle,
  borderRadius: 12,
  padding: 12,
};

const gridStyle: CSSProperties = {
  display: "grid",
  gap: 16,
  gridTemplateColumns: "minmax(320px, 380px) minmax(0, 1fr)",
};

const pillStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "4px 10px",
  borderRadius: 999,
  fontSize: 12,
  fontWeight: 600,
  border: "1px solid color-mix(in oklab, var(--border) 78%, transparent)",
};

const buttonStyle: CSSProperties = {
  borderRadius: 10,
  border: "1px solid color-mix(in oklab, var(--border) 76%, transparent)",
  padding: "8px 12px",
  fontSize: 13,
  fontWeight: 600,
  background: "color-mix(in oklab, var(--card) 92%, transparent)",
  cursor: "pointer",
};

const inputStyle: CSSProperties = {
  width: "100%",
  borderRadius: 10,
  border: "1px solid color-mix(in oklab, var(--border) 76%, transparent)",
  background: "color-mix(in oklab, var(--background) 96%, black)",
  color: "inherit",
  padding: "10px 12px",
  fontSize: 13,
};

const mutedTextStyle: CSSProperties = {
  fontSize: 12,
  color: "var(--muted-foreground)",
};

function formatMetric(value: number | null | undefined, unit: string | null | undefined): string {
  return `${value ?? "—"} ${unit ?? ""}`.trim();
}

function formatScore(round: RoundRecord): string {
  return `${round.scoreResult.totalPassed}/${round.scoreResult.totalApplicable}`;
}

function preferredDemoAgent(agents: AgentRecord[]): AgentRecord | null {
  return agents.find((agent) => /quinn/i.test(agent.title || agent.name || "")) ?? agents[0] ?? null;
}

function decisionLabel(round: RoundRecord): string {
  if (round.status === "kept") return "kept";
  if (round.status === "discarded") return "discarded";
  if (round.status === "verifying") return "awaiting keep/discard";
  if (round.status === "failed") return "failed";
  return round.status;
}

function failureLines(round: RoundRecord): string[] {
  if (round.scoreResult.regressionFlags.length > 0) return round.scoreResult.regressionFlags;
  if (round.failureKind) return [`Failure kind: ${round.failureKind}`];
  return [];
}

function latestRound(rounds: RoundRecord[]): RoundRecord | null {
  return rounds.length > 0 ? rounds[rounds.length - 1] : null;
}

function baselineRound(experiment: ExperimentRecord | null, rounds: RoundRecord[]): RoundRecord | null {
  if (!experiment?.baselineRoundId) return null;
  return rounds.find((round) => round.id === experiment.baselineRoundId) ?? null;
}

function bestRound(experiment: ExperimentRecord | null, rounds: RoundRecord[]): RoundRecord | null {
  if (!experiment?.bestRoundId) return null;
  return rounds.find((round) => round.id === experiment.bestRoundId) ?? null;
}

function buildCompanyPath(companyPrefix: string | null, path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  if (companyPrefix) return `/${companyPrefix}${normalizedPath}`;
  if (typeof window !== "undefined") {
    const [firstSegment] = window.location.pathname.split("/").filter(Boolean);
    if (firstSegment && /^[A-Z0-9]+$/i.test(firstSegment) && firstSegment !== "instance") {
      return `/${firstSegment}${normalizedPath}`;
    }
  }
  return normalizedPath;
}

function hostFetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  return fetch(path, {
    credentials: "include",
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  }).then(async (response) => {
    if (!response.ok) {
      const text = await response.text();
      throw new Error(text || `Request failed: ${response.status}`);
    }
    return await response.json() as T;
  });
}

function useAutoRefresh(intervalMs = 10_000) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const handle = window.setInterval(() => setTick((current) => current + 1), intervalMs);
    return () => window.clearInterval(handle);
  }, [intervalMs]);
  return [tick, () => setTick((current) => current + 1)] as const;
}

function useSettingsConfig() {
  const [configJson, setConfigJson] = useState<Record<string, unknown>>({ ...DEFAULT_CONFIG });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    hostFetchJson<{ configJson?: Record<string, unknown> | null } | null>(`/api/plugins/${PLUGIN_ID}/config`)
      .then((result) => {
        if (cancelled) return;
        setConfigJson({ ...DEFAULT_CONFIG, ...(result?.configJson ?? {}) });
        setError(null);
      })
      .catch((nextError) => {
        if (cancelled) return;
        setError(nextError instanceof Error ? nextError.message : String(nextError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function save(nextConfig: Record<string, unknown>) {
    setSaving(true);
    try {
      await hostFetchJson(`/api/plugins/${PLUGIN_ID}/config`, {
        method: "POST",
        body: JSON.stringify({ configJson: nextConfig }),
      });
      setConfigJson(nextConfig);
      setError(null);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : String(nextError));
      throw nextError;
    } finally {
      setSaving(false);
    }
  }

  return { configJson, setConfigJson, loading, saving, error, save };
}

function StatusPill({ status }: { status: string }) {
  const tone: CSSProperties =
    status === "running"
      ? { color: "#0ea5e9", borderColor: "rgba(14,165,233,0.35)" }
      : status === "completed" || status === "kept"
        ? { color: "#10b981", borderColor: "rgba(16,185,129,0.35)" }
        : status === "failed" || status === "blocked" || status === "discarded"
          ? { color: "#f97316", borderColor: "rgba(249,115,22,0.35)" }
          : {};
  return <span style={{ ...pillStyle, ...tone }}>{status}</span>;
}

function StatCard({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return (
    <div style={cardStyle}>
      <div style={{ ...mutedTextStyle, textTransform: "uppercase", letterSpacing: 0.5 }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>{value}</div>
      {detail ? <div style={{ marginTop: 6, ...mutedTextStyle }}>{detail}</div> : null}
    </div>
  );
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section style={cardStyle}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", marginBottom: 12 }}>
        <strong>{title}</strong>
        {action}
      </div>
      <div style={{ display: "grid", gap: 12 }}>{children}</div>
    </section>
  );
}

function ExperimentList({
  experiments,
  selectedId,
  onSelect,
}: {
  experiments: ExperimentRecord[];
  selectedId: string | null;
  onSelect: (experimentId: string) => void;
}) {
  if (experiments.length === 0) {
    return <div style={subtleCardStyle}>No experiments yet. Create one to start tracking baseline and candidate rounds.</div>;
  }
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {experiments.map((experiment) => (
        <button
          key={experiment.id}
          type="button"
          onClick={() => onSelect(experiment.id)}
          style={{
            ...subtleCardStyle,
            textAlign: "left",
            cursor: "pointer",
            borderColor:
              experiment.id === selectedId
                ? "rgba(14,165,233,0.45)"
                : "color-mix(in oklab, var(--border) 76%, transparent)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
            <div>
              <div style={{ fontWeight: 700 }}>{experiment.title}</div>
              <div style={mutedTextStyle}>{experiment.targetKind} · {experiment.targetRef || "[unset target]"}</div>
            </div>
            <StatusPill status={experiment.status} />
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <span style={pillStyle}>Rounds {experiment.roundIds.length}</span>
            {experiment.issueId ? <span style={pillStyle}>Issue linked</span> : null}
            {experiment.agentId ? <span style={pillStyle}>Agent attached</span> : null}
          </div>
        </button>
      ))}
    </div>
  );
}

function RoundList({
  rounds,
  onKeep,
  onDiscard,
}: {
  rounds: RoundRecord[];
  onKeep: (roundId: string) => void;
  onDiscard: (roundId: string) => void;
}) {
  if (rounds.length === 0) {
    return <div style={subtleCardStyle}>No rounds yet.</div>;
  }
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {rounds.map((round) => (
        <div key={round.id} style={subtleCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "start" }}>
            <div>
              <div style={{ fontWeight: 700 }}>Round {round.roundNumber} · {round.kind}</div>
              <div style={mutedTextStyle}>
                Latest result: {formatMetric(round.metricResult.value, round.metricResult.unit)} · Score {formatScore(round)}
              </div>
            </div>
            <StatusPill status={round.status} />
          </div>
          <div style={{ marginTop: 10, ...mutedTextStyle }}>
            Decision {decisionLabel(round)} · Confidence {round.confidence} · Exit {round.metricResult.exitCode} · Duration {Math.round(round.metricResult.durationMs / 1000)}s
          </div>
          {round.failureKind ? (
            <div style={{ marginTop: 8, ...mutedTextStyle }}>Failure kind: {round.failureKind}</div>
          ) : null}
          {round.scoreResult.criteria.length > 0 ? (
            <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
              {round.scoreResult.criteria.map((criterion) => (
                <div key={criterion.key} style={mutedTextStyle}>
                  {criterion.passed === true ? "PASS" : criterion.passed === false ? "FAIL" : "CHECK"} · {criterion.label}
                </div>
              ))}
            </div>
          ) : null}
          {round.candidateSummary ? (
            <pre style={{ marginTop: 10, whiteSpace: "pre-wrap", fontSize: 12, ...subtleCardStyle }}>{round.candidateSummary}</pre>
          ) : null}
          {failureLines(round).length > 0 ? (
            <div style={{ marginTop: 10, ...subtleCardStyle }}>
              <strong style={{ fontSize: 12 }}>What still fails</strong>
              <div style={{ display: "grid", gap: 4, marginTop: 8 }}>
                {failureLines(round).map((line) => (
                  <div key={line} style={mutedTextStyle}>- {line}</div>
                ))}
              </div>
            </div>
          ) : null}
          {round.artifacts.length > 0 ? (
            <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
              {round.artifacts.map((artifact) => (
                <details key={`${round.id}-${artifact.label}`} style={subtleCardStyle}>
                  <summary style={{ cursor: "pointer", fontSize: 12, fontWeight: 700 }}>
                    {artifact.label}
                  </summary>
                  <pre style={{ marginTop: 10, whiteSpace: "pre-wrap", fontSize: 12 }}>{artifact.content}</pre>
                </details>
              ))}
            </div>
          ) : null}
          {round.status === "verifying" ? (
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <button type="button" style={buttonStyle} onClick={() => onKeep(round.id)}>Keep</button>
              <button type="button" style={buttonStyle} onClick={() => onDiscard(round.id)}>Discard</button>
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function QuickDemoPanel({
  companyId,
  project,
  workspaces,
  agents,
  onCreated,
  refresh,
}: {
  companyId: string;
  project: ProjectRecord | null;
  workspaces: ProjectWorkspaceOption[];
  agents: AgentRecord[];
  onCreated: (experimentId: string) => void;
  refresh: () => void;
}) {
  const createExperiment = usePluginAction("experiments.create");
  const startBaseline = usePluginAction("experiments.startBaseline");
  const [runningKind, setRunningKind] = useState<"acceptance" | "recovery" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const workspace = workspaces[0] ?? null;

  async function launch(kind: "acceptance" | "recovery") {
    if (!project || !workspace) return;
    setRunningKind(kind);
    setError(null);
    try {
      const benchmarkCommand =
        kind === "acceptance"
          ? `node -e "console.log('score: 10')"`
          : `node -e "setTimeout(() => console.log('score: 20'), 30000)"`;
      const experiment = await createExperiment({
        companyId,
        projectId: project.id,
        workspaceId: workspace.id,
        workspacePath: workspace.path ?? "",
        createIssue: true,
        agentId: null,
        title: kind === "acceptance" ? "Local demo: Acceptance lifecycle" : "Local demo: Recovery behavior",
        targetKind: "skill",
        targetRef: kind === "acceptance" ? "skills/local-demo" : "skills/local-demo-recovery",
        instructions:
          kind === "acceptance"
            ? "Local acceptance demo for Paperclip Autoresearch. No code changes are required. Produce a short candidate summary so the operator can see the round history and issue comments clearly."
            : "Local recovery demo for Paperclip Autoresearch. Do not change code. This run is intentionally slow so the operator can restart Paperclip mid-flight and watch the experiment recover into a visible blocked state.",
        benchmarkCommand,
        metricName: "points",
        metricUnit: "pts",
        metricDirection: "higher",
        metricRegex: "(-?\\\\d+(?:\\\\.\\\\d+)?)",
        evalPlanText: EXPERIMENT_TEMPLATES.skill.evalPlanText,
        scorecardText: EXPERIMENT_TEMPLATES.skill.scorecardText,
      }) as ExperimentRecord;
      onCreated(experiment.id);
      await startBaseline({ companyId, experimentId: experiment.id });
      refresh();
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : String(nextError));
    } finally {
      setRunningKind(null);
    }
  }

  return (
    <div style={{ ...subtleCardStyle, display: "grid", gap: 10 }}>
      <div>
        <strong style={{ display: "block", marginBottom: 4 }}>Try the local demo</strong>
        <div style={mutedTextStyle}>
          {project && workspace
            ? `Use ${project.title || project.name || project.id} and ${workspace.path || workspace.label} to launch a known-good demo run.`
            : "Choose a project with a workspace to unlock the one-click demo buttons."}
        </div>
      </div>
      <div style={{ display: "grid", gap: 6, ...mutedTextStyle }}>
        <div>1. Create a demo experiment linked to a Paperclip issue.</div>
        <div>2. Start the baseline automatically so the round history populates immediately.</div>
        <div>3. Open the experiment detail and run a candidate, or use the recovery demo to test restart handling.</div>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          style={buttonStyle}
          disabled={!project || !workspace || runningKind !== null}
          onClick={() => void launch("acceptance")}
        >
          {runningKind === "acceptance" ? "Launching demo…" : "Start acceptance demo"}
        </button>
        <button
          type="button"
          style={buttonStyle}
          disabled={!project || !workspace || runningKind !== null}
          onClick={() => void launch("recovery")}
        >
          {runningKind === "recovery" ? "Launching recovery…" : "Start recovery demo"}
        </button>
      </div>
      <div style={mutedTextStyle}>Quick demo runs without an agent so the first baseline/candidate loop finishes fast on a fresh local install.</div>
      {error ? <div style={{ color: "#f97316", fontSize: 12 }}>{error}</div> : null}
    </div>
  );
}

function CreateExperimentForm({
  companyId,
  projectId,
  agents,
  workspaces,
  settings,
  onCreated,
  refresh,
}: {
  companyId: string;
  projectId: string;
  agents: AgentRecord[];
  workspaces: ProjectWorkspaceOption[];
  settings: AutoresearchSettings | undefined;
  onCreated: (experimentId: string) => void;
  refresh: () => void;
}) {
  const createExperiment = usePluginAction("experiments.create");
  const [workspaceId, setWorkspaceId] = useState("");
  const [workspacePath, setWorkspacePath] = useState("");
  const [agentId, setAgentId] = useState("");
  const [title, setTitle] = useState("");
  const [targetKind, setTargetKind] = useState<TargetKind>((settings?.defaultTargetKind ?? "skill") as TargetKind);
  const [templateKey, setTemplateKey] = useState<TargetKind>((settings?.defaultTargetKind ?? "skill") as TargetKind);
  const [targetRef, setTargetRef] = useState("");
  const [instructions, setInstructions] = useState("");
  const [benchmarkCommand, setBenchmarkCommand] = useState(settings?.defaultBenchmarkCommand ?? DEFAULT_CONFIG.defaultBenchmarkCommand);
  const [metricName, setMetricName] = useState(settings?.defaultMetricName ?? DEFAULT_CONFIG.defaultMetricName);
  const [metricUnit, setMetricUnit] = useState(settings?.defaultMetricUnit ?? DEFAULT_CONFIG.defaultMetricUnit);
  const [metricDirection, setMetricDirection] = useState(settings?.defaultMetricDirection ?? DEFAULT_CONFIG.defaultMetricDirection);
  const [metricRegex, setMetricRegex] = useState(settings?.defaultMetricRegex ?? DEFAULT_CONFIG.defaultMetricRegex);
  const [evalPlanText, setEvalPlanText] = useState(EXPERIMENT_TEMPLATES.skill.evalPlanText);
  const [scorecardText, setScorecardText] = useState(EXPERIMENT_TEMPLATES.skill.scorecardText);
  const [createIssue, setCreateIssue] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!workspaceId && workspaces.length > 0) {
      setWorkspaceId(workspaces[0].id);
      setWorkspacePath(workspaces[0].path ?? "");
    }
  }, [workspaceId, workspaces]);

  useEffect(() => {
    const template = EXPERIMENT_TEMPLATES[templateKey];
    setTargetKind(templateKey);
    setEvalPlanText(template.evalPlanText);
    setScorecardText(template.scorecardText);
    if (!title.trim()) {
      setTitle(template.titlePrefix);
    }
  }, [templateKey]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const experiment = await createExperiment({
        companyId,
        projectId,
        workspaceId,
        workspacePath,
        createIssue,
        agentId: agentId || null,
        title,
        targetKind,
        targetRef,
        instructions,
        benchmarkCommand,
        metricName,
        metricUnit,
        metricDirection,
        metricRegex,
        evalPlanText,
        scorecardText,
      }) as ExperimentRecord;
      onCreated(experiment.id);
      refresh();
      setTitle("");
      setTargetRef("");
      setInstructions("");
      setError(null);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : String(nextError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: "grid", gap: 10 }}>
      <select value={templateKey} onChange={(event) => setTemplateKey(event.target.value as TargetKind)} style={inputStyle}>
        <option value="skill">{EXPERIMENT_TEMPLATES.skill.label}</option>
        <option value="product_skill">{EXPERIMENT_TEMPLATES.product_skill.label}</option>
        <option value="repo_workflow">{EXPERIMENT_TEMPLATES.repo_workflow.label}</option>
      </select>
      <select
        value={workspaceId}
        onChange={(event) => {
          const next = workspaces.find((workspace) => workspace.id === event.target.value);
          setWorkspaceId(event.target.value);
          setWorkspacePath(next?.path ?? "");
        }}
        style={inputStyle}
      >
        <option value="">Choose a workspace</option>
        {workspaces.map((workspace) => (
          <option key={workspace.id} value={workspace.id}>
            {workspace.label}
          </option>
        ))}
      </select>
      <select value={targetKind} onChange={(event) => setTargetKind(event.target.value as TargetKind)} style={inputStyle}>
        <option value="skill">Skill</option>
        <option value="product_skill">Product Skill</option>
        <option value="repo_workflow">Repo Workflow</option>
      </select>
      <div style={mutedTextStyle}>
        Template defaults are loaded for the selected experiment type. Edit them before creating the experiment if the target needs something more specific.
      </div>
      <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Experiment title" style={inputStyle} />
      <input value={targetRef} onChange={(event) => setTargetRef(event.target.value)} placeholder="Target ref (path, package, or skill id)" style={inputStyle} />
      <select value={agentId} onChange={(event) => setAgentId(event.target.value)} style={inputStyle}>
        <option value="">No agent</option>
        {agents.map((agent) => (
          <option key={agent.id} value={agent.id}>
            {(agent.title || agent.name || agent.id) + (agent.model ? ` · ${agent.model}` : "")}
          </option>
        ))}
      </select>
      <textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="Target-specific instructions" style={{ ...inputStyle, minHeight: 80 }} />
      <input value={benchmarkCommand} onChange={(event) => setBenchmarkCommand(event.target.value)} placeholder="Benchmark command" style={inputStyle} />
      <div style={{ display: "grid", gap: 10, gridTemplateColumns: "1fr 1fr 1fr" }}>
        <input value={metricName} onChange={(event) => setMetricName(event.target.value)} placeholder="Metric name" style={inputStyle} />
        <input value={metricUnit} onChange={(event) => setMetricUnit(event.target.value)} placeholder="Metric unit" style={inputStyle} />
        <select value={metricDirection} onChange={(event) => setMetricDirection(event.target.value as "higher" | "lower")} style={inputStyle}>
          <option value="higher">Higher is better</option>
          <option value="lower">Lower is better</option>
        </select>
      </div>
      <input value={metricRegex} onChange={(event) => setMetricRegex(event.target.value)} placeholder="Metric regex (capture group 1)" style={inputStyle} />
      <textarea value={evalPlanText} onChange={(event) => setEvalPlanText(event.target.value)} placeholder="Eval plan bullets" style={{ ...inputStyle, minHeight: 90 }} />
      <textarea value={scorecardText} onChange={(event) => setScorecardText(event.target.value)} placeholder="Scorecard bullets" style={{ ...inputStyle, minHeight: 90 }} />
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
        <input type="checkbox" checked={createIssue} onChange={(event) => setCreateIssue(event.target.checked)} />
        Create linked Paperclip issue
      </label>
      {error ? <div style={{ color: "#f97316", fontSize: 12 }}>{error}</div> : null}
      <button type="submit" style={buttonStyle} disabled={submitting || !projectId || !workspaceId}>
        {submitting ? "Creating…" : "Create experiment"}
      </button>
    </form>
  );
}

function ExperimentDetail({
  companyId,
  experiment,
  rounds,
  refresh,
}: {
  companyId: string;
  experiment: ExperimentRecord | null;
  rounds: RoundRecord[];
  refresh: () => void;
}) {
  const startBaseline = usePluginAction("experiments.startBaseline");
  const startCandidate = usePluginAction("experiments.startCandidate");
  const pauseExperiment = usePluginAction("experiments.pause");
  const resumeExperiment = usePluginAction("experiments.resume");
  const cancelExperiment = usePluginAction("experiments.cancel");
  const keepRound = usePluginAction("rounds.keep");
  const discardRound = usePluginAction("rounds.discard");
  const [error, setError] = useState<string | null>(null);

  if (!experiment) {
    return <Section title="Experiment detail">Select an experiment to inspect its rounds and actions.</Section>;
  }

  const baseline = baselineRound(experiment, rounds);
  const latest = latestRound(rounds);
  const best = bestRound(experiment, rounds);
  const canRunBaseline = !experiment.baselineRoundId && !experiment.currentRoundId && !experiment.pendingRoundKind && experiment.status !== "cancelled";
  const canRunCandidate = Boolean(experiment.baselineRoundId) && !experiment.currentRoundId && !experiment.pendingRoundKind && experiment.status !== "cancelled";
  const canPause = experiment.status === "queued" || experiment.status === "running";
  const canResume = experiment.status === "blocked";
  const canCancel = experiment.status !== "cancelled";

  async function runAction(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      refresh();
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : String(nextError));
    }
  }

  return (
    <Section
      title={experiment.title}
      action={<StatusPill status={experiment.status} />}
    >
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <span style={pillStyle}>{experiment.targetKind}</span>
        <span style={pillStyle}>Workspace {experiment.workspaceId}</span>
        {experiment.issueId ? <span style={pillStyle}>Issue {experiment.issueId}</span> : null}
        {experiment.agentId ? <span style={pillStyle}>Agent {experiment.agentId}</span> : null}
        {experiment.activeLeaseKey ? <span style={pillStyle}>Lease active</span> : null}
        {experiment.recoveryCount > 0 ? <span style={pillStyle}>Recoveries {experiment.recoveryCount}</span> : null}
      </div>
      <div style={mutedTextStyle}>
        {experiment.targetRef || "[unset target]"} · {experiment.benchmark.command}
      </div>
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
        <StatCard label="Baseline" value={baseline ? formatMetric(baseline.metricResult.value, baseline.metricResult.unit) : "—"} />
        <StatCard label="Best" value={best ? formatMetric(best.metricResult.value, best.metricResult.unit) : "—"} />
        <StatCard label="Latest" value={latest ? formatMetric(latest.metricResult.value, latest.metricResult.unit) : "—"} />
        <StatCard label="Rounds" value={rounds.length} detail={experiment.lastDeltaSummary || "No delta yet"} />
      </div>
      {experiment.instructions ? <pre style={{ ...subtleCardStyle, whiteSpace: "pre-wrap", fontSize: 12 }}>{experiment.instructions}</pre> : null}
      {experiment.lastError ? (
        <div style={{ ...subtleCardStyle, color: "#f97316" }}>
          <strong style={{ fontSize: 12 }}>Latest error</strong>
          <div style={{ ...mutedTextStyle, marginTop: 6 }}>{experiment.lastError}</div>
        </div>
      ) : null}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" style={buttonStyle} disabled={!canRunBaseline} onClick={() => void runAction(() => startBaseline({ companyId, experimentId: experiment.id }))}>
          Run baseline
        </button>
        <button type="button" style={buttonStyle} disabled={!canRunCandidate} onClick={() => void runAction(() => startCandidate({ companyId, experimentId: experiment.id }))}>
          Run candidate
        </button>
        <button type="button" style={buttonStyle} disabled={!canPause} onClick={() => void runAction(() => pauseExperiment({ companyId, experimentId: experiment.id }))}>
          Pause
        </button>
        <button type="button" style={buttonStyle} disabled={!canResume} onClick={() => void runAction(() => resumeExperiment({ companyId, experimentId: experiment.id }))}>
          Resume
        </button>
        <button type="button" style={buttonStyle} disabled={!canCancel} onClick={() => void runAction(() => cancelExperiment({ companyId, experimentId: experiment.id }))}>
          Cancel
        </button>
      </div>
      {experiment.lastDeltaSummary ? <div style={mutedTextStyle}>Latest delta: {experiment.lastDeltaSummary}</div> : null}
      {error ? <div style={{ color: "#f97316", fontSize: 12 }}>{error}</div> : null}
      <RoundList
        rounds={rounds}
        onKeep={(roundId) => void runAction(() => keepRound({ companyId, experimentId: experiment.id, roundId }))}
        onDiscard={(roundId) => void runAction(() => discardRound({ companyId, experimentId: experiment.id, roundId }))}
      />
    </Section>
  );
}

function DashboardSummaryBlock({ context }: { context: PluginWidgetProps["context"] }) {
  const hostContext = useHostContext();
  const [tick] = useAutoRefresh(10_000);
  const summary = usePluginData<AutoresearchDashboardSummary>("summary", context.companyId ? { companyId: context.companyId, tick } : {});
  const companyPluginUrl = buildCompanyPath(context.companyPrefix ?? hostContext.companyPrefix, "/autoresearch");

  if (!context.companyId) {
    return <div style={cardStyle}>Select a company to view autoresearch.</div>;
  }
  if (summary.loading) {
    return <div style={cardStyle}>Loading autoresearch…</div>;
  }
  if (summary.error) {
    return <div style={cardStyle}>Autoresearch Console failed to render: {summary.error.message}</div>;
  }
  const data = summary.data;
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={cardStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "start" }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700 }}>Paperclip Autoresearch</div>
            <div style={mutedTextStyle}>Plugin-native experiment tracking for skills and product skill packages.</div>
          </div>
          <a href={companyPluginUrl} style={{ ...pillStyle, textDecoration: "none" }}>
            Open console
          </a>
        </div>
        <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(4, minmax(0, 1fr))", marginTop: 14 }}>
          <StatCard label="Active" value={data?.active ?? "—"} />
          <StatCard label="Running" value={data?.running ?? "—"} />
          <StatCard label="Blocked" value={data?.blocked ?? "—"} />
          <StatCard label="Done Today" value={data?.completedToday ?? "—"} />
        </div>
      </div>
      <Section title="Latest Experiments">
        {!data || data.experiments.length === 0 ? (
          <div style={subtleCardStyle}>No experiments yet.</div>
        ) : (
          data.experiments.map((experiment) => (
            <div key={experiment.id} style={subtleCardStyle}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 700 }}>{experiment.title}</div>
                  <div style={mutedTextStyle}>{experiment.latestDelta || "No delta yet."}</div>
                  <div style={{ ...mutedTextStyle, marginTop: 6 }}>
                    Baseline {formatMetric(experiment.baselineMetric, "pts")} · Best {formatMetric(experiment.bestMetric, "pts")} · Latest {formatMetric(experiment.latestMetric, "pts")}
                  </div>
                </div>
                <StatusPill status={experiment.status} />
              </div>
            </div>
          ))
        )}
      </Section>
    </div>
  );
}

function AutoresearchConsole({ context }: { context: PluginPageProps["context"] | PluginDetailTabProps["context"] }) {
  const companyId = context.companyId;
  const [refreshToken, refresh] = useAutoRefresh(15_000);
  const settings = usePluginData<AutoresearchSettings>("settings.get", companyId ? { companyId, refreshToken } : {});
  const projects = usePluginData<ProjectRecord[]>("projects", companyId ? { companyId, refreshToken } : {});
  const agents = usePluginData<AgentRecord[]>("agents", companyId ? { companyId, refreshToken } : {});
  const experiments = usePluginData<ExperimentRecord[]>("experiments.list", companyId ? { companyId, refreshToken } : {});
  const [selectedExperimentId, setSelectedExperimentId] = useState<string | null>(null);
  const selectedExperiment = usePluginData<ExperimentRecord | null>(
    "experiments.get",
    companyId && selectedExperimentId ? { companyId, experimentId: selectedExperimentId, refreshToken } : {},
  );
  const rounds = usePluginData<RoundRecord[]>(
    "rounds.list",
    companyId && selectedExperimentId ? { companyId, experimentId: selectedExperimentId, refreshToken } : {},
  );

  const [projectIdForCreate, setProjectIdForCreate] = useState("");
  const workspaces = usePluginData<ProjectWorkspaceOption[]>(
    "workspaces",
    companyId && projectIdForCreate ? { companyId, projectId: projectIdForCreate, refreshToken } : {},
  );

  useEffect(() => {
    if (!projectIdForCreate && projects.data && projects.data.length > 0) {
      const preferredProject =
        projects.data.find((project) => /local demo/i.test(project.title || project.name || "")) ??
        projects.data[0];
      setProjectIdForCreate(preferredProject.id);
    }
  }, [projectIdForCreate, projects.data]);

  useEffect(() => {
    if (!selectedExperimentId && experiments.data && experiments.data.length > 0) {
      setSelectedExperimentId(experiments.data[0].id);
    }
  }, [selectedExperimentId, experiments.data]);

  if (!companyId) {
    return <div style={pageStyle}>Select a company to view autoresearch.</div>;
  }

  const projectList = projects.data ?? [];
  const agentList = agents.data ?? [];
  const experimentList = experiments.data ?? [];

  return (
    <div style={pageStyle}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "start" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 28 }}>Paperclip Autoresearch</h1>
          <div style={mutedTextStyle}>
            Skill-autoresearch-first experiment control plane with plugin-owned rounds, results, and issue comments.
          </div>
        </div>
        <StatusPill status={selectedExperiment.data?.status ?? "ready"} />
      </div>

      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
        <StatCard label="Experiments" value={experimentList.length} />
        <StatCard label="Projects" value={projectList.length} />
        <StatCard label="Agents" value={agentList.length} />
        <StatCard label="Settings" value={settings.loading ? "…" : settings.data?.commentVerbosity ?? "—"} detail="Comment verbosity" />
      </div>

      <div style={gridStyle}>
        <div style={{ display: "grid", gap: 16 }}>
          <Section title="Create Experiment">
            <select
              value={projectIdForCreate}
              onChange={(event) => setProjectIdForCreate(event.target.value)}
              style={inputStyle}
            >
              <option value="">Choose a project for workspace lookup</option>
              {projectList.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.title || project.name || project.id}
                </option>
              ))}
            </select>
            <QuickDemoPanel
              companyId={companyId}
              project={projectList.find((project) => project.id === projectIdForCreate) ?? null}
              workspaces={workspaces.data ?? []}
              agents={agentList}
              onCreated={(experimentId) => setSelectedExperimentId(experimentId)}
              refresh={refresh}
            />
            <CreateExperimentForm
              companyId={companyId}
              projectId={projectIdForCreate}
              agents={agentList}
              workspaces={workspaces.data ?? []}
              settings={settings.data ?? undefined}
              onCreated={(experimentId) => setSelectedExperimentId(experimentId)}
              refresh={refresh}
            />
          </Section>

          <Section title="Experiments">
            <ExperimentList
              experiments={experimentList}
              selectedId={selectedExperimentId}
              onSelect={setSelectedExperimentId}
            />
          </Section>
        </div>

        <ExperimentDetail
          companyId={companyId}
          experiment={selectedExperiment.data ?? null}
          rounds={rounds.data ?? []}
          refresh={refresh}
        />
      </div>
    </div>
  );
}

export function AutoresearchDashboardWidget(props: PluginWidgetProps) {
  return <DashboardSummaryBlock context={props.context} />;
}

export function AutoresearchPage(props: PluginPageProps) {
  return <AutoresearchConsole context={props.context} />;
}

export function AutoresearchIssueTab(props: PluginDetailTabProps) {
  const companyId = props.context.companyId;
  const issueId = props.context.entityId;
  const [tick] = useAutoRefresh(10_000);
  const experiment = usePluginData<ExperimentRecord | null>(
    "issue-experiment",
    companyId ? { companyId, issueId, tick } : {},
  );
  const rounds = usePluginData<RoundRecord[]>(
    "rounds.list",
    companyId && experiment.data ? { companyId, experimentId: experiment.data.id, tick } : {},
  );

  if (!companyId) {
    return <div style={pageStyle}>No company selected.</div>;
  }
  if (experiment.loading) {
    return <div style={pageStyle}>Loading linked experiment…</div>;
  }
  if (!experiment.data) {
    return (
      <div style={pageStyle}>
        <Section title="Autoresearch">
          This issue is not linked to an autoresearch experiment yet.
        </Section>
      </div>
    );
  }
  return (
    <div style={pageStyle}>
      <Section title={experiment.data.title} action={<StatusPill status={experiment.data.status} />}>
        <div style={mutedTextStyle}>{experiment.data.targetKind} · {experiment.data.targetRef}</div>
        <div style={mutedTextStyle}>Latest delta: {experiment.data.lastDeltaSummary || "No delta yet."}</div>
        {experiment.data.lastError ? <div style={{ ...mutedTextStyle, color: "#f97316" }}>Latest error: {experiment.data.lastError}</div> : null}
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
          <StatCard
            label="Baseline"
            value={baselineRound(experiment.data, rounds.data ?? []) ? formatMetric(baselineRound(experiment.data, rounds.data ?? [])?.metricResult.value ?? null, baselineRound(experiment.data, rounds.data ?? [])?.metricResult.unit ?? null) : "—"}
          />
          <StatCard
            label="Best"
            value={bestRound(experiment.data, rounds.data ?? []) ? formatMetric(bestRound(experiment.data, rounds.data ?? [])?.metricResult.value ?? null, bestRound(experiment.data, rounds.data ?? [])?.metricResult.unit ?? null) : "—"}
          />
          <StatCard
            label="Latest"
            value={latestRound(rounds.data ?? []) ? formatMetric(latestRound(rounds.data ?? [])?.metricResult.value ?? null, latestRound(rounds.data ?? [])?.metricResult.unit ?? null) : "—"}
          />
        </div>
        <RoundList rounds={rounds.data ?? []} onKeep={() => {}} onDiscard={() => {}} />
      </Section>
    </div>
  );
}

export function AutoresearchSettingsPage({ context }: PluginSettingsPageProps) {
  const { configJson, setConfigJson, loading, saving, error, save } = useSettingsConfig();
  const [message, setMessage] = useState<string | null>(null);

  async function handleSave() {
    setMessage(null);
    await save(configJson);
    setMessage("Settings saved.");
  }

  if (loading) {
    return <div style={pageStyle}>Loading plugin config…</div>;
  }

  return (
    <div style={pageStyle}>
      <div>
        <h1 style={{ margin: 0, fontSize: 28 }}>Autoresearch Settings</h1>
        <div style={mutedTextStyle}>Company context: {context.companyPrefix || "global instance"}</div>
      </div>
      <Section title="Defaults">
        <input
          value={String(configJson.defaultBenchmarkCommand ?? DEFAULT_CONFIG.defaultBenchmarkCommand)}
          onChange={(event) => setConfigJson((current) => ({ ...current, defaultBenchmarkCommand: event.target.value }))}
          style={inputStyle}
        />
        <input
          value={String(configJson.defaultMetricName ?? DEFAULT_CONFIG.defaultMetricName)}
          onChange={(event) => setConfigJson((current) => ({ ...current, defaultMetricName: event.target.value }))}
          style={inputStyle}
        />
        <input
          value={String(configJson.defaultMetricUnit ?? DEFAULT_CONFIG.defaultMetricUnit)}
          onChange={(event) => setConfigJson((current) => ({ ...current, defaultMetricUnit: event.target.value }))}
          style={inputStyle}
        />
        <input
          value={String(configJson.defaultMetricRegex ?? DEFAULT_CONFIG.defaultMetricRegex)}
          onChange={(event) => setConfigJson((current) => ({ ...current, defaultMetricRegex: event.target.value }))}
          style={inputStyle}
        />
        <select
          value={String(configJson.defaultMetricDirection ?? DEFAULT_CONFIG.defaultMetricDirection)}
          onChange={(event) => setConfigJson((current) => ({ ...current, defaultMetricDirection: event.target.value }))}
          style={inputStyle}
        >
          <option value="higher">Higher is better</option>
          <option value="lower">Lower is better</option>
        </select>
        <select
          value={String(configJson.commentVerbosity ?? DEFAULT_CONFIG.commentVerbosity)}
          onChange={(event) => setConfigJson((current) => ({ ...current, commentVerbosity: event.target.value }))}
          style={inputStyle}
        >
          <option value="full">Full comments</option>
          <option value="compact">Compact comments</option>
        </select>
        <select
          value={String(configJson.gitSafetyMode ?? DEFAULT_CONFIG.gitSafetyMode)}
          onChange={(event) => setConfigJson((current) => ({ ...current, gitSafetyMode: event.target.value }))}
          style={inputStyle}
        >
          <option value="read-only">Read only</option>
          <option value="allow-agent-writes">Allow agent writes</option>
        </select>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={Boolean(configJson.retryOnRecoverableFailure)}
            onChange={(event) => setConfigJson((current) => ({ ...current, retryOnRecoverableFailure: event.target.checked }))}
          />
          Retry recoverable failures on job tick
        </label>
        <input
          value={Array.isArray(configJson.allowedAgentIds) ? configJson.allowedAgentIds.join(", ") : ""}
          onChange={(event) =>
            setConfigJson((current) => ({
              ...current,
              allowedAgentIds: event.target.value
                .split(",")
                .map((value) => value.trim())
                .filter(Boolean),
            }))
          }
          placeholder="Allowed agent IDs (comma-separated, blank = all)"
          style={inputStyle}
        />
        <div style={{ display: "grid", gap: 10, gridTemplateColumns: "1fr 1fr" }}>
          <input
            type="number"
            min={1}
            value={String(configJson.maxExperimentsPerCompany ?? DEFAULT_CONFIG.maxExperimentsPerCompany)}
            onChange={(event) =>
              setConfigJson((current) => ({
                ...current,
                maxExperimentsPerCompany: Number(event.target.value || DEFAULT_CONFIG.maxExperimentsPerCompany),
              }))
            }
            style={inputStyle}
            placeholder="Max experiments per company"
          />
          <input
            type="number"
            min={1}
            value={String(configJson.staleRunMinutes ?? DEFAULT_CONFIG.staleRunMinutes)}
            onChange={(event) =>
              setConfigJson((current) => ({
                ...current,
                staleRunMinutes: Number(event.target.value || DEFAULT_CONFIG.staleRunMinutes),
              }))
            }
            style={inputStyle}
            placeholder="Stale run minutes"
          />
        </div>
        {error ? <div style={{ color: "#f97316", fontSize: 12 }}>{error}</div> : null}
        {message ? <div style={{ color: "#10b981", fontSize: 12 }}>{message}</div> : null}
        <button type="button" style={buttonStyle} onClick={() => void handleSave()}>
          {saving ? "Saving…" : "Save settings"}
        </button>
      </Section>
    </div>
  );
}
