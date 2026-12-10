import { readFileSync } from "node:fs";
import { LoginRequiredError } from "../browser/session.js";
import { defaultEnvironment, exportSource, loadEnvironment } from "../config.js";
import { datasetDir, loadDataset, saveDataset, toCanonicalCsv, type DatasetManifest } from "../core/dataset.js";
import { join } from "node:path";
import { investigateRecord } from "../core/investigate.js";
import { loadProduct, productDefinition } from "../core/products.js";
import { createRun, latestRunForDataset, loadRun, updateRun, type RunRecord } from "../core/runs.js";
import { addDays } from "../core/stats.js";
import type { DateWindow, ProductDefinition, RetestPolicy, WaferTest } from "../core/types.js";
import { applyRetestPolicy, computeYield, DEFAULT_SCREEN, inWindow, lastNDays, YIELD_DEFINITION, type ScreenSpec } from "../core/yield.js";
import { canonicalFromYms, type YmsRow } from "../yms/adapter.js";
import type { Runtime, ToolResult } from "./runtime.js";


// ---------------------------------------------------------------------------------------------
// yms_open_session
// ---------------------------------------------------------------------------------------------

export async function ymsOpenSession(rt: Runtime, args: { environment?: string; wait_for_login_minutes?: number }): Promise<ToolResult> {
  const envName = args.environment ?? defaultEnvironment();
  const env = loadEnvironment(envName);
  const session = rt.session(envName);
  let who = await session.whoami();
  if (!who) {
    const wait = Math.min(Math.max(args.wait_for_login_minutes ?? 0, 0), 15);
    // Show the sign-in page in the dedicated browser window so the user can sign in (SSO or password).
    if (wait > 0) who = await session.waitForLogin(wait * 60_000);
    else await session.openForSignIn();
    if (!who) throw new LoginRequiredError(envName, session.loginUrl, "no signed-in account in the dedicated browser profile");
  }
  const y = rt.yms(envName);
  const products = await y.products();
  const dp = rt.datapro(envName);
  const slots = await dp.openWorkspaceList().catch((e: Error) => ({ error: e.message }));
  return {
    status: "ok",
    environment: { name: env.name, label: env.label, base_url: env.baseUrl },
    account: who.userName,
    connection: session.connectionMode,
    yms: { products_with_cp_data: products },
    datapro: "error" in slots ? { reachable: false, error: slots.error } : { reachable: true, open_workspaces: slots.open.length, max_workspaces: slots.max },
    note: "Session reused from the dedicated browser profile; no credentials pass through this tool.",
  };
}

// ---------------------------------------------------------------------------------------------
// yms_get_yield
// ---------------------------------------------------------------------------------------------

export interface GetYieldArgs {
  environment?: string;
  product: string;
  stages?: string[];
  window?: { last_days?: number; start?: string; end?: string };
  retest_policy?: RetestPolicy;
  screen?: "p05_prior_baseline" | "p05_in_window";
  /** auto (default): live YMSPro if it has the product, else the product's configured export file. */
  source?: "auto" | "yms" | { export_file: string };
  max_candidates?: number;
}

type YieldArgs = { product: string; stages: string[]; window: DateWindow; retestPolicy: RetestPolicy; screen: ScreenSpec; maxCandidates: number };

function resolveWindow(w: GetYieldArgs["window"], now: Date): DateWindow {
  if (w?.start && w?.end) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(w.start) || !/^\d{4}-\d{2}-\d{2}$/.test(w.end) || w.start > w.end) throw new Error("window.start/end must be YYYY-MM-DD with start <= end");
    return { start: w.start, end: w.end, basis: "test_time" };
  }
  return lastNDays(w?.last_days ?? 30, now);
}

function resolveScreen(s: GetYieldArgs["screen"]): ScreenSpec {
  return s === "p05_in_window" ? { type: "p05_in_window", minBaseline: 30 } : DEFAULT_SCREEN;
}

const LOW_YIELD_NOTE =
  "Two separate low-yield signals: ymsLowYieldFlag is YMS's own LowYieldFlag, kept exactly as reported; belowScreen is this tool's analytical screen (see each stage's screen). Candidates are the union, ranked by yield; lowest_per_stage lists the lowest records whether or not anything flagged them.";

function shapeYield(result: ReturnType<typeof computeYield>, maxCandidates: number) {
  return {
    window: result.window,
    yield_definition: result.yieldDefinition,
    retest_policy: result.retestPolicy,
    stages: result.stages,
    low_yield_signals: LOW_YIELD_NOTE,
    candidates: result.candidates.slice(0, maxCandidates),
    lowest_per_stage: result.lowest,
  };
}

function filtersApplied(a: YieldArgs) {
  return {
    product: a.product,
    stages: a.stages,
    window: `${a.window.start} to ${a.window.end} inclusive, by test time`,
    retest_policy: a.retestPolicy,
    low_yield_screen: a.screen,
  };
}

function drilldownCoverage(records: WaferTest[]) {
  const fields = ["Tester", "Prober", "ProbeCard", "Facility", "ProbeSite"] as const;
  const out: Record<string, string> = {};
  for (const f of fields) {
    const n = records.filter((r) => r.equipment[f]).length;
    out[f] = n === 0 ? "not recorded" : n === records.length ? "recorded for every record" : `recorded for ${n} of ${records.length} records`;
  }
  const tp = records.filter((r) => r.testProgram).length;
  out.TestProgram = tp === 0 ? "not recorded" : tp === records.length ? "recorded for every record" : `recorded for ${tp} of ${records.length} records`;
  out.WaferMap = "not retrieved (single-wafer map endpoint not mapped)";
  return out;
}

async function fromExportFile(rt: Runtime, envName: string, a: YieldArgs, file: string, why: string, account: string | null): Promise<ToolResult> {
  const manifest = saveDataset(readFileSync(file), {
    source: { kind: "yms_export_file", file, note: "YMSPro CP export file; not re-queried from YMSPro." },
    product: a.product,
    filters: {},
    retestPolicy: a.retestPolicy,
    yieldDefinition: YIELD_DEFINITION,
  });
  const ds = loadDataset(manifest.datasetId);
  const families = [...new Set(ds.records.map((r) => r.productFamily))];
  if (families.length !== 1 || families[0] !== a.product) {
    return { status: "product_mismatch", message: `The export file holds product families ${families.join(", ")}, not ${a.product}.`, dataset_id: manifest.datasetId };
  }
  const source = { kind: "yms_export_file", file, why, exported_records: manifest.rows, exported_stage_counts: manifest.stageCounts, coverage: manifest.coverage };
  const result = computeYield(ds.records, { stages: a.stages, window: a.window, retestPolicy: a.retestPolicy, screen: a.screen, maxCandidates: 50 });
  if (result.status === "no_recent_tests") {
    const first = manifest.coverage.firstTestTime?.slice(0, 10) ?? null;
    const last = manifest.coverage.lastTestTime?.slice(0, 10) ?? null;
    const lp = result.latestPopulatedWindow;
    return {
      status: "no_recent_tests",
      message:
        `No ${a.product} ${a.stages.join("/")} tests between ${a.window.start} and ${a.window.end}: the requested period is empty. ` +
        `The newest data available is historical: the export covers ${manifest.coverage.firstTestTime} to ${manifest.coverage.lastTestTime} (${manifest.rows} records). ` +
        "Tell the user the requested period is empty before showing any historical period, and label historical results as historical.",
      requested_window: a.window,
      offers: {
        full_export_period: first && last ? { window: { start: first, end: last }, records: manifest.rows, first_test_time: manifest.coverage.firstTestTime, last_test_time: manifest.coverage.lastTestTime, note: "Every record in the export (the scope it was exported with)." } : null,
        latest_same_length_period: lp ? { window: { start: lp.start, end: lp.end }, first_test_time: lp.firstTestTime, last_test_time: lp.lastTestTime } : null,
      },
      recommended_offer: "full_export_period",
      filters_applied: filtersApplied(a),
      source,
      dataset_id: manifest.datasetId,
    };
  }
  const def = loadProduct(a.product);
  const run = createRun({ environment: envName, product: a.product, datasetId: manifest.datasetId });
  updateRun(
    run.runId,
    (r) => {
      r.yield = { result, window: a.window, stages: a.stages, retestPolicy: a.retestPolicy, screen: a.screen, source, account, productDefinition: def, datasetRows: manifest.rows, stageCounts: manifest.stageCounts };
    },
    "yms_get_yield",
    `export file ${file}: ${manifest.rows} records; ${why}`,
  );
  const inScope = ds.records.filter((r) => a.stages.includes(r.stage) && inWindow(r, a.window)).length;
  return {
    status: "ok",
    run_id: run.runId,
    dataset_id: manifest.datasetId,
    dataset_csv: join(datasetDir(manifest.datasetId), "export.csv"),
    product: a.product,
    account,
    source,
    filters_applied: filtersApplied(a),
    record_counts: { dataset: manifest.rows, in_window_and_stages: inScope, per_stage: manifest.stageCounts },
    ...shapeYield(result, a.maxCandidates),
    drilldown_fields: drilldownCoverage(ds.records),
    bin_dictionary: def.binNameSource,
    notes: [
      `Source: YMSPro export file (${why}). The whole file (${manifest.rows} records) is the dataset that goes to DataPro Web.`,
      "Equipment and wafer-map drilldowns are limited to what the export contains (see drilldown_fields).",
    ],
  };
}

export async function ymsGetYield(rt: Runtime, args: GetYieldArgs): Promise<ToolResult> {
  const envName = args.environment ?? defaultEnvironment();
  const stages = args.stages?.length ? args.stages : ["CP1", "CP2"];
  const window = resolveWindow(args.window, rt.now());
  const retestPolicy = args.retest_policy ?? "all_records";
  const screen = resolveScreen(args.screen);
  const maxCandidates = args.max_candidates ?? 10;
  const notes: string[] = [];
  const a: YieldArgs = { product: args.product, stages, window, retestPolicy, screen, maxCandidates };
  const source = args.source ?? "auto";

  // An explicit export file needs no portal session.
  if (typeof source === "object") return fromExportFile(rt, envName, a, source.export_file, "export file named in the request", null);

  // Every other path starts with a signed-in account: an expired session is login_required, never "no data".
  const session = rt.session(envName);
  const who = await session.whoami();
  if (!who) throw new LoginRequiredError(envName, session.loginUrl, "no signed-in account");
  const y = rt.yms(envName);
  const products = await y.products();
  if (!products.includes(args.product)) {
    const configured = source === "auto" ? exportSource(args.product) : null;
    if (configured) {
      return fromExportFile(
        rt,
        envName,
        a,
        configured.file,
        `${args.product} has no CP data in YMSPro (${envName}); products there: ${products.join(", ") || "none"}. Using the configured YMSPro export: ${configured.description}`,
        who.userName,
      );
    }
    return {
      status: "product_not_found",
      message: `${args.product} has no CP data in YMSPro (${envName}) for account ${who.userName}, and no export file is configured for it. Products available: ${products.join(", ") || "none"}.`,
      available_products: products,
    };
  }

  // ---- Live YMSPro query ----
  const recordedStages = await y.stages(args.product);
  const fetchStart = screen.type === "p05_prior_baseline" ? addDays(window.start, -screen.baselineDays) : window.start;
  const rawByStage: Record<string, YmsRow[]> = {};
  const ymsQueries: Record<string, unknown>[] = [];
  for (const stage of stages) {
    if (!recordedStages.includes(stage)) {
      notes.push(`YMSPro records no ${stage} tests for ${args.product} (stages recorded: ${recordedStages.join(", ") || "none"}).`);
      rawByStage[stage] = [];
      continue;
    }
    const r = await y.records(args.product, stage, { start: fetchStart, end: window.end }, "All");
    rawByStage[stage] = r.rows;
    ymsQueries.push({ stage, from: fetchStart, to: window.end, rework: "All", timeType: "test time", ymsTableId: r.tableId, rows: r.rows.length });
  }
  const { rows: canon, maxYieldDiffPp } = canonicalFromYms(Object.values(rawByStage).flat());
  const day = (r: Record<string, unknown>) => String(r.TestTime ?? "").slice(0, 10);
  const scopeRows = canon.filter((r) => day(r) >= window.start && day(r) <= window.end);
  const baselineRows = canon.filter((r) => day(r) < window.start);

  if (!scopeRows.length) {
    // Find the latest populated period of the same length and report its actual dates.
    let lastDay: string | null = null;
    for (const stage of stages.filter((s) => recordedStages.includes(s))) {
      const dr = await y.dateRange(args.product, stage, null);
      if (dr.endDate && (!lastDay || dr.endDate > lastDay)) lastDay = dr.endDate;
    }
    const len = Math.round((Date.parse(window.end) - Date.parse(window.start)) / 86_400_000) + 1;
    let offer: { window: { start: string; end: string }; first_test_time: string | null; last_test_time: string | null; tests_per_stage: Record<string, number> } | null = null;
    if (lastDay) {
      const w = { start: addDays(lastDay, -(len - 1)), end: lastDay };
      const counts: Record<string, number> = {};
      const times: string[] = [];
      for (const stage of stages.filter((s) => recordedStages.includes(s))) {
        const r = await y.records(args.product, stage, w, "All");
        counts[stage] = r.rows.length;
        times.push(...r.rows.map((x) => String(x.TestTime)));
      }
      times.sort();
      offer = { window: w, first_test_time: times[0] ?? null, last_test_time: times.at(-1) ?? null, tests_per_stage: counts };
    }
    return {
      status: "no_recent_tests",
      message: offer
        ? `YMSPro has no ${stages.join("/")} tests for ${args.product} between ${window.start} and ${window.end} (test time): the requested period is empty. The latest populated ${len}-day period is ${offer.window.start} to ${offer.window.end}, with tests from ${offer.first_test_time} to ${offer.last_test_time}. Tell the user the requested period is empty before showing any historical period.`
        : `YMSPro has no ${stages.join("/")} tests for ${args.product} at all.`,
      requested_window: window,
      offers: { latest_same_length_period: offer },
      recommended_offer: "latest_same_length_period",
      filters_applied: filtersApplied(a),
      account: who.userName,
      notes,
    };
  }

  const query = { environment: envName, account: who.userName, product: args.product, stages, window, fetchedAt: rt.now().toISOString(), yms: ymsQueries, mergeLevel: "TestProgram", statisticMethod: "TestDie" };
  const scope: DatasetManifest = saveDataset(toCanonicalCsv(scopeRows), {
    source: { kind: "yms_api", environment: envName, query, note: "All wafer-test records in the window for the requested stages (YMS rework=All); yield and bin rates recomputed from die counts." },
    product: args.product,
    filters: { stages, window },
    retestPolicy,
    yieldDefinition: YIELD_DEFINITION,
  });
  const baseline = baselineRows.length
    ? saveDataset(toCanonicalCsv(baselineRows), {
        source: { kind: "yms_api", environment: envName, query: { ...query, window: { start: fetchStart, end: addDays(window.start, -1) } }, note: "Prior-period records used only for the analytical screen baseline." },
        product: args.product,
        filters: { stages, baselineFor: window },
        retestPolicy,
        yieldDefinition: YIELD_DEFINITION,
      })
    : null;
  const scopeRecs = loadDataset(scope.datasetId).records;
  const baseRecs = baseline ? loadDataset(baseline.datasetId).records : [];
  const legendStage = stages.find((s) => recordedStages.includes(s))!;
  const def: ProductDefinition = productDefinition(args.product, await y.binLegend(args.product, legendStage, null).catch(() => []));
  const result = computeYield([...scopeRecs, ...baseRecs], { stages, window, retestPolicy, screen, maxCandidates: 50 });
  if (maxYieldDiffPp > 0.001) notes.push(`Recomputed yield differs from YMS HBinYield by up to ${maxYieldDiffPp.toFixed(4)} pp.`);
  else notes.push(`Recomputed yield (PassDie/TestDie) matches YMS HBinYield within ${maxYieldDiffPp.toExponential(1)} pp.`);

  const source0 = { kind: "yms_api", stages_recorded: recordedStages, queries: ymsQueries };
  const run = createRun({ environment: envName, product: args.product, datasetId: scope.datasetId });
  updateRun(
    run.runId,
    (r) => {
      r.yield = { result, window, stages, retestPolicy, screen, source: source0, account: who.userName, baselineDatasetId: baseline?.datasetId ?? null, productDefinition: def, datasetRows: scope.rows, stageCounts: scope.stageCounts };
    },
    "yms_get_yield",
    `live YMS: ${scope.rows} records in window, ${baselineRows.length} baseline records`,
  );
  return {
    status: "ok",
    run_id: run.runId,
    dataset_id: scope.datasetId,
    dataset_csv: join(datasetDir(scope.datasetId), "export.csv"),
    baseline_dataset_id: baseline?.datasetId ?? null,
    environment: envName,
    account: who.userName,
    product: args.product,
    source: source0,
    filters_applied: filtersApplied(a),
    record_counts: { dataset: scope.rows, per_stage: scope.stageCounts, baseline_records: baselineRows.length },
    ...shapeYield(result, maxCandidates),
    drilldown_fields: drilldownCoverage(scopeRecs),
    bin_dictionary: def.binNameSource,
    notes,
  };
}

// ---------------------------------------------------------------------------------------------
// yms_investigate_wafers
// ---------------------------------------------------------------------------------------------

export type WaferTestRef = { record_id: string } | { wafer_id: string; stage: string };

export function resolveRun(args: { run_id?: string; dataset_id?: string }): RunRecord {
  if (args.run_id) return loadRun(args.run_id);
  if (args.dataset_id) {
    const r = latestRunForDataset(args.dataset_id);
    if (r) return r;
    throw new Error(`No run uses dataset ${args.dataset_id}; call yms_get_yield first.`);
  }
  throw new Error("Pass run_id (from yms_get_yield) or dataset_id.");
}

/** Records in a run's scope (window and stages), before the retest policy. */
export function runScope(run: RunRecord): { all: WaferTest[]; inScope: WaferTest[]; scoped: WaferTest[] } {
  const ds = loadDataset(run.datasetId);
  const y = run.yield;
  const inScope = ds.records.filter((r) => y.stages.includes(r.stage) && inWindow(r, y.window));
  return { all: ds.records, inScope, scoped: applyRetestPolicy(inScope, y.retestPolicy) };
}

export async function ymsInvestigateWafers(
  rt: Runtime,
  args: { run_id?: string; dataset_id?: string; wafer_tests: WaferTestRef[]; top_bins?: number; min_excess_pp?: number },
): Promise<ToolResult> {
  const run = resolveRun(args);
  if (!run.yield) throw new Error(`Run ${run.runId} has no yield step; call yms_get_yield first.`);
  const y = run.yield;
  const def: ProductDefinition = y.productDefinition ?? loadProduct(run.product);
  const policy: RetestPolicy = y.retestPolicy;
  const window: DateWindow = y.window;
  const { all, inScope, scoped } = runScope(run);
  const byId = new Map(all.map((r) => [r.recordId, r]));

  const items: unknown[] = [];
  const invs: ReturnType<typeof investigateRecord>[] = [];
  for (const ref of args.wafer_tests) {
    let target: WaferTest | undefined;
    const notes: string[] = [];
    if ("record_id" in ref) {
      target = byId.get(String(ref.record_id));
      if (!target) {
        items.push({ request: ref, status: "not_found", message: `Record ${ref.record_id} is not in dataset ${run.datasetId}.` });
        continue;
      }
      if (!inWindow(target, window)) notes.push(`Record is outside the run window ${window.start}..${window.end}; peers are still taken from the window.`);
    } else {
      const recs = inScope.filter((r) => r.waferId === ref.wafer_id && r.stage === ref.stage);
      if (!recs.length) {
        items.push({ request: ref, status: "not_found", message: `No ${ref.stage} record for wafer ${ref.wafer_id} in the run window.` });
        continue;
      }
      const ordered = [...recs].sort((a, b) => a.testTime.localeCompare(b.testTime) || a.recordId.localeCompare(b.recordId));
      target = policy === "first_per_wafer_stage" ? ordered[0] : ordered.at(-1)!;
      if (recs.length > 1)
        notes.push(`Wafer has ${recs.length} ${ref.stage} records (${ordered.map((r) => r.recordId).join(", ")}); investigating ${target.recordId} (${policy === "first_per_wafer_stage" ? "first" : "latest"} test). Pass record_id to pick another.`);
    }
    const threshold = y.result?.stages?.find((s: any) => s.stage === target!.stage)?.screen?.thresholdPct ?? null;
    const inv = investigateRecord(target, scoped, def, { topBins: args.top_bins ?? 5, minExcessPp: args.min_excess_pp ?? 1, lowYieldThresholdPct: threshold, mapsAvailable: false });
    invs.push(inv);
    items.push({ status: "ok", ...inv, notes: [...notes, "Findings are suspected causes with the evidence needed to confirm them; none is a confirmed physical root cause."] });
  }
  updateRun(
    run.runId,
    (r) => {
      r.investigation = { at: rt.now().toISOString(), requested: args.wafer_tests, items: invs, binDictionary: def.binNameSource };
    },
    "yms_investigate_wafers",
    `${invs.length} wafer-test record(s): ${invs.map((i) => `${i.waferId} ${i.stage} (${i.recordId})`).join(", ")}`,
  );
  return {
    status: "ok",
    run_id: run.runId,
    dataset_id: run.datasetId,
    peer_definition: `Other wafers of the same lot at the same stage within ${window.start}..${window.end}, retest policy ${policy}.`,
    bin_dictionary: def.binNameSource,
    results: items,
    next_step: "To compare in DataPro, use the DataPro product the user asked for: datapro_import then datapro_analyze (DataPro Web), or the DataPro Desktop extension's tools with this run_id. report_create_pptx can already render the trend, lowest_records, wafer_detail and findings sections.",
  };
}
