import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, isAbsolute, join, resolve } from "node:path";
import type { DataProDesktop } from "../desktop/app.js";
import {
  addRows,
  deleteRows,
  exportTable,
  filterRows,
  IMPORT_FORMATS,
  importFiles,
  importMenu,
  listParsers,
  resolveTableId,
  selectRows,
  setValue,
  STDF_TABLES,
  tableAction,
  type ImportOptions,
  type RowSelection,
} from "../desktop/data.js";
import { userStateDir } from "../util/platform.js";
import type { ToolResult } from "./runtime.js";

/**
 * Batch 1 tools for DataPro Desktop: imports of every local file type, table and row management,
 * filters, export and an off-screen picture of the window. Every change goes through DataPro's own
 * code in the open window; no mouse, keyboard or screen is used and the window is never brought
 * to the front, so the engineer can keep working.
 */

export type Desktop = DataProDesktop;

const abs = (p: string) => (isAbsolute(p) ? p : resolve(p));

/** Attach popups DataPro raised (read and closed by the connector) to a result. */
export function withAppMessages(app: Desktop, r: ToolResult): ToolResult {
  const m = app.takeAppMessages();
  return m.length ? { ...r, app_messages: m } : r;
}

async function tableSummary(app: Desktop, id: string) {
  const [rows, cols] = await Promise.all([app.totalRows("", id).catch(() => null), app.columns("", id).catch(() => [])]);
  return { rows, columns: cols.length, column_names: cols.slice(0, 40).map((c) => c.name), ...(cols.length > 40 ? { more_columns: cols.length - 40 } : {}) };
}

// ---------------------------------------------------------------------------------------------

export async function desktopImportFormats(app: Desktop): Promise<ToolResult> {
  await app.connect();
  const [menu, parsers] = await Promise.all([importMenu(app), listParsers(app)]);
  return {
    status: "ok",
    formats: Object.entries(IMPORT_FORMATS).map(([k, f]) => ({ format: k, extensions: f.extensions, loads_several_files_as_one_table: f.merge, note: f.note })),
    stdf_tables: Object.keys(STDF_TABLES),
    parsers: parsers.map((p) => ({ name: p.name, id: p.id, kind: p.kind, file_types: p.fileFilters, customer: p.customer || undefined })),
    app_import_menu: menu,
    not_covered_here: [
      "CP/FT log files need a CP/FT Log File configuration (Config menu); Load & Pivot opens an interactive pivot step.",
      "Database sources (DA, SQL, quick query) use the connections saved in DataPro; they are not handled by this tool.",
    ],
  };
}

export async function desktopImportFiles(app: Desktop, args: { file_paths: string[] } & ImportOptions & { table_name?: string }): Promise<ToolResult> {
  await app.connect();
  const tables = await importFiles(app, args.file_paths, args);
  const out = [];
  for (const t of tables) {
    let name = t.name;
    if (args.table_name && tables.length === 1) name = (await tableAction(app, t.id, "rename", args.table_name))!.name;
    out.push({ id: t.id, name, source_type: t.sourceType, files: t.files, ...(await tableSummary(app, t.id)), ...((t as any).failedFiles ? { failed_files: (t as any).failedFiles } : {}) });
  }
  const st = await app.uiState();
  return withAppMessages(app, {
    status: "ok",
    tables: out,
    workbook: { path: st.workbookPath, unsaved_changes: st.unsavedChanges },
    note: "DataPro never replaces an open table: a duplicate name gets a suffix such as (1). The tables are unsaved until datapro_desktop_save_workbook.",
  });
}

// ---------------------------------------------------------------------------------------------

export async function desktopCreateTable(app: Desktop, args: { table_name: string; columns: string[]; rows: (string | number | boolean | null)[][] }): Promise<ToolResult> {
  if (!args.columns.length) throw new Error("Give at least one column.");
  if (new Set(args.columns).size !== args.columns.length) throw new Error("Column names must be unique.");
  const bad = args.rows.findIndex((r) => r.length !== args.columns.length);
  if (bad >= 0) throw new Error(`Row ${bad} has ${args.rows[bad].length} values; expected ${args.columns.length}.`);
  const q = (v: unknown) => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const dir = join(userStateDir(), "desktop-imports", new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15));
  mkdirSync(dir, { recursive: true });
  const name = args.table_name.replace(/[^\w.() -]+/g, "_").slice(0, 80) || "table";
  const file = join(dir, `${name}.csv`);
  writeFileSync(file, [args.columns.map(q).join(","), ...args.rows.map((r) => r.map(q).join(","))].join("\r\n") + "\r\n", "utf8");
  await app.connect();
  const [t] = await importFiles(app, [file], { format: "csv" });
  const back = await app.readColumns("", t.id, args.columns.filter((c) => true), args.rows.length).catch(() => null);
  let mismatched = 0;
  if (back)
    args.rows.forEach((r, i) =>
      r.forEach((v, j) => {
        const got = back[args.columns[j]]?.[i];
        const want = v === null ? "" : v;
        if (String(got ?? "") !== String(want) && Number(got) !== Number(want)) mismatched++;
      }),
    );
  return withAppMessages(app, {
    status: back && mismatched === 0 ? "ok" : "verification_failed",
    table: { id: t.id, name: t.name, ...(await tableSummary(app, t.id)) },
    verification: { cells_compared: back ? args.rows.length * args.columns.length : 0, cells_mismatched: back ? mismatched : null },
    source_file: file,
  });
}

// ---------------------------------------------------------------------------------------------

export async function desktopTable(app: Desktop, args: { table: string; action: "rename" | "duplicate" | "delete" | "freeze" | "unfreeze"; new_name?: string; confirm?: boolean }): Promise<ToolResult> {
  await app.connect();
  const t = await resolveTableId(app, args.table);
  if (args.action === "rename" && !args.new_name) throw new Error("new_name is required to rename.");
  if (args.action === "delete" && !args.confirm) {
    return {
      status: "confirmation_required",
      table: { id: t.id, name: t.tableName, ...(await tableSummary(app, t.id)) },
      message: "Deleting removes the table and anything built from it from the open workbook. Ask the user, then call again with confirm: true.",
    };
  }
  const r = await tableAction(app, t.id, args.action, args.new_name);
  const st = await app.uiState();
  return withAppMessages(app, {
    status: "ok",
    action: args.action,
    table: args.action === "delete" ? { id: t.id, name: t.tableName, deleted: true } : r ? { id: r.id, name: r.name } : { id: t.id, name: t.tableName },
    workbook: { unsaved_changes: st.unsavedChanges },
  });
}

// ---------------------------------------------------------------------------------------------

export async function desktopEditRows(
  app: Desktop,
  args: { table: string; action: "add" | "delete" | "set_value"; count?: number; rows?: RowSelection; columns?: string[]; value?: string | number | null; confirm?: boolean },
): Promise<ToolResult> {
  await app.connect();
  const t = await resolveTableId(app, args.table);
  const before = await app.totalRows("", t.id);
  if (args.action === "add") {
    const n = args.count ?? 1;
    if (!Number.isInteger(n) || n < 1 || n > 100000) throw new Error("count must be 1–100000.");
    await addRows(app, t.id, n);
    const after = await app.totalRows("", t.id);
    return withAppMessages(app, { status: after === before + n ? "ok" : "check_failed", table: { id: t.id, name: t.tableName }, rows_before: before, rows_after: after, added_rows: { start: before, count: n } });
  }
  if (!args.rows) throw new Error("rows is required (indexes, ranges and/or where).");
  const sel = await selectRows(app, t.id, args.rows);
  if (!sel.indexes.length) return { status: "no_rows_matched", table: { id: t.id, name: t.tableName }, rows: before };
  if (args.action === "delete") {
    if (!args.confirm) {
      return {
        status: "confirmation_required",
        table: { id: t.id, name: t.tableName },
        rows_matched: sel.indexes.length,
        first_rows: sel.indexes.slice(0, 20),
        message: "Deleting rows also removes rows generated from them, and cannot be undone except by reopening the saved workbook. Ask the user, then call again with confirm: true.",
      };
    }
    await deleteRows(app, t.id, sel.indexes);
    const after = await app.totalRows("", t.id);
    return withAppMessages(app, { status: after === before - sel.indexes.length ? "ok" : "check_failed", table: { id: t.id, name: t.tableName }, rows_deleted: sel.indexes.length, rows_before: before, rows_after: after });
  }
  // set_value
  if (!args.columns?.length) throw new Error("columns is required for set_value.");
  if (args.value === undefined) throw new Error("value is required for set_value (null empties the cells).");
  const names = new Set((await app.columns("", t.id)).map((c) => c.name));
  const missing = args.columns.filter((c) => !names.has(c));
  if (missing.length) throw new Error(`No column ${missing.join(", ")} in ${t.tableName}.`);
  await setValue(app, t.id, args.columns, sel.indexes, args.value);
  const back = await app.readColumns("", t.id, args.columns, sel.total);
  const want = args.value === null ? "" : String(args.value);
  let mismatched = 0;
  for (const c of args.columns) for (const i of sel.indexes) if (String(back[c][i] ?? "") !== want && Number(back[c][i]) !== Number(want)) mismatched++;
  return withAppMessages(app, {
    status: mismatched ? "check_failed" : "ok",
    table: { id: t.id, name: t.tableName },
    cells_set: sel.indexes.length * args.columns.length,
    cells_checked_after: sel.indexes.length * args.columns.length,
    cells_mismatched: mismatched,
  });
}

// ---------------------------------------------------------------------------------------------

export async function desktopFilterRows(app: Desktop, args: { table: string; mode: "filter_out" | "filter_in" | "reset"; rows?: RowSelection }): Promise<ToolResult> {
  await app.connect();
  const t = await resolveTableId(app, args.table);
  let n = 0;
  let idx: number[] = [];
  if (args.mode !== "reset") {
    if (!args.rows) throw new Error("rows is required (indexes, ranges and/or where).");
    idx = (await selectRows(app, t.id, args.rows)).indexes;
    n = idx.length;
    if (!n) return { status: "no_rows_matched", table: { id: t.id, name: t.tableName } };
  }
  const r = await filterRows(app, t.id, args.mode, idx);
  return withAppMessages(app, {
    status: "ok",
    table: { id: t.id, name: t.tableName },
    mode: args.mode,
    rows_chosen: n,
    filtered_out_rows_now: r.filtered_out_rows,
    total_rows: await app.totalRows("", t.id),
    note: "Filtered rows stay in the table; charts and statistics leave them out. mode: reset brings them back.",
  });
}

// ---------------------------------------------------------------------------------------------

export async function desktopExportTable(app: Desktop, args: { table: string; format?: "csv" | "excel" | "html"; path: string; columns?: string[]; overwrite?: boolean }): Promise<ToolResult> {
  const format = args.format ?? ({ ".xlsx": "excel", ".html": "html", ".htm": "html" }[extname(args.path).toLowerCase()] as "excel" | "html" | undefined) ?? "csv";
  const ext = { csv: ".csv", excel: ".xlsx", html: ".html" }[format];
  let file = abs(args.path);
  if (!extname(file)) file += ext;
  if (!existsSync(dirname(file))) return { status: "error", message: `Folder does not exist: ${dirname(file)}` };
  if (existsSync(file) && !args.overwrite) return { status: "file_exists", path: file, message: "A file already exists there. Ask the user whether to replace it (overwrite: true) or choose another path." };
  await app.connect();
  const t = await resolveTableId(app, args.table);
  if (args.columns?.length) {
    const names = new Set((await app.columns("", t.id)).map((c) => c.name));
    const missing = args.columns.filter((c) => !names.has(c));
    if (missing.length) throw new Error(`No column ${missing.join(", ")} in ${t.tableName}.`);
  }
  const t0 = Date.now();
  await exportTable(app, t.id, format, file, args.columns ?? []);
  const ok = existsSync(file) && statSync(file).mtimeMs >= t0 - 2000 && statSync(file).size > 0;
  return withAppMessages(app, { status: ok ? "ok" : "check_failed", path: file, format, bytes: ok ? statSync(file).size : 0, table: { id: t.id, name: t.tableName }, rows: await app.totalRows("", t.id) });
}

// ---------------------------------------------------------------------------------------------

export async function desktopCapture(app: Desktop, args: { path?: string }): Promise<{ result: ToolResult; png: Buffer }> {
  await app.connect();
  const png = await app.capture();
  const file = args.path ? abs(args.path) : join(userStateDir(), "captures", `datapro-${new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15)}.png`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, png);
  const [st, dialogs] = await Promise.all([app.uiState(), app.openDialogs()]);
  return {
    png,
    result: {
      status: "ok",
      path: file,
      bytes: png.length,
      workbook: { path: st.workbookPath, unsaved_changes: st.unsavedChanges, busy: st.busy },
      open_dialogs: dialogs,
      note: "Pictured from the app itself, not the screen; the window was not moved or focused.",
    },
  };
}
