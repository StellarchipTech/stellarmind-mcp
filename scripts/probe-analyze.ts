import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
import { DataProWeb } from "../src/datapro/adapter.js";
import { analyzeTable } from "../src/datapro/analyze.js";
import { loadDataset } from "../src/core/dataset.js";
import { loadProduct } from "../src/core/products.js";
const session = new PortalSession(loadEnvironment("demo"));
const dp = new DataProWeb(session);
const ds = loadDataset("ds_fcff5a6091c6");
const t0 = Date.now();
const ws = await dp.openWorkbook(6809);
try {
  const r = await analyzeTable(dp, {
    environment: "demo", workbook: { id: 6809, name: "SM_ProductCS_ds_fcff5a6091c6", link: dp.workbookLink(6809) },
    workspaceId: ws.workspaceId, tableId: "e0cbba3d-6ef2-4b06-85a7-c113b4ccf038",
    spec: { preset: "fail_bins_vs_lot_peers", record_ids: ["1045306"] },
    def: loadProduct("ProductCS"), local: { datasetId: ds.manifest.datasetId, rows: ds.rows, records: ds.records }, outDir: "data/scratch",
  });
  for (const g of r.groups as any[]) console.log(g.role, g.recordId, g.waferId, g.stage, g.testTime, g.yieldPct, "peers", g.peers.records, g.peers.uniqueWafers, g.peers.meanYieldPct, "gap", g.gapToPeersPp, g.bins.map((b: any) => `${b.bin}:${b.waferPct}/${b.peerMeanPct}/+${b.excessPp}`).join(" "));
  console.log("cross", JSON.stringify(r.crossCheck), "rows", r.source.rowsRead, "cols", r.source.columnsRead.length, "charts", r.charts.specs.length);
  const c = await analyzeTable(dp, {
    environment: "demo", workbook: { id: 6809, name: "x", link: "" }, workspaceId: ws.workspaceId, tableId: "e0cbba3d-6ef2-4b06-85a7-c113b4ccf038",
    spec: { preset: "custom_compare", measures: ["HBinYieldPct", "HBIN_7_Pct", "HBIN_21_Pct", "HBIN_22_Pct"], selection: { column: "WaferID", values: ["S9252022_16"] }, peers: { rule: "same_lot_same_stage" } },
    def: loadProduct("ProductCS"), local: { datasetId: ds.manifest.datasetId, rows: ds.rows, records: ds.records }, outDir: "data/scratch",
  });
  console.log(JSON.stringify(c.groups), JSON.stringify(c.crossCheck));
} finally { await dp.closeWorkspace(ws); await session.close(); console.log("secs", (Date.now() - t0) / 1000); }
