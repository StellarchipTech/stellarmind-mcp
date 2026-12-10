import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, resolve } from "node:path";
import { loadDataset, parseCsv } from "../core/dataset.js";
import { loadProduct } from "../core/products.js";
import { latestRunForDataset, loadRun, runDir, updateRun, type RunRecord } from "../core/runs.js";
import { mean, quantile, round, stdev } from "../core/stats.js";
import type { ProductDefinition } from "../core/types.js";
import { DP_TYPE, type TableReader } from "../datapro/adapter.js";
import { analyzeTable, type AnalysisSpec, type PresetGroup } from "../datapro/analyze.js";
import { verifyCsvTable, verifyTable } from "../datapro/verify.js";
import { DesktopNotConnectableError, DesktopNotInstalledError, type UiState } from "../desktop/app.js";
import { userStateDir } from "../util/platform.js";
import type { ToolResult } from "./runtime.js";
import { runScope } from "./yms.js";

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

function summarizeRunVerification(v: Awaited<ReturnType<typeof verifyTable>>) {
  return {
    ok: v.ok,
    rows: v.rows,
    columns: v.columns,
    stage_counts: v.stageCounts,
    cells_compared: v.comparedCells,
    cells_mismatched: v.mismatchedCells,
    datetime_offset_minutes: v.dateTimeOffsetMinutes,
    checks: v.checks.map((c) => ({ name: c.name, pass: c.pass, expected: c.expected, actual: c.actual, ...(c.note ? { note: c.note } : {}) })),
    spot_checks: v.spotChecks,
  };
}

export async function desktopImport(
  app: DesktopApp,
  args: { file_paths?: string[]; run_id?: string; dataset_id?: string; table_name?: string },
  now: () => Date = () => new Date(),
): Promise<ToolResult> {
  const fromRun = !!(args.run_id || args.dataset_id);
  if (fromRun === !!args.file_paths?.length) throw new Error("Pass either file_paths (CSV files to load as one table) or run_id / dataset_id (a Stellarmind dataset), not both.");
  await app.connect();

  if (!fromRun) {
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

  // A Stellarmind dataset, usually the run from yms_get_yield.
  let run: RunRecord | null = args.run_id ? loadRun(args.run_id) : latestRunForDataset(args.dataset_id!);
  const datasetId = run?.datasetId ?? args.dataset_id!;
  const ds = loadDataset(datasetId);
  const tables = await app.listTables("");

  // Retry-safe: an earlier verified import of this run that is still open is re-verified, not loaded again.
  const prev = run?.dataproDesktop?.import;
  const spot = [...new Set([...(run?.investigation?.items ?? []).map((i: any) => String(i.recordId)), ...(run?.yield?.result?.candidates ?? []).slice(0, 3).map((c: any) => String(c.recordId))])];
  let tableId: string;
  let tableName: string;
  let reused = false;
  if (prev?.verification?.ok && prev.sha256 === ds.manifest.sha256 && tables.some((t) => t.id === prev.table.id)) {
    tableId = prev.table.id;
    tableName = tables.find((t) => t.id === prev.table.id)!.tableName;
    reused = true;
  } else {
    const wanted = safeName(args.table_name ?? `SM_${ds.manifest.product}_${datasetId}`);
    const t = await app.loadCsv([stagedCopy(ds.csvPath, wanted)]);
    tableId = t.id;
    tableName = t.tableName;
  }
  const v = await verifyTable(app, "", tableId, ds.manifest, ds.header, ds.rows, spot);
  const st = await app.uiState();
  const summary = {
    status: v.ok ? (reused ? "already_imported" : "ok") : "verification_failed",
    dataset_id: datasetId,
    sha256: ds.manifest.sha256,
    table: { id: tableId, name: tableName },
    workbook: { id: null, name: workbookLabel(st), path: st.workbookPath, link: null },
    expected: { rows: ds.manifest.rows, columns: ds.manifest.columns.length, stage_counts: ds.manifest.stageCounts },
    verification: summarizeRunVerification(v),
  };
  if (run) {
    updateRun(
      run.runId,
      (x) => {
        x.dataproDesktop = { ...(x.dataproDesktop ?? {}), import: { ...summary, at: now().toISOString() } };
      },
      "datapro_desktop_import",
      `${summary.status}: table ${tableId} "${tableName}" in ${workbookLabel(st)}`,
    );
  }
  return {
    ...summary,
    run_id: run?.runId ?? null,
    workbook_state: { path: st.workbookPath, unsaved_changes: st.unsavedChanges },
    next_step: v.ok ? "datapro_desktop_analyze with this run_id compares the investigated wafers with their lot peers from DataPro Desktop's values." : undefined,
  };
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
// datapro_desktop_analyze (run-linked, cross-checked)
// ---------------------------------------------------------------------------------------------

type SpecInput =
  | { preset: "fail_bins_vs_lot_peers"; record_ids?: string[]; include_other_stages?: boolean; top_bins?: number; min_excess_pp?: number }
  | Extract<AnalysisSpec, { preset: "custom_compare" }>;

export async function desktopAnalyze(app: DesktopApp, args: { run_id: string; analysis_spec?: SpecInput }): Promise<ToolResult> {
  const run = loadRun(args.run_id);
  const imp = run.dataproDesktop?.import;
  if (!imp?.verification?.ok) return { status: "not_ready", message: `Run ${run.runId} has no verified DataPro Desktop import; call datapro_desktop_import with this run_id first.` };
  await app.connect();
  const tables = await app.listTables("");
  if (!tables.some((t) => t.id === imp.table.id)) {
    return { status: "table_not_open", message: `Table "${imp.table.name}" from this run's import is not in the workbook open in DataPro Desktop now. Open the workbook it was saved in, or import the run again.` };
  }
  const investigated: string[] = (run.investigation?.items ?? []).map((i: any) => String(i.recordId));
  const s = args.analysis_spec ?? { preset: "fail_bins_vs_lot_peers" as const };
  let spec: AnalysisSpec;
  if (s.preset === "fail_bins_vs_lot_peers") {
    const ids = s.record_ids?.length ? s.record_ids : investigated;
    if (!ids.length) return { status: "not_ready", message: "No wafer-test records selected: pass analysis_spec.record_ids or run yms_investigate_wafers first." };
    spec = { ...s, record_ids: ids.map(String) };
  } else spec = s;
  const ds = loadDataset(run.datasetId);
  const def: ProductDefinition = run.yield?.productDefinition ?? loadProduct(run.product);
  const { inScope } = runScope(run);
  const st = await app.uiState();
  const result = await analyzeTable(app, {
    environment: "DataPro Desktop",
    workbook: { id: null, name: workbookLabel(st), link: null },
    workspaceId: "",
    tableId: imp.table.id,
    spec,
    def,
    local: { datasetId: run.datasetId, rows: ds.rows, records: ds.records },
    scope: {
      recordIds: new Set(inScope.map((r) => r.recordId)),
      retestPolicy: run.yield.retestPolicy,
      description: `records with stage in ${run.yield.stages.join("/")} and test date ${run.yield.window.start}..${run.yield.window.end} (${inScope.length} records)`,
    },
    outDir: runDir(run.runId),
    nativeChartNote: null,
  });
  const agreement: { record_id: string; agrees: boolean; detail: string }[] = [];
  if (spec.preset === "fail_bins_vs_lot_peers") {
    for (const g of result.groups as PresetGroup[]) {
      const inv = (run.investigation?.items ?? []).find((i: any) => String(i.recordId) === g.recordId);
      if (!inv) continue;
      const same =
        Math.abs(inv.yieldPct - g.yieldPct) < 1e-6 &&
        inv.peerGroup.records === g.peers.records &&
        Math.abs((inv.peerGroup.meanYieldPct ?? NaN) - (g.peers.meanYieldPct ?? NaN)) < 1e-6 &&
        JSON.stringify(inv.excessBins.map((b: any) => b.bin)) === JSON.stringify(g.bins.map((b) => b.bin));
      agreement.push({ record_id: g.recordId, agrees: same, detail: same ? "yield, peer group and excess-bin ranking match the investigation" : "differs from the investigation; see groups" });
    }
  }
  updateRun(
    run.runId,
    (x) => {
      x.dataproDesktop = { ...(x.dataproDesktop ?? {}), analyses: [...(x.dataproDesktop?.analyses ?? []), { ...result, agreementWithInvestigation: agreement }] };
    },
    "datapro_desktop_analyze",
    `${spec.preset} on table ${imp.table.id}: cross-check ${result.crossCheck.ok ? "ok" : "FAILED"}`,
  );
  return {
    status: result.crossCheck.ok ? "ok" : "cross_check_failed",
    run_id: run.runId,
    analysis_id: result.analysisId,
    datapro_desktop: { workbook: workbookLabel(st), table_id: imp.table.id, table_name: result.source.tableName, rows_read: result.source.rowsRead },
    spec,
    method: result.method,
    groups: result.groups,
    cross_check: result.crossCheck,
    agreement_with_investigation: agreement,
    chart: { ref: result.charts.ref, charts: result.charts.specs.map((c) => c.title) },
    next_step: 'report_create_pptx (Stellarmind Yield extension) can now include {"section":"datapro_comparison","source":"desktop"}.',
  };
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
