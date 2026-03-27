import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestHarness } from "@paperclipai/plugin-sdk/testing";
import manifest from "../src/manifest.js";
import plugin from "../src/worker.js";
import type { AutoresearchDashboardSummary, ExperimentRecord, RoundRecord } from "../src/contracts.js";

describe("paperclip-autoresearch", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), "paperclip-autoresearch-"));
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it("creates an experiment, runs a baseline round, and writes an issue comment", async () => {
    const harness = createTestHarness({ manifest, capabilities: [...manifest.capabilities] });
    await plugin.definition.setup(harness.ctx);

    harness.seed({
      companies: [{ id: "company-1", name: "Test Co" } as any],
      projects: [{ id: "project-1", companyId: "company-1", title: "Skill Lab" } as any],
    });

    const experiment = await harness.performAction<ExperimentRecord>("experiments.create", {
      companyId: "company-1",
      projectId: "project-1",
      workspaceId: "workspace-1",
      workspacePath: tmpDir,
      createIssue: true,
      title: "Improve Feature Discovery Lab",
      targetKind: "skill",
      targetRef: "/skills/feature-discovery-lab/SKILL.md",
      benchmarkCommand: "printf 'score=10\\n'",
      metricName: "score",
      metricUnit: "points",
      metricDirection: "higher",
      metricRegex: "score=(\\d+)",
      evalPlanText: "- Run benchmark\n- Check result",
      scorecardText: "- Benchmark command exits successfully",
    });

    expect(experiment.id).toBeTruthy();
    expect(experiment.issueId).toBeTruthy();

    const round = await harness.performAction<RoundRecord>("experiments.startBaseline", {
      companyId: "company-1",
      experimentId: experiment.id,
    });

    expect(round.kind).toBe("baseline");
    expect(round.status).toBe("kept");
    expect(round.metricResult.value).toBe(10);

    const comments = await harness.ctx.issues.listComments(experiment.issueId!, "company-1");
    expect(comments.length).toBeGreaterThanOrEqual(2);
    expect(comments.at(-1)?.body).toContain("Autoresearch baseline round");
    expect(comments.at(-1)?.body).toContain("Latest result");
    expect(comments.at(-1)?.body).toContain("Decision");

    const summary = await harness.getData<AutoresearchDashboardSummary>("summary", { companyId: "company-1" });
    expect(summary.experiments.length).toBe(1);
    expect(summary.experiments[0]?.baselineMetric).toBe(10);
  });

  it("runs a candidate round, leaves it in verifying, and supports keep/discard actions", async () => {
    const harness = createTestHarness({ manifest, capabilities: [...manifest.capabilities] });
    await plugin.definition.setup(harness.ctx);

    harness.seed({
      companies: [{ id: "company-1", name: "Test Co" } as any],
      projects: [{ id: "project-1", companyId: "company-1", title: "Skill Lab" } as any],
      agents: [
        {
          id: "agent-1",
          companyId: "company-1",
          title: "Quinn Mason",
          status: "idle",
        } as any,
      ],
    });

    const experiment = await harness.performAction<ExperimentRecord>("experiments.create", {
      companyId: "company-1",
      projectId: "project-1",
      workspaceId: "workspace-1",
      workspacePath: tmpDir,
      createIssue: true,
      title: "Improve Brand DNA Static Ads",
      targetKind: "product_skill",
      targetRef: "/products/brand-dna-static-ads-skill",
      benchmarkCommand: "printf 'score=12\\n'",
      metricName: "score",
      metricUnit: "points",
      metricDirection: "higher",
      metricRegex: "score=(\\d+)",
      evalPlanText: "- Run benchmark",
      scorecardText: "- Benchmark command exits successfully",
      agentId: "agent-1",
    });

    await harness.performAction<RoundRecord>("experiments.startBaseline", {
      companyId: "company-1",
      experimentId: experiment.id,
    });

    const candidate = await harness.performAction<RoundRecord>("experiments.startCandidate", {
      companyId: "company-1",
      experimentId: experiment.id,
    });

    expect(candidate.kind).toBe("candidate");
    expect(candidate.status).toBe("verifying");

    const kept = await harness.performAction<RoundRecord>("rounds.keep", {
      companyId: "company-1",
      experimentId: experiment.id,
      roundId: candidate.id,
    });
    expect(kept.status).toBe("kept");

    const comments = await harness.ctx.issues.listComments(experiment.issueId!, "company-1");
    const latestBody = comments.at(-1)?.body ?? "";
    expect(latestBody).toContain("Decision");
    expect(latestBody).toContain("What still fails");

    const rounds = await harness.getData<RoundRecord[]>("rounds.list", {
      companyId: "company-1",
      experimentId: experiment.id,
    });
    expect(rounds).toHaveLength(2);
  });

  it("rejects candidate rounds before a baseline exists", async () => {
    const harness = createTestHarness({ manifest, capabilities: [...manifest.capabilities] });
    await plugin.definition.setup(harness.ctx);

    harness.seed({
      companies: [{ id: "company-1", name: "Test Co" } as any],
      projects: [{ id: "project-1", companyId: "company-1", title: "Skill Lab" } as any],
      agents: [{ id: "agent-1", companyId: "company-1", title: "Quinn Mason", status: "idle" } as any],
    });

    const experiment = await harness.performAction<ExperimentRecord>("experiments.create", {
      companyId: "company-1",
      projectId: "project-1",
      workspaceId: "workspace-1",
      workspacePath: tmpDir,
      title: "Improve Browser Handoff",
      targetKind: "skill",
      targetRef: "/skills/browser-handoff/SKILL.md",
      benchmarkCommand: "printf 'score=5\\n'",
      metricRegex: "score=(\\d+)",
      agentId: "agent-1",
    });

    await expect(
      harness.performAction<RoundRecord>("experiments.startCandidate", {
        companyId: "company-1",
        experimentId: experiment.id,
      }),
    ).rejects.toThrow(/baseline/i);
  });

  it("rejects starting a second baseline after one already exists", async () => {
    const harness = createTestHarness({ manifest, capabilities: [...manifest.capabilities] });
    await plugin.definition.setup(harness.ctx);

    harness.seed({
      companies: [{ id: "company-1", name: "Test Co" } as any],
      projects: [{ id: "project-1", companyId: "company-1", title: "Skill Lab" } as any],
    });

    const experiment = await harness.performAction<ExperimentRecord>("experiments.create", {
      companyId: "company-1",
      projectId: "project-1",
      workspaceId: "workspace-1",
      workspacePath: tmpDir,
      title: "Improve Guardrails",
      targetKind: "skill",
      targetRef: "/skills/mason-guardrails/SKILL.md",
      benchmarkCommand: "printf 'score=9\\n'",
      metricRegex: "score=(\\d+)",
    });

    await harness.performAction<RoundRecord>("experiments.startBaseline", {
      companyId: "company-1",
      experimentId: experiment.id,
    });

    await expect(
      harness.performAction<RoundRecord>("experiments.startBaseline", {
        companyId: "company-1",
        experimentId: experiment.id,
      }),
    ).rejects.toThrow(/baseline already exists/i);
  });
});
