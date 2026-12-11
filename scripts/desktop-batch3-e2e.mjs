// Batch 3 end-to-end check of the DataPro Desktop server over MCP stdio: charts as sheets, the data
// DataPro plotted, and pictures taken from the app, against the DataPro Desktop window open on this PC
// (started by datapro_desktop_status launch: true). It creates one test table and draws every chart type
// in the catalog on it, checks several against the table's values, then deletes its sheets and table.
//
// Usage: node scripts/desktop-batch3-e2e.mjs <outDir>      (run `npm run build` first)
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SERVER, WEB, tool } from "./datapro-target.mjs";
// DataPro Web 4.6.2 on the demo portal: the CDF page calls stats/crossTable/hasNonPositive, which the server answers with 404.
const WEB_SERVER_LIMITS = new Set(WEB ? ["cdf"] : []);

const [outDir] = process.argv.slice(2);
if (!outDir) {
  console.error("usage: node scripts/desktop-batch3-e2e.mjs <outDir>");
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const dist = (f) => fileURLToPath(new URL(`../dist/${f}`, import.meta.url));
const c = new Client({ name: "desktop-batch3-e2e", version: "0" });
await c.connect(new StdioClientTransport({ command: process.execPath, args: [dist(SERVER)], stderr: "ignore" }));
const raw = (name, args = {}) => c.callTool({ name: tool(name), arguments: args }, undefined, { timeout: 600_000 });
const call = async (name, args = {}) => JSON.parse((await raw(name, args)).content[0].text);
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const foreground = () => {
  if (process.platform !== "win32") return null;
  try {
    const ps = "Add-Type -Name W -Namespace U -MemberDefinition '[DllImport(\"user32.dll\")] public static extern System.IntPtr GetForegroundWindow(); [DllImport(\"user32.dll\")] public static extern int GetWindowThreadProcessId(System.IntPtr h, out int p);'; $p=0; [void][U.W]::GetWindowThreadProcessId([U.W]::GetForegroundWindow(), [ref]$p); (Get-Process -Id $p).ProcessName";
    return execFileSync("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8", windowsHide: true, timeout: 20000 }).trim();
  } catch {
    return null;
  }
};
const fgBefore = foreground();

const st = await call("datapro_desktop_status");
check("status ok", st.status === "ok", `DataPro ${st.app?.version}`);
if (st.status !== "ok") process.exit(1);
const tablesBefore = st.tables.length;
const sheetsBefore = (await call("datapro_desktop_sheets", { action: "list" })).sheets.length;

// test data
let seed = 5;
const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const g = () => {
  let s = 0;
  for (let i = 0; i < 6; i++) s += r();
  return s - 3;
};
const columns = ["Lot", "Temp", "Part", "Vth", "Idsat", "X1", "X2", "Y", "T1", "T2", "T3", "PassFail"];
const rows = [];
for (let i = 0; i < 120; i++) {
  const x1 = g(), x2 = g();
  rows.push([["L1", "L2", "L3"][i % 3], i % 2 ? "Hot" : "Cold", `P${(i % 10) + 1}`, +(0.5 + 0.01 * (i % 3) + 0.01 * g()).toFixed(4), +(500 + 10 * g()).toFixed(2),
    +x1.toFixed(3), +x2.toFixed(3), +(2 + 1.5 * x1 - 0.7 * x2 + 0.3 * g()).toFixed(3), +(5 + r()).toFixed(3), +(5.5 + r()).toFixed(3), +(6 + r()).toFixed(3), r() < 0.1 ? "FAIL" : "PASS"]);
}
const col = (n) => rows.map((x) => x[columns.indexOf(n)]);
const ct = await call("datapro_desktop_create_table", { table_name: "b3_charts", columns, rows });
check("test table created", ct.status === "ok", ct.table?.name);
const T = ct.table.id;

const cat = await call("datapro_desktop_chart_catalog");
check("chart catalog", cat.status === "ok" && cat.charts.length >= 30, `${cat.charts.length} charts`);

// scatter, checked against the table
const sc = await raw("datapro_desktop_chart", { table: T, chart: "scatter", roles: { x: "X1", y: "Y", color: "Lot" }, sheet_name: "b3 scatter", picture_path: join(outDir, "b3_scatter.png") });
const scj = JSON.parse(sc.content[0].text);
const series = scj.plotted?.[0]?.series ?? [];
const pts = series.reduce((s, x) => s + (x.variables?.X1?.n ?? 0), 0);
const x1 = col("X1");
check("scatter drawn: 3 lot series, 120 points, X range = data range", scj.drawn && series.length === 3 && pts === 120 && Math.min(...series.map((s) => s.variables.X1.min)) === Math.min(...x1) && Math.max(...series.map((s) => s.variables.X1.max)) === Math.max(...x1), `${series.length} series, ${pts} points`);
check("scatter picture returned as an image and saved", sc.content[1]?.type === "image" && readFileSync(scj.picture_path).length > 10000, scj.picture_path);

// every chart in the catalog with sensible roles
const R = {
  scatter: { x: "X1", y: "Y" }, scattermatrix: { Response: ["Y", "X1"], Levels: ["X2", "Vth"] }, xxy: { x: "X1", SecondXAxis: "X2", y: "Y" }, xyy: { x: "X1", y: "Y", y2: "X2" },
  line: { x: "Lot", y: "Median(Vth)" }, wideLine: { x: ["T1", "T2", "T3"], LineSplit: "Lot", Aggregation: ["Mean"] }, areaChart: { x: "Part", y: "Median(Idsat)" }, polar: { x: "X1", y: "X2" },
  boxplot: { x: "Lot", y: "Vth" }, "h-boxplot": { x: "Lot", y: "Vth" }, simpleBox: { x: "Lot", Max: "T3", P75: "T2", P50: "T1", P25: "X1", Min: "X2" },
  histogram: { x: "Vth" }, "h-histogram": { x: "Vth" }, cdf: { x: "Vth", color: "Lot" }, qqplot: { x: "Vth" }, ppplot: { x: "Vth" }, violin: { x: "Lot", y: "Vth" },
  intervalplot: { x: "Part", y: "Idsat", upper: "T3", lower: "T1" }, barplot: { x: "Lot", y: "Mean(Vth)" }, "h-barplot": { x: "Lot", y: "Count(Vth)" }, bar3D: { x: "Lot", y: "Temp", z: "Mean(Vth)" },
  combination: { x: "Lot", y: "Mean(Vth)", y2: "Mean(Idsat)" }, pie: { ColorBy: "Lot", SizeBy: "Count(Vth)" }, mosaic: { x: "Lot", color: "Temp" }, scatter3D: { x: "X1", y: "X2", z: "Y" },
  contour: { x: "X1", y: "X2", ColorBy: "Y" }, surface: { x: "X1", y: "X2", z: "Y" }, heatMap: { x: "Lot", y: "Temp", ColorBy: "Mean(Vth)" }, ternary: { x: "T1", y: "T2", z: "T3" },
  parallel: { x: ["X1", "X2", "Y"], color: "Lot" }, sankey: { x: ["Lot", "Temp", "PassFail"], y: "Count(Vth)" }, gantt: { StartTime: "T1", EndTime: "T2", y: "Part" },
  crosstable: { RowSplit: ["Lot"], ColumnSplit: ["Temp"], StatisticsType: ["Mean(Vth)"] },
};
const summary = [];
for (const ch of cat.charts) {
  const roles = R[ch.key];
  if (!roles) continue;
  const res = await call("datapro_desktop_chart", { table: T, chart: ch.key, roles, sheet_name: `b3 ${ch.key}`, timeout_seconds: 20, picture_path: join(outDir, `b3_all_${ch.key}.png`) });
  summary.push({ chart: ch.key, catalog_status: ch.status, status: res.status, drawn: res.drawn, problem: res.problem ?? res.message, still_drawing: res.still_drawing, ms: res.draw_ms });
  if (WEB_SERVER_LIMITS.has(ch.key)) console.log(`INFO ${ch.key} (portal server limit): ${res.drawn ? "drawn" : "not drawn"}`);
  else if (ch.status === "verified") check(`${ch.key} drawn`, res.status === "ok" && res.drawn, res.problem ?? res.message ?? `${res.draw_ms} ms`);
  else console.log(`INFO ${ch.key} (${ch.status.split(":")[0]}): ${res.drawn ? "drawn" : res.problem ?? (res.still_drawing ? "still drawing" : res.message)}`);
}
writeFileSync(join(outDir, "b3_summary.json"), JSON.stringify(summary, null, 1));

// problems are reported, not hidden
const bad = await call("datapro_desktop_chart", { table: T, chart: "scatter", roles: { x: "X1" } });
check("missing required role refused before drawing", bad.status === "error" && /needs yAxisArr/.test(bad.message), bad.message);
const badc = await call("datapro_desktop_chart", { table: T, chart: "boxplot", roles: { y: "Nope" } });
check("unknown column refused", badc.status === "error" && /No column "Nope"/.test(badc.message));
const gantt = summary.find((x) => x.chart === "gantt");
check("DataPro's own objection is returned (gantt needs time columns)", gantt && !gantt.drawn && /time/i.test(gantt.problem ?? ""), gantt?.problem);

// sheets
const ls = await call("datapro_desktop_sheets", { action: "list" });
check("sheets listed with chart types", ls.status === "ok" && ls.sheets.some((s) => s.name === "b3 scatter" && s.chart === "scatter"), `${ls.sheets.length} sheets`);
const rn = await call("datapro_desktop_sheets", { action: "rename", sheet: "b3 scatter", new_name: "b3 scatter renamed" });
check("rename sheet", rn.status === "ok" && rn.sheet.name === "b3 scatter renamed");
const pic = await raw("datapro_desktop_sheets", { action: "picture", sheet: "b3 boxplot" });
const picj = JSON.parse(pic.content[0].text);
check("picture of an existing sheet", picj.status === "ok" && picj.drawn && pic.content[1]?.type === "image");
const delAsk = await call("datapro_desktop_sheets", { action: "delete", sheet: "b3 boxplot" });
check("sheet delete asks for confirmation", delAsk.status === "confirmation_required");

// clean up
let removed = 0;
for (const s of (await call("datapro_desktop_sheets", { action: "list" })).sheets.filter((x) => /^b3 /.test(x.name))) {
  const d = await call("datapro_desktop_sheets", { action: "delete", sheet: s.id, confirm: true });
  if (d.status === "ok") removed++;
}
const delT = await call("datapro_desktop_table", { table: T, action: "delete", confirm: true });
const end = await call("datapro_desktop_status");
const sheetsAfter = (await call("datapro_desktop_sheets", { action: "list" })).sheets.length;
check("sheets and table removed; workbook back to its tables and sheets", delT.status === "ok" && end.tables.length === tablesBefore && sheetsAfter === sheetsBefore, `${removed} sheets deleted; tables ${tablesBefore}→${end.tables.length}, sheets ${sheetsBefore}→${sheetsAfter}`);
check("no popups left open", !end.open_dialogs?.length, JSON.stringify(end.open_dialogs ?? []));
const fgAfter = foreground();
if (fgBefore && !/APX-DataPro/i.test(fgBefore)) check("DataPro was not brought to the front", !/APX-DataPro/i.test(fgAfter ?? ""), `foreground: ${fgBefore} → ${fgAfter}`);
await c.close();
console.log(`\n${failed ? `${failed} FAILED` : "ALL PASSED"}`);
process.exit(failed ? 1 : 0);
