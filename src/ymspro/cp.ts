import { writeNewFile } from "./output.js";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { PortalApiError } from "../browser/session.js";
import type { HiddenSession } from "./hidden.js";

/**
 * Typed reads behind YMSPro's CP pages (CP > Single Product). Each function sends the same request
 * the page sends for its charts and tables, so the numbers match what an engineer sees in YMSPro.
 */

export interface CpFilterArgs {
  product_family: string;
  test_type: string;
  /** Dates (YYYY-MM-DD) or date-times (YYYY-MM-DDTHH:mm:ss); omit for all time. */
  start?: string;
  end?: string;
  /** "test" = Data Time (when the wafer was tested), "load" = Load Time (when YMSPro received it). */
  time_basis?: "test" | "load";
  lots?: string[];
  /** Extra filter columns by their YMSPro name, e.g. {"WaferID": ["JSD01lot1_01"], "Tester": ["T1"]}. */
  filters?: Record<string, string[]>;
  /** Latest (default): last test of each wafer; All: every retest. */
  rework?: "Latest" | "All";
  merge_level?: "TestProgram" | "TestType" | "All";
}

export type CpFilter = ReturnType<typeof cpFilter>;

function ymsTimeOf(v: string | undefined, endOfDay: boolean): string | null {
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}`;
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/.test(v)) {
    const s = v.replace(" ", "T");
    return s.length === 16 ? `${s}:00.000` : s.length === 19 ? `${s}.000` : s;
  }
  throw new Error(`"${v}" is not a date (YYYY-MM-DD) or date-time (YYYY-MM-DDTHH:mm:ss)`);
}

export function dateRange(a: { start?: string; end?: string }) {
  const startTime = ymsTimeOf(a.start, false);
  const endTime = ymsTimeOf(a.end, true);
  if (startTime && endTime && startTime > endTime) throw new Error("start is after end");
  return { startTime, endTime };
}

/** The CP data filter YMSPro's pages send (dataFilterRequest). */
export function cpFilter(a: CpFilterArgs) {
  if (!a.product_family || !a.test_type) throw new Error("product_family and test_type are required (ymspro_filter_values lists them)");
  const { startTime, endTime } = dateRange(a);
  const lots = a.lots ?? [];
  const extra = Object.fromEntries(Object.entries(a.filters ?? {}).filter(([, v]) => Array.isArray(v) && v.length));
  for (const k of ["ProductFamily", "TestType", "Lot", "LotID"]) {
    if (k in extra) throw new Error(`Use product_family, test_type and lots instead of filters.${k}`);
  }
  return {
    productFamily: a.product_family,
    testType: a.test_type,
    lots,
    filterExtMap: { ProductFamily: [a.product_family], TestType: [a.test_type], Lot: lots, ...extra } as Record<string, string[]>,
    yieldRange: "",
    mergeLevel: a.merge_level ?? "TestProgram",
    rework: a.rework ?? "Latest",
    statisticMethod: "TestDie",
    advanceFilter: {},
    startTime,
    endTime,
    timeType: a.time_basis === "load" ? 2 : 1,
    filterInLogList: [] as string[],
    filterOutLogList: [] as string[],
  };
}

const CP = "/api/v1/prd/dashboard/cp";
const VIS = "/api/v1/prd/visEngine";
const ZONAL = "/api/v1/prd/cp/zonalAnalysis";

const pct = (x: number | null | undefined, digits = 2) => (x === null || x === undefined || !Number.isFinite(Number(x)) ? null : Number((Number(x) * 100).toFixed(digits)));
const num = (v: unknown) => (v === null || v === undefined || v === "" ? NaN : Number(v));

/** Field name YMSPro's candidate lookup expects for a filter column. */
export function candidateField(column: string): string {
  if (column === "LotID" || column === "Lot") return "lot";
  return column[0].toLowerCase() + column.slice(1);
}

/** Filter columns a CP page offers, and the values one column takes under the given filter. */
export async function cpFilterValues(s: HiddenSession, a: Partial<CpFilterArgs> & { column?: string }) {
  if (!a.column) {
    const cols: any = await s.api(`/api/v1/prd/dashboard/getFilterExtColumns`, { method: "POST", query: { dataType: 2, pageName: "CP_BIN_YIELD_TREND", pageType: "default" } });
    return { columns: ((cols.data ?? []) as any[]).map((c) => ({ column: String(c.displayName), required: !!c.required, single_value: c.hasLimitation && c.limitation === 1 })) };
  }
  const field = candidateField(a.column === "ProductFamily" ? "productFamily" : a.column === "TestType" ? "testType" : a.column);
  const pf = a.column === "ProductFamily" ? undefined : a.product_family;
  const tt = a.column === "ProductFamily" || a.column === "TestType" ? undefined : a.test_type;
  const extMap: Record<string, string[]> = { ...(pf ? { ProductFamily: [pf] } : {}), ...(tt ? { TestType: [tt] } : {}), ...(a.lots?.length ? { Lot: a.lots } : {}), ...(a.filters ?? {}) };
  const r: any = await s.api(`${CP}/getAllCandidates`, {
    query: { field },
    body: {
      field,
      usePrevious: false,
      preFilter: {},
      filter: {
        ...(pf ? { productFamilys: [pf] } : {}),
        ...(tt ? { testTypes: [tt] } : {}),
        dataTypes: [2],
        columns: [field],
        timeType: a.time_basis === "load" ? 2 : 1,
        startTime: ymsTimeOf(a.start, false),
        endTime: ymsTimeOf(a.end, true),
        filterExtMap: extMap,
        rework: a.rework ?? "Latest",
        mergeLevel: a.merge_level ?? "TestProgram",
        statisticMethod: "TestDie",
      },
    },
  });
  const values = ((r.data ?? []) as any[]).flatMap((d) => d?.candidates ?? []).map(String);
  return { column: a.column, values, count: values.length };
}

export interface BinInfo {
  bin: number;
  name: string;
  pass: boolean;
}

export async function cpBinLegend(s: HiddenSession, f: CpFilter, binType: 1 | 2): Promise<BinInfo[]> {
  const { yieldRange: _y, filterInLogList: _i, filterOutLogList: _o, ...rest } = f;
  const r: any = await s.api(`${CP}/checkBinlist`, { body: { filter: { dataType: "CP", ...rest }, isSP: false, binType, crossRequest: null } });
  return ((r.data ?? []) as any[]).map((b) => ({ bin: Number(b.binNumber), name: String(b.binName ?? ""), pass: b.pass === true }));
}

/** Wafer-level table behind the Yield Trend chart: one row per wafer test, every column. */
export async function cpWaferTable(s: HiddenSession, f: CpFilter, binType: 1 | 2) {
  const t: any = await s.api(`${VIS}/cp/getCpYieldTrendData`, { body: { ...f, binType }, timeoutMs: 300_000 });
  const tableId: string | undefined = t.data?.tableID;
  if (!tableId) return { tableId: null as string | null, stats: null, columns: [] as string[], rows: [] as Record<string, unknown>[] };
  const data = await queryTable(s, tableId);
  return { tableId, stats: t.data?.totalStatsData ?? null, ...data };
}

/** Every row of a YMSPro analysis table (the tables behind charts, by table id). */
export async function queryTable(s: HiddenSession, tableId: string, columns?: string[]) {
  if (!/^[0-9a-f-]{36}$/i.test(tableId)) throw new Error(`"${tableId}" is not a YMSPro table id`);
  const cols: any = await s.api(`${VIS}/data/columnList/${tableId}`);
  const all: string[] = ((cols.data ?? []) as any[]).map((c) => String(c.name));
  const want = columns?.length ? columns : all;
  const missing = want.filter((c) => !all.includes(c));
  if (missing.length) throw new Error(`Table ${tableId} has no column ${missing.join(", ")}. Columns: ${all.join(", ")}`);
  if (!want.length) return { columns: all, rows: [] as Record<string, unknown>[] };
  const q: any = await s.api(`${VIS}/data/query/${tableId}`, { body: { filters: [], columns: want }, timeoutMs: 300_000 });
  const cd: Record<string, unknown[]> = q.data?.columnData ?? {};
  const n = (cd[want[0]] ?? []).length;
  for (const c of want) if ((cd[c] ?? []).length !== n) throw new Error(`YMSPro returned ${(cd[c] ?? []).length} values for ${c}, expected ${n}`);
  const rows: Record<string, unknown>[] = [];
  for (let i = 0; i < n; i++) rows.push(Object.fromEntries(want.map((c) => [c, cd[c][i] ?? null])));
  return { columns: want, rows };
}

export function toCsv(columns: string[], rows: Record<string, unknown>[]): string {
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.map(esc).join(","), ...rows.map((r) => columns.map((c) => esc(r[c])).join(","))].join("\r\n") + "\r\n";
}

export function saveTable(dir: string, name: string, columns: string[], rows: Record<string, unknown>[]) {
  mkdirSync(dir, { recursive: true });
  const file = writeNewFile(join(dir, `${name.replace(/[^\w.-]+/g, "_").slice(0, 80)}.csv`), toCsv(columns, rows));
  return file;
}

export type GroupBy = "lot" | "wafer" | "day" | "week" | "month" | "test_program" | "tester" | "probe_card";

function groupKey(r: Record<string, unknown>, g: GroupBy): string {
  const s = (k: string) => (r[k] === null || r[k] === undefined || r[k] === "" ? "(blank)" : String(r[k]));
  switch (g) {
    case "lot":
      return s("LotID");
    case "wafer":
      return s("WaferID");
    case "day":
      return r.TestDate ? String(r.TestDate).slice(0, 10) : `${s("Year")}-${String(r.Month ?? "").padStart(2, "0")}-${String(r.Day ?? "").padStart(2, "0")}`;
    case "week":
      return `${s("Year")}-W${String(r.Week ?? r.WeekOfYear ?? "").padStart(2, "0")}`;
    case "month":
      return `${s("Year")}-${String(r.Month ?? "").padStart(2, "0")}`;
    case "test_program":
      return s("TestProgram");
    case "tester":
      return s("Tester");
    case "probe_card":
      return s("ProbeCard");
  }
}

/** CP > Single Product > Yield/Bin Pareto as data: card, bin pareto, yield trend, lowest wafers. */
export async function cpYieldBinPareto(
  s: HiddenSession,
  a: CpFilterArgs & { bin_type?: "hbin" | "sbin"; group_by?: GroupBy; lowest?: number; out_dir: string },
) {
  const f = cpFilter(a);
  const binType = a.bin_type === "sbin" ? 2 : 1;
  const [card, range, gross, legend, table] = await Promise.all([
    s.api<any>(`${CP}/getYieldCard`, { body: f }),
    s.api<any>(`${CP}/getDateRange`, { body: f }),
    s.api<any>(`/api/v1/prd/configuration/wafersize/getGrossDie/${encodeURIComponent(a.product_family)}`).catch(() => null),
    cpBinLegend(s, f, binType),
    cpWaferTable(s, f, binType),
  ]);
  const c = card?.data ?? card;
  const rows = table.rows;
  if (!rows.length) {
    return { status: "no_data", message: "YMSPro has no CP records for this filter.", filter: f, date_range: range?.data ?? range, card: c };
  }
  const prefix = binType === 2 ? "SBIN_" : "HBIN_";
  let testDie = 0;
  let passDie = 0;
  const binDie = new Map<number, number>();
  for (const r of rows) {
    testDie += num(r.TestDie) || 0;
    passDie += num(r.PassDie) || 0;
    for (const [k, v] of Object.entries(r)) {
      const m = new RegExp(`^${prefix}(\\d+)#$`).exec(k);
      if (m && Number.isFinite(num(v))) binDie.set(Number(m[1]), (binDie.get(Number(m[1])) ?? 0) + num(v));
    }
  }
  const names = new Map(legend.map((b) => [b.bin, b]));
  const bins = [...binDie.entries()]
    .map(([bin, die]) => ({ bin, name: names.get(bin)?.name ?? "", pass: names.get(bin)?.pass ?? false, die_count: die, pct_of_tested: testDie ? Number(((die / testDie) * 100).toFixed(3)) : null }))
    .sort((x, y) => Number(x.pass) - Number(y.pass) || y.die_count - x.die_count);
  const g = a.group_by ?? "lot";
  const groups = new Map<string, { wafers: number; test: number; pass: number; min: number; max: number }>();
  for (const r of rows) {
    const k = groupKey(r, g);
    const e = groups.get(k) ?? { wafers: 0, test: 0, pass: 0, min: Infinity, max: -Infinity };
    const t = num(r.TestDie) || 0;
    const p = num(r.PassDie) || 0;
    e.wafers++;
    e.test += t;
    e.pass += p;
    if (t > 0) {
      e.min = Math.min(e.min, p / t);
      e.max = Math.max(e.max, p / t);
    }
    groups.set(k, e);
  }
  const trend = [...groups.entries()]
    .map(([group, e]) => ({ group, wafers: e.wafers, test_die: e.test, pass_die: e.pass, yield_pct: e.test ? pct(e.pass / e.test, 3) : null, min_wafer_yield_pct: pct(Number.isFinite(e.min) ? e.min : null), max_wafer_yield_pct: pct(Number.isFinite(e.max) ? e.max : null) }))
    .sort((x, y) => x.group.localeCompare(y.group, undefined, { numeric: true }));
  const waferYield = rows
    .map((r) => ({ wafer_id: String(r.WaferID ?? ""), lot_id: String(r.LotID ?? ""), wafer_no: r.WaferNo ?? null, test_time: r.TestTime ?? null, test_program: r.TestProgram ?? null, tester: r.Tester ?? null, test_die: num(r.TestDie), pass_die: num(r.PassDie), yield_pct: num(r.TestDie) > 0 ? pct(num(r.PassDie) / num(r.TestDie), 3) : null, yms_low_yield_flag: r.LowYieldFlag ?? null, log_id: r.logID ?? null }))
    .sort((x, y) => (x.yield_pct ?? 999) - (y.yield_pct ?? 999));
  const file = saveTable(join(a.out_dir, "tables"), `cp_yield_${a.product_family}_${a.test_type}_${stampShort()}`, table.columns, rows);
  const overall = testDie ? passDie / testDie : null;
  return {
    status: "ok",
    page: "CP > Single Product > Yield/Bin Pareto",
    filter: f,
    date_range: range?.data ?? range,
    card: {
      avg_yield_pct: pct(c?.yield, 3),
      std_pct: pct(c?.std, 3),
      lots: c?.lots ?? null,
      wafers: c?.wafers ?? null,
      scraps: c?.scraps ?? null,
      gross_die: gross === null ? null : Number(gross?.data ?? gross),
      top_fail_bin: bins.find((b) => !b.pass) ?? null,
    },
    bin_type: binType === 2 ? "sbin" : "hbin",
    bins,
    trend: { group_by: g, groups: trend.slice(0, 400), total_groups: trend.length },
    lowest_wafers: waferYield.slice(0, Math.min(Math.max(a.lowest ?? 15, 0), 200)),
    wafer_table: { table_id: table.tableId, rows: rows.length, columns: table.columns.length, csv_file: file },
    checks: {
      die_weighted_yield_pct: pct(overall, 3),
      yms_card_yield_pct: pct(c?.yield, 3),
      // YMSPro's card is the mean of wafer yields; the die-weighted value differs when wafers test different die counts.
      wafer_mean_yield_pct: pct(rows.reduce((acc, r) => acc + (num(r.TestDie) > 0 ? num(r.PassDie) / num(r.TestDie) : 0), 0) / rows.length, 3),
      bin_counts_sum_to_tested: [...binDie.values()].reduce((x, y) => x + y, 0) === testDie,
    },
  };
}

/** Stacked wafer map (die-level yield over all selected wafers) with a compact spatial summary. */
export async function cpStackedMap(s: HiddenSession, a: CpFilterArgs & { out_dir: string; worst?: number }) {
  const f = cpFilter(a);
  const m: any = await s.api(`${ZONAL}/getYieldStackMap`, { body: f, timeoutMs: 300_000 });
  const d = m?.data ?? m;
  const dies: { x: number; y: number; yield: number; count: number; siteNos?: string[] }[] = (d?.dies ?? []).filter((x: any) => x && Number.isFinite(Number(x.yield)));
  if (!dies.length) return { status: "no_data", message: "YMSPro returned no dies for this filter.", filter: f };
  const xs = dies.map((q) => q.x);
  const ys = dies.map((q) => q.y);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const rmax = Math.max(...dies.map((q) => Math.hypot(q.x - cx, q.y - cy))) || 1;
  const ring = (q: { x: number; y: number }) => Math.min(4, Math.floor((Math.hypot(q.x - cx, q.y - cy) / rmax) * 5));
  const rings = Array.from({ length: 5 }, (_, i) => {
    const sel = dies.filter((q) => ring(q) === i);
    const w = sel.reduce((acc, q) => acc + q.count, 0);
    return { ring: i + 1, label: ["center", "inner", "middle", "outer", "edge"][i], dies: sel.length, yield_pct: w ? pct(sel.reduce((acc, q) => acc + q.yield * q.count, 0) / w, 2) : null };
  });
  const quad = (q: { x: number; y: number }) => (q.y >= cy ? (q.x >= cx ? "upper_right" : "upper_left") : q.x >= cx ? "lower_right" : "lower_left");
  const quadrants = ["upper_left", "upper_right", "lower_left", "lower_right"].map((k) => {
    const sel = dies.filter((q) => quad(q) === k);
    const w = sel.reduce((acc, q) => acc + q.count, 0);
    return { quadrant: k, dies: sel.length, yield_pct: w ? pct(sel.reduce((acc, q) => acc + q.yield * q.count, 0) / w, 2) : null };
  });
  const sorted = [...dies].sort((p, q) => p.yield - q.yield);
  const n = Math.min(Math.max(a.worst ?? 20, 0), 200);
  mkdirSync(join(a.out_dir, "tables"), { recursive: true });
  const file = writeNewFile(join(a.out_dir, "tables", `cp_stacked_map_${a.product_family.replace(/[^\w.-]/g, "_")}_${a.test_type.replace(/[^\w.-]/g, "_")}_${stampShort()}.json`), JSON.stringify({ filter: f, geometry: pick(d, ["diameter", "margin", "dieWidth", "dieHeight", "notch", "grossDie", "reticuleX", "reticuleY"]), dies }, null, 0));
  return {
    status: "ok",
    page: "CP > Single Product > Yield/Bin Pareto (Stacked Map)",
    filter: f,
    wafers: Number(d?.totalStats?.waferCount ?? d?.attributes?.waferCount ?? NaN) || null,
    yield_pct: pct(Number(d?.totalStats?.Yield ?? d?.attributes?.Yield)),
    geometry: pick(d, ["diameter", "dieWidth", "dieHeight", "notch", "grossDie", "reticuleX", "reticuleY"]),
    dies: dies.length,
    radial_profile: rings,
    quadrants,
    worst_dies: sorted.slice(0, n).map((q) => ({ x: q.x, y: q.y, yield_pct: pct(q.yield, 1), wafers: q.count })),
    best_dies: sorted.slice(-Math.min(n, 5)).reverse().map((q) => ({ x: q.x, y: q.y, yield_pct: pct(q.yield, 1), wafers: q.count })),
    die_file: file,
    note: "Each die's yield is the fraction of selected wafers where that die passed. Rings split the radius into five equal bands from the centre.",
  };
}

/** CP > Single Product > Site Analysis: yield and bin rates per probe site. */
export async function cpSiteAnalysis(s: HiddenSession, a: CpFilterArgs & { bin_type?: "hbin" | "sbin" }) {
  const f = cpFilter(a);
  const binType = a.bin_type === "sbin" ? 2 : 1;
  const [def, tab] = await Promise.all([s.api<any>(`${ZONAL}/getSiteDefinitionMap`, { body: f }), s.api<any>(`/api/v1/prd/cp/siteAnalysis/getSiteYieldDataTable`, { body: { dataFilterRequest: f, binType } })]);
  const rows: any[] = tab?.data ?? [];
  if (!rows.length) return { status: "no_data", message: "YMSPro has no site data for this filter.", filter: f, site_definition: def?.data ?? def };
  const sites = [...new Set(rows.flatMap((r) => Object.keys(r.zoneYieldMap ?? {})))].sort((x, y) => Number(x) - Number(y));
  const bins = rows.map((r) => {
    const per = Object.fromEntries(sites.map((k) => [k, { pct: pct(r.zoneYieldMap?.[k]?.value, 3), die_count: r.zoneYieldMap?.[k]?.binCnt ?? null }]));
    const vals = sites.map((k) => Number(r.zoneYieldMap?.[k]?.value)).filter(Number.isFinite);
    return { bin: r.binNo, name: String(r.name ?? ""), pass: r.pass === true, overall_pct: pct(r.binRatio, 3), by_site: per, site_spread_pp: vals.length ? pct(Math.max(...vals) - Math.min(...vals), 3) : null };
  });
  const passRow = bins.find((b) => b.pass);
  return {
    status: "ok",
    page: "CP > Single Product > Site Analysis",
    filter: f,
    site_definition: def?.data ?? def,
    sites,
    yield_by_site: passRow ? sites.map((k) => ({ site: k, yield_pct: passRow.by_site[k].pct, pass_die: passRow.by_site[k].die_count })) : null,
    bins: bins.sort((x, y) => Number(x.pass) - Number(y.pass) || (y.site_spread_pp ?? 0) - (x.site_spread_pp ?? 0)),
    note: "bins are sorted fail bins first, by the spread between the best and worst site.",
  };
}

/** Zones defined for a product (CP > Single Product > Zonal Analysis), and zonal yield for one zone set. */
export async function cpZonal(s: HiddenSession, a: CpFilterArgs & { zone?: string; bin_type?: "hbin" | "sbin" }) {
  const f = cpFilter(a);
  const list: any = await s.api(`${ZONAL}/getZonalListV2`, { body: { productFamilys: [a.product_family], dataType: 1 } });
  const zones = ((list.data ?? []) as any[]).map((z) => ({ zone_id: z.zoneID, name: String(z.zoneName), public: !!z.publicity }));
  if (!a.zone) return { status: "ok", page: "CP > Single Product > Zonal Analysis", zones, note: "Pass zone (name or id) to get the zonal yield." };
  const z = zones.find((q) => String(q.zone_id) === String(a.zone) || q.name.toLowerCase() === String(a.zone).toLowerCase());
  if (!z) throw new Error(`No zone "${a.zone}" for ${a.product_family}. Zones: ${zones.map((q) => q.name).join(", ") || "none"}`);
  try {
    const r: any = await s.api(`${ZONAL}/getZonalYield`, { body: { dataFilterRequest: f, zoneID: z.zone_id, binType: a.bin_type === "sbin" ? 2 : 1 } });
    return { status: "ok", page: "CP > Single Product > Zonal Analysis", zone: z, zonal_yield: r?.data ?? r };
  } catch (e) {
    if (e instanceof PortalApiError) return { status: "no_data", zone: z, message: `YMSPro: ${e.message.split(": ").slice(1).join(": ")}`, zones };
    throw e;
  }
}

/** CP > Single Product > Reticle Analysis: reticle layout and the yield per reticle position. */
export async function cpReticle(s: HiddenSession, a: CpFilterArgs & { zone?: string; bin_type?: "hbin" | "sbin" }) {
  const f = cpFilter(a);
  const { filterInLogList: _i, filterOutLogList: _o, ...plain } = f;
  const [def, zl] = await Promise.all([s.api<any>(`${ZONAL}/reticle/getReticleDefinition`, { body: plain }), s.api<any>(`/api/v1/config/cp/zonalAnalysis/getZonalList`, { body: { productFamilys: [a.product_family], dataType: 2 } })]);
  const reticleZones = ((zl?.data ?? []) as any[]).map((z) => ({ zone_id: z.zoneID ?? z.id ?? null, name: String(z.zoneName ?? z.name ?? "") }));
  const definition = def?.data ?? def;
  const chosen = a.zone ? reticleZones.find((q) => String(q.zone_id) === String(a.zone) || q.name.toLowerCase() === String(a.zone).toLowerCase()) : null;
  try {
    const r: any = await s.api(`${ZONAL}/reticle/getReticleZonalYield`, { body: { dataFilterRequest: plain, zoneID: chosen?.zone_id ?? null, zoneName: chosen ? [chosen.name] : [], binType: a.bin_type === "sbin" ? 2 : 1 } });
    return { status: "ok", page: "CP > Single Product > Reticle Analysis", reticle: definition, reticle_zones: reticleZones, reticle_yield: r?.data ?? r };
  } catch (e) {
    if (e instanceof PortalApiError) return { status: "no_data", page: "CP > Single Product > Reticle Analysis", reticle: definition, reticle_zones: reticleZones, message: `YMSPro: ${e.message.split(": ").slice(1).join(": ")}` };
    throw e;
  }
}

function pick(o: any, keys: string[]) {
  return Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));
}

function stampShort(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
