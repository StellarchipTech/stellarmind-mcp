import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
const session = new PortalSession(loadEnvironment("demo"));
const ws = process.argv[2], tableId = process.argv[3];
const q = { workspaceId: ws };
const filt = [[{ column: "LotID", type: "category", selects: ["S9252022"] }, { column: "TestType", type: "category", selects: ["CP1"] }]];
const tries: [string, any][] = [
  ["line/getData3", { tableId, multiFilters: filt, chartSplitBy: [], xcolumns: ["WaferID"], yselections: ["Mean([HBIN_7_Pct])"] }],
  ["line/getData3", { tableId, multiFilters: filt, chartSplitBy: [], xcolumns: ["WaferID"], yselections: ["[HBIN_7_Pct]"] }],
  ["boxPlot/getData2", { tableId, multiFilters: filt, chartSplitBy: [], xcolumns: ["WaferID", "HBIN_7_Pct"], yselections: ["[HBIN_7_Pct]"] }],
  ["getStatsData", { tableId, multiFilters: filt, chartSplitBy: [], yselections: ["Mean([HBIN_7_Pct])"] }],
  ["getStatsData", { tableId, multiFilters: filt, chartSplitBy: ["WaferID"], yselections: ["Mean([HBIN_7_Pct])", "Count([HBIN_7_Pct])"] }],
];
try {
  for (const [ep, body] of tries) {
    try {
      const r = await session.api<any>(`/api/v1/yms/drilldown/graphics/${ep}/${ws}`, { query: q, body });
      console.log("OK", ep, JSON.stringify(body.yselections), JSON.stringify(body.chartSplitBy), JSON.stringify(r.data).slice(0, 700));
    } catch (e: any) { console.log("ERR", ep, JSON.stringify(body.yselections), e.message.slice(0, 200)); }
  }
} finally { await session.close(); }
