import { writeNewFile } from "./output.js";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { cpFilter, cpFilterValues, saveTable as saveCsv, type CpFilterArgs } from "./cp.js";
import type { HiddenSession } from "./hidden.js";

/**
 * Batch 2: CP > Multi Products, CP > SP/WS Analysis and CP > Test Check. Each function sends the
 * request the page sends (recorded from YMSPro 4.6.12), so the numbers match the page.
 */

const CP = "/api/v1/prd/dashboard/cp";
const SPP = "/api/v1/prd/cp/spparam";
const pct = (x: unknown, digits = 3) => (x === null || x === undefined || x === "" || !Number.isFinite(Number(x)) ? null : Number((Number(x) * 100).toFixed(digits)));
const rnd = (x: unknown, digits = 4) => (x === null || x === undefined || x === "" || !Number.isFinite(Number(x)) ? null : Number(Number(x).toFixed(digits)));
const data = <T = any>(r: any): T => (r && typeof r === "object" && "data" in r && ("code" in r || "success" in r) ? r.data : r);

// ------------------------------------------------------------------ filters

export interface MultiFilterArgs {
  product_families: string[];
  test_types: string[];
  start?: string;
  end?: string;
  time_basis?: "test" | "load";
  lots?: string[];
  filters?: Record<string, string[]>;
  rework?: "Latest" | "All";
  merge_level?: "TestProgram" | "TestType" | "All";
}

/** The multi-product filter (productFamilys / testTypes) the Multi Products and Test Check pages send. */
export function multiFilter(a: MultiFilterArgs) {
  if (!a.product_families?.length || !a.test_types?.length) throw new Error("product_families and test_types are required (ymspro_filter_values lists them)");
  // Reuse the single-product checks (dates, reserved filter names) on the first product.
  const one = cpFilter({ ...a, product_family: a.product_families[0], test_type: a.test_types[0] });
  return {
    productFamilys: a.product_families,
    testTypes: a.test_types,
    lots: one.lots,
    filterExtMap: { ...one.filterExtMap, ProductFamily: a.product_families, TestType: a.test_types },
    mergeLevel: one.mergeLevel,
    rework: one.rework,
    statisticMethod: "TestDie",
    advanceFilter: {},
    startTime: one.startTime,
    endTime: one.endTime,
    timeType: one.timeType,
  };
}

/** The SP/WS pages' filter: single product, with the lot list filled in (as the pages do). */
async function spFilter(s: HiddenSession, a: CpFilterArgs) {
  const f = cpFilter(a);
  let lots = f.lots;
  // The SP/WS pages always send the lot list; fill it from YMSPro's lot candidates for this filter.
  if (!lots.length) lots = ((await cpFilterValues(s, { ...a, column: "LotID" })) as { values?: string[] }).values ?? [];
  if (!lots.length) return null;
  return {
    productFamily: f.productFamily,
    testType: f.testType,
    lots,
    filterExtMap: { ...f.filterExtMap, Lot: lots },
    startTime: f.startTime,
    endTime: f.endTime,
    rework: f.rework,
    mergeLevel: f.mergeLevel,
    statisticMethod: "TestDie",
    timeType: f.timeType,
    type: 3,
    dateType: f.startTime || f.endTime ? "CUSTOM" : "ALL",
    parameters: [] as string[],
    advanceFilter: {},
    filterOutOutliers: false,
    crossRequest: null,
  };
}

const noData = (page: string, message: string, extra: Record<string, unknown> = {}) => ({ status: "no_data", page, message, ...extra });

/** Save rows as CSV under <out_dir>/tables with a timestamp, so earlier files are never overwritten. */
function saveTable(outDir: string, name: string, columns: string[], rows: Record<string, unknown>[]) {
  return saveCsv(join(outDir, "tables"), `${name}_${stampShort()}`, columns, rows);
}

function stampShort(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
const safe = (s: string) => s.replace(/[^\w.-]+/g, "_").slice(0, 60);

// ------------------------------------------------------------------ CP > Multi Products

export type MultiSplit = "lot" | "day" | "week" | "month" | "test_program" | "tester" | "product" | "wafer";
const SPLIT_COLUMN: Record<MultiSplit, string | null> = { lot: "LotID", day: "TestDate", week: "Week", month: "Month", test_program: "TestProgram", tester: "Tester", product: null, wafer: null };

/** CP > Multi Products > Yield/Bin Pareto: yield card, bin pareto and yield trend per product and test type. */
export async function cpMultiProductYield(s: HiddenSession, a: MultiFilterArgs & { bin_type?: "hbin" | "sbin"; split_by?: MultiSplit; out_dir: string; lowest?: number }) {
  const f = multiFilter(a);
  const split = a.split_by ?? "lot";
  const col = SPLIT_COLUMN[split];
  const splitBy = [...(col ? [col] : []), "ProductFamily", "TestType"];
  const [card, bins, trend] = await Promise.all([
    s.api<any>(`${CP}/getDataCardInfo`, { body: f }),
    s.api<any>(`${CP}/getMultiProductBinLossList`, { body: { filter: f, binType: a.bin_type === "sbin" ? 2 : 1, seriesSplitBy: ["Product", "TestType"] } }),
    s.api<any>(`${CP}/getProductYieldTrendData`, { body: { filter: f, splitBy }, timeoutMs: 300_000 }),
  ]);
  const cards = (data<any>(card)?.list ?? []) as any[];
  if (!cards.length) return noData("CP > Multi Products > Yield/Bin Pareto", "YMSPro has no CP data for these products and test types in this period.", { filter: f });
  const binData = data<any>(bins) ?? {};
  const series = ((a.bin_type === "sbin" ? binData.sbinParetoDtoList : binData.hbinParetoDtoList) ?? []) as any[];
  const wafers = ((trend?.productYieldTrendDataDtoList ?? data<any>(trend)?.productYieldTrendDataDtoList ?? []) as any[]).map((w) => ({ log_id: w.logID, ...w.attributes, yield: Number(w.yield), die: Number(w.allCount) }));
  const keyOf = (w: any) => [w.ProductFamily, w.TestType, col ? w[col] : null].filter((x) => x !== null && x !== undefined).join(" | ");
  const groups = new Map<string, any[]>();
  for (const w of wafers) groups.set(keyOf(w), [...(groups.get(keyOf(w)) ?? []), w]);
  const trendRows = [...groups.entries()].map(([g, ws]) => {
    const die = ws.reduce((t, w) => t + (Number.isFinite(w.die) ? w.die : 0), 0);
    const pass = ws.reduce((t, w) => t + (Number.isFinite(w.die) ? w.die * w.yield : 0), 0);
    const ys = ws.map((w) => w.yield).filter(Number.isFinite);
    return { group: g, wafers: ws.length, yield_pct: die ? pct(pass / die, 3) : null, wafer_mean_yield_pct: ys.length ? pct(ys.reduce((t, y) => t + y, 0) / ys.length, 3) : null, min_wafer_yield_pct: ys.length ? pct(Math.min(...ys), 2) : null };
  });
  const n = Math.min(Math.max(a.lowest ?? 10, 0), 100);
  const lowest = [...wafers].filter((w) => Number.isFinite(w.yield)).sort((p, q) => p.yield - q.yield).slice(0, n).map((w) => ({ ...w, yield: undefined, yield_pct: pct(w.yield, 2) }));
  const cols = [...new Set(wafers.flatMap((w) => Object.keys(w)))];
  const csv = wafers.length ? saveTable(a.out_dir, `cp_multi_yield_${safe(a.product_families.join("-"))}`, cols, wafers) : null;
  return {
    status: "ok",
    page: "CP > Multi Products > Yield/Bin Pareto",
    filter: f,
    products: cards.map((c) => ({ product_family: c.productFamily, test_type: c.testType, yield_pct: pct(c.yield), wafers: c.waferCnt, d0: c.d0, edge_yield_pct: pct(c.edgeYield), no_edge_yield_pct: pct(c.noEdgeYield) })),
    d0_note: data<any>(card)?.d0WarnMessage ?? undefined,
    bin_type: a.bin_type ?? "hbin",
    bin_pareto: series.map((sr) => ({
      series: sr.attributes,
      bins: ((sr.binInfoVoList ?? []) as any[]).map((b) => ({ bin: b.binNumber, name: b.binName, pass: b.pass === true, die_count: b.cnt, pct_of_tested: pct(b.loss) })).sort((x, y) => Number(x.pass) - Number(y.pass) || y.die_count - x.die_count),
    })),
    trend: { split_by: split, groups: trendRows.sort((x, y) => x.group.localeCompare(y.group, undefined, { numeric: true })) },
    lowest_wafers: lowest,
    wafer_table: csv ? { rows: wafers.length, csv_file: csv } : null,
  };
}

export type SummaryRow = "Tech" | "Fab" | "ProductFamily" | "ProductID" | "TestType";

/** CP > Multi Products > Yield Summary: yield, D0 and volume by product and by year/quarter/month/week. */
export async function cpYieldSummary(s: HiddenSession, a: MultiFilterArgs & { rows?: SummaryRow[]; years?: number; quarters?: number; months?: number; weeks?: number }) {
  const f = multiFilter(a);
  const rowAgg = a.rows?.length ? a.rows : ["Tech", "Fab", "ProductFamily", "ProductID", "TestType"];
  const timeAgg = { year: a.years ?? 1, quarter: a.quarters ?? 1, month: a.months ?? 3, week: a.weeks ?? 4 };
  const r = data<any>(await s.api(`${CP}/yieldSummary`, { body: { filters: f, rowAgg, timeAgg, outputD0: true, outputVolumeLots: true, outputVolumeWafers: true }, timeoutMs: 300_000 }));
  const list = (r?.list ?? []) as any[];
  if (!list.length) return noData("CP > Multi Products > Yield Summary", "YMSPro has no CP data for these products and test types.", { filter: f });
  const label = (c: any) => (c.type === 1 ? `${c.year}` : c.type === 2 ? `${c.year}-Q${c.quarter}` : c.type === 3 ? `${c.year}-${String(c.month).padStart(2, "0")}` : `${c.year}-W${String(c.week).padStart(2, "0")}`);
  const kind = (c: any) => ["", "year", "quarter", "month", "week"][c.type] ?? String(c.type);
  const periods = ((r.tableColumns ?? []) as any[]).map((c) => ({ period: label(c), kind: kind(c) }));
  return {
    status: "ok",
    page: "CP > Multi Products > Yield Summary",
    filter: f,
    rows_by: rowAgg,
    periods,
    rows: list.map((row) => ({
      ...row.rowKey,
      target: row.target,
      by_period: ((row.colAgg ?? []) as any[])
        .filter((c) => c.volumeWafers !== null && c.volumeWafers !== undefined)
        .map((c) => ({ period: label(c), kind: kind(c), yield_pct: pct(c.yield), d0: c.d0, wafers: c.volumeWafers, lots: c.volumeLots })),
    })),
    d0_note: r.d0WarnMessage ?? undefined,
    note: "Periods without data are left out of by_period. D0 is empty until D0 Calc Setup is configured in YMSPro.",
  };
}

/** CP > Multi Products > BinMap Gallery: the wafer list, and the bin map of chosen wafers. */
export async function cpWaferBinMaps(s: HiddenSession, a: MultiFilterArgs & { wafers?: string[]; lowest?: number; bin_type?: "hbin" | "sbin"; out_dir: string }) {
  const f = multiFilter(a);
  const col = data<any>(await s.api(`${CP}/getYieldTrendColumnData`, { body: { attributes: ["ProductFamily", "Lot", "WaferID", "TestType"], filter: { ...f, equipments: [], type: 3 } }, timeoutMs: 300_000 }));
  const ids: number[] = col?.logID ?? [];
  if (!ids.length) return noData("CP > Multi Products > BinMap Gallery", "YMSPro has no wafers for this filter.", { filter: f });
  const list = ids.map((id, i) => ({ log_id: id, product_family: col.ProductFamily?.[i], lot: col.LotID?.[i] ?? col.Lot?.[i], wafer_id: col.WaferID?.[i] ?? col.Wafer?.[i], test_program: col.TestProgram?.[i] }));
  let chosen = list;
  if (a.wafers?.length) {
    const want = new Set(a.wafers.map(String));
    chosen = list.filter((w) => want.has(String(w.wafer_id)) || want.has(String(w.log_id)));
    const missing = a.wafers.filter((x) => !chosen.some((w) => String(w.wafer_id) === x || String(w.log_id) === x));
    if (missing.length) throw new Error(`Not in this filter: ${missing.join(", ")}. Leave wafers empty to list the wafers.`);
  } else if (!a.lowest) {
    return { status: "ok", page: "CP > Multi Products > BinMap Gallery", filter: f, wafer_count: list.length, wafers: list.slice(0, 500), note: "Pass wafers (WaferID) or lowest (n) to get bin maps." };
  }
  // For "lowest", rank by wafer yield from the yield trend (same filter).
  if (!a.wafers?.length) {
    const t: any = await s.api(`${CP}/getProductYieldTrendData`, { body: { filter: f, splitBy: ["ProductFamily", "TestType"] }, timeoutMs: 300_000 });
    const y = new Map<number, number>(((t?.productYieldTrendDataDtoList ?? []) as any[]).map((w) => [w.logID, Number(w.yield)]));
    chosen = [...list].filter((w) => y.has(w.log_id)).sort((p, q) => (y.get(p.log_id) ?? 1) - (y.get(q.log_id) ?? 1)).slice(0, Math.min(a.lowest ?? 0, 25));
  }
  if (chosen.length > 25) throw new Error(`${chosen.length} wafers chosen; ask for 25 or fewer at a time.`);
  const binType = a.bin_type === "sbin" ? 2 : 1;
  const dir = join(a.out_dir, "tables");
  mkdirSync(dir, { recursive: true });
  const maps = [];
  for (const w of chosen) {
    const r = data<any>(await s.api(`${CP}/getBinMapByLogId`, { method: "GET", query: { binType, logIDs: w.log_id, mergeLevel: f.mergeLevel, rework: f.rework, statisticMethod: "TestDie" } }));
    const m = r?.[String(w.log_id)];
    if (!m) {
      maps.push({ ...w, status: "no_map" });
      continue;
    }
    const n = (m.x ?? []).length;
    const counts = new Map<string, { bin: number; name: string; count: number }>();
    for (let i = 0; i < n; i++) {
      const k = `${m.binId[i]}`;
      const c = counts.get(k) ?? { bin: Number(m.binId[i]), name: String(m.binName?.[i] ?? ""), count: 0 };
      c.count++;
      counts.set(k, c);
    }
    const xs: number[] = m.x;
    const ys: number[] = m.y;
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    const rmax = Math.max(...xs.map((x, i) => Math.hypot(x - cx, ys[i] - cy))) || 1;
    const passBins = new Set<string>();
    for (let i = 0; i < n; i++) if (/^pass$/i.test(String(m.binName?.[i] ?? ""))) passBins.add(String(m.binId[i]));
    const ring = (i: number) => Math.min(4, Math.floor((Math.hypot(xs[i] - cx, ys[i] - cy) / rmax) * 5));
    const ringStats = Array.from({ length: 5 }, () => ({ dies: 0, pass: 0 }));
    for (let i = 0; i < n; i++) {
      const rs = ringStats[ring(i)];
      rs.dies++;
      if (passBins.has(String(m.binId[i]))) rs.pass++;
    }
    const file = writeNewFile(join(dir, `cp_binmap_${safe(String(w.wafer_id))}_${stampShort()}.json`), JSON.stringify({ wafer: w, geometry: { diameter: m.diameter, dieWidth: m.dieWidth, dieHeight: m.dieHeight, notch: m.notch }, dies: xs.map((x, i) => ({ x, y: ys[i], bin: m.binId[i], name: m.binName?.[i] })) }));
    maps.push({
      ...w,
      test_time: m.totalStats?.TestTime,
      yield_pct: pct(m.totalStats?.Yield, 2),
      dies: n,
      bins: [...counts.values()].sort((p, q) => q.count - p.count).map((c) => ({ ...c, pct: pct(c.count / n, 2) })),
      radial_yield_pct: ringStats.map((r2, i) => ({ ring: ["center", "inner", "middle", "outer", "edge"][i], dies: r2.dies, yield_pct: r2.dies ? pct(r2.pass / r2.dies, 1) : null })),
      die_file: file,
    });
  }
  return { status: "ok", page: "CP > Multi Products > BinMap Gallery", filter: f, wafer_count: list.length, bin_type: a.bin_type ?? "hbin", maps, note: "Ring yield counts dies binned Pass in five equal radius bands. Use ymspro_open_page + ymspro_capture for the map picture." };
}

// ------------------------------------------------------------------ CP > SP/WS Analysis

/** CP > SP/WS Analysis > Parameter Overview and Cpk Trend: statistics and capability of every test parameter. */
export async function cpSpParameters(
  s: HiddenSession,
  a: CpFilterArgs & { search?: string; sort_by?: "oos_ratio" | "cpk" | "test_number"; limit?: number; out_dir: string },
) {
  const f = await spFilter(s, a);
  if (!f) return noData("CP > SP/WS Analysis > Parameter Overview", "No lots match this filter.");
  const [list, cpk] = await Promise.all([s.api<any>(`${SPP}/getParameterList`, { body: f, timeoutMs: 300_000 }), s.api<any>(`/api/v1/prd/cpk/get/cp/data`, { body: f, timeoutMs: 300_000 }).catch(() => null)]);
  const rows = (data<any>(list)?.rows ?? []) as any[];
  if (!rows.length) return noData("CP > SP/WS Analysis > Parameter Overview", "YMSPro has no parametric (SP/WS) data for this filter.", { filter: f });
  const cpkBy = new Map<string, any>(((data<any[]>(cpk) ?? []) as any[]).map((c) => [String(c.param), c]));
  let params = rows.map((r) => {
    const c = cpkBy.get(String(r.Parameter));
    return {
      parameter: r.Parameter,
      test_number: r.TestNum,
      unit: r.unit || null,
      group: r.spGroup || null,
      spec_low: r.SpecLow,
      spec_high: r.SpecHigh,
      target: r.Target,
      count: r.Count,
      mean: rnd(r.Mean, 6),
      std: rnd(r.Std, 6),
      min: rnd(r.Min, 6),
      max: rnd(r.Max, 6),
      oos: r.OOS,
      oos_pct: pct(r.OOSRatio),
      cpk: rnd(r.Cpk, 4),
      cp: c ? rnd(c.cp, 4) : null,
      pp: c ? rnd(c.pp, 4) : null,
      ppk: c ? rnd(c.ppk, 4) : null,
      hbin: r.Hbin !== undefined ? `${r.Hbin}:${r.HbinName}` : null,
      sbin: r.Sbin !== undefined ? `${r.Sbin}:${r.SbinName}` : null,
      record_type: r.RecordType,
    };
  });
  const csv = saveTable(a.out_dir, `cp_sp_parameters_${safe(a.product_family)}_${safe(a.test_type)}`, Object.keys(params[0]), params);
  const total = params.length;
  if (a.search) {
    const q = a.search.toLowerCase();
    params = params.filter((p) => String(p.parameter).toLowerCase().includes(q) || String(p.hbin ?? "").toLowerCase().includes(q) || String(p.sbin ?? "").toLowerCase().includes(q));
  }
  const sort = a.sort_by ?? "oos_ratio";
  params.sort((p, q) => (sort === "cpk" ? (p.cpk ?? Infinity) - (q.cpk ?? Infinity) : sort === "test_number" ? Number(p.test_number) - Number(q.test_number) : (q.oos_pct ?? 0) - (p.oos_pct ?? 0)));
  const limit = Math.min(Math.max(a.limit ?? 30, 1), 500);
  const cpkVals = params.map((p) => p.cpk).filter((x): x is number => x !== null);
  return {
    status: "ok",
    page: "CP > SP/WS Analysis > Parameter Overview (with Cpk Trend)",
    filter: { productFamily: f.productFamily, testType: f.testType, lots: f.lots.length, startTime: f.startTime, endTime: f.endTime },
    parameters_total: total,
    matched: params.length,
    sorted_by: sort,
    capability: { below_1_0: cpkVals.filter((c) => c < 1).length, from_1_0_to_1_33: cpkVals.filter((c) => c >= 1 && c < 1.33).length, at_least_1_33: cpkVals.filter((c) => c >= 1.33).length },
    parameters: params.slice(0, limit),
    csv_file: csv,
    note: "oos_pct = dies outside spec / dies tested for that parameter. Every parameter is in csv_file.",
  };
}

/** CP > SP/WS Analysis > Fail Pareto: which test parameters fail most, with the bins they fail into. */
export async function cpSpFailPareto(s: HiddenSession, a: CpFilterArgs & { limit?: number; out_dir: string }) {
  const f = await spFilter(s, a);
  if (!f) return noData("CP > SP/WS Analysis > Fail Pareto", "No lots match this filter.");
  const [r, card] = await Promise.all([s.api<any>(`/api/v1/prd/cp/spFailPareto/getSpFailPareto`, { body: f, timeoutMs: 300_000 }), s.api<any>(`${CP}/sp/getYieldCard`, { body: { filter: f } }).catch(() => null)]);
  const rows = ((data<any[]>(r) ?? []) as any[]).filter((x) => Number(x.failCount) > 0 || Number(x.failRate) > 0);
  const all = (data<any[]>(r) ?? []) as any[];
  if (!all.length) return noData("CP > SP/WS Analysis > Fail Pareto", "YMSPro has no parametric (SP/WS) data for this filter.", { filter: f });
  const list = rows
    .map((x) => ({ parameter: x.parameter, test_number: x.paramNo, group: x.spGroup, fail_count: x.failCount, fail_pct: pct(x.failRate), tested: x.paramTestCount, hbin: `${x.hbin}:${x.hbinName}`, sbin: `${x.sbin}:${x.sbinName}` }))
    .sort((p, q) => q.fail_count - p.fail_count);
  const csv = list.length ? saveTable(a.out_dir, `cp_sp_fail_pareto_${safe(a.product_family)}_${safe(a.test_type)}`, Object.keys(list[0]), list) : null;
  const c = data<any>(card);
  return {
    status: "ok",
    page: "CP > SP/WS Analysis > Fail Pareto",
    card: c ? { yield_pct: pct(c.yield), std_pct: pct(c.std), lots: c.lots, wafers: c.wafers } : null,
    parameters_tested: all.length,
    parameters_failing: list.length,
    fail_pareto: list.slice(0, Math.min(Math.max(a.limit ?? 25, 1), 500)),
    csv_file: csv,
    note: "fail_pct is per die tested for that parameter. A die can fail several parameters, so the rates don't add up to the yield loss.",
  };
}

export type SpSplit = "LotID" | "WaferID" | "Tester" | "TestProgram" | "ProbeCard" | "TestDate" | "Site";

/** CP > SP/WS Analysis > By Parameter: one parameter's distribution split by lot/wafer/tester, and its die-level map. */
export async function cpSpParameterDetail(s: HiddenSession, a: CpFilterArgs & { parameter: string; split_by?: SpSplit; out_dir: string }) {
  const f = await spFilter(s, a);
  if (!f) return noData("CP > SP/WS Analysis > By Parameter", "No lots match this filter.");
  const list = (data<any>(await s.api(`${SPP}/getParameterList`, { body: f, timeoutMs: 300_000 }))?.rows ?? []) as any[];
  const q = a.parameter.trim().toLowerCase();
  const row = list.find((r) => String(r.Parameter).toLowerCase() === q || String(r.TestNum) === a.parameter.trim()) ?? null;
  if (!row) {
    const near = list.filter((r) => String(r.Parameter).toLowerCase().includes(q)).slice(0, 15).map((r) => r.Parameter);
    throw new Error(`No parameter "${a.parameter}" for ${a.product_family} ${a.test_type}.${near.length ? ` Similar: ${near.join(", ")}` : " ymspro_cp_sp_parameters lists them."}`);
  }
  const param = { param: row.Parameter, testNum: String(row.TestNum), specHigh: row.SpecHigh, specLow: row.SpecLow };
  const split = a.split_by ?? "LotID";
  const [box, map] = await Promise.all([
    s.api<any>(`${SPP}/getBoxPlot`, { body: { filter: f, params: [param], chartSplitby: [split], pointsType: "2", tooltipSplit: ["ProductID", "LotID", "WaferID"], filterOutOutliers: false, cpkPage: true }, timeoutMs: 300_000 }),
    s.api<any>(`${SPP}/getParamValueMap`, { body: { filter: f, filterOutOutliers: false, params: [param] }, timeoutMs: 300_000 }),
  ]);
  const groups = ((data<any>(box)?.boxPlotDataList ?? []) as any[]).map((g) => ({
    group: Object.values(g.attributes ?? {}).join(" | "),
    count: g.count,
    mean: rnd(g.mean, 6),
    std: rnd(g.std, 6),
    min: rnd(g.min, 6),
    q1: rnd(g.q1, 6),
    median: rnd(g.median, 6),
    q3: rnd(g.q3, 6),
    max: rnd(g.max, 6),
  }));
  const m = ((data<any[]>(map) ?? []) as any[])[0];
  const dies: any[] = m?.dieList ?? [];
  let mapSummary = null;
  let dieFile = null;
  if (dies.length) {
    const xs = dies.map((d) => d.x);
    const ys = dies.map((d) => d.y);
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    const rmax = Math.max(...dies.map((d) => Math.hypot(d.x - cx, d.y - cy))) || 1;
    const rings = Array.from({ length: 5 }, () => [] as number[]);
    for (const d of dies) if (Number.isFinite(Number(d.meanValue))) rings[Math.min(4, Math.floor((Math.hypot(d.x - cx, d.y - cy) / rmax) * 5))].push(Number(d.meanValue));
    const sorted = [...dies].filter((d) => Number.isFinite(Number(d.meanValue))).sort((p, q2) => p.meanValue - q2.meanValue);
    mapSummary = {
      dies: dies.length,
      radial_mean: rings.map((v, i) => ({ ring: ["center", "inner", "middle", "outer", "edge"][i], dies: v.length, mean: v.length ? rnd(v.reduce((t, x) => t + x, 0) / v.length, 6) : null })),
      lowest_mean_dies: sorted.slice(0, 5).map((d) => ({ x: d.x, y: d.y, mean: rnd(d.meanValue, 6) })),
      highest_mean_dies: sorted.slice(-5).reverse().map((d) => ({ x: d.x, y: d.y, mean: rnd(d.meanValue, 6) })),
    };
    mkdirSync(join(a.out_dir, "tables"), { recursive: true });
    dieFile = writeNewFile(join(a.out_dir, "tables", `cp_sp_map_${safe(row.Parameter)}_${stampShort()}.json`), JSON.stringify({ parameter: param, dies: dies.map((d) => ({ x: d.x, y: d.y, mean: d.meanValue, std: d.stdValue, median: d.medianValue, min: d.minValue, max: d.maxValue })) }));
  }
  return {
    status: "ok",
    page: "CP > SP/WS Analysis > By Parameter",
    parameter: { name: row.Parameter, test_number: row.TestNum, unit: row.unit || null, spec_low: row.SpecLow, spec_high: row.SpecHigh, mean: rnd(row.Mean, 6), std: rnd(row.Std, 6), cpk: rnd(row.Cpk, 4), oos: row.OOS, oos_pct: pct(row.OOSRatio), hbin: `${row.Hbin}:${row.HbinName}`, sbin: `${row.Sbin}:${row.SbinName}` },
    split_by: split,
    groups,
    die_map: mapSummary,
    die_file: dieFile,
  };
}

/** CP > SP/WS Analysis > By Test Sites: per-parameter fail rate, mean and std on each probe site. */
export async function cpSpBySite(s: HiddenSession, a: CpFilterArgs & { search?: string; limit?: number; out_dir: string }) {
  const f = cpFilter(a);
  const body = { productFamily: f.productFamily, testType: f.testType, lots: f.lots, filterExtMap: f.filterExtMap, mergeLevel: f.mergeLevel, rework: f.rework, statisticMethod: "TestDie", startTime: f.startTime, endTime: f.endTime, timeType: f.timeType };
  const [card, def, tab] = await Promise.all([
    s.api<any>(`${CP}/sp/getSpSiteCard`, { body }),
    s.api<any>(`${SPP}/getSiteDefinitionMap`, { body }),
    s.api<any>(`${SPP}/getSiteYieldDataTable`, { body: { ...body, filterOutOutliers: false }, timeoutMs: 300_000 }),
  ]);
  const rows = (data<any[]>(tab) ?? []) as any[];
  if (!rows.length) return noData("CP > SP/WS Analysis > By Test Sites", "YMSPro has no per-site parametric data for this filter.", { filter: f });
  const sites = [...new Set(rows.flatMap((r) => Object.keys(r.rateValueMap ?? {})))].sort((x, y) => Number(x) - Number(y));
  const spread = (m: Record<string, number> | undefined) => {
    const v = sites.map((k) => Number(m?.[k])).filter(Number.isFinite);
    return v.length ? Math.max(...v) - Math.min(...v) : null;
  };
  let params = rows.map((r) => {
    const sdAvg = sites.map((k) => Number(r.stdValueMap?.[k])).filter(Number.isFinite);
    const meanSpread = spread(r.meanValueMap);
    const avgStd = sdAvg.length ? sdAvg.reduce((t, x) => t + x, 0) / sdAvg.length : null;
    return {
      parameter: r.parameter,
      test_number: r.testNum,
      fail_pct_by_site: Object.fromEntries(sites.map((k) => [k, pct(r.rateValueMap?.[k])])),
      mean_by_site: Object.fromEntries(sites.map((k) => [k, rnd(r.meanValueMap?.[k], 6)])),
      std_by_site: Object.fromEntries(sites.map((k) => [k, rnd(r.stdValueMap?.[k], 6)])),
      fail_spread_pp: pct(spread(r.rateValueMap)),
      mean_spread_in_std: meanSpread !== null && avgStd ? rnd(meanSpread / avgStd, 3) : null,
    };
  });
  const flat = params.map((p) => ({ parameter: p.parameter, test_number: p.test_number, ...Object.fromEntries(sites.flatMap((k) => [[`fail_pct_site${k}`, p.fail_pct_by_site[k]], [`mean_site${k}`, p.mean_by_site[k]], [`std_site${k}`, p.std_by_site[k]]])) }));
  const csv = saveTable(a.out_dir, `cp_sp_by_site_${safe(a.product_family)}_${safe(a.test_type)}`, Object.keys(flat[0]), flat);
  if (a.search) params = params.filter((p) => String(p.parameter).toLowerCase().includes(a.search!.toLowerCase()));
  params.sort((p, q) => (q.fail_spread_pp ?? 0) - (p.fail_spread_pp ?? 0) || (q.mean_spread_in_std ?? 0) - (p.mean_spread_in_std ?? 0));
  const c = data<any>(card);
  return {
    status: "ok",
    page: "CP > SP/WS Analysis > By Test Sites",
    filter: f,
    card: c ? { parameters: c.paramCnt, lots: c.lots, wafers: c.wafers } : null,
    site_definition: data<any>(def),
    sites,
    parameters: params.slice(0, Math.min(Math.max(a.limit ?? 20, 1), 500)),
    csv_file: csv,
    note: "Sorted by the gap between the worst and best site's fail rate, then by the gap in means measured in standard deviations.",
  };
}

// ------------------------------------------------------------------ CP > Test Check

/** CP > Test Check > Test Performance and Tester Usage: retest and yield by facility, tester or probe card, and tester time use. */
export async function cpTestPerformance(s: HiddenSession, a: MultiFilterArgs & { by?: "facility" | "tester" | "probe_card"; usage_by?: ("Facility" | "Tester" | "TesterType" | "ProbeCard")[] }) {
  const f = multiFilter(a);
  const tabType = a.by === "probe_card" ? "probeCard" : (a.by ?? "facility");
  const usageBy = a.usage_by?.length ? a.usage_by : ["Facility", "Tester"];
  const [perf, usage] = await Promise.all([
    s.api<any>(`${CP}/testPerformance/getTableData`, { body: { dataFilterRequest: f, tabType } }),
    s.api<any>(`${CP}/testPerformance/getTesterUsageList`, { body: { filters: f, rowAgg: usageBy, timeAgg: { year: 3, month: 3, quarter: 1, week: 4 } } }),
  ]);
  const rows = (data<any>(perf)?.list ?? []) as any[];
  if (!rows.length) return noData("CP > Test Check > Test Performance", "YMSPro has no CP test data for this filter.", { filter: f });
  const u = data<any>(usage) ?? {};
  const label = (c: any) => (c.type === 1 ? `${c.year}` : c.type === 2 ? `${c.year}-Q${c.quarter}` : c.type === 3 ? `${c.year}-${String(c.month).padStart(2, "0")}` : `${c.year}-W${String(c.week).padStart(2, "0")}`);
  return {
    status: "ok",
    page: "CP > Test Check > Test Performance / Tester Usage",
    filter: f,
    by: a.by ?? "facility",
    performance: rows.map((r) => ({
      product_family: r.productFamily,
      test_type: r.testType,
      facility: r.facility,
      tester_type: r.testerType,
      tester: r.tester,
      probe_card: r.probeCard,
      lots_tested: r.lotStats?.test,
      lots_retested: r.lotStats?.retest,
      lot_retest_pct: pct(r.lotStats?.ratio),
      wafers_tested: r.waferStats?.test,
      wafers_retested: r.waferStats?.retest,
      wafer_retest_pct: pct(r.waferStats?.ratio),
      first_test_yield_pct: pct(r.yieldStats?.earliest),
      final_yield_pct: pct(r.yieldStats?.latest),
      avg_recover_pct: pct(r.yieldStats?.avgRecoverRate),
      retest_recover_pct: pct(r.performanceStats?.retestRecoverRate),
    })),
    tester_usage: ((u.items ?? []) as any[]).map((it) => ({
      ...it.rowKey,
      by_period: ((it.columnValues ?? []) as any[]).map((c) => ({ period: label(c), wafers: c.waferCount, hours: c.totalTimeUsageHours, time_usage_pct: pct(c.timeUsage, 2), wafers_per_hour: rnd(c.wafersPerHour, 1) })),
    })),
  };
}

/** CP > Test Check > Retest Analysis and Retest Die Analysis: how much is retested and how much yield it recovers. */
export async function cpRetest(s: HiddenSession, a: CpFilterArgs & { dies?: number }) {
  const f0 = cpFilter({ ...a, rework: "All" });
  const f = { ...f0, mergeLevel: "" };
  const [count, info, trend] = await Promise.all([s.api<any>(`${CP}/retest/getCountInfoCard`, { body: f }), s.api<any>(`${CP}/retest/getRetestInfoCard`, { body: f }), s.api<any>(`${CP}/retest/getRetestTrendData`, { body: f }).catch(() => null)]);
  const c = data<any>(count) ?? {};
  const i = data<any>(info) ?? {};
  const multi = { productFamilys: [a.product_family], testTypes: [a.test_type], lots: f.lots, filterExtMap: f.filterExtMap, mergeLevel: "", rework: "All", statisticMethod: "TestDie", advanceFilter: {}, startTime: f.startTime, endTime: f.endTime, timeType: f.timeType };
  const dieRes: any = await s.api(`${CP}/retest/getRetestDiePageList`, { body: { dataFilterRequest: multi, pageSize: Math.min(Math.max(a.dies ?? 100, 1), 1000) } }).catch((e) => ({ error: String(e.message) }));
  const dieRows = Array.isArray(data(dieRes)) ? (data<any[]>(dieRes) as any[]) : [];
  const num = (x: unknown) => (x === "NaN" || x === null || x === undefined ? null : Number(x));
  return {
    status: "ok",
    page: "CP > Test Check > Retest Analysis",
    filter: f,
    counts: { lots: c.lotCount, wafers: c.waferCount, dies: c.dieCount, retests: c.retestCount, lots_retested: c.lotRetestCount, wafers_retested: c.waferRetestCount },
    retest: {
      first_test_yield_pct: pct(i.firstYield),
      final_yield_pct: pct(i.lastYield),
      recovered_yield_pct: pct(i.recoverYield),
      retest_pct: pct(i.retestRatio),
      recovered_pct_of_retested: pct(i.recoveredRatio),
      retested_dies: i.retestDies,
      retest_time_hours: i.retestTimeUseMills ? rnd(i.retestTimeUseMills / 3_600_000, 2) : 0,
      retest_roi: num(i.retestRoi),
      retest_efficiency: num(i.retestEffiency),
    },
    trend_table_id: data<any>(trend)?.tableID ?? null,
    retested_dies: dieRows.slice(0, a.dies ?? 100),
    note: c.retestCount === 0 ? "No wafer in this filter was retested, so there is nothing to recover." : "trend_table_id can be read with ymspro_query_table.",
  };
}
