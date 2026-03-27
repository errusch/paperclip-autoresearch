import { access, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();

async function assertExists(relativePath) {
  const fullPath = path.join(root, relativePath);
  await access(fullPath);
  return fullPath;
}

async function main() {
  const packageJsonPath = await assertExists("package.json");
  const packageJson = JSON.parse(await readFile(packageJsonPath, "utf8"));
  const paperclipPlugin = packageJson.paperclipPlugin;

  if (!paperclipPlugin) {
    throw new Error("package.json is missing paperclipPlugin metadata.");
  }

  const manifestPath = await assertExists(paperclipPlugin.manifest);
  const workerPath = await assertExists(paperclipPlugin.worker);
  const uiIndexPath = await assertExists(path.join(paperclipPlugin.ui, "index.js"));

  console.log("paperclip-autoresearch package smoke check passed");
  console.log(`manifest: ${manifestPath}`);
  console.log(`worker:   ${workerPath}`);
  console.log(`ui:       ${uiIndexPath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
