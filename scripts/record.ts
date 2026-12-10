/**
 * Discovery recorder: attach to the dedicated browser over CDP and append every portal API call
 * (method, redacted URL, redacted request body, status, redacted response excerpt) and websocket
 * frame to discovery/<name>.jsonl. Tokens and passwords are redacted before anything is written.
 * Usage: npx tsx scripts/record.ts [environment] [name]
 */
import { appendFileSync, mkdirSync } from "node:fs";
import { chromium, type Page } from "playwright-core";
import { join as joinPath } from "node:path";
import { loadEnvironment, PACKAGE_ROOT } from "../src/config.js";
const projectPath = (...p: string[]) => joinPath(PACKAGE_ROOT, ...p);
import { redactBody, redactUrl } from "../src/util/redact.js";

const env = loadEnvironment(process.argv[2] ?? "demo");
const name = process.argv[3] ?? "traffic";
mkdirSync(projectPath("discovery"), { recursive: true });
const out = projectPath("discovery", `${name}.jsonl`);
const write = (o: object) => appendFileSync(out, JSON.stringify({ t: new Date().toISOString(), ...o }) + "\n");
const SKIP = /addUserLog|userconfig\/(query|saveOrUpdate)|getAppInfo|\.(js|css|png|svg|woff2?|ico|json)(\?|$)/;

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${env.cdpPort}`);
const ctx = browser.contexts()[0];

const watch = (page: Page) => {
  page.on("response", async (res) => {
    const req = res.request();
    const url = req.url();
    if (!url.startsWith(env.baseUrl) || !url.includes("/api/") || SKIP.test(url)) return;
    let body: string | null = null;
    try {
      body = await res.text();
    } catch {}
    write({
      kind: "http",
      page: redactUrl(page.url()),
      method: req.method(),
      url: redactUrl(url),
      req: redactBody(req.postData(), 8000),
      status: res.status(),
      res: redactBody(body, 6000),
    });
  });
  page.on("websocket", (ws) => {
    write({ kind: "ws-open", url: redactUrl(ws.url()) });
    ws.on("framesent", (f) => write({ kind: "ws-sent", url: redactUrl(ws.url()), data: redactBody(String(f.payload), 4000) }));
    ws.on("framereceived", (f) => write({ kind: "ws-recv", url: redactUrl(ws.url()), data: redactBody(String(f.payload), 4000) }));
  });
};
ctx.pages().forEach(watch);
ctx.on("page", watch);
console.log(`recording ${env.baseUrl} API traffic to ${out}`);
await new Promise(() => {}); // run until killed
