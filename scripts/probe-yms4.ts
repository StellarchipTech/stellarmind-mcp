import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
import { YmsPro, canonicalFromYms } from "../src/yms/adapter.js";
const s = new PortalSession(loadEnvironment("demo"));
const y = new YmsPro(s);
try {
  console.log("products", await y.products(), "stages", await y.stages("JSD01"));
  for (const st of ["CP1", "CP2"]) {
    console.log(st, "all-time range", JSON.stringify(await y.dateRange("JSD01", st, null).catch((e) => e.message)));
    console.log(st, "recent range", JSON.stringify(await y.dateRange("JSD01", st, { start: "2026-11-09", end: "2026-12-08" }).catch((e) => e.message)));
  }
  const r = await y.records("JSD01", "CP1", { start: "2026-10-01", end: "2026-10-31" });
  const c = canonicalFromYms(r.rows);
  console.log("rows", r.rows.length, "maxYieldDiffPp", c.maxYieldDiffPp, JSON.stringify(c.rows[0]));
  const empty = await y.records("JSD01", "CP1", { start: "2026-11-09", end: "2026-12-08" });
  console.log("recent rows", empty.rows.length, empty.tableId);
  const cp2 = await y.records("JSD01", "CP2", { start: "2026-01-01", end: "2026-12-08" });
  console.log("CP2 rows", cp2.rows.length);
  console.log("legend", JSON.stringify(await y.binLegend("JSD01", "CP1", { start: "2026-10-01", end: "2026-10-31" }).catch((e) => e.message)));
} finally { await s.close(); }
