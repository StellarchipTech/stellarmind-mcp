import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
const session = new PortalSession(loadEnvironment("demo"));
const filter = (extra: Record<string, unknown> = {}) => ({ productFamily: "JSD01", testType: "CP1", lots: [], filterExtMap: { ProductFamily: ["JSD01"], TestType: ["CP1"], Lot: [] }, yieldRange: "", mergeLevel: "TestProgram", rework: "Latest", statisticMethod: "TestDie", advanceFilter: {}, startTime: null, endTime: null, timeType: 1, ...extra });
try {
  for (const [st, et] of [["2026-10-01T00:00:00.000", "2026-10-31T23:59:59.999"], ["2026-11-09T00:00:00.000", "2026-12-08T23:59:59.999"]]) {
    const card = await session.api<any>("/api/v1/prd/dashboard/cp/getYieldCard", { body: filter({ startTime: st, endTime: et }) });
    const dr = await session.api<any>("/api/v1/prd/dashboard/cp/getDateRange", { body: filter({ startTime: st, endTime: et }) });
    console.log(st, et, JSON.stringify(card).slice(0, 160), JSON.stringify(dr));
  }
  const m = await session.api<any>("/api/v1/prd/visEngine/cp/map/getYieldStackMapStringLog", { body: { dataFilterRequest: filter(), binType: 1, logList: ["1048531"], filterOut: true } });
  const shape = (o: any, d = 0): any => (Array.isArray(o) ? `array(${o.length}) ${JSON.stringify(o.slice(0, 2)).slice(0, 220)}` : o && typeof o === "object" && d < 2 ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, shape(v, d + 1)])) : o);
  console.log(JSON.stringify(shape(m), null, 1).slice(0, 3000));
} finally { await session.close(); }
