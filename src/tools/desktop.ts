import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, resolve } from "node:path";
import { parseCsv } from "../core/dataset.js";
import { mean, quantile, round, stdev } from "../core/stats.js";
import { DataProWorkspaceLimitError, DP_TYPE, type TableReader } from "../datapro/adapter.js";
import { LoginRequiredError } from "../browser/session.js";
import { verifyCsvTable } from "../datapro/verify.js";
import { DesktopNotConnectableError, DesktopNotInstalledError, type UiState } from "../desktop/app.js";
import { userStateDir } from "../util/platform.js";
import type { ToolResult } from "./runtime.js";

/** What the tools need from DataPro Desktop; tests substitute a fake. */
export interface DesktopApp extends TableReader {
  probe(): Promise<{ installed: boolean; exe: string | null; running: boolean; connectable: boolean; version: string | null }>;
  connect(opts?: { launch?: boolean }): Promise<unknown>;
  backendUrl(): Promise<string>;
  uiState(): Promise<UiState>;
  loadCsv(files: string[]): Promise<{ id: string; tableName: string; sourceType: string }>;
  saveWorkbook(dest: string): Promise<UiState>;
  openWorkbook(file: string, waitMs?: number): Promise<{ opened: boolean; state: UiState }>;
}

const WORKBOOK_EXT = /\.(dgz|dgzp|dgx|dgxp|dgs|dgsp|dg)$/i;

/** Map "not connectable / not installed" to explicit statuses; everything else to error. */
export async function desktopGuard(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof DesktopNotConnectableError) return { status: "restart_required", message: e.message };
    if (e instanceof DesktopNotInstalledError) return { status: "not_installed", message: e.message };
    // DataPro Web (same tools): sign-in, workspace slots, workbook state.
    if (e instanceof LoginRequiredError)
      return { status: "login_required", environment: e.environment, message: "The portal sign-in is missing or expired, so nothing was done. Call datapro_web_status with sign_in: true (it opens the sign-in page for the user), then retry." };
    if (e instanceof DataProWorkspaceLimitError) return { status: "workspace_limit", message: e.message, open_workspaces: e.open.map((w) => ({ workbook_id: w.workbookId, name: w.workbookName, temporary: w.temp, workspace_id: w.workspaceId })) };
    const code = (e as { code?: string }).code;
    if (code === "unsaved_changes" || code === "no_workbook") return { status: code, message: (e as Error).message };
    return { status: "error", message: (e as Error).message };
  }
}

async function resolveTable(app: DesktopApp, table: string) {
  const tables = await app.listTables("");
  const byId = tables.find((t) => t.id === table);
  if (byId) return byId;
  const byName = tables.filter((t) => t.tableName === table);
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) throw new Error(`${byName.length} tables are named "${table}"; pass the table id instead (${byName.map((t) => t.id).join(", ")}).`);
  throw new Error(`No table "${table}" in the open DataPro Desktop workbook. Open tables: ${tables.map((t) => t.tableName).join(", ") || "none"}.`);
}

function workbookLabel(st: UiState) {
  return st.workbookPath ? basename(st.workbookPath) : "unsaved workbook";
}

// ---------------------------------------------------------------------------------------------
// datapro_desktop_status
// ---------------------------------------------------------------------------------------------

export async function desktopStatus(app: DesktopApp, args: { launch?: boolean }): Promise<ToolResult> {
  const p = await app.probe();
  if (!p.installed) return { status: "not_installed", message: "DataPro Desktop (APX-DataPro.exe) was not found. Install it, or set DATAPRO_DESKTOP_EXE to its path." };
  if (!p.connectable && !args.launch) {
    return p.running
      ? {
          status: "restart_required",
          app: { exe: p.exe, running: true },
          message:
            "DataPro Desktop is open but was started without the local connector port, so it cannot be driven. Ask the user to save their work and close DataPro Desktop themselves, then call this tool with launch: true.",
        }
      : { status: "not_running", app: { exe: p.exe, running: false }, message: "DataPro Desktop is not running. Call again with launch: true to start it with the connector enabled." };
  }
  await app.connect({ launch: args.launch });
  const st = await app.uiState();
  const tables = [];
  for (const t of (await app.listTables("")).slice(0, 50)) {
    const [rows, cols] = await Promise.all([app.totalRows("", t.id).catch(() => null), app.columns("", t.id).catch(() => [])]);
    tables.push({ id: t.id, name: t.tableName, rows, columns: cols.length });
  }
  const after = await app.probe();
  return {
    status: "ok",
    app: { exe: after.exe, version: after.version, backend: await app.backendUrl(), launched_now: !p.connectable },
    workbook: { path: st.workbookPath, unsaved_changes: st.unsavedChanges, window_title: st.windowTitle },
    tables,
    note: "This is the DataPro Desktop window the user has open; changes appear there.",
  };
}

// ---------------------------------------------------------------------------------------------
// datapro_desktop_import
// ---------------------------------------------------------------------------------------------

function stagedCopy(src: string, name: string): string {
  const dir = join(userStateDir(), "desktop-imports", new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15));
  mkdirSync(dir, { recursive: true });
  const dest = join(dir, `${name}${extname(src) || ".csv"}`);
  copyFileSync(src, dest);
  return dest;
}

const safeName = (s: string) => s.replace(/[^\w.() -]+/g, "_").slice(0, 80);

export async function desktopImport(
  app: DesktopApp,
  args: { file_paths: string[]; table_name?: string },
): Promise<ToolResult> {
  if (!args.file_paths?.length) throw new Error("Pass file_paths: the CSV files to load as one table.");
  await app.connect();
  {
    const files = args.file_paths!.map((f) => (isAbsolute(f) ? f : resolve(f)));
    for (const f of files) {
      if (!existsSync(f) || !statSync(f).isFile()) throw new Error(`File not found: ${f}`);
      if (!/\.(csv|txt)$/i.test(f)) throw new Error(`Only CSV/TXT files are supported here: ${f}`);
    }
    const parsed = files.map((f) => parseCsv(readFileSync(f, "utf8")));
    const header = parsed[0].header;
    const odd = parsed.findIndex((p) => p.header.join("\u0000") !== header.join("\u0000"));
    if (odd > 0) throw new Error(`${files[odd]} has different columns from ${files[0]}; files loaded together must share one header.`);
    const rows = parsed.flatMap((p) => p.rows);
    const wanted = args.table_name ? safeName(args.table_name) : basename(files[0]).replace(/\.[^.]+$/, "");
    const load = args.table_name ? [stagedCopy(files[0], wanted), ...files.slice(1)] : files;
    const t = await app.loadCsv(load);
    const v = await verifyCsvTable(app, "", t.id, header, rows);
    const st = await app.uiState();
    return {
      status: v.ok ? "ok" : "verification_failed",
      table: { id: t.id, name: t.tableName, ...(t.tableName !== wanted ? { renamed_from: wanted, note: "DataPro added a suffix because a table with that name is already open; no table was replaced." } : {}) },
      source_files: files,
      workbook: { path: st.workbookPath, unsaved_changes: st.unsavedChanges },
      verification: {
        ok: v.ok,
        rows: v.rows,
        columns: v.columns,
        column_types: v.columnTypes,
        cells_compared: v.comparedCells,
        cells_mismatched: v.mismatchedCells,
        first_mismatches: v.firstMismatches,
        checks: v.checks,
      },
      next_step: "The table is in the open workbook (unsaved). datapro_desktop_save_workbook keeps it; datapro_desktop_describe_table summarises it.",
    };
  }

}

// ---------------------------------------------------------------------------------------------
// datapro_desktop_read_rows
// ---------------------------------------------------------------------------------------------

export async function desktopReadRows(app: DesktopApp, args: { table: string; columns?: string[]; start?: number; count?: number }): Promise<ToolResult> {
  await app.connect();
  const t = await resolveTable(app, args.table);
  const schema = await app.columns("", t.id);
  const cols = args.columns?.length ? args.columns : schema.map((c) => c.name);
  const unknown = cols.filter((c) => !schema.some((s) => s.name === c));
  if (unknown.length) throw new Error(`Not in table ${t.tableName}: ${unknown.join(", ")}`);
  const total = await app.totalRows("", t.id);
  const start = Math.max(0, Math.min(args.start ?? 0, total));
  const count = Math.max(0, Math.min(args.count ?? 50, 200, total - start));
  const data = count ? await app.readRange("", t.id, cols, start, count) : Object.fromEntries(cols.map((c) => [c, []]));
  const rows = Array.from({ length: count }, (_, i) => Object.fromEntries(cols.map((c) => [c, data[c][i]])));
  return {
    status: "ok",
    table: { id: t.id, name: t.tableName, total_rows: total },
    columns: cols.map((c) => ({ name: c, type: DP_TYPE[schema.find((s) => s.name === c)!.type] ?? "?" })),
    start,
    rows,
    note: "DateTime values are epoch milliseconds as DataPro stores them.",
  };
}

// ---------------------------------------------------------------------------------------------
// datapro_desktop_describe_table
// ---------------------------------------------------------------------------------------------

function numericStats(xs: number[]) {
  return { n: xs.length, mean: round(mean(xs), 6), sd: round(stdev(xs), 6), min: Math.min(...xs), p05: round(quantile(xs, 0.05), 6), median: round(quantile(xs, 0.5), 6), p95: round(quantile(xs, 0.95), 6), max: Math.max(...xs) };
}

export async function desktopDescribeTable(app: DesktopApp, args: { table: string; columns?: string[]; group_by?: string; max_groups?: number }): Promise<ToolResult> {
  await app.connect();
  const t = await resolveTable(app, args.table);
  const schema = await app.columns("", t.id);
  const typeOf = new Map(schema.map((c) => [c.name, c.type]));
  const cols = args.columns?.length ? args.columns : schema.map((c) => c.name);
  for (const c of [...cols, ...(args.group_by ? [args.group_by] : [])]) if (!typeOf.has(c)) throw new Error(`Column "${c}" is not in table ${t.tableName}.`);
  const total = await app.totalRows("", t.id);
  const read = [...new Set([...cols, ...(args.group_by ? [args.group_by] : [])])];
  const data = await app.readColumns("", t.id, read, total);
  const isNum = (c: string) => [2, 3].includes(typeOf.get(c)!);
  const describe = (c: string, idx: number[] | null) => {
    const vals = (idx ? idx.map((i) => data[c][i]) : data[c]).filter((v) => v !== null && v !== undefined && v !== "");
    if (isNum(c)) {
      const xs = vals.map(Number).filter(Number.isFinite);
      return xs.length ? { type: DP_TYPE[typeOf.get(c)!], ...numericStats(xs), empty: (idx?.length ?? total) - xs.length } : { type: DP_TYPE[typeOf.get(c)!], n: 0 };
    }
    const counts = new Map<string, number>();
    for (const v of vals) counts.set(String(v), (counts.get(String(v)) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([value, n]) => ({ value, n }));
    return { type: DP_TYPE[typeOf.get(c)!] ?? "?", n: vals.length, distinct: counts.size, top, empty: (idx?.length ?? total) - vals.length };
  };
  const result: ToolResult = {
    status: "ok",
    table: { id: t.id, name: t.tableName, rows: total, columns: schema.length },
    method: `Computed from all ${total} rows read back from DataPro Desktop (not from the source file). Empty cells are excluded.`,
    columns: Object.fromEntries(cols.map((c) => [c, describe(c, null)])),
  };
  if (args.group_by) {
    const groups = new Map<string, number[]>();
    data[args.group_by].forEach((v, i) => {
      const k = v === null || v === undefined ? "(empty)" : String(v);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(i);
    });
    const max = Math.min(args.max_groups ?? 30, 200);
    const numericCols = cols.filter((c) => c !== args.group_by && isNum(c));
    const sorted = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
    result.group_by = {
      column: args.group_by,
      groups_total: groups.size,
      groups_shown: Math.min(max, groups.size),
      groups: sorted.slice(0, max).map(([key, idx]) => ({
        key,
        rows: idx.length,
        ...Object.fromEntries(
          numericCols.map((c) => {
            const xs = idx.map((i) => data[c][i]).filter((v) => v !== null && v !== "" && v !== undefined).map(Number).filter(Number.isFinite);
            return [c, xs.length ? { mean: round(mean(xs), 6), median: round(quantile(xs, 0.5), 6), n: xs.length } : { n: 0 }];
          }),
        ),
      })),
    };
  }
  return result;
}

// ---------------------------------------------------------------------------------------------
// datapro_desktop_open_workbook / datapro_desktop_save_workbook
// ---------------------------------------------------------------------------------------------

export async function desktopOpenWorkbook(app: DesktopApp, args: { path: string; if_unsaved?: "stop" | "ask_in_app" }): Promise<ToolResult> {
  const file = isAbsolute(args.path) ? args.path : resolve(args.path);
  if (!existsSync(file)) throw new Error(`Workbook not found: ${file}`);
  if (!WORKBOOK_EXT.test(file)) throw new Error(`Not a DataPro workbook file (.dgz, .dgx, .dgs and their protected forms): ${file}`);
  await app.connect();
  const st = await app.uiState();
  if (st.unsavedChanges && (args.if_unsaved ?? "stop") === "stop") {
    return {
      status: "unsaved_changes",
      workbook: { path: st.workbookPath, tables: st.tables.map((t) => t.name) },
      message:
        "The workbook open in DataPro Desktop has unsaved changes, so nothing was opened. Ask the user: save first (datapro_desktop_save_workbook), or let DataPro ask them in its own Save / Don't save dialog (call again with if_unsaved: \"ask_in_app\").",
    };
  }
  const r = await app.openWorkbook(file);
  if (!r.opened) {
    return {
      status: "not_opened",
      workbook: { path: r.state.workbookPath, unsaved_changes: r.state.unsavedChanges },
      message: st.unsavedChanges ? "DataPro is waiting for the user's answer in its unsaved-changes dialog, or they cancelled. Nothing was discarded by this tool." : "DataPro did not finish opening the workbook within 2 minutes.",
    };
  }
  return { status: "ok", workbook: { path: r.state.workbookPath, unsaved_changes: r.state.unsavedChanges }, tables: r.state.tables.map((t) => ({ id: t.id, name: t.name })) };
}

export async function desktopSaveWorkbook(app: DesktopApp, args: { path?: string; overwrite?: boolean }): Promise<ToolResult> {
  await app.connect();
  const st = await app.uiState();
  let dest = args.path ? (isAbsolute(args.path) ? args.path : resolve(args.path)) : st.workbookPath;
  if (!dest) return { status: "needs_path", message: "This workbook has never been saved. Ask the user where to save it (a .dgz path)." };
  if (!/\.dgz$/i.test(dest)) {
    if (WORKBOOK_EXT.test(dest)) return { status: "error", message: "Save as .dgz (DataPro's current workbook format)." };
    dest += ".dgz";
  }
  if (!existsSync(dirname(dest))) return { status: "error", message: `Folder does not exist: ${dirname(dest)}` };
  if (existsSync(dest) && !args.overwrite) {
    return {
      status: "file_exists",
      path: dest,
      is_open_workbook: !!st.workbookPath && st.workbookPath.toLowerCase() === dest.toLowerCase(),
      message: "A file already exists there. Ask the user whether to replace it (call again with overwrite: true) or choose another path.",
    };
  }
  const after = await app.saveWorkbook(dest);
  const ok = !!after.workbookPath && after.workbookPath.toLowerCase() === dest.toLowerCase() && !after.unsavedChanges && existsSync(dest) && statSync(dest).size > 0;
  return {
    status: ok ? "ok" : "check_failed",
    path: dest,
    bytes: existsSync(dest) ? statSync(dest).size : 0,
    workbook: { path: after.workbookPath, unsaved_changes: after.unsavedChanges, window_title: after.windowTitle },
    tables: after.tables.map((t) => t.name),
  };
}
