import { closeSync, existsSync, openSync, readSync, statSync } from "node:fs";
import { extname, isAbsolute, resolve } from "node:path";
import type { DataProDesktop } from "./app.js";

/**
 * Batch 1 of the DataPro Desktop connector: importing every kind of local file, managing tables,
 * editing and filtering rows, and exporting, all by calling DataPro's own front-end code and
 * backend in the open window (DataProDesktop.run / request). Nothing here uses the mouse,
 * keyboard or screen, and nothing brings the window to the front.
 */

export type Desktop = Pick<DataProDesktop, "run" | "request" | "readColumns" | "totalRows" | "columns" | "listTables">;

// ---------------------------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------------------------

/** DataPro's source types, keyed by the format names the tools accept. */
export const IMPORT_FORMATS: Record<string, { sourceType: string; extensions: string[]; merge: boolean; note: string }> = {
  csv: { sourceType: "file", extensions: [".csv"], merge: true, note: "Comma-separated values. Several files with the same columns load as one table." },
  txt: { sourceType: "from_txt", extensions: [".txt"], merge: true, note: "Delimited text; separator is detected from the header (tab, comma, semicolon or |) unless given." },
  excel: { sourceType: "from_excel", extensions: [".xls", ".xlsx", ".xlsm"], merge: true, note: "One table per sheet (default: the first sheet); sheets: [...] or \"all\"; merge_sheets loads the chosen sheets as one table." },
  ad3: { sourceType: "from_ad3", extensions: [".ad3", ".ad5"], merge: true, note: "AD3/AD5 tester files." },
  stdf: { sourceType: "from_stdf2", extensions: [".stdf", ".std"], merge: true, note: "STDF via DataPro's STDF loader; stdf_tables picks the output tables (default all 14)." },
  klarf: { sourceType: "from_klarf", extensions: [], merge: true, note: "KLA defect files (any extension); pass format: \"klarf\"." },
  pinboard: { sourceType: "from_pinboard", extensions: [], merge: false, note: "Pin Board files; pass format: \"pinboard\". One file at a time." },
  wat_lot: { sourceType: "from_wat_lot", extensions: [".lot"], merge: true, note: "WAT .lot files." },
  mdm: { sourceType: "from_mdm", extensions: [".mdm"], merge: true, note: "RF MDM files (merged by default)." },
  snp: { sourceType: "from_snp", extensions: [], merge: true, note: "Touchstone S-parameter files (.s1p, .s2p, ... ; merged by default)." },
  parser: { sourceType: "", extensions: [], merge: true, note: "A DataPro plugin parser (WAT Data (S)/(T), customer CP/WAT parsers, Python parsers); pass parser: its name or id from datapro_desktop_import_formats." },
};

/** STDF loader output tables (DataPro's ids), grouped as its dialog groups them. */
export const STDF_TABLES: Record<string, number> = {
  Parameter_Wide_Raw_Data: 1,
  Parameter_Wide_Pass_Fail_Data: 2,
  FTR: 11,
  By_Parameter: 6,
  By_Wafer: 4,
  By_Site: 7,
  Retest_Analysis: 8,
  Spec_File: 9,
  Bin_Defination_File: 10,
  Pin_Map_File: 14,
  FAR_MIR_WCR_WIR_WRR_SDR_RDR_MRR_File: 17,
  TSR_File: 19,
  Pin_Group: 15,
  Pin_List: 16,
};

export interface Parser {
  id: string;
  name: string;
  kind: "java" | "java_multi" | "python" | "python_multi";
  fileFilters: string[];
  customer: string;
}

const PARSER_LISTS: [Parser["kind"], string, string][] = [
  ["java", "/api/v1/g/plugin/parser", "from_plugin_parser"],
  ["java_multi", "/api/v1/g/plugin/parser/multi", "from_multi_plugin_parser"],
  ["python", "/api/v1/g/plugin/pyParser", "from_py_plugin_parser"],
  ["python_multi", "/api/v1/g/plugin/pyParser/multi", "from_py_multi_plugin_parser"],
];

export async function listParsers(app: Desktop): Promise<Parser[]> {
  const out: Parser[] = [];
  for (const [kind, path] of PARSER_LISTS) {
    const r = await app.request<any>(path).catch(() => null);
    for (const p of (r?.data ?? []) as any[]) out.push({ id: p.id, name: p.displayName ?? p.id, kind, fileFilters: p.fileFilters ?? [], customer: p.customer ?? "" });
  }
  return out;
}

/** The import entries this DataPro build shows under Files ▸ Import Data from (they differ by version). */
export async function importMenu(app: Desktop): Promise<{ group: string; label: string; value: string }[]> {
  return app.run(`
    const out = [];
    const walk = (items, group) => (items || []).forEach((i) => {
      if (i.display === false) return;
      if (i.children) walk(i.children, i.label);
      else if (i.value) out.push({ group, label: i.label, value: i.value });
    });
    const imp = ($header.fileMenu || []).find((m) => m.label === "Import Data from");
    walk(imp ? imp.children : [], "");
    return out;
  `);
}

export function detectFormat(file: string): string | null {
  const ext = extname(file).toLowerCase();
  if (/^\.s\dp$/.test(ext)) return "snp";
  for (const [k, f] of Object.entries(IMPORT_FORMATS)) if (f.extensions.includes(ext)) return k;
  return null;
}

export interface ImportOptions {
  format?: string;
  parser?: string;
  separate_tables?: boolean;
  separator?: string;
  sheets?: string[] | "all";
  merge_sheets?: boolean;
  stdf_tables?: string[];
  table_prefix?: string;
}

export interface ImportedTable {
  id: string;
  name: string;
  sourceType: string;
  files: string[];
}

function absFiles(files: string[]) {
  return files.map((f) => {
    const p = isAbsolute(f) ? f : resolve(f);
    if (!existsSync(p) || !statSync(p).isFile()) throw new Error(`File not found: ${p}`);
    return p;
  });
}

function sniffSeparator(file: string): string {
  const fd = openSync(file, "r");
  let head = "";
  try {
    const buf = Buffer.alloc(8192);
    head = buf.subarray(0, readSync(fd, buf, 0, buf.length, 0)).toString("utf8").split(/\r?\n/)[0] ?? "";
  } finally {
    closeSync(fd);
  }
  const counts = ["\t", ",", ";", "|"].map((sep) => [sep, head.split(sep).length - 1] as const).sort((x, y) => y[1] - x[1]);
  return counts[0][1] > 0 ? counts[0][0] : "\t";
}

/**
 * Build DataPro's createAndEdit payloads (one per table to create) exactly as its own import
 * dialogs do, then create the tables through its store and refresh the window.
 */
export async function importFiles(app: Desktop, files: string[], opts: ImportOptions = {}): Promise<ImportedTable[]> {
  const paths = absFiles(files);
  let format = opts.format ?? (opts.parser ? "parser" : null);
  if (!format) {
    const fmts = [...new Set(paths.map(detectFormat))];
    if (fmts.includes(null)) throw new Error(`Cannot tell the format of ${paths.find((p) => !detectFormat(p))} from its extension; pass format (one of ${Object.keys(IMPORT_FORMATS).join(", ")}).`);
    if (fmts.length > 1) throw new Error(`Files of different formats (${fmts.join(", ")}) cannot be imported in one call.`);
    format = fmts[0]!;
  }
  const def = IMPORT_FORMATS[format];
  if (!def) throw new Error(`Unknown format "${format}". Formats: ${Object.keys(IMPORT_FORMATS).join(", ")}.`);
  if (format === "pinboard" && paths.length > 1 && !opts.separate_tables) throw new Error("Pin Board files load one at a time; pass separate_tables: true or one file.");

  const groups: string[][] = opts.separate_tables || !def.merge ? paths.map((p) => [p]) : [paths];
  // DataPro Web reads uploaded copies on the server; DataPro Desktop reads the PC's files directly.
  const staged = new Map<string, string>();
  const stager = (app as { stageFiles?: (p: string[]) => Promise<string[]> }).stageFiles;
  if (stager) (await stager.call(app, paths)).forEach((u, i) => staged.set(paths[i], u));
  const uri = (p: string) => staged.get(p) ?? p;
  const payloads: Record<string, unknown>[] = [];
  for (const g of groups) {
    if (format === "parser") {
      const all = await listParsers(app);
      const want = (opts.parser ?? "").toLowerCase();
      const p = all.find((x) => x.id.toLowerCase() === want) ?? all.find((x) => x.name.toLowerCase() === want);
      if (!p) throw new Error(`No DataPro parser "${opts.parser}". Parsers: ${all.map((x) => x.name).join(", ") || "none"}.`);
      const type = PARSER_LISTS.find((x) => x[0] === p.kind)![2];
      payloads.push({ type, parserId: p.id, fileUri: g.map(uri) });
    } else if (format === "stdf") {
      const names = opts.stdf_tables?.length ? opts.stdf_tables : Object.keys(STDF_TABLES);
      const bad = names.filter((n) => !(n in STDF_TABLES));
      if (bad.length) throw new Error(`Unknown STDF table(s) ${bad.join(", ")}. Choose from ${Object.keys(STDF_TABLES).join(", ")}.`);
      payloads.push({
        type: "from_stdf2",
        retestMerge: false,
        prefix: opts.table_prefix ?? "",
        tableTypes: names.map((n) => STDF_TABLES[n]),
        stdfConfig: { paramDisplay: 1, paramSetting: 1, fileList: g.map(uri), ecidRequest: { parsing: false, ecidInfos: [] }, retestConfig: { retestMerge: false, fileRetestConfigs: [] } },
      });
    } else if (format === "excel") {
      const per: Record<string, unknown>[] = [];
      for (const f of g) {
        const r = await app.run<string[]>(`const r = await $s.dispatch("report/getExcelSheetNames", { excelFile: arg }); return r.data.data || [];`, uri(f));
        const sheets = opts.sheets === "all" ? r : opts.sheets?.length ? opts.sheets : r.slice(0, 1);
        const missing = sheets.filter((s) => !r.includes(s));
        if (missing.length) throw new Error(`${f} has no sheet ${missing.join(", ")}; sheets: ${r.join(", ")}.`);
        if (opts.merge_sheets) per.push({ type: "from_excel", fileUri: [uri(f)], mergeSheets: [sheets], mergeSheet: true, mergeExcel: false });
        else per.push({ type: "from_excel", fileUri: [uri(f)], sheets });
      }
      if (g.length > 1 && opts.merge_sheets) {
        payloads.push({ type: "from_excel", fileUri: g.map(uri), mergeSheets: per.map((p: any) => p.mergeSheets[0]), mergeExcel: true, mergeSheet: true });
      } else payloads.push(...per);
    } else if (format === "txt") {
      payloads.push({ type: "from_txt", fileUri: g.map(uri), separator: opts.separator ?? sniffSeparator(g[0]), separatorMerged: false });
    } else {
      payloads.push({ type: def.sourceType, fileUri: g.map(uri) });
    }
  }

  const created = await app.run<{ tables: any[]; errors: string[] }>(
    `
    const tables = [], errors = [];
    // The store's table list after a refresh (DataPro Web returns it wrapped one level deeper than Desktop).
    const ids = async () => { const r = await $s.dispatch("report/getAllTables"); const l = [r && r.data, r && r.data && r.data.data, $s.state.report.tableList].find(Array.isArray) || []; return new Set(l.map((t) => t.id)); };
    for (const postData of arg) {
      const before = await ids();
      const good = [];
      const bad = [];
      try {
        const r = await $s.dispatch("report/createOrEdit", { postData });
        for (const t of (Array.isArray(r) ? r : [r])) {
          if (!t || !t.id || (t.code && t.code !== 0)) { errors.push((t && t.message) || "DataPro did not return a table"); if (t && t.id) bad.push(t.id); }
          else good.push({ id: t.id, name: t.tableName, sourceType: t.sourceType, failedFiles: t.failedFiles || null });
        }
      } catch (e) { errors.push($msg(e)); }
      // A failed load still registers empty tables in DataPro; remove the ones this load just made.
      const after = await ids();
      const leftovers = good.length ? bad : [...after].filter((id) => !before.has(id));
      for (const id of leftovers) { try { await $s.dispatch("report/deleteTable", { tableId: id }); } catch (e) {} }
      tables.push(...good);
    }
    await $s.dispatch("report/getAllTables");
    if (tables.length) { await $header.afterAddTable(); await $wait(); }
    return { tables, errors };
  `,
    payloads,
  );
  if (!created.tables.length) throw new Error(`DataPro Desktop could not import ${paths.join(", ")}: ${created.errors.join("; ") || "no table was created"}`);
  return created.tables.map((t, i) => ({ id: t.id, name: t.name, sourceType: t.sourceType, files: groups[Math.min(i, groups.length - 1)], ...(t.failedFiles ? { failedFiles: t.failedFiles } : {}) })) as ImportedTable[];
}

// ---------------------------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------------------------

export async function resolveTableId(app: Desktop, table: string): Promise<{ id: string; tableName: string; aliasName?: string }> {
  const tables = (await app.listTables("")) as any[];
  const hit = tables.find((t) => t.id === table) ?? tables.filter((t) => t.tableName === table || t.aliasName === table);
  if (!Array.isArray(hit)) return hit;
  if (hit.length === 1) return hit[0];
  if (hit.length > 1) throw new Error(`${hit.length} tables are named "${table}"; pass the table id instead (${hit.map((t) => t.id).join(", ")}).`);
  throw new Error(`No table "${table}" in the open DataPro Desktop workbook. Open tables: ${tables.map((t) => t.aliasName || t.tableName).join(", ") || "none"}.`);
}

/** Refresh the window's table list and redraw a table after a change made through the backend. */
const REFRESH = `
const $refresh = async (tableId) => {
  $s.commit("report/updateWorkspaceChange", true);
  if (tableId && $header.rebuildTableData) { try { await $header.rebuildTableData({ resOfTable: { data: { id: tableId } } }); } catch (e) {} }
  await $s.dispatch("report/getAllTables");
  await $wait(60000);
};
// After a table is deleted, DataPro's own delete moves the Data Source view to another table; without
// that, the view keeps pointing at the deleted table and DataPro later shows "Can not find data table".
const $reselect = async (deletedIds) => {
  const sel = $s.state.report.selectedDataSource;
  if (!sel || !deletedIds.includes(sel.id)) return;
  const next = $s.state.report.tableList.find((t) => !deletedIds.includes(t.id));
  const all = []; const walk = (c) => { all.push(c); c.$children.forEach(walk); }; walk($root);
  const list = all.find((c) => c.$options.name === "DETableNameList");
  if (next && list && list.handleChangeDataSource) list.handleChangeDataSource(next);
  else $s.commit("report/updatSelectedDataSource", next || {});
  await $wait(30000);
};`;

export async function tableAction(app: Desktop, tableId: string, action: "rename" | "duplicate" | "delete" | "freeze" | "unfreeze", name?: string) {
  return app.run<{ id: string; name: string } | null>(
    `${REFRESH}
    const { id, action, name } = arg;
    if (action === "rename") {
      if ($s.state.report.tableList.some((x) => x.id !== id && x.tableName === name)) throw new Error('A table named "' + name + '" is already open; choose another name.');
      const r = await $s.dispatch("report/commonRenameFile", { tableId: id, newName: name });
      if (r && r.data && r.data.code !== undefined && r.data.code !== 0) throw new Error($msg(r.data));
      await $refresh();
      const t = $s.state.report.tableList.find((x) => x.id === id);
      return { id, name: t ? t.tableName : name };
    }
    if (action === "duplicate") {
      const r = await $cb("report/copyTable", { tableId: id });
      const t = r.data.data;
      if (!t || !t.id) throw new Error($msg(r.data));
      await $refresh();
      return { id: t.id, name: t.tableName };
    }
    if (action === "delete") {
      await $s.dispatch("report/deleteTable", { tableId: id });
      await $refresh();
      await $reselect([id]);
      return null;
    }
    if (action === "freeze") { await $s.dispatch("report/freezeTable", { tableId: id }); await $refresh(id); return null; }
    if (action === "unfreeze") { await $s.dispatch("report/unfreezeTable", { tableId: id }); await $refresh(id); return null; }
    throw new Error("unknown action " + action);
  `,
    { id: tableId, action, name },
  );
}

// ---------------------------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------------------------

export type CondOp = "eq" | "ne" | "lt" | "le" | "gt" | "ge" | "in" | "not_in" | "contains" | "empty" | "not_empty";
export interface Condition {
  column: string;
  op: CondOp;
  value?: string | number | boolean | null;
  values?: (string | number | boolean | null)[];
}
export interface RowSelection {
  indexes?: number[];
  ranges?: { start: number; count: number }[];
  where?: Condition[];
}

const isEmpty = (v: unknown) => v === null || v === undefined || v === "" || (typeof v === "number" && Number.isNaN(v));

function test(v: unknown, c: Condition): boolean {
  const num = (x: unknown) => (typeof x === "number" ? x : x === null || x === undefined || x === "" ? NaN : Number(x));
  const same = (a: unknown, b: unknown) => (typeof b === "number" ? num(a) === b : String(a ?? "") === String(b ?? ""));
  switch (c.op) {
    case "eq":
      return same(v, c.value);
    case "ne":
      return !same(v, c.value);
    case "lt":
      return num(v) < Number(c.value);
    case "le":
      return num(v) <= Number(c.value);
    case "gt":
      return num(v) > Number(c.value);
    case "ge":
      return num(v) >= Number(c.value);
    case "in":
      return (c.values ?? []).some((x) => same(v, x));
    case "not_in":
      return !(c.values ?? []).some((x) => same(v, x));
    case "contains":
      return String(v ?? "").toLowerCase().includes(String(c.value ?? "").toLowerCase());
    case "empty":
      return isEmpty(v);
    case "not_empty":
      return !isEmpty(v);
  }
}

/** Row positions (0-based, in DataPro's original row order) chosen by indexes, ranges and/or conditions (AND). */
export async function selectRows(app: Desktop, tableId: string, sel: RowSelection): Promise<{ indexes: number[]; total: number }> {
  const total = await app.totalRows("", tableId);
  let chosen: Set<number> | null = null;
  const explicit = [...(sel.indexes ?? []), ...(sel.ranges ?? []).flatMap((r) => Array.from({ length: r.count }, (_, i) => r.start + i))];
  if (explicit.length) {
    const bad = explicit.find((i) => !Number.isInteger(i) || i < 0 || i >= total);
    if (bad !== undefined) throw new Error(`Row ${bad} is outside the table (rows 0–${total - 1}).`);
    chosen = new Set(explicit);
  }
  if (sel.where?.length) {
    const names = new Set((await app.columns("", tableId)).map((c) => c.name));
    const missing = sel.where.map((w) => w.column).filter((c) => !names.has(c));
    if (missing.length) throw new Error(`No column ${missing.join(", ")} in this table.`);
    const cols = [...new Set(sel.where.map((w) => w.column))];
    const data = await app.readColumns("", tableId, cols, total);
    const match = new Set<number>();
    for (let i = 0; i < total; i++) if (sel.where.every((w) => test(data[w.column][i], w))) match.add(i);
    chosen = chosen ? new Set([...chosen].filter((i) => match.has(i))) : match;
  }
  if (!chosen) throw new Error("Choose rows with indexes, ranges or where.");
  return { indexes: [...chosen].sort((a, b) => a - b), total };
}

/** DataPro's encoded index list: [start, count, 1] runs. */
export function encodeRuns(indexes: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < indexes.length; ) {
    let j = i;
    while (j + 1 < indexes.length && indexes[j + 1] === indexes[j] + 1) j++;
    out.push(indexes[i], j - i + 1, 1);
    i = j + 1;
  }
  return out;
}

export async function addRows(app: Desktop, tableId: string, count: number) {
  await app.run(
    `${REFRESH}
    await $s.dispatch("report/addRows", { data: { rowsNum: arg.count }, tableId: arg.id });
    await $s.dispatch("report/operaColumnApply", { tableId: arg.id, operationId: [] }).catch(() => {});
    await $refresh(arg.id);`,
    { id: tableId, count },
  );
}

export async function deleteRows(app: Desktop, tableId: string, indexes: number[]) {
  await app.run(
    `${REFRESH}
    await $cb("report/deleteRows", { data: { tableId: arg.id, type: "by_index", sortId: arg.id + "_0", index: { encoded: true, data: arg.runs } } });
    await $s.dispatch("report/operaColumnApply", { tableId: arg.id, operationId: [] }).catch(() => {});
    await $refresh(arg.id);`,
    { id: tableId, runs: encodeRuns(indexes) },
  );
}

export async function setValue(app: Desktop, tableId: string, columns: string[], indexes: number[], value: string | number | null) {
  await app.run(
    `${REFRESH}
    const r = await $cb("report/editTableData", { tableId: arg.id, data: { cols: arg.cols, index: { encoded: true, data: arg.runs }, value: arg.value, sortId: arg.id + "_0" } });
    if (r && r.data && r.data.code !== undefined && r.data.code !== 0) throw new Error($msg(r.data));
    const ops = (r && r.data && r.data.data) || [];
    if (ops.length) await $s.dispatch("report/columnApplySomeOperations", { tableId: arg.id, operationIds: ops });
    await $refresh(arg.id);`,
    { id: tableId, cols: columns, runs: encodeRuns(indexes), value: value === null ? "" : String(value) },
  );
}

/**
 * Filter Out hides rows from charts and analyses (the rows stay in the table); Filter In keeps
 * only the chosen rows. reset clears both. Returns DataPro's count of filtered-out rows.
 */
export async function filterRows(app: Desktop, tableId: string, mode: "filter_out" | "filter_in" | "reset", indexes: number[] = []) {
  return app.run<{ filtered_out_rows: number | null }>(
    `${REFRESH}
    const { id, mode, runs } = arg;
    if (mode === "reset") {
      await $cb("chart/resetFilteroutRows", { tableId: id }).catch(() => {});
      await $s.dispatch("chart/resetFilterInRows", { tableId: id }).catch(() => {});
    } else if (mode === "filter_out") {
      await $cb("chart/filteroutRows", { data: { tableId: id, type: "by_index", sortId: id + "_0", index: { encoded: true, data: runs } } });
    } else {
      await $cb("chart/filterInRows", { data: { tableId: id, type: "by_index", sortId: id + "_0", rows: { encoded: true, data: runs } } });
    }
    await $refresh(id);
    return { filtered_out_rows: null };`,
    { id: tableId, mode, runs: encodeRuns(indexes) },
  ).then(async (r) => {
    // DataPro's count of filtered-out rows, from its backend (Desktop: a bare number; Web: { data }).
    const c = await app.request<any>("/api/v1/g/data/hasRowsFilterOut", { query: { tableId } }).catch(() => null);
    const n = typeof c === "number" ? c : Number(c?.data);
    return { ...r, filtered_out_rows: Number.isFinite(n) ? n : null };
  });
}

// ---------------------------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------------------------

export async function exportTable(app: Desktop, tableId: string, format: "csv" | "excel" | "html", file: string, columns: string[] = []) {
  if ((app as { kind?: string }).kind === "web") {
    // DataPro Web sends the file to the browser; bring its bytes back and write them on this PC.
    const web = { csv: "report/exportCSVTableByFiltersNew", excel: "report/exportExcelTableByFilters", html: "report/exportHtmlTableByFilters" }[format];
    const b64 = await app.run<string>(
      `const r = await $s.dispatch(arg.action, { tableId: arg.id, filters: [], columns: arg.columns, allRows: true, sorted: false, sortInfos: [], responseType: "blob" });
       const blob = r && r.data;
       if (!(blob instanceof Blob)) throw new Error($msg(r));
       if (/json/.test(blob.type)) { const j = JSON.parse(await blob.text()); if (j.code !== undefined && j.code !== 0) throw new Error($msg({ data: j })); }
       return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1] || ""); fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); });`,
      { action: web, id: tableId, columns },
    );
    const { writeFileSync } = await import("node:fs");
    writeFileSync(file, Buffer.from(b64, "base64"));
    return;
  }
  const action = { csv: "report/exportCSVTableByFilters", excel: "report/exportExcelTableByFilters", html: "report/exportHtmlTableByFilters" }[format];
  await app.run(
    `const r = await $s.dispatch(arg.action, { tableId: arg.id, file: arg.file, filters: [], columns: arg.columns, allRows: true, sorted: false, sortInfos: [] });
     const d = r && r.data;
     if (d && typeof d === "object" && d.code !== undefined && d.code !== 0) throw new Error($msg(d));`,
    { action, id: tableId, file, columns },
  );
}
