import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
const s = new PortalSession(loadEnvironment("demo"));
try {
  const who = await s.whoami();
  const max = await s.api<any>("/api/v1/yms/drilldown/workbook/workspaceMaxSize");
  const open = await s.api<any>("/api/v1/yms/drilldown/workbook/workspaceCount", { query: { user: who!.userName } });
  console.log("max", max.data);
  for (const w of open.data) console.log(w.workbookId, w.workspaceId, w.temp, w.changed, w.workbookName, w.lastAccess);
  const ctx = await s.context();
  console.log("tabs", ctx.pages().map((p) => p.url().replace(/token=[^&]+/, "token=REDACTED")));
} finally { await s.close(); }
