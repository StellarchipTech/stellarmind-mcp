import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
import { DataProWeb } from "../src/datapro/adapter.js";
import { verifyTable } from "../src/datapro/verify.js";
import { loadDataset } from "../src/core/dataset.js";
const session = new PortalSession(loadEnvironment("demo"));
const dp = new DataProWeb(session);
const ds = loadDataset("ds_fcff5a6091c6");
try {
  const ws = await dp.openWorkbook(Number(process.argv[2]));
  const tables = await dp.listTables(ws.workspaceId);
  console.log("ws", ws.workspaceId, tables.map((t) => [t.id, t.tableName]));
  const t = tables.find((x) => x.tableName.startsWith("ProductCS_Wafer_Yield__"))!;
  const v = await verifyTable(dp, ws.workspaceId, t.id, ds.manifest, ds.header, ds.rows, ["1045306"]);
  console.log(v.ok, v.checks.filter((c) => !c.pass).map((c) => JSON.stringify(c)), v.firstMismatches.slice(0, 5));
  await dp.closeWorkspace(ws);
} finally { await session.close(); }
