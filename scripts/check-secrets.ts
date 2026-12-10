// Check that the live portal session token appears in none of the files goose or this server wrote.
// Reads the token from the dedicated profile's cookie jar and prints only file names and counts.
// Usage: npx tsx scripts/check-secrets.ts [extra dir ...]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { dataDir, loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";

const env = loadEnvironment();
const s = new PortalSession(env);
const ctx = await s.context({ headless: true });
const c = (await ctx.cookies(env.baseUrl)).find((k) => k.name === "de_token");
await s.close();
if (!c) {
  console.log("No session cookie in the dedicated profile; nothing to check.");
  process.exit(0);
}
const raw = decodeURIComponent(c.value);
const token = (JSON.parse(raw) as { token?: string }).token ?? "";
const needles = [token, raw, encodeURIComponent(raw)].filter((n) => n.length >= 12);

const roots = [
  join(homedir(), "AppData/Roaming/Block/goose/data/logs"),
  join(homedir(), "AppData/Roaming/Block/goose/data/sessions"),
  dataDir(),
  ...process.argv.slice(2),
];
let files = 0;
let hits = 0;
function walk(p: string) {
  let st;
  try {
    st = statSync(p);
  } catch {
    return;
  }
  if (st.isDirectory()) {
    for (const n of readdirSync(p)) walk(join(p, n));
    return;
  }
  if (st.size > 200 * 1024 * 1024) return;
  files++;
  const buf = readFileSync(p);
  const text = buf.toString("utf8");
  const latin = buf.toString("latin1");
  const n = needles.reduce((a, k) => a + (text.includes(k) || latin.includes(k) ? 1 : 0), 0);
  if (n) {
    hits++;
    console.log(`FOUND in ${p}`);
  }
}
for (const r of roots) walk(r);
console.log(`${files} files scanned under ${roots.length} roots; session token found in ${hits}.`);
process.exit(hits ? 1 : 0);
