// Save DataPro Web's app bundle locally for reading. Usage: npx tsx scripts/dump-dp-bundle.ts <outFile>
import { writeFileSync } from "node:fs";
import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
const env = loadEnvironment("demo");
const s = new PortalSession(env);
const ctx = await s.context({ headless: true });
const page = await ctx.newPage();
let app = "";
page.on("response", (r) => { if (/\/app\.[0-9a-f]+\.js/.test(r.url())) app = r.url(); });
await page.goto(`${env.baseUrl}${env.dataproHome}`, { waitUntil: "networkidle" }).catch(() => {});
await page.waitForTimeout(2000);
writeFileSync(process.argv[2], await (await ctx.request.get(app)).text());
console.log(app);
await page.close();
await s.close();
