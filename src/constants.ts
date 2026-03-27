export const PLUGIN_ID = "errusch.paperclip-autoresearch";
export const PLUGIN_VERSION = "0.1.0";
export const PAGE_ROUTE = "autoresearch";

export const SLOT_IDS = {
  dashboardWidget: "autoresearch-dashboard-widget",
  page: "autoresearch-page",
  settingsPage: "autoresearch-settings-page",
  issueTab: "autoresearch-issue-tab",
} as const;

export const EXPORT_NAMES = {
  dashboardWidget: "AutoresearchDashboardWidget",
  page: "AutoresearchPage",
  settingsPage: "AutoresearchSettingsPage",
  issueTab: "AutoresearchIssueTab",
} as const;

export const JOB_KEYS = {
  tick: "autoresearch-tick",
} as const;

export const STATE_KEYS = {
  companyIndex: "autoresearch:company-index",
  experimentsIndex: "autoresearch:experiments:index",
  issueLink: "autoresearch:issue-link",
  workspaceLeases: "autoresearch:workspace-leases",
} as const;

export const DEFAULT_CONFIG = {
  defaultTargetKind: "skill",
  defaultBenchmarkCommand: "npm run test",
  defaultMetricName: "score",
  defaultMetricUnit: "points",
  defaultMetricDirection: "higher",
  defaultMetricRegex: "score\\s*[:=]\\s*(-?\\d+(?:\\.\\d+)?)",
  allowedAgentIds: [] as string[],
  retryOnRecoverableFailure: true,
  commentVerbosity: "full",
  gitSafetyMode: "allow-agent-writes",
  maxExperimentsPerCompany: 50,
  staleRunMinutes: 20,
} as const;

export const EXPERIMENT_TEMPLATES = {
  skill: {
    label: "Skill Improvement",
    titlePrefix: "Improve skill",
    evalPlanText: [
      "- Run the benchmark on representative skill prompts",
      "- Check whether the output is complete, concrete, and usable",
      "- Record what still fails before accepting the round",
    ].join("\n"),
    scorecardText: [
      "- Benchmark command exits successfully",
      "- Metric value is present",
      "- Candidate output is meaningfully more usable than baseline",
      "- What changed and what still fails are both explicit",
    ].join("\n"),
  },
  product_skill: {
    label: "Product Skill Improvement",
    titlePrefix: "Improve product skill",
    evalPlanText: [
      "- Run the product-skill benchmark on representative buyer/operator tasks",
      "- Check installability, clarity, and output quality",
      "- Record any regressions in package or storefront behavior",
    ].join("\n"),
    scorecardText: [
      "- Benchmark command exits successfully",
      "- Metric value is present",
      "- Candidate package is stronger than baseline",
      "- Worked examples and failure notes remain clear",
    ].join("\n"),
  },
  repo_workflow: {
    label: "Repo Workflow Improvement",
    titlePrefix: "Improve workflow",
    evalPlanText: [
      "- Run the workflow benchmark end to end",
      "- Check whether the run is recoverable and visible",
      "- Record failure points and operator confusion",
    ].join("\n"),
    scorecardText: [
      "- Benchmark command exits successfully",
      "- Metric value is present",
      "- Operator can understand what happened from logs and comments alone",
      "- Recovery behavior is explicit",
    ].join("\n"),
  },
} as const;
