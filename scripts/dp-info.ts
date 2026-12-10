// Print DataPro Web workbook info (no secrets). Usage: npx tsx scripts/dp-info.ts <workbookId...>
import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
const s = new PortalSession(loadEnvironment("demo"));
for (const id of process.argv.slice(2)) {
  const r: any = await s.api(`/api/v1/yms/drilldown/workbook/info/${id}`);
  console.log(`\n== ${id}\n${JSON.stringify(r.data ?? r, null, 1).slice(0, 4000)}`);
}
await s.close();
