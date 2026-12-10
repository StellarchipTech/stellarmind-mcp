import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
const session = new PortalSession(loadEnvironment("demo"));
const ws = process.argv[2], tableId = process.argv[3];
const q = { workspaceId: ws };
const filt = [[{ column: "LotID", type: "category", selects: ["S9252022"] }, { column: "TestType", type: "category", selects: ["CP1"] }]];
try {
  const cols = await session.api<any>(`/api/v1/yms/drilldown/data/columns/${ws}`, { query: { ...q, tableId } });
  console.log("columns", cols.data.length, JSON.stringify(cols.data.filter((c: any) => ["WaferID", "HBinYieldPct", "YMSLowYieldFlag", "BelowStageP05", "HBIN_87_Pct", "TestTime"].includes(c.name)).map((c: any) => [c.name, c.type])));
  const rows = await session.api<any>(`/api/v1/yms/drilldown/table/getTotalRows/${ws}/${tableId}`, { query: q });
  console.log("rows", rows.data);
  for (const ys of [["Mean([HBIN_7_Pct])"], ["[HBIN_7_Pct]"], ["Mean(HBIN_7_Pct)"], [{ ycolumn: "HBIN_7_Pct", aggregation: 7 }]]) {
    try {
      const r = await session.api<any>(`/api/v1/yms/drilldown/graphics/getStatsData/${ws}`, { query: q, body: { tableId, chartSplitBy: ["WaferID"], yselections: ys, multiFilters: filt } });
      console.log("OK", JSON.stringify(ys), JSON.stringify(r.data).slice(0, 600));
    } catch (e: any) { console.log("ERR", JSON.stringify(ys), e.message.slice(0, 250)); }
  }
} finally { await session.close(); }
