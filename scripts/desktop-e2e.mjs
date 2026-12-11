// End-to-end check of the DataPro Desktop server over MCP stdio, against the DataPro Desktop window
// that is open on this PC (it must have been started by datapro_desktop_status launch: true).
// It loads tables into the open workbook and saves workbooks under <outDir>; use a scratch workbook.
// Usage: node scripts/desktop-e2e.mjs <outDir> <csvFile> [run_id]     (run `npm run build` first)
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const [outDir, csv, runId] = process.argv.slice(2);
if (!outDir || !csv) {
  console.error("usage: node scripts/desktop-e2e.mjs <outDir> <csvFile> [run_id]");
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const dist = (f) => fileURLToPath(new URL(`../dist/${f}`, import.meta.url));

async function connect(file) {
  const c = new Client({ name: "desktop-e2e", version: "0" });
  await c.connect(new StdioClientTransport({ command: process.execPath, args: [dist(file)], stderr: "ignore" }));
  return c;
}
const desk = await connect("desktop-server.js");
const call = async (c, name, args = {}) => {
  const r = await c.callTool({ name, arguments: args }, undefined, { timeout: 600_000 });
  return JSON.parse(r.content[0].text);
};
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const tools = (await desk.listTools()).tools.map((t) => t.name).sort();
check("original seven desktop tools present", ["datapro_desktop_status", "datapro_desktop_import", "datapro_desktop_read_rows", "datapro_desktop_describe_table", "datapro_desktop_analyze", "datapro_desktop_open_workbook", "datapro_desktop_save_workbook"].every((t) => tools.includes(t)), `${tools.length} tools`);

const st = await call(desk, "datapro_desktop_status");
check("status ok", st.status === "ok", `DataPro ${st.app?.version}, backend ${st.app?.backend}, ${st.tables?.length} tables, unsaved ${st.workbook?.unsaved_changes}`);
if (st.status !== "ok") process.exit(1);

const wbA = join(outDir, "e2e_start.dgz");
const s0 = await call(desk, "datapro_desktop_save_workbook", { path: wbA, overwrite: true });
check("save scratch workbook", s0.status === "ok" && !s0.workbook.unsaved_changes, `${s0.path} ${s0.bytes} bytes`);

const imp = await call(desk, "datapro_desktop_import", { file_paths: [csv], table_name: "e2e_probe" });
check("import CSV with a chosen name, every cell verified", imp.status === "ok" && imp.verification.cells_mismatched === 0, `table ${imp.table?.name}, ${imp.verification?.rows} rows, ${imp.verification?.cells_compared} cells`);
const imp2 = await call(desk, "datapro_desktop_import", { file_paths: [csv], table_name: "e2e_probe" });
check("same name again is renamed, not replaced", imp2.status === "ok" && imp2.table.name !== imp.table.name && imp2.table.renamed_from === "e2e_probe", `${imp2.table?.name}`);

const desc = await call(desk, "datapro_desktop_describe_table", { table: imp.table.id, group_by: Object.keys(imp.verification.column_types)[1] });
check("describe table with group_by", desc.status === "ok" && desc.group_by?.groups?.length > 0, `${desc.table?.rows} rows, ${desc.group_by?.groups_total} groups`);
const rows = await call(desk, "datapro_desktop_read_rows", { table: imp.table.id, count: 3 });
check("read rows", rows.status === "ok" && rows.rows.length === Math.min(3, rows.table.total_rows), JSON.stringify(rows.rows[0]));

const open1 = await call(desk, "datapro_desktop_open_workbook", { path: wbA });
check("open with unsaved work stops", open1.status === "unsaved_changes", open1.message?.slice(0, 80));

if (runId) {
  const ri = await call(desk, "datapro_desktop_import", { run_id: runId });
  check("import run dataset, verified", ["ok", "already_imported"].includes(ri.status) && ri.verification.ok, `${ri.table?.name}: ${ri.verification?.rows} rows, ${ri.verification?.cells_compared} cells, ${ri.verification?.cells_mismatched} mismatched`);
  const again = await call(desk, "datapro_desktop_import", { run_id: runId });
  check("retry reuses the verified table", again.status === "already_imported" && again.table.id === ri.table.id, again.status);
  const an = await call(desk, "datapro_desktop_analyze", { run_id: runId });
  check("analyze in Desktop, cross-checked", an.status === "ok" && an.cross_check?.ok, `${an.groups?.length} groups; agreement ${an.agreement_with_investigation?.map((a) => a.agrees).join(",")}`);

  const yieldSrv = await connect("server.js");
  const rep = await call(yieldSrv, "report_create_pptx", { run_id: runId, sections: ["title", { section: "datapro_comparison", source: "desktop" }, "findings"], output_path: join(outDir, "e2e_desktop_report.pptx"), overwrite: true });
  check("report with the Desktop comparison", rep.status === "ok" && rep.slides === 3, `${rep.path}: ${rep.check?.figures_checked} figures, notes ${rep.check?.notes_with_run_id}`);
  await yieldSrv.close();
}

const wbB = join(outDir, "e2e_end.dgz");
if (existsSync(wbB)) {
  const s1 = await call(desk, "datapro_desktop_save_workbook", { path: wbB });
  check("existing file is not replaced without overwrite", s1.status === "file_exists", s1.path);
}
const s2 = await call(desk, "datapro_desktop_save_workbook", { path: wbB, overwrite: true });
check("save with tables", s2.status === "ok" && s2.tables.includes(imp.table.name), `${s2.bytes} bytes, tables ${s2.tables.join(", ")}`);
const open2 = await call(desk, "datapro_desktop_open_workbook", { path: wbA });
check("open saved workbook", open2.status === "ok" && open2.workbook.path.toLowerCase() === wbA.toLowerCase(), `${open2.tables?.length} tables`);

await desk.close();
console.log(failed ? `${failed} FAILED` : "all passed");
process.exit(failed ? 1 : 0);
