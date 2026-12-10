// List the workbook/recycle API paths DataPro Web's front-end bundle refers to, with a little context.
// Usage: npx tsx scripts/probe-dp-api.ts [pattern]
import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";

const env = loadEnvironment("demo");
const pattern = new RegExp(process.argv[2] ?? "workbook/[A-Za-z/]+|recycle[A-Za-z/]*|trash[A-Za-z/]*", "g");
const s = new PortalSession(env);
const ctx = await s.context({ headless: true });
const page = await ctx.newPage();
const scripts = new Set<string>();
page.on("response", (r) => {
  if (/\.js(\?|$)/.test(r.url()) && r.url().includes(new URL(env.baseUrl).host)) scripts.add(r.url());
});
await page.goto(`${env.baseUrl}${env.dataproHome}`, { waitUntil: "networkidle" }).catch(() => {});
await page.waitForTimeout(3000);
const found = new Map<string, string>();
for (const u of scripts) {
  const text = await (await ctx.request.get(u)).text();
  for (const m of text.matchAll(pattern)) {
    const k = m[0];
    if (!found.has(k)) found.set(k, `${u.split("/").pop()}: …${text.slice(Math.max(0, m.index! - Number(process.env.BEFORE ?? 160)), m.index! + Number(process.env.AFTER ?? 120)).replace(/\s+/g, " ")}…`);
  }
}
await page.close();
await s.close();
console.log(`${scripts.size} scripts scanned`);
for (const [k, v] of [...found].sort()) console.log(`\n## ${k}\n${v}`);
