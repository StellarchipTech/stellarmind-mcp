import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
import { DataProWeb } from "../src/datapro/adapter.js";
const session = new PortalSession(loadEnvironment("demo"));
const dp = new DataProWeb(session);
const [ws, tableId] = process.argv.slice(2);
try {
  const d = await dp.readColumns(ws, tableId, ["WaferID", "WaferNo", "TestTime", "logID", "HBinYieldPct", "YMSLowYieldFlag", "HBIN_18_Pct", "HBIN_7_Pct"], 2613, 1000);
  for (const [k, v] of Object.entries(d)) console.log(k, v.length, JSON.stringify(v.slice(0, 3)), JSON.stringify(v.slice(2600, 2603)));
} finally { await session.close(); }
