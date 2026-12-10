import { loadDataset } from "../core/dataset.js";
import { loadProduct } from "../core/products.js";
import { runDir, updateRun, type RunRecord } from "../core/runs.js";
import type { ProductDefinition } from "../core/types.js";
import { analyzeTable, type AnalysisSpec, type PresetGroup } from "../datapro/analyze.js";
import { importDataset, readLedger } from "../datapro/importer.js";
import { defaultEnvironment } from "../config.js";
import { resolveRun, runScope } from "./yms.js";
import type { Runtime, ToolResult } from "./runtime.js";
import { LoginRequiredError } from "../browser/session.js";

/** DataPro Web needs the same signed-in account; an expired session is login_required up front. */
async function requireSignIn(rt: Runtime, env: string) {
  const s = rt.session(env);
  if (!(await s.whoami())) throw new LoginRequiredError(env, s.loginUrl, "no signed-in account for DataPro Web");
}

// ---------------------------------------------------------------------------------------------
// datapro_import
// ---------------------------------------------------------------------------------------------

export async function dataproImport(rt: Runtime, args: { run_id?: string; dataset_id?: string; workbook_name?: string; environment?: string }): Promise<ToolResult> {
  let run: RunRecord | null = null;
  try {
    run = resolveRun(args);
  } catch (e) {
    if (!args.dataset_id) throw e;
  }
  const datasetId = run?.datasetId ?? args.dataset_id!;
  const env = args.environment ?? run?.environment ?? defaultEnvironment();
  await requireSignIn(rt, env);
  const ds = loadDataset(datasetId);
  const spot = [...new Set([...(run?.investigation?.items ?? []).map((i: any) => String(i.recordId)), ...(run?.yield?.result?.candidates ?? []).slice(0, 3).map((c: any) => String(c.recordId))])];
  const r = await importDataset(rt.datapro(env), env, datasetId, { workbookName: args.workbook_name, spotRecordIds: spot });
  const v = r.verification;
  const summary = {
    status: r.status,
    environment: env,
    dataset_id: datasetId,
    sha256: r.sha256,
    workbook: r.workbook ?? null,
    table: r.table ?? null,
    expected: { rows: ds.manifest.rows, columns: ds.manifest.columns.length, stage_counts: ds.manifest.stageCounts },
    verification: v
      ? {
          ok: v.ok,
          rows: v.rows,
          columns: v.columns,
          stage_counts: v.stageCounts,
          cells_compared: v.comparedCells,
          cells_mismatched: v.mismatchedCells,
          datetime_offset_minutes: v.dateTimeOffsetMinutes,
          checks: v.checks.map((c) => ({ name: c.name, pass: c.pass, expected: c.expected, actual: c.actual, ...(c.note ? { note: c.note } : {}) })),
          spot_checks: v.spotChecks,
        }
      : null,
    notes: r.notes,
  };
  if (run) {
    updateRun(
      run.runId,
      (x) => {
        x.datapro = { ...(x.datapro ?? {}), import: { ...summary, at: rt.now().toISOString() } };
      },
      "datapro_import",
      `${r.status}${r.workbook ? `: workbook ${r.workbook.id} "${r.workbook.name}", table ${r.table?.id}` : ""}`,
    );
  }
  return {
    ...summary,
    run_id: run?.runId ?? null,
    status: r.status,
    next_step: v?.ok ? "datapro_analyze with this run_id (or table_id) compares the investigated wafers with their same-lot peers inside DataPro Web." : undefined,
  };
}

// ---------------------------------------------------------------------------------------------
// datapro_analyze
// ---------------------------------------------------------------------------------------------

type SpecInput =
  | { preset: "fail_bins_vs_lot_peers"; record_ids?: string[]; include_other_stages?: boolean; top_bins?: number; min_excess_pp?: number }
  | Extract<AnalysisSpec, { preset: "custom_compare" }>;

function findRunByTable(tableId: string, run: RunRecord | null): RunRecord | null {
  if (run) return run;
  return null; // table_id alone cannot name a workbook (DataPro copies table ids on Save As); run_id or workbook_id is needed
}

export async function dataproAnalyze(
  rt: Runtime,
  args: { run_id?: string; table_id?: string; workbook_id?: number; analysis_spec?: SpecInput; environment?: string },
): Promise<ToolResult> {
  const run = findRunByTable(args.table_id ?? "", args.run_id ? resolveRun(args) : null);
  if (!run) throw new Error("Pass run_id (from yms_get_yield / datapro_import). A table_id alone does not identify its DataPro workbook.");
  const imp = run.datapro?.import;
  if (!imp?.verification?.ok) {
    return { status: "not_ready", message: `Run ${run.runId} has no verified DataPro Web import; call datapro_import with this run_id first.` };
  }
  const tableId = args.table_id ?? imp.table.id;
  if (tableId !== imp.table.id) throw new Error(`Table ${tableId} is not the table imported for run ${run.runId} (${imp.table.id}).`);
  const workbookId = args.workbook_id ?? imp.workbook.id;
  const env = args.environment ?? run.environment ?? defaultEnvironment();
  await requireSignIn(rt, env);
  const dp = rt.datapro(env);
  const workbook = (await dp.listWorkbooks()).find((w) => w.id === workbookId);
  if (!workbook) throw new Error(`DataPro workbook ${workbookId} is no longer listed for this account.`);

  // Default analysis: the run's investigated wafers vs their same-lot peers, per stage.
  const investigated: string[] = (run.investigation?.items ?? []).map((i: any) => String(i.recordId));
  let spec: AnalysisSpec;
  const s = args.analysis_spec ?? { preset: "fail_bins_vs_lot_peers" as const };
  if (s.preset === "fail_bins_vs_lot_peers") {
    const ids = s.record_ids?.length ? s.record_ids : investigated;
    if (!ids.length) return { status: "not_ready", message: "No wafer-test records selected: pass analysis_spec.record_ids or run yms_investigate_wafers first." };
    spec = { ...s, record_ids: ids.map(String) };
  } else spec = s;

  const ds = loadDataset(run.datasetId);
  const def: ProductDefinition = run.yield?.productDefinition ?? loadProduct(run.product);
  const { inScope } = runScope(run);
  const scope = {
    recordIds: new Set(inScope.map((r) => r.recordId)),
    retestPolicy: run.yield.retestPolicy,
    description: `records with stage in ${run.yield.stages.join("/")} and test date ${run.yield.window.start}..${run.yield.window.end} (${inScope.length} records)`,
  };
  const ws = await dp.openWorkbook(workbookId);
  let result;
  try {
    result = await analyzeTable(dp, {
      environment: env,
      workbook: { id: workbook.id, name: workbook.name, link: dp.workbookLink(workbook.id) },
      workspaceId: ws.workspaceId,
      tableId,
      spec,
      def,
      local: { datasetId: run.datasetId, rows: ds.rows, records: ds.records },
      scope,
      outDir: runDir(run.runId),
    });
  } finally {
    await dp.closeWorkspace(ws).catch(() => {});
  }

  // The DataPro comparison must agree with the investigation it is meant to confirm.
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

  const stored = { ...result, agreementWithInvestigation: agreement };
  updateRun(
    run.runId,
    (x) => {
      x.datapro = { ...(x.datapro ?? {}), analyses: [...(x.datapro?.analyses ?? []), stored] };
    },
    "datapro_analyze",
    `${spec.preset} on table ${tableId}: cross-check ${result.crossCheck.ok ? "ok" : "FAILED"}`,
  );
  return {
    status: result.crossCheck.ok ? "ok" : "cross_check_failed",
    run_id: run.runId,
    analysis_id: result.analysisId,
    datapro: { workbook: result.source.workbookName, workbook_id: result.source.workbookId, link: result.source.link, table_id: tableId, table_name: result.source.tableName, rows_read: result.source.rowsRead },
    spec,
    method: result.method,
    groups: result.groups,
    cross_check: result.crossCheck,
    agreement_with_investigation: agreement,
    chart: { ref: result.charts.ref, charts: result.charts.specs.map((c) => c.title), datapro_native_chart: result.dataproChart },
    next_step: "report_create_pptx with this run_id can now include the datapro_comparison section.",
  };
}

/** The table a run imported, for callers that list ledgers. */
export function importedTables(datasetId: string, env: string) {
  return readLedger(datasetId).filter((e) => e.environment === env && e.status === "verified");
}
