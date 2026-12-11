// Batch 2 end-to-end check of the DataPro Desktop server over MCP stdio: statistical analyses run by
// DataPro's own engine, against the DataPro Desktop window open on this PC (started by
// datapro_desktop_status launch: true). It creates one test table, runs analyses from every section,
// cross-checks several results against independent calculations, then deletes the table. Statistics
// add nothing to the workbook.
//
// Usage: node scripts/desktop-batch2-e2e.mjs <outDir>      (run `npm run build` first)
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SERVER, tool } from "./datapro-target.mjs";

const [outDir] = process.argv.slice(2);
if (!outDir) {
  console.error("usage: node scripts/desktop-batch2-e2e.mjs <outDir>");
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const dist = (f) => fileURLToPath(new URL(`../dist/${f}`, import.meta.url));
const c = new Client({ name: "desktop-batch2-e2e", version: "0" });
await c.connect(new StdioClientTransport({ command: process.execPath, args: [dist(SERVER)], stderr: "ignore" }));
const call = async (name, args = {}) => JSON.parse((await c.callTool({ name: tool(name), arguments: args }, undefined, { timeout: 600_000 })).content[0].text);
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const near = (a, b, tol = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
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
check("status ok", st.status === "ok", `DataPro ${st.app?.version}, ${st.tables?.length} tables`);
if (st.status !== "ok") process.exit(1);
const tablesBefore = st.tables.length;

// --- test data: one table with columns for every kind of analysis
let seed = 11;
const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const g = () => {
  let s = 0;
  for (let i = 0; i < 6; i++) s += r();
  return s - 3;
};
const columns = ["Lot", "Temp", "Vth", "Before", "After", "PassFail", "X1", "X2", "Y", "Class", "Leakage", "Thickness", "Meas", "Ref", "Part", "Operator", "Hours", "Censor", "Bin", "Defects"];
const rows = [];
for (let i = 0; i < 120; i++) {
  const x1 = g(), x2 = g(), part = i % 10, op = Math.floor(i / 10) % 3, before = 10 + g();
  rows.push([["L1", "L2", "L3"][i % 3], i % 2 ? "Hot" : "Cold", +(0.5 + 0.01 * (i % 3) + 0.01 * g()).toFixed(4), +before.toFixed(3), +(before - 0.3 + 0.2 * g()).toFixed(3),
    r() < 0.1 ? "FAIL" : "PASS", +x1.toFixed(3), +x2.toFixed(3), +(2 + 1.5 * x1 - 0.7 * x2 + 0.3 * g()).toFixed(3), x1 + x2 > 0 ? 1 : 0, +Math.exp(0.5 * g()).toFixed(4),
    +(100 + 2 * g() + (i > 80 ? 1.5 : 0)).toFixed(3), +(9.5 + part * 0.1 + 0.05 * g() + 0.02 * op).toFixed(4), +(9.5 + part * 0.1).toFixed(2), `P${part + 1}`, `Op${op + 1}`,
    Math.round(200 + 1500 * r()), r() < 0.25 ? 1 : 0, [1, 1, 1, 2, 2, 3, 4, 1, 2, 5][i % 10], Math.floor(4 * r())]);
}
const col = (name) => rows.map((x) => x[columns.indexOf(name)]);
const ct = await call("datapro_desktop_create_table", { table_name: "b2_stats", columns, rows });
check("test table created", ct.status === "ok" && ct.table.rows === 120, ct.table?.name);
const T = ct.table?.id;

const cat = await call("datapro_desktop_statistics_catalog");
check("catalog lists the analyses", cat.status === "ok" && cat.analyses.length > 70, JSON.stringify(cat.counts));
const det = await call("datapro_desktop_statistics_catalog", { analysis: "cpk_normal" });
check("catalog detail gives parameters and an example", det.status === "ok" && det.analysis.params.variables && det.analysis.example_params);

const S = (analysis, params, rows) => call("datapro_desktop_statistics", { analysis, table: T, params, ...(rows ? { rows } : {}) });

// Hypothesis tests, cross-checked
const vth = col("Vth"), lot = col("Lot"), temp = col("Temp");
const an = await S("one_way_anova", { responses: ["Vth"], variables: ["Lot"] });
const groups = {};
vth.forEach((v, i) => (groups[lot[i]] ??= []).push(v));
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const gm = mean(vth);
const ssb = Object.values(groups).reduce((s, a) => s + a.length * (mean(a) - gm) ** 2, 0);
const ssw = Object.values(groups).reduce((s, a) => s + a.reduce((t, x) => t + (x - mean(a)) ** 2, 0), 0);
const F = ssb / 2 / (ssw / 117);
check("one-way ANOVA F matches an independent calculation", an.status === "ok" && near(an.result[0].fvalue, F, 1e-6), `F ${an.result?.[0]?.fvalue?.toFixed(4)} vs ${F.toFixed(4)}, p ${an.result?.[0]?.pvalue}`);

const tt = await S("t_test_two_sample", { variable: "Vth", factor: "Temp", significanceLevel: 0.05 });
const a = vth.filter((_, i) => temp[i] === "Cold"), b = vth.filter((_, i) => temp[i] === "Hot");
const va = a.reduce((s, x) => s + (x - mean(a)) ** 2, 0) / (a.length - 1), vb = b.reduce((s, x) => s + (x - mean(b)) ** 2, 0) / (b.length - 1);
const tPooled = (mean(a) - mean(b)) / Math.sqrt((((a.length - 1) * va + (b.length - 1) * vb) / (a.length + b.length - 2)) * (1 / a.length + 1 / b.length));
check("two-sample t statistic matches", tt.status === "ok" && near(tt.result.statsValueOfMeanTest, tPooled, 1e-6), `t ${tt.result?.statsValueOfMeanTest?.toFixed(5)} vs ${tPooled.toFixed(5)}`);

const nt = await S("normality_test", { variables: ["Vth"] }, { where: [{ column: "Lot", op: "eq", value: "L1" }] });
check("rows limit the analysis (Lot = L1 → 40 rows)", nt.status === "ok" && nt.rows_used === 40 && nt.result[0].n === 40, `n ${nt.result?.[0]?.n}`);
const pt = await S("paired_t_test", { variables: ["Before", "After"], confidence: 95 });
check("paired t test; confidence 95 sent as 0.95", pt.status === "ok" && pt.adjustments?.some((x) => /0\.95/.test(x)), pt.message ?? pt.adjustments?.[0]);
for (const [k, p] of [["chi_square", { responses: ["PassFail"], variables: ["Temp"] }], ["kruskal_wallis", { responses: ["Vth"], variables: ["Lot"] }], ["mann_whitney_u", { variables: ["Vth"], groupBy: ["Temp"], groupA: "Cold" }], ["proportion_two_sample", { variable: "PassFail", group: "Temp", event: "FAIL" }]]) {
  const x = await S(k, p);
  check(`${k}`, x.status === "ok", x.message?.slice(0, 120));
}

// Modeling, cross-checked
const lr = await S("linear_regression", { variables: [{ vars: ["X1"], powers: [1], group: [], levels: [] }, { vars: ["X2"], powers: [1], group: [], levels: [] }], responses: ["Y"], displayNameColumn: { X1: "X1", X2: "X2", Y: "Y" } });
const X1 = col("X1"), X2 = col("X2"), Y = col("Y");
const m = [[120, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
for (let i = 0; i < 120; i++) {
  const x = [1, X1[i], X2[i]];
  for (let p = 0; p < 3; p++) {
    v[p] += x[p] * Y[i];
    for (let q = 0; q < 3; q++) if (!(p === 0 && q === 0)) m[p][q] += x[p] * x[q];
  }
}
const det3 = (M) => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
const beta = [0, 1, 2].map((k) => det3(m.map((row, i) => row.map((x, j) => (j === k ? v[i] : x)))) / det3(m));
const est = lr.result?.fittingRes?.[0]?.paraEs?.estimate ?? [];
check("linear regression coefficients match least squares", lr.status === "ok" && est.every((e, i) => near(e, beta[i], 1e-6)), `${est.map((e) => e.toFixed(4)).join(", ")} vs ${beta.map((e) => e.toFixed(4)).join(", ")}`);
for (const [k, p] of [["logistic_regression", { response: "Class", variables: ["X1", "X2"] }], ["decision_tree_classification", { response: "Class", variables: ["X1", "X2"], maxFeatures: 2 }], ["kmeans", { features: ["X1", "X2"], k: 3 }], ["pca", { variables: ["X1", "X2", "Y"] }]]) {
  const x = await S(k, p);
  check(`${k}`, x.status === "ok", x.message?.slice(0, 120));
}

// Quality and reliability
const cpk = await S("cpk_normal", { variables: ["Thickness"], parameters: [{ lsl: 94, usl: 106, target: 100, mu: "", sigmaWithin: "" }] });
check("CPK", cpk.status === "ok", JSON.stringify(cpk.result?.[0] ?? cpk.message).slice(0, 160));
const spc = await S("spc_IMR", { variables: ["Thickness"] });
check("I-MR control chart (limits and rule checks)", spc.status === "ok", spc.message?.slice(0, 120));
const pc = await S("attribute_P", { variables: ["Defects"], groupBy: "Lot" });
check("P chart", pc.status === "ok", pc.message?.slice(0, 120));
const grr = await S("gage_rr", { meas: ["Meas"], part: ["Part"], operators: ["Operator"] });
check("Gage R&R", grr.status === "ok", grr.message?.slice(0, 120));
const life = await S("lifetime_distribution", { startTime: "Hours", censor: "Censor" });
check("lifetime distribution", life.status === "ok", life.message?.slice(0, 120));

// Pareto (computed by the connector from the table's values)
const par = await S("pareto", { variable: "Bin" });
const bins = col("Bin").reduce((acc, x) => ((acc[x] = (acc[x] ?? 0) + 1), acc), {});
check("Pareto counts match", par.status === "ok" && par.result.categories.every((x) => bins[x.category] === x.count) && par.result.categories[0].category === "1", par.result?.categories?.map((x) => `${x.category}:${x.count}`).join(" "));

// No-table analyses
const ss = await call("datapro_desktop_statistics", { analysis: "power_two_sample_means", params: {} });
check("sample size analyzer without a table (DataPro's usual settings)", ss.status === "ok", (ss.message ?? JSON.stringify(ss.result)).slice(0, 120));

// Refusals
const bad = await S("one_way_anova", { responses: ["Nope"], variables: ["Lot"] });
check("unknown column refused with the table's columns", bad.status === "error" && /No column "Nope"/.test(bad.message), bad.message?.slice(0, 80));
const badp = await S("one_way_anova", { response: "Vth" });
check("unknown parameter refused with the right names", badp.status === "error" && /responses/.test(badp.message), badp.message?.slice(0, 80));
const una = await S("variance_component", {});
check("unavailable analysis says why", una.status === "error" && /can't be run/.test(una.message), una.message?.slice(0, 80));
check("full result saved to a file", typeof an.full_result_path === "string");

// clean up
const del = await call("datapro_desktop_table", { table: T, action: "delete", confirm: true });
const end = await call("datapro_desktop_status");
check("test table deleted; workbook back to its tables", del.status === "ok" && end.tables.length === tablesBefore, `${tablesBefore} → ${end.tables.length}`);
check("no popups left open", !end.open_dialogs?.length);
const fgAfter = foreground();
if (fgBefore && !/APX-DataPro/i.test(fgBefore)) check("DataPro was not brought to the front", !/APX-DataPro/i.test(fgAfter ?? ""), `foreground: ${fgBefore} → ${fgAfter}`);
writeFileSync(join(outDir, "b2_last_anova.json"), JSON.stringify(an, null, 1));
await c.close();
console.log(`\n${failed ? `${failed} FAILED` : "ALL PASSED"}`);
process.exit(failed ? 1 : 0);
