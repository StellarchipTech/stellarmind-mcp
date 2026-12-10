import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BIN_COLUMN, CANONICAL, toRecords } from "../core/dataset.js";
import { investigateRecord, type ExcessBin } from "../core/investigate.js";
import { mean, median, round } from "../core/stats.js";
import type { ProductDefinition, RetestPolicy, WaferTest } from "../core/types.js";
import { applyRetestPolicy } from "../core/yield.js";
import type { TableReader } from "./adapter.js";

/**
 * Analyses run against a verified DataPro Web table. The comparison is computed from values read
 * back from DataPro (not from the local export), then recomputed from the local export as an
 * independent cross-check. DataPro's own statistics/chart endpoints are not used yet: their request
 * formats are not mapped, so the chart is returned as a spec the report renders natively.
 */
export type AnalysisSpec =
  | {
      preset: "fail_bins_vs_lot_peers";
      /** Wafer-test record IDs (YMS logID) of the selected wafers. */
      record_ids: string[];
      /** Also compare the same wafers at the other stages they were tested at (latest record per stage). */
      include_other_stages?: boolean;
      top_bins?: number;
      min_excess_pp?: number;
    }
  | {
      preset: "custom_compare";
      /** Numeric columns to compare. */
      measures: string[];
      selection: { column: string; values: string[] };
      peers: { rule: "same_lot_same_stage" } | { rule: "same_stage" } | { rule: "values"; column: string; values: string[] };
      split_by?: string;
      statistic?: "mean" | "median";
    };

export interface PresetGroup {
  role: "selected" | "same wafer, other stage";
  recordId: string;
  waferId: string;
  lotId: string;
  stage: string;
  testTime: string;
  yieldPct: number;
  peers: { definition: string; records: number; uniqueWafers: number; meanYieldPct: number | null; medianYieldPct: number | null };
  gapToPeersPp: number | null;
  bins: ExcessBin[];
}

export interface CustomGroup {
  split: string;
  selection: { rows: number; wafers: number };
  peers: { definition: string; rows: number; wafers: number };
  measures: { column: string; selection: number | null; peers: number | null; difference: number | null; selectionN: number; peersN: number }[];
}

export interface CrossCheck {
  ok: boolean;
  against: string;
  comparedValues: number;
  maxAbsDiff: number;
  mismatches: { path: string; datapro: unknown; local: unknown }[];
}

export interface ChartSpec {
  id: string;
  title: string;
  subtitle: string;
  unit: string;
  categories: string[];
  series: { name: string; values: number[] }[];
}

export interface AnalysisResult {
  analysisId: string;
  createdAt: string;
  spec: AnalysisSpec;
  source: { environment: string; workbookId: number | null; workbookName: string; link: string | null; tableId: string; tableName: string; rowsRead: number; columnsRead: string[] };
  method: string;
  groups: PresetGroup[] | CustomGroup[];
  crossCheck: CrossCheck;
  charts: { ref: string; specs: ChartSpec[] };
  dataproChart: { created: false; reason: string } | null;
}

const TOL = 1e-6;

/** DataPro values (numbers, strings, null, DateTime as epoch ms) → export-style text rows. */
function toTextRows(data: Record<string, unknown[]>, n: number): Record<string, string>[] {
  const cols = Object.keys(data);
  const out: Record<string, string>[] = [];
  for (let i = 0; i < n; i++) {
    const r: Record<string, string> = {};
    for (const c of cols) {
      const v = data[c][i];
      r[c] = v === null || v === undefined ? "" : String(v);
    }
    out.push(r);
  }
  return out;
}

function later(a: WaferTest, b: WaferTest): boolean {
  const na = Number(a.testTime), nb = Number(b.testTime);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na > nb;
  return a.testTime.localeCompare(b.testTime) > 0 || (a.testTime === b.testTime && a.recordId.localeCompare(b.recordId) > 0);
}

function presetGroups(all: WaferTest[], records: WaferTest[], spec: Extract<AnalysisSpec, { preset: "fail_bins_vs_lot_peers" }>, def: ProductDefinition): PresetGroup[] {
  const byId = new Map(all.map((r) => [r.recordId, r]));
  const groups: PresetGroup[] = [];
  const seen = new Set<string>();
  const push = (t: WaferTest, role: PresetGroup["role"]) => {
    if (seen.has(t.recordId)) return;
    seen.add(t.recordId);
    const inv = investigateRecord(t, records, def, { topBins: spec.top_bins ?? 5, minExcessPp: spec.min_excess_pp ?? 1 });
    groups.push({
      role,
      recordId: t.recordId,
      waferId: t.waferId,
      lotId: t.lotId,
      stage: t.stage,
      testTime: t.testTime,
      yieldPct: inv.yieldPct,
      peers: { definition: inv.peerGroup.definition, records: inv.peerGroup.records, uniqueWafers: inv.peerGroup.uniqueWafers, meanYieldPct: inv.peerGroup.meanYieldPct, medianYieldPct: inv.peerGroup.medianYieldPct },
      gapToPeersPp: inv.gapToPeersPp,
      bins: inv.excessBins,
    });
  };
  for (const id of spec.record_ids) {
    const t = byId.get(String(id));
    if (!t) throw new Error(`Record ${id} is not in the DataPro table`);
    push(t, "selected");
  }
  if (spec.include_other_stages ?? true) {
    for (const id of spec.record_ids) {
      const t = byId.get(String(id))!;
      const latestByStage = new Map<string, WaferTest>();
      for (const r of records) {
        if (r.waferId !== t.waferId || r.stage === t.stage) continue;
        const cur = latestByStage.get(r.stage);
        if (!cur || later(r, cur)) latestByStage.set(r.stage, r);
      }
      for (const stage of [...latestByStage.keys()].sort()) push(latestByStage.get(stage)!, "same wafer, other stage");
    }
  }
  return groups;
}

function customGroups(rows: Record<string, string>[], spec: Extract<AnalysisSpec, { preset: "custom_compare" }>): CustomGroup[] {
  const split = spec.split_by ?? CANONICAL.stage;
  const stat = spec.statistic === "median" ? median : mean;
  const sel = new Set(spec.selection.values.map(String));
  const val = (r: Record<string, string>, c: string): number | null => {
    const v = r[c];
    if (v === "" || v === undefined) return BIN_COLUMN.test(c) ? 0 : null; // blank bin cell = 0% (as in the investigation)
    const x = Number(v);
    return Number.isFinite(x) ? x : null;
  };
  const splits = [...new Set(rows.map((r) => r[split] ?? ""))].sort();
  const out: CustomGroup[] = [];
  for (const s of splits) {
    const inSplit = rows.filter((r) => (r[split] ?? "") === s);
    const selected = inSplit.filter((r) => sel.has(r[spec.selection.column]));
    if (!selected.length) continue;
    const selWafers = new Set(selected.map((r) => r[CANONICAL.waferId]));
    let peers: Record<string, string>[];
    let definition: string;
    if (spec.peers.rule === "same_lot_same_stage") {
      const lots = new Set(selected.map((r) => r[CANONICAL.lotId]));
      peers = inSplit.filter((r) => lots.has(r[CANONICAL.lotId]) && !selWafers.has(r[CANONICAL.waferId]));
      definition = `other wafers of lot ${[...lots].join(", ")} with ${split} = ${s}`;
    } else if (spec.peers.rule === "same_stage") {
      peers = inSplit.filter((r) => !selWafers.has(r[CANONICAL.waferId]));
      definition = `all other wafers with ${split} = ${s}`;
    } else {
      const pv = new Set(spec.peers.values.map(String));
      const col = spec.peers.column;
      peers = inSplit.filter((r) => pv.has(r[col]) && !selWafers.has(r[CANONICAL.waferId]));
      definition = `${col} in [${[...pv].join(", ")}] with ${split} = ${s}, excluding the selected wafers`;
    }
    out.push({
      split: s,
      selection: { rows: selected.length, wafers: selWafers.size },
      peers: { definition, rows: peers.length, wafers: new Set(peers.map((r) => r[CANONICAL.waferId])).size },
      measures: spec.measures.map((c) => {
        const a = selected.map((r) => val(r, c)).filter((x): x is number => x !== null);
        const b = peers.map((r) => val(r, c)).filter((x): x is number => x !== null);
        const sa = a.length ? round(stat(a), 6) : null;
        const sb = b.length ? round(stat(b), 6) : null;
        return { column: c, selection: sa, peers: sb, difference: sa !== null && sb !== null ? round(sa - sb, 6) : null, selectionN: a.length, peersN: b.length };
      }),
    });
  }
  return out;
}

/** Walk two results in parallel and record every numeric/text difference. */
function crossCheck(dp: unknown, local: unknown, against: string): CrossCheck {
  const mismatches: CrossCheck["mismatches"] = [];
  let compared = 0;
  let maxAbsDiff = 0;
  const walk = (a: any, b: any, path: string) => {
    if (typeof a === "number" && typeof b === "number") {
      compared++;
      const d = Math.abs(a - b);
      maxAbsDiff = Math.max(maxAbsDiff, d);
      if (d > TOL) mismatches.push({ path, datapro: a, local: b });
    } else if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) mismatches.push({ path: `${path}.length`, datapro: a.length, local: b.length });
      for (let i = 0; i < Math.min(a.length, b.length); i++) walk(a[i], b[i], `${path}[${i}]`);
    } else if (a && b && typeof a === "object" && typeof b === "object") {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (k === "testTime" || k === "definition") continue; // DataPro returns DateTime as epoch; text labels are not data
        walk(a[k], b[k], path ? `${path}.${k}` : k);
      }
    } else {
      compared++;
      if (a !== b) mismatches.push({ path, datapro: a, local: b });
    }
  };
  walk(dp, local, "");
  return { ok: mismatches.length === 0, against, comparedValues: compared, maxAbsDiff, mismatches: mismatches.slice(0, 20) };
}

function chartSpecs(groups: PresetGroup[], def: ProductDefinition): ChartSpec[] {
  return groups
    .filter((g) => g.bins.length)
    .map((g) => ({
      id: `bins_${g.recordId}`,
      title: `${g.waferId} ${g.stage}: excess fail bins vs lot peers`,
      subtitle: `Wafer ${g.yieldPct.toFixed(2)}% yield vs ${g.peers.meanYieldPct?.toFixed(2) ?? "n/a"}% mean of ${g.peers.uniqueWafers} same-lot ${g.stage} wafers`,
      unit: "% of tested die",
      categories: g.bins.map((b) => `HBIN ${b.bin} ${def.bins[b.bin]?.name ?? ""}`.trim()),
      series: [
        { name: g.waferId, values: g.bins.map((b) => b.waferPct) },
        { name: "Lot peers (mean)", values: g.bins.map((b) => b.peerMeanPct) },
      ],
    }));
}

/**
 * Run an analysis on a DataPro table that is open in `workspaceId`. `local` is the verified export
 * the table was loaded from; it is used only for the cross-check and to restore text timestamps.
 */
export async function analyzeTable(
  dp: TableReader,
  args: {
    environment: string;
    workbook: { id: number | null; name: string; link: string | null };
    /** Set for DataPro Web, where native chart creation was attempted; null elsewhere. */
    nativeChartNote?: string | null;
    workspaceId: string;
    tableId: string;
    spec: AnalysisSpec;
    def: ProductDefinition;
    local: { datasetId: string; rows: Record<string, string>[]; records: WaferTest[] };
    /** Records in scope (by record ID) and the retest policy, so peers match the investigation. Null = whole table. */
    scope?: { recordIds: Set<string> | null; retestPolicy: RetestPolicy; description: string };
    outDir: string;
  },
): Promise<AnalysisResult> {
  const { workspaceId: ws, tableId, spec } = args;
  const tables = await dp.listTables(ws);
  const table = tables.find((t) => t.id === tableId);
  if (!table) throw new Error(`Table ${tableId} is not in workbook ${args.workbook.name}`);
  const schema = await dp.columns(ws, tableId);
  const types = new Map(schema.map((c) => [c.name, c.type]));

  // Constrain the spec to columns that exist (and are numeric where a number is needed).
  const need = new Set<string>([CANONICAL.recordId, CANONICAL.waferId, CANONICAL.lotId, CANONICAL.stage, CANONICAL.yieldPct]);
  if (spec.preset === "fail_bins_vs_lot_peers") {
    for (const c of schema) if (BIN_COLUMN.test(c.name)) need.add(c.name);
    for (const c of [CANONICAL.testTime, CANONICAL.testProgram, CANONICAL.ymsLowYieldFlag, "Tester", "Prober", "ProbeCard", "TesterType", "Facility", "ProbeSite"]) if (types.has(c)) need.add(c);
  } else {
    const split = spec.split_by ?? CANONICAL.stage;
    for (const c of [...spec.measures, spec.selection.column, split, ...(spec.peers.rule === "values" ? [spec.peers.column] : [])]) {
      if (!types.has(c)) throw new Error(`Column "${c}" is not in the DataPro table`);
      need.add(c);
    }
    const nonNumeric = spec.measures.filter((m) => ![2, 3].includes(types.get(m)!));
    if (nonNumeric.length) throw new Error(`Measures must be numeric columns; not numeric in DataPro: ${nonNumeric.join(", ")}`);
  }
  for (const c of need) if (!types.has(c)) throw new Error(`Column "${c}" is not in the DataPro table`);

  const total = await dp.totalRows(ws, tableId);
  const cols = [...need];
  const data = await dp.readColumns(ws, tableId, cols, total);
  const dpRows = toTextRows(data, total);
  const localById = new Map(args.local.records.map((r) => [r.recordId, r]));

  let groups: PresetGroup[] | CustomGroup[];
  let localGroups: PresetGroup[] | CustomGroup[];
  let method: string;
  let charts: ChartSpec[] = [];
  const ids = args.scope?.recordIds ?? null;
  const policy = args.scope?.retestPolicy ?? "all_records";
  const inScopeRows = (rows: Record<string, string>[]) => (ids ? rows.filter((r) => ids.has(r[CANONICAL.recordId])) : rows);
  const scoped = (recs: WaferTest[]) => applyRetestPolicy(ids ? recs.filter((r) => ids.has(r.recordId)) : recs, policy);
  if (spec.preset === "fail_bins_vs_lot_peers") {
    // DataPro returns DateTime as epoch ms (fixed width), so ordering for the retest policy still holds.
    const dpRecords = toRecords(dpRows);
    groups = presetGroups(dpRecords, scoped(dpRecords), spec, args.def);
    for (const g of groups) g.testTime = localById.get(g.recordId)?.testTime ?? new Date(Number(g.testTime)).toISOString();
    localGroups = presetGroups(args.local.records, scoped(args.local.records), spec, args.def);
    charts = chartSpecs(groups, args.def);
    method =
      `Read ${total} rows x ${cols.length} columns back from DataPro table ${tableId}. For each selected wafer-test record and each stage the wafer was tested at, ` +
      `peers are the other wafers of the same lot at that stage; bin rate = % of tested die (blank = 0); excess = wafer % - peer mean %, ranked descending; ` +
      `pass bins ${args.def.passBins.join(", ")} excluded. Scope: ${args.scope?.description ?? "whole table"}; retest policy ${policy}. Recomputed from the local export for the cross-check.`;
  } else {
    groups = customGroups(inScopeRows(dpRows), spec);
    localGroups = customGroups(inScopeRows(args.local.rows), spec);
    method = `Read ${total} rows x ${cols.length} columns back from DataPro table ${tableId}; ${spec.statistic ?? "mean"} of each measure for the selection vs the peers, split by ${spec.split_by ?? CANONICAL.stage}. Recomputed from the local export for the cross-check.`;
  }

  const analysisId = `an_${Date.now().toString(36)}`;
  mkdirSync(args.outDir, { recursive: true });
  const chartRef = join(args.outDir, `${analysisId}.charts.json`);
  writeFileSync(chartRef, JSON.stringify(charts, null, 2));
  return {
    analysisId,
    createdAt: new Date().toISOString(),
    spec,
    source: { environment: args.environment, workbookId: args.workbook.id, workbookName: args.workbook.name, link: args.workbook.link, tableId, tableName: table.tableName, rowsRead: total, columnsRead: cols },
    method,
    groups,
    crossCheck: crossCheck(groups, localGroups, `local export ${args.local.datasetId}`),
    charts: { ref: chartRef, specs: charts },
    dataproChart:
      args.nativeChartNote === null
        ? null
        : {
            created: false,
            reason:
              args.nativeChartNote ??
              "DataPro Web's chart and statistics endpoints rejected the request formats tried so far, so no chart was created inside the workbook. The comparison is computed from DataPro's values and the chart is rendered in the report from the spec above.",
          },
  };
}
