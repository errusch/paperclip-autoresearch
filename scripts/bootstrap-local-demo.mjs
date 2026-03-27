const BASE_URL = process.env.PAPERCLIP_BASE_URL ?? "http://127.0.0.1:3100";
const COMPANY_NAME = "OpenClaw";
const PROJECT_NAME = "paperclip-autoresearch local demo";
const PROJECT_DESCRIPTION = "Local demo project for the Paperclip Autoresearch plugin.";
const WORKSPACE_NAME = "paperclip-autoresearch repo";
const WORKSPACE_CWD = process.cwd();

async function request(path, init = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: {
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
    ...init,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`${init.method ?? "GET"} ${path} failed: ${response.status} ${text}`);
  }
  return response;
}

async function getJson(path) {
  const response = await request(path);
  return await response.json();
}

async function postJson(path, body) {
  const response = await request(path, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return await response.json();
}

async function ensureCompany() {
  const companies = await getJson("/api/companies");
  const existing = companies.find((company) => company.name === COMPANY_NAME) ?? companies[0] ?? null;
  if (existing) return existing;
  return await postJson("/api/companies", {
    name: COMPANY_NAME,
    description: "Fresh local Paperclip company for demoing plugins.",
    budgetMonthlyCents: 0,
  });
}

async function ensureProject(companyId) {
  const projects = await getJson(`/api/companies/${companyId}/projects`);
  const existing = projects.find((project) => project.name === PROJECT_NAME);
  if (existing) return existing;
  return await postJson(`/api/companies/${companyId}/projects`, {
    name: PROJECT_NAME,
    description: PROJECT_DESCRIPTION,
    status: "planned",
    color: "#6366f1",
    workspace: {
      name: WORKSPACE_NAME,
      cwd: WORKSPACE_CWD,
      sourceType: "local_path",
      isPrimary: true,
    },
  });
}

async function main() {
  const health = await getJson("/api/health");
  if (health.status !== "ok") {
    throw new Error(`Paperclip health check failed: ${JSON.stringify(health)}`);
  }

  const company = await ensureCompany();
  const project = await ensureProject(company.id);
  const workspace = project.primaryWorkspace ?? project.workspaces?.[0] ?? null;

  console.log("paperclip-autoresearch local demo ready");
  console.log(`baseUrl:   ${BASE_URL}`);
  console.log(`company:   ${company.name} (${company.id})`);
  console.log(`project:   ${project.name} (${project.id})`);
  console.log(`workspace: ${workspace?.name ?? "—"} (${workspace?.id ?? "—"})`);
  console.log("");
  console.log(`dashboard: ${BASE_URL}/${company.issuePrefix}/dashboard`);
  console.log(`console:   ${BASE_URL}/${company.issuePrefix}/autoresearch`);
  console.log("");
  console.log("Next:");
  console.log("1. Open the autoresearch console URL above.");
  console.log("2. In 'Try the local demo', click 'Start acceptance demo'.");
  console.log("3. After the baseline finishes, click 'Run candidate' in the experiment detail.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
