import type { HiddenSession } from "./hidden.js";
import { dateRange } from "./cp.js";

const PRD = "/api/v1/prd";
const WAT = PRD + "/dashboard/wat";
const PARAM = WAT + "param";
const MET = PRD + "/metrology/dashboard";
const tooltipSplit = ["ProductID", "LotID", "WaferID"];
const overviewColumns = ["Parameter", "KeyFlag", "ParamNo", "ParamGroup", "OOSCount", "Count", "OOSRatio", "Cpk", "SpecLow", "SpecHigh", "Target", "Unit"];
const cpkColumns = ["param", "keyFlag", "paramNo", "oosRatio", "lowSpec", "highSpec", "mean", "std", "cnt", "pp", "ppk", "k", "target", "cp", "cpk"];
const titles = { overview: "Parameter Overview", by_parameter: "By Parameter", oos: "OOS Ratio", cpk: "Cpk Trend", drift: "Drift Detection" };

type Row = Record<string, any>;
interface TrendArgs {
  product_family: string;
  lots?: string[];
  start?: string;
  end?: string;
  time_basis?: "test" | "load";
  rework?: "Latest" | "All";
  parameter?: string;
  split_by?: "LotID" | "WaferID" | "TestDate";
  offset?: number;
  limit?: number;
}
export interface WatArgs extends TrendArgs {
  view: keyof typeof titles;
  test_type: string;
}
export interface MetArgs extends TrendArgs {
  view: Exclude<keyof typeof titles, "oos">;
  wafers?: string[];
  steps?: string[];
  step_nos?: string[];
  step_descriptions?: string[];
  step_key?: string;
  pad?: string;
}

function mainFilter(a: TrendArgs) {
  return { ...dateRange(a), rework: a.rework ?? "Latest", mergeLevel: "TestProgram", statisticMethod: "TestDie",
    timeType: a.time_basis === "load" ? 2 : 1, type: 3, dateType: a.start || a.end ? "CUSTOM" : "ALL", parameters: [], advanceFilter: {} };
}

function metFilter(a: MetArgs) {
  const lots = a.lots ?? [];
  const wafers = a.wafers ?? [];
  const stepFilter = a.view === "overview" || a.steps || a.step_nos || a.step_descriptions;
  return { productFamily: a.product_family, lots, wafers,
    ...(stepFilter ? { steps: a.steps ?? [], stepNos: a.step_nos ?? [], stepDescriptions: a.step_descriptions ?? [] } : {}),
    filterExtMap: { ProductFamily: [a.product_family], Lot: lots, Wafer: wafers,
      ...(stepFilter ? { Step: a.steps ?? [], StepNo: a.step_nos ?? [], StepDesc: a.step_descriptions ?? [] } : {}) },
    mainFilter: mainFilter(a), metRework: a.rework ?? "Latest", isRuncardStep: false };
}

async function read(s: HiddenSession, path: string, body: unknown, query?: Record<string,string>) {
  const r = await s.api<any>(path, { body, query, timeoutMs: 300_000 });
  return { data: r && typeof r === "object" && "data" in r && ("code" in r || "success" in r) ? r.data : r, message: r?.message || r?.data?.message || undefined };
}

function table(rows: unknown, label: string): Row[] {
  if (rows == null) return [];
  if (!Array.isArray(rows)) throw new Error("Unexpected YMSPro response for " + label);
  return rows;
}

function pageRows(rows: Row[], a: TrendArgs) {
  const offset = a.offset ?? 0;
  const items = rows.slice(offset, offset + (a.limit ?? 50));
  return { total: rows.length, offset, rows: items, next_offset: offset + items.length < rows.length ? offset + items.length : null };
}

// Keep YMSPro's own numbers and units. Capability can be the string "NaN" when specs are missing.
function capability(row: Row) {
  return Object.fromEntries(Object.entries(row).map(([k,v]) =>
    [k, /^(cp|cpk|pp|ppk)(?:_q2)?$/i.test(k) && (v == null || v === "" || !Number.isFinite(Number(v))) ? null : v]));
}

function validateView(a: TrendArgs & {view: string}) {
  if (a.view === "by_parameter" && !a.parameter) throw new Error("by_parameter requires a parameter from overview.");
  if (a.split_by && !(a.view === "by_parameter" || (a.view === "cpk" && a.parameter))) throw new Error("split_by requires a parameter box plot.");
}

function boxArgs(a: TrendArgs) {
  return { pointsType: "2", tooltipSplit, badWafers: [], referenceLotNum: 10, additional: {}, filterOut: [], filterOutByWafers: [], chartSplitby: [a.split_by ?? "LotID"] };
}

function metBoxes(data: any) {
  const fields = ["attributes","count","min","max","mean","std","median","p5","p95","q1","q3","specMap","ctrlMap","targetMap","boundLow","boundHigh"];
  return table(data?.boxPlotDataList, "metrology box plot").map(r => Object.fromEntries(fields.filter(k => k in r).map(k => [k,r[k]])));
}

function driftRows(data: any) {
  return table(data?.trendRowDtoList, "drift trend").map(r => ({ lot: r.attributes?.LotID, wafer: r.attributes?.WaferID, time: r.attributes?.TestTime, value: r.value }));
}

function trendLimits(data: any) {
  return { spec_low: data?.specLow, spec_high: data?.specHigh, control_low: data?.ctrlLow, control_high: data?.ctrlHigh, target: data?.target };
}

export async function watTrend(s: HiddenSession, a: WatArgs) {
  validateView(a);
  const main = mainFilter(a);
  const page = "WAT > Trend > " + titles[a.view];
  const scalar = a.view === "cpk" || a.view === "drift";
  let lots = a.lots ?? [];
  if (!lots.length && (scalar || a.view === "overview")) {
    const { startTime, endTime, timeType, rework, mergeLevel, statisticMethod } = main;
    const result = await read(s, WAT + "/getAllCandidates", { field: "lot", usePrevious: false, preFilter: {},
      filter: { productFamilys: [a.product_family], testTypes: [a.test_type], dataTypes: [1], columns: ["lot"], startTime, endTime, timeType,
        rework, mergeLevel, statisticMethod, filterExtMap: { ProductFamily: [a.product_family], TestType: [a.test_type] } } });
    lots = table(result.data, "WAT lot candidates").find(r => r.column === "lot")?.candidates ?? [];
    if (!lots.length) return { status: "no_data", page, filter: a, message: result.message ?? "No WAT lots match the filter." };
  }
  const filter = { productFamily: a.product_family, testType: scalar ? a.test_type : [a.test_type], lots,
    filterExtMap: { ProductFamily: [a.product_family], TestType: [a.test_type], Lot: lots }, ...main };
  const base = { page, filter };
  if (a.view === "by_parameter" || (a.view === "cpk" && a.parameter)) {
    const body = { filter: { ...filter, testType: [a.test_type] }, parameter: [a.parameter], logarithm: false, filterOutOutliers: false,
      ...(scalar ? { chartSplitby: [a.split_by ?? "LotID"], pointsType: "2", tooltipSplit, filteroutDtos: [] } : boxArgs(a)) };
    const box = await read(s, (scalar ? PRD + "/cpk/get/wat/trend" : PARAM) + "/getBoxPlotByFilterOut", body);
    const groups = table(box.data?.list, "WAT box plot").map(r => ({ key: r.key, ...r.statsData }));
    let siteMap;
    if (!scalar && groups.length) {
      const site = await read(s, PARAM + "/getSiteMap", { filter, selectedFilter: {}, parameter: [a.parameter], filterOut: [], filterOutByWafers: [], siteLevel: "reticle", filterOutOutliers: false });
      siteMap = table(site.data, "WAT site map").map(r => ({ parameter: r.parameter, item: r.item, sites: pageRows(table(r.dies, "site map dies"), a) }));
    }
    return { ...base, filter: body.filter, status: groups.length ? "ok" : "no_data", parameter: a.parameter, ...pageRows(groups,a), total_stats: box.data?.totalStats, site_maps: siteMap, message: box.message };
  }
  if (a.view === "drift" && a.parameter) {
    const r = await read(s, PRD + "/drift/getTrendData", { filter, param: a.parameter, filterOutOutliers: false });
    const rows = driftRows(r.data);
    return { ...base, status: rows.length ? "ok" : "no_data", parameter: a.parameter, ...pageRows(rows,a), limits: trendLimits(r.data), message: r.message };
  }
  let result;
  let card;
  if (scalar) {
    const req = { ...filter, filterOutOutliers: false };
    const isCpk = a.view === "cpk";
    const [r,c] = await Promise.all([read(s, isCpk ? WAT + "/getCpkTable" : PRD + "/drift/getData", isCpk ? { ...req, filteroutDtos: [], param: "", tableColumns: cpkColumns } : req), read(s,WAT + "/getYieldCard",filter)]);
    result = r;
    card = c.data;
  } else {
    result = a.view === "oos" ? await read(s,PARAM + "/getParameterListOfOos",filter)
      : await read(s,PARAM + "/getParameterListBySplit",{ filter, chartSplitby: overviewColumns, selectParams: [], crossRequest: null });
  }
  let rows = table(scalar ? result.data : result.data?.rows, page);
  if (a.parameter) rows = rows.filter(r => (r.Parameter ?? r.param ?? r.parameter) === a.parameter);
  return { ...base, status: rows.length ? "ok" : "no_data", ...pageRows(rows.map(capability),a), card, message: result.message };
}

export async function metTrend(s: HiddenSession, a: MetArgs) {
  validateView(a);
  const page = "Metrology > Trend > " + titles[a.view];
  const filter = metFilter(a);
  const base = { page, filter };
  const isParam = a.view === "overview" || a.view === "by_parameter";
  const endpoint = isParam ? "byParameter/getParameterListNew" : a.view + "/getTableData";
  const result = await read(s, MET + "/" + endpoint, { ...filter,
    ...(a.view !== "overview" ? { filterOutOutliers: false } : {}), ...(isParam ? { metParams: [] } : {}), ...(a.view === "cpk" ? { filteroutDtos: [] } : {}) });
  let rows = table(isParam ? result.data?.rows : result.data, page);
  if (a.parameter) rows = rows.filter(r => (r.parameter ?? r.param) === a.parameter);
  if (a.step_key) rows = rows.filter(r => r.stepKey === a.step_key);
  if (a.pad && !isParam) throw new Error("pad applies to overview and by_parameter; use step_key for Cpk and drift.");
  if (a.pad) rows = rows.filter(r => r.pad === a.pad);
  if (!a.parameter || a.view === "overview" || !rows.length) {
    const card = !isParam ? (await read(s,MET + "/" + a.view + "/getCardInfo",filter)).data : undefined;
    return { ...base, status: rows.length ? "ok" : "no_data", ...pageRows(rows.map(capability),a), card, message: result.message };
  }
  if (rows.length !== 1) return { ...base, status: "selection_required", message: "Select a unique parameter using step_key and, for By Parameter, pad.", ...pageRows(rows.map(capability),a) };
  const r = rows[0];
  const identity = { step: r.step, stepNo: r.stepNo, stepKey: r.stepKey, route: r.route };
  const { mainFilter: main, ...outer } = filter;
  const detail = { filter: { ...outer, ...main, filterOutOutliers: false }, param: a.parameter, ...identity, metRework: filter.metRework };
  let series;
  if (a.view === "drift") {
    series = await read(s,MET + "/drift/getTrendData",detail);
    const points = driftRows(series.data);
    return { ...base, status: points.length ? "ok" : "no_data", parameter: capability(r), ...pageRows(points,a), limits: trendLimits(series.data), message: series.message ?? result.message };
  }
  const body = a.view === "cpk" ? { ...detail, chartSplitBy: [a.split_by ?? "LotID"], pointsType: "2", tooltipSplit, filteroutDtos: [] }
    : { ...boxArgs(a), filter: { ...filter, filterOutOutliers: false }, metRework: filter.metRework,
        stepAndPadDtoList: [{ ...identity, flow: r.flow, pads: r.pad, parameter: a.parameter }] };
  series = await read(s,MET + (a.view === "cpk" ? "/cpk/getTrendBoxData" : "/byParameter/getBoxPlotNew"),body,{ logarithm: "false" });
  const groups = metBoxes(series.data);
  return { ...base, status: groups.length ? "ok" : "no_data", parameter: capability(r), ...pageRows(groups,a), message: series.message ?? result.message };
}
