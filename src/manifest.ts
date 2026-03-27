import type { PaperclipPluginManifestV1 } from "@paperclipai/plugin-sdk";

const PLUGIN_ID = "errusch.paperclip-autoresearch";
const PLUGIN_VERSION = "0.1.0";
const PAGE_ROUTE = "autoresearch";

const SLOT_IDS = {
  dashboardWidget: "autoresearch-dashboard-widget",
  page: "autoresearch-page",
  settingsPage: "autoresearch-settings-page",
  issueTab: "autoresearch-issue-tab",
} as const;

const EXPORT_NAMES = {
  dashboardWidget: "AutoresearchDashboardWidget",
  page: "AutoresearchPage",
  settingsPage: "AutoresearchSettingsPage",
  issueTab: "AutoresearchIssueTab",
} as const;

const JOB_KEYS = {
  tick: "autoresearch-tick",
} as const;

const DEFAULT_CONFIG = {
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

const manifest: PaperclipPluginManifestV1 = {
  id: PLUGIN_ID,
  apiVersion: 1,
  version: PLUGIN_VERSION,
  displayName: "Paperclip Autoresearch",
  description:
    "Plugin-native skill autoresearch engine for Paperclip with experiment tracking, round history, issue comments, and dashboard visibility.",
  author: "Eric Rusch",
  categories: ["automation", "ui", "workspace"],
  capabilities: [
    "plugin.state.read",
    "plugin.state.write",
    "projects.read",
    "project.workspaces.read",
    "issues.read",
    "issues.create",
    "issues.update",
    "issue.comments.read",
    "issue.comments.create",
    "agents.read",
    "agent.sessions.create",
    "agent.sessions.list",
    "agent.sessions.send",
    "agent.sessions.close",
    "jobs.schedule",
    "instance.settings.register",
    "ui.page.register",
    "ui.detailTab.register",
    "ui.dashboardWidget.register"
  ],
  instanceConfigSchema: {
    type: "object",
    properties: {
      defaultTargetKind: {
        type: "string",
        title: "Default Target Kind",
        enum: ["skill", "repo_workflow", "product_skill"],
        default: DEFAULT_CONFIG.defaultTargetKind,
      },
      defaultBenchmarkCommand: {
        type: "string",
        title: "Default Benchmark Command",
        default: DEFAULT_CONFIG.defaultBenchmarkCommand,
      },
      defaultMetricName: {
        type: "string",
        title: "Default Metric Name",
        default: DEFAULT_CONFIG.defaultMetricName,
      },
      defaultMetricUnit: {
        type: "string",
        title: "Default Metric Unit",
        default: DEFAULT_CONFIG.defaultMetricUnit,
      },
      defaultMetricDirection: {
        type: "string",
        title: "Default Metric Direction",
        enum: ["higher", "lower"],
        default: DEFAULT_CONFIG.defaultMetricDirection,
      },
      defaultMetricRegex: {
        type: "string",
        title: "Default Metric Regex",
        default: DEFAULT_CONFIG.defaultMetricRegex,
      },
      allowedAgentIds: {
        type: "array",
        title: "Allowed Agent IDs",
        items: { type: "string" },
        default: DEFAULT_CONFIG.allowedAgentIds,
      },
      retryOnRecoverableFailure: {
        type: "boolean",
        title: "Retry Recoverable Failures",
        default: DEFAULT_CONFIG.retryOnRecoverableFailure,
      },
      commentVerbosity: {
        type: "string",
        title: "Comment Verbosity",
        enum: ["full", "compact"],
        default: DEFAULT_CONFIG.commentVerbosity,
      },
      gitSafetyMode: {
        type: "string",
        title: "Git Safety Mode",
        enum: ["read-only", "allow-agent-writes"],
        default: DEFAULT_CONFIG.gitSafetyMode,
      },
      maxExperimentsPerCompany: {
        type: "integer",
        title: "Max Experiments Per Company",
        default: DEFAULT_CONFIG.maxExperimentsPerCompany,
        minimum: 1,
      },
      staleRunMinutes: {
        type: "integer",
        title: "Stale Run Minutes",
        default: DEFAULT_CONFIG.staleRunMinutes,
        minimum: 1,
      },
    }
  },
  jobs: [
    {
      jobKey: JOB_KEYS.tick,
      displayName: "Autoresearch Tick",
      description: "Recovers queued experiments and stale running rounds.",
      schedule: "*/10 * * * *",
    }
  ],
  entrypoints: {
    worker: "./dist/worker.js",
    ui: "./dist/ui"
  },
  ui: {
    slots: [
      {
        type: "dashboardWidget",
        id: SLOT_IDS.dashboardWidget,
        displayName: "Autoresearch",
        exportName: EXPORT_NAMES.dashboardWidget
      },
      {
        type: "page",
        id: SLOT_IDS.page,
        displayName: "Autoresearch",
        exportName: EXPORT_NAMES.page,
        routePath: PAGE_ROUTE
      },
      {
        type: "settingsPage",
        id: SLOT_IDS.settingsPage,
        displayName: "Autoresearch Settings",
        exportName: EXPORT_NAMES.settingsPage
      },
      {
        type: "detailTab",
        id: SLOT_IDS.issueTab,
        displayName: "Autoresearch",
        exportName: EXPORT_NAMES.issueTab,
        entityTypes: ["issue"]
      }
    ]
  }
};

export default manifest;
