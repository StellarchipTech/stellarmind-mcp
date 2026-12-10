import { readFileSync } from "node:fs";
import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
import { DataProWeb } from "../src/datapro/adapter.js";
import { verifyTable } from "../src/datapro/verify.js";
import { loadDataset, saveDataset } from "../src/core/dataset.js";
const FILE = "C:/Users/KennethTrongKhanhDao/Downloads/ProductCS_Yield/ProductCS_Wafer_Yield.csv";
const m = saveDataset(readFileSync(FILE), { source: { kind: "yms_export_file", file: FILE }, product: "ProductCS", filters: {}, retestPolicy: "all_records", yieldDefinition: "x" });
const ds = loadDataset(m.datasetId);
const session = new PortalSession(loadEnvironment("demo"));
const dp = new DataProWeb(session);
const [ws, tableId] = process.argv.slice(2);
try {
  const t0 = Date.now();
  const v = await verifyTable(dp, ws, tableId, ds.manifest, ds.header, ds.rows, ["1045306"]);
  console.log(JSON.stringify({ secs: (Date.now() - t0) / 1000, ok: v.ok, rows: v.rows, columns: v.columns, stageCounts: v.stageCounts, comparedCells: v.comparedCells, mismatchedCells: v.mismatchedCells, firstMismatches: v.firstMismatches, offset: v.dateTimeOffsetMinutes, checks: v.checks.map((c) => `${c.pass ? "PASS" : "FAIL"} ${c.name}: ${JSON.stringify(c.actual)}${c.note ? " (" + c.note + ")" : ""}`), spot: v.spotChecks }, null, 1));
} finally { await session.close(); }
