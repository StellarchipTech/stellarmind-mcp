import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
const session = new PortalSession(loadEnvironment("demo"));
const filter = (extra: Record<string, unknown> = {}) => ({ productFamily: "JSD01", testType: "CP1", lots: [], filterExtMap: { ProductFamily: ["JSD01"], TestType: ["CP1"], Lot: [] }, yieldRange: "", mergeLevel: "TestProgram", rework: "All", statisticMethod: "TestDie", advanceFilter: {}, startTime: "2026-10-01T00:00:00.000", endTime: "2026-10-31T23:59:59.999", timeType: 1, ...extra });
try {
  const t = await session.api<any>("/api/v1/prd/visEngine/cp/getCpYieldTrendData", { body: { ...filter(), binType: 1 } });
  console.log("trend keys", Object.keys(t.data), JSON.stringify(t.data.totalStatsData).slice(0, 300));
  const tableId = t.data.tableID;
  const cols = await session.api<any>(`/api/v1/prd/visEngine/data/columnList/${tableId}`);
  console.log("col sample", JSON.stringify(cols.data.slice(0, 3)));
  const names: string[] = cols.data.map((c: any) => c.name);
  console.log(names.join(","));
  const q = await session.api<any>(`/api/v1/prd/visEngine/data/query/${tableId}`, { body: { filters: [], columns: names } });
  console.log("query keys", Object.keys(q.data));
  const cd = q.data.columnData ?? q.data.data;
  const n = (cd[names[0]] ?? []).length;
  console.log("rows", n, "rowIds", (q.data.rowIds ?? []).length);
  const row = (i: number) => Object.fromEntries(names.map((c) => [c, cd[c]?.[i]]));
  console.log(JSON.stringify(row(0)));
  const binPct = names.filter((c) => /^HBIN_\d+%$/.test(c));
  const r0 = row(0);
  console.log("sum HBIN%", binPct.reduce((a, c) => a + (Number(r0[c]) || 0), 0), "TestDie", r0.TestDie, "PassDie", r0.PassDie, "HBinYield", r0.HBinYield);
  const card = await session.api<any>("/api/v1/prd/dashboard/cp/getYieldCard", { body: filter() });
  console.log("card", JSON.stringify(card.data));
  const tt = await session.api<any>("/api/v1/prd/dashboard/cp/getAllCandidates", { query: { field: "testType" }, body: { field: "testType", usePrevious: false, preFilter: { productFamily: ["JSD01"] }, filter: { dataTypes: [2], columns: [], timeType: 1, startTime: "2026-01-01T00:00:00.000", endTime: "2026-12-08T23:59:59.999", filterExtMap: {}, rework: "Latest", mergeLevel: "TestProgram", statisticMethod: "TestDie" } } }).catch((e) => ({ err: e.message }));
  console.log("testType candidates", JSON.stringify(tt).slice(0, 400));
} finally { await session.close(); }
