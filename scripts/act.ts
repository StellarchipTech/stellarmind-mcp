/**
 * Run one discovery step against the dedicated browser over CDP, then disconnect (window stays).
 * Usage: npx tsx scripts/act.ts <step-module.ts> [environment]
 * The step module default-exports async ({ ctx, page, env, shot }) => unknown; its return value is
 * printed as JSON. `shot(name)` saves a screenshot to discovery/shots/<name>.png.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { join as joinPath } from "node:path";
import { loadEnvironment, PACKAGE_ROOT } from "../src/config.js";
const projectPath = (...p: string[]) => joinPath(PACKAGE_ROOT, ...p);

const stepFile = resolve(process.argv[2]);
const env = loadEnvironment(process.argv[3] ?? "demo");
mkdirSync(projectPath("discovery", "shots"), { recursive: true });

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${env.cdpPort}`);
const ctx = browser.contexts()[0];
const page = ctx.pages().find((p) => p.url().startsWith(env.baseUrl)) ?? ctx.pages()[0] ?? (await ctx.newPage());
const shot = async (name: string, p = page) => {
  const file = projectPath("discovery", "shots", `${name}.png`);
  await p.screenshot({ path: file });
  return file;
};
try {
  const mod = await import(pathToFileURL(stepFile).href);
  const result = await mod.default({ ctx, page, env, shot });
  console.log(JSON.stringify(result ?? null, null, 2));
} finally {
  await browser.close(); // disconnect CDP only
}
