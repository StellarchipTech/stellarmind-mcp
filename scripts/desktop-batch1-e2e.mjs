// Batch 1 end-to-end check of the DataPro Desktop server over MCP stdio: imports of each file type,
// table and row management, filters, export and the off-screen picture, against the DataPro Desktop
// window open on this PC (started by datapro_desktop_status launch: true). It adds tables to the
// open workbook and deletes them again at the end; it never saves or closes the workbook.
//
// Usage: node scripts/desktop-batch1-e2e.mjs <outDir> [demoFolder]      (run `npm run build` first)
//   demoFolder: the Demo_Workbooks_2026.02 folder shipped with DataPro (STDF, Excel, RF samples);
//   formats whose sample is missing there are reported as SKIP, not FAIL.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";
import { SERVER, tool } from "./datapro-target.mjs";

const [outDir, demoArg] = process.argv.slice(2);
if (!outDir) {
  console.error("usage: node scripts/desktop-batch1-e2e.mjs <outDir> [demoFolder]");
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const demo = demoArg && existsSync(demoArg) ? (existsSync(join(demoArg, "Demo_Workbooks_2026.02")) ? join(demoArg, "Demo_Workbooks_2026.02") : demoArg) : null;
const dist = (f) => fileURLToPath(new URL(`../dist/${f}`, import.meta.url));

const c = new Client({ name: "desktop-batch1-e2e", version: "0" });
await c.connect(new StdioClientTransport({ command: process.execPath, args: [dist(SERVER)], stderr: "ignore" }));
const raw = (name, args = {}) => c.callTool({ name: tool(name), arguments: args }, undefined, { timeout: 600_000 });
const call = async (name, args = {}) => JSON.parse((await raw(name, args)).content[0].text);
let failed = 0;
let skipped = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const skip = (name, why) => {
  skipped++;
  console.log(`SKIP ${name} — ${why}`);
};
const created = [];

// Focus watch: the DataPro window must not gain focus because of these calls.
const port = Number(process.env.DATAPRO_DESKTOP_DEBUG_PORT ?? 9335);
const cdp = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null);
const page = cdp?.contexts().flatMap((x) => x.pages()).find((p) => /dist\/electron\/index\.html/.test(p.url()));
// Which program owns the foreground window (Windows only); read-only.
const foreground = () => {
  if (process.platform !== "win32") return null;
  try {
    const ps = "Add-Type -Name W -Namespace U -MemberDefinition '[DllImport(\"user32.dll\")] public static extern System.IntPtr GetForegroundWindow(); [DllImport(\"user32.dll\")] public static extern int GetWindowThreadProcessId(System.IntPtr h, out int p);'; $p=0; [void][U.W]::GetWindowThreadProcessId([U.W]::GetForegroundWindow(), [ref]$p); (Get-Process -Id $p).ProcessName";
    return execFileSync("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8", windowsHide: true, timeout: 20000 }).trim();
  } catch {
    return null;
  }
};
const focused = async () => { const f = foreground(); return f === null ? null : /APX-DataPro/i.test(f); };
const fgBefore = foreground();
const focusBefore = await focused();
const tableIds = async () => (page ? page.evaluate(() => document.querySelector("#app").__vue__.$store.state.report.tableList.map((t) => t.id).sort().join(",")).catch(() => null) : null);
const tablesBefore = await tableIds();

const tools = (await c.listTools()).tools.map((t) => t.name);
const want = ["datapro_desktop_import_formats", "datapro_desktop_create_table", "datapro_desktop_table", "datapro_desktop_edit_rows", "datapro_desktop_filter_rows", "datapro_desktop_export_table", "datapro_desktop_capture"];
check("batch 1 tools listed", want.every((t) => tools.includes(tool(t))), `${tools.length} tools`);

const st = await call("datapro_desktop_status");
check("status ok", st.status === "ok", `DataPro ${st.app?.version}, ${st.tables?.length} tables open, popups ${st.open_dialogs?.length ?? 0}`);
if (st.status !== "ok") process.exit(1);

const fm = await call("datapro_desktop_import_formats");
check("import formats and parsers", fm.status === "ok" && fm.formats.length >= 10 && Array.isArray(fm.parsers), `${fm.parsers?.length} parsers; menu: ${fm.app_import_menu?.map((m) => m.label).join(", ")}`);

// --- sample data written here
const N = 200;
const lines = ["LotID,WaferID,Site,X,Y,Vth,Idsat,Bin"];
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const lot of ["L001", "L002"])
  for (let w = 1; w <= 4; w++)
    for (let s = 0; s < 25; s++) {
      const x = (s % 5) - 2,
        y = Math.floor(s / 5) - 2;
      lines.push([lot, `${lot}-W${w}`, s + 1, x, y, (0.45 + 0.02 * w + 0.01 * (rnd() - 0.5)).toFixed(4), (500 + 20 * x + 10 * y + 30 * rnd()).toFixed(2), rnd() < 0.1 ? 3 : 1].join(","));
    }
const csv = join(outDir, "b1_param.csv");
writeFileSync(csv, lines.join("\n") + "\n");
const txt = join(outDir, "b1_param_tab.txt");
writeFileSync(txt, lines.map((l) => l.replace(/,/g, "\t")).join("\n") + "\n");

const imp = await call("datapro_desktop_import", { file_paths: [csv], table_name: "b1_param" });
check("CSV import, every cell verified", imp.status === "ok" && imp.verification.cells_mismatched === 0 && imp.verification.rows === N, `${imp.table?.name}: ${imp.verification?.cells_compared} cells`);
const T = imp.table?.id;
if (T) created.push(T);

const ti = await call("datapro_desktop_import", { file_paths: [txt] });
check("TXT import (tab separator detected)", ti.status === "ok" && ti.tables[0].rows === N && ti.tables[0].columns === 8, `${ti.tables?.[0]?.name}: ${ti.tables?.[0]?.rows}×${ti.tables?.[0]?.columns}`);
ti.tables?.forEach((t) => created.push(t.id));

const xl = join(outDir, "b1_export.xlsx");
const ex = await call("datapro_desktop_export_table", { table: T, path: xl, columns: ["LotID", "WaferID", "Vth"], overwrite: true });
check("export to Excel (3 columns)", ex.status === "ok" && ex.bytes > 0, `${ex.bytes} bytes`);
const xi = await call("datapro_desktop_import", { file_paths: [xl], sheets: "all" });
check("Excel import of the export round-trips", xi.status === "ok" && xi.tables[0].rows === N && xi.tables[0].columns === 3, `${xi.tables?.[0]?.name}: ${xi.tables?.[0]?.rows}×${xi.tables?.[0]?.columns}`);
xi.tables?.forEach((t) => created.push(t.id));
const exh = await call("datapro_desktop_export_table", { table: T, path: join(outDir, "b1_export.html"), overwrite: true });
check("export to HTML", exh.status === "ok" && exh.bytes > 0, `${exh.bytes} bytes`);
const exNo = await call("datapro_desktop_export_table", { table: T, path: xl });
check("export never replaces a file without overwrite", exNo.status === "file_exists");

// --- formats from DataPro's demo folder
const find = (dir, re) => {
  if (!demo || !existsSync(join(demo, dir))) return [];
  return readdirSync(join(demo, dir)).filter((f) => re.test(f)).map((f) => join(demo, dir, f));
};
const stdf = find("3.Demo_Semi", /\.stdf$/i)[0] ?? find("9.STDF_analysis/stdf", /\.stdf$/i)[0];
if (stdf) {
  const si = await call("datapro_desktop_import", { file_paths: [stdf], stdf_tables: ["Parameter_Wide_Raw_Data", "By_Wafer", "Bin_Defination_File"] });
  check("STDF import (3 chosen output tables; raw data has rows)", si.status === "ok" && si.tables.length === 3 && si.tables.find((t) => /Parameter_Wide_Raw_Data/.test(t.name))?.rows > 0, si.tables?.map((t) => `${t.name} ${t.rows}×${t.columns}`).join("; "));
  si.tables?.forEach((t) => created.push(t.id));
} else skip("STDF import", "no .stdf sample in the demo folder");
const xlsx = find("3.Demo_Semi", /\.xlsx$/i)[0];
if (xlsx) {
  const r = await call("datapro_desktop_import", { file_paths: [xlsx] });
  check("Excel import (first sheet)", r.status === "ok" && r.tables[0].rows > 0, `${r.tables?.[0]?.name} ${r.tables?.[0]?.rows}×${r.tables?.[0]?.columns}`);
  r.tables?.forEach((t) => created.push(t.id));
} else skip("Excel demo import", "no .xlsx sample");
const s2p = find("7.Demo_RF", /\.s\dp$/i);
if (s2p.length) {
  const r = await call("datapro_desktop_import", { file_paths: s2p.slice(0, 2) });
  check("S-parameter import (2 files, one table)", r.status === "ok" && r.tables.length === 1 && r.tables[0].rows > 0, `${r.tables?.[0]?.name} ${r.tables?.[0]?.rows}×${r.tables?.[0]?.columns}`);
  r.tables?.forEach((t) => created.push(t.id));
} else skip("S-parameter import", "no .s2p sample");
const mdm = find("7.Demo_RF", /\.mdm$/i);
if (mdm.length) {
  const r = await call("datapro_desktop_import", { file_paths: [mdm[0]] });
  check("MDM import", r.status === "ok" && r.tables[0].rows > 0, `${r.tables?.[0]?.name} ${r.tables?.[0]?.rows}×${r.tables?.[0]?.columns}`);
  r.tables?.forEach((t) => created.push(t.id));
} else skip("MDM import", "no .mdm sample");
for (const [fmt, dir, re] of [["klarf", "5.Demo_DefectMap", /klarf|\.krf$/i], ["wat_lot", ".", /\.lot$/i], ["ad3", ".", /\.ad[35]$/i]]) {
  const f = find(dir, re)[0];
  if (!f) {
    skip(`${fmt} import`, "no sample file in the demo folder");
    continue;
  }
  const r = await call("datapro_desktop_import", { file_paths: [f], format: fmt });
  check(`${fmt} import`, r.status === "ok" && r.tables[0].rows > 0, `${r.tables?.[0]?.name}`);
  r.tables?.forEach((t) => created.push(t.id));
}
const badFmt = await call("datapro_desktop_import", { file_paths: [csv], format: "stdf" });
check("wrong format is refused with DataPro's reason, no popup left", badFmt.status === "error" && /stdf/i.test(badFmt.message), badFmt.message?.slice(0, 100));

// --- tables
const ct = await call("datapro_desktop_create_table", { table_name: "b1_new", columns: ["Name", "Value"], rows: [["a", 1], ["b", 2.5], ["c, with comma", null]] });
check("create table from values, cells checked", ct.status === "ok" && ct.table.rows === 3, `${ct.table?.name}`);
if (ct.table?.id) created.push(ct.table.id);
const dup = await call("datapro_desktop_table", { table: T, action: "duplicate" });
check("duplicate table", dup.status === "ok" && dup.table.id !== T, dup.table?.name);
if (dup.table?.id) created.push(dup.table.id);
const ren = await call("datapro_desktop_table", { table: dup.table.id, action: "rename", new_name: "b1_copy_renamed" });
check("rename table", ren.status === "ok" && ren.table.name === "b1_copy_renamed", ren.table?.name);
const renClash = await call("datapro_desktop_table", { table: dup.table.id, action: "rename", new_name: imp.table.name });
check("rename refuses a name already open", renClash.status === "error", renClash.message?.slice(0, 80));
const delAsk = await call("datapro_desktop_table", { table: dup.table.id, action: "delete" });
check("delete asks for confirmation first", delAsk.status === "confirmation_required");

// --- rows
const set = await call("datapro_desktop_edit_rows", { table: T, action: "set_value", rows: { where: [{ column: "Bin", op: "eq", value: 3 }] }, columns: ["Bin"], value: 7 });
check("set value where Bin = 3 (read back)", set.status === "ok" && set.cells_set > 0 && set.cells_mismatched === 0, `${set.cells_set} cells`);
const add = await call("datapro_desktop_edit_rows", { table: T, action: "add", count: 2 });
check("add 2 rows", add.status === "ok" && add.rows_after === N + 2);
const delRowsAsk = await call("datapro_desktop_edit_rows", { table: T, action: "delete", rows: { ranges: [{ start: N, count: 2 }] } });
check("row delete asks for confirmation first", delRowsAsk.status === "confirmation_required" && delRowsAsk.rows_matched === 2);
const delRows = await call("datapro_desktop_edit_rows", { table: T, action: "delete", rows: { ranges: [{ start: N, count: 2 }] }, confirm: true });
check("delete the 2 added rows", delRows.status === "ok" && delRows.rows_after === N);
const fo = await call("datapro_desktop_filter_rows", { table: T, mode: "filter_out", rows: { where: [{ column: "LotID", op: "eq", value: "L002" }] } });
check("filter out lot L002", fo.status === "ok" && fo.filtered_out_rows_now === 100 && fo.total_rows === N, `${fo.filtered_out_rows_now} filtered out`);
const fr = await call("datapro_desktop_filter_rows", { table: T, mode: "reset" });
check("reset filters", fr.status === "ok" && fr.filtered_out_rows_now === 0);

// --- picture
const capR = await raw("datapro_desktop_capture", { path: join(outDir, "b1_capture.png") });
const cap = JSON.parse(capR.content[0].text);
check("off-screen picture of the window", cap.status === "ok" && capR.content[1]?.type === "image" && cap.bytes > 10000, `${cap.bytes} bytes, popups ${cap.open_dialogs?.length}`);

// --- clean up the tables this script made
let removed = 0;
for (const id of created.reverse()) {
  const r = await call("datapro_desktop_table", { table: id, action: "delete", confirm: true });
  if (r.status === "ok") removed++;
}
check("clean up: delete the tables this test made", removed === created.length, `${removed}/${created.length}`);

const tablesAfter = await tableIds();
if (tablesBefore !== null) check("workbook ends with exactly the tables it started with (no leftovers from failed loads)", tablesAfter === tablesBefore, `${tablesBefore.split(",").length} before, ${tablesAfter?.split(",").length} after`);
const focusAfter = await focused();
if (focusBefore === false) check("DataPro was not brought to the front by any call", focusAfter === false, `foreground program before: ${fgBefore}, after: ${foreground()}`);
else skip("focus check", focusBefore === null ? "could not read the foreground window" : "DataPro was the foreground window when the test started");
const end = await call("datapro_desktop_status");
check("no popups left open", !(end.open_dialogs?.length), JSON.stringify(end.open_dialogs ?? []));

await cdp?.close().catch(() => {});
await c.close();
console.log(`\n${failed ? `${failed} FAILED` : "ALL PASSED"}${skipped ? ` (${skipped} skipped)` : ""}`);
process.exit(failed ? 1 : 0);
