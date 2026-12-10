/**
 * Milestone 1: import a known YMS export file into DataPro Web and verify it.
 * Usage: npx tsx scripts/import-file.ts <csv> [product] [environment]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
import { DataProWeb } from "../src/datapro/adapter.js";
import { importDataset } from "../src/datapro/importer.js";
import { saveDataset, datasetDir } from "../src/core/dataset.js";
import { YIELD_DEFINITION } from "../src/core/yield.js";
const [file, product = "ProductCS", envName = "demo"] = process.argv.slice(2);
const m = saveDataset(readFileSync(file), { source: { kind: "yms_export_file", file, note: "YMSPro CP export file" }, product, filters: {}, retestPolicy: "all_records", yieldDefinition: YIELD_DEFINITION });
console.error(`dataset ${m.datasetId}: ${m.rows} rows x ${m.columns.length} cols ${JSON.stringify(m.stageCounts)}`);
const session = new PortalSession(loadEnvironment(envName));
try {
  const r = await importDataset(new DataProWeb(session), envName, m.datasetId, { spotRecordIds: ["1045306"] });
  writeFileSync(`${datasetDir(m.datasetId)}/last-import.json`, JSON.stringify(r, null, 2));
  const v = r.verification;
  console.log(JSON.stringify({ status: r.status, workbook: r.workbook, table: r.table, ok: v?.ok, rows: v?.rows, columns: v?.columns, stageCounts: v?.stageCounts, cells: `${v?.mismatchedCells} mismatched / ${v?.comparedCells}`, failed: v?.checks.filter((c) => !c.pass).map((c) => c.name), notes: r.notes }, null, 1));
} finally {
  await session.close();
}
