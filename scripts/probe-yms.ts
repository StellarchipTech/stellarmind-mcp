/**
 * Discovery probe for the YMS CP query API (dedicated profile, tokens never printed).
 * Usage: npx tsx scripts/probe-yms.ts [environment]
 */
import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";

const session = new PortalSession(loadEnvironment(process.argv[2] ?? "demo"));
const filter = (extra: Record<string, unknown> = {}) => ({
  productFamily: "JSD01",
  testType: "CP1",
  lots: [],
  filterExtMap: { ProductFamily: ["JSD01"], TestType: ["CP1"], Lot: [] },
  yieldRange: "",
  mergeLevel: "TestProgram",
  rework: "Latest",
  statisticMethod: "TestDie",
  advanceFilter: {},
  startTime: null,
  endTime: null,
  timeType: 1,
  ...extra,
});
try {
  const t = await session.api<any>("/api/v1/prd/visEngine/cp/getCpYieldTrendData", { body: { ...filter(), binType: 1 } });
  const tableId = t.data.tableID;
  const cols = await session.api<any>(`/api/v1/prd/visEngine/data/columnList/${tableId}`);
  const names: string[] = cols.data.map((c: any) => c.name);
  const q = await session.api<any>(`/api/v1/prd/visEngine/data/query/${tableId}`, {
    body: { filters: [], columns: ["logID", "LotID", "WaferID", "TestTime", "Tester", "Prober", "ProbeCard", "HBinYield", "TestDie", "PassDie", "LowYieldFlag", "HBIN_2%", "HBIN_2#"] },
  });
  const d = q.data;
  const shape = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Array.isArray(v) ? `array(${v.length}) e.g. ${JSON.stringify(v.slice(0, 2)).slice(0, 300)}` : typeof v === "object" && v ? `object keys ${Object.keys(v).slice(0, 20).join(",")}` : v]));
  console.log(JSON.stringify({ tableId, nColumns: names.length, shape }, null, 2));
  if (d.data && typeof d.data === "object") {
    const sample = Object.fromEntries(Object.entries(d.data).map(([k, v]: any) => [k, Array.isArray(v) ? v.slice(0, 3) : v]));
    console.log(JSON.stringify(sample, null, 2));
  }
  // Date-filter encoding probes.
  for (const [label, st, et] of [
    ["date strings", "2026-10-01", "2026-10-31"],
    ["datetime strings", "2026-10-01 00:00:00", "2026-10-31 23:59:59"],
    ["epoch ms", Date.parse("2026-10-01T00:00:00Z"), Date.parse("2026-10-31T23:59:59Z")],
    ["recent window", "2026-11-09 00:00:00", "2026-12-08 23:59:59"],
  ] as const) {
    try {
      const card = await session.api<any>("/api/v1/prd/dashboard/cp/getYieldCard", { body: filter({ startTime: st, endTime: et }) });
      console.log(label, JSON.stringify(card).slice(0, 200));
    } catch (e: any) {
      console.log(label, "ERR", e.message.slice(0, 200));
    }
  }
  for (const rework of ["All", "First", "Latest"]) {
    try {
      const card = await session.api<any>("/api/v1/prd/dashboard/cp/getYieldCard", { body: filter({ rework }) });
      console.log("rework", rework, JSON.stringify(card).slice(0, 200));
    } catch (e: any) {
      console.log("rework", rework, "ERR", e.message.slice(0, 200));
    }
  }
} finally {
  await session.close();
}
