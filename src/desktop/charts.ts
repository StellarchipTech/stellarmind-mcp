// Batch 3: DataPro Desktop charts. A chart is a sheet in the open workbook, created the way the Graph menu
// does (report/addSheet + report/updateSheetData with the chart's roles), shown so DataPro draws it and
// fetches its data, then read back (the data DataPro plotted) and pictured off-screen. The window is never
// focused; the only visible effect is the new sheet tab being shown inside DataPro.
import { CHART_CATALOG, type ChartEntry, type ChartRole } from "./chart-catalog.js";
import { resolveTableId, type Desktop } from "./data.js";

export { CHART_CATALOG };

/** Result of drawing each chart on DataPro Desktop 4.3.2 (scripts/desktop-batch3-e2e.mjs); unlisted = verified. */
const CHART_STATUS: Record<string, string> = {
  gantt: "unverified: needs date/time Start Time and End Time columns (DataPro says so otherwise)",
  combination: "unverified: on DataPro 4.3.2 tests it raised \"Can not find data table\" and kept loading",
  contour: "app_error: DataPro 4.3.2's contour drawing failed in tests (invalid value: NaN) and kept loading",
  intervalplot: "unverified: kept loading in tests; it also needs settings.intervalplot.derivation",
};
for (const e of CHART_CATALOG) e.status = CHART_STATUS[e.key] ?? "verified";

/** Roles that carry settings rather than columns; their values pass through as given. */
const SETTING_ROLES = new Set(["histoXAxisObj", "RemoveEmptyCategory", "distributionValue", "qqYAxisArr", "ppXAxisArr", "cdfY", "Aggregation"]);
const PSEUDO = new Set(["(Y-Selections)", "(X-Selections)", "(Columns)"]);
export const ROLE_ALIASES: Record<string, string> = {
  x: "XAxis", y: "yAxisArr", y2: "LineChartOutput", second_y: "LineChartOutput", second_x: "SecondXAxis", z: "ZAxis",
  color: "SeriesSplit", series: "SeriesSplit", symbol: "SymbolSplit", size: "SizeSplit", line: "LineSplit",
  rows: "RowSplit", columns: "ColumnSplit", pages: "MatrixSplit", matrix: "MatrixSplit", color_by: "ColorBy", size_by: "SizeBy",
};

export function findChart(key: string): ChartEntry {
  const k = key.trim().toLowerCase().replace(/[\s_]/g, "");
  const e = CHART_CATALOG.find((x) => x.key.toLowerCase().replace(/[-_]/g, "") === k.replace(/-/g, "")) ?? CHART_CATALOG.find((x) => x.title.toLowerCase().replace(/[\s_]/g, "") === k);
  if (!e) throw new Error(`No chart "${key}". Charts: ${CHART_CATALOG.map((x) => x.key).join(", ")}.`);
  return e;
}

export function chartCatalogSummary() {
  return CHART_CATALOG.map((e) => ({
    key: e.key,
    title: e.title,
    required_roles: Object.entries(e.roles).filter(([, r]) => r.required).map(([k]) => k),
    optional_roles: Object.entries(e.roles).filter(([, r]) => !r.required).map(([k]) => k),
    ...(e.status ? { status: e.status } : {}),
  }));
}

export function chartCatalogDetail(key: string) {
  const e = findChart(key);
  return { key: e.key, title: e.title, menu: e.menu, roles: e.roles, role_aliases: ROLE_ALIASES, notes: e.notes, ...(e.status ? { status: e.status } : {}) };
}

type RoleValue = string | number | boolean | Record<string, unknown> | (string | Record<string, unknown>)[];

/** "Mean(Vth)" / "Mean([Vth])" → aggregation + column. */
function parseAgg(v: string): { col: string; agg?: string } {
  const m = /^([A-Za-z][\w ]*)\(\[?(.+?)\]?\)$/.exec(v.trim());
  return m ? { agg: m[1], col: m[2] } : { col: v };
}

function styleOf(e: ChartEntry, role: string): ChartRole["style"] {
  const r = e.roles[role];
  // Category axes sent with an explicit "no aggregation" (DataPro Web 4.6 reads the bar plot's X that way).
  if ((e.key === "line" || e.key === "areaChart" || e.key === "barplot") && role === "XAxis") return "formula";
  if (role === "LineChartOutput" && r.style === "plain" && e.roles.yAxisArr && e.roles.yAxisArr.style !== "plain") return e.roles.yAxisArr.style;
  return r.style;
}

function item(style: ChartRole["style"], col: string, agg: string | undefined, defAgg: string | undefined): unknown {
  switch (style) {
    case "string":
      return col;
    case "plain":
      return { value: col, label: col, aliasName: "" };
    case "plain_agg":
      return { id: col, aliasName: "", aggregation: "", label: col, value: col };
    case "formula": {
      if (agg && agg !== "None") return { id: `${agg}([${col}])`, value: col, label: `${agg}([${col}])`, aliasName: "", aggregation: agg, formula: `${agg}([${col}])` };
      return { id: col, value: col, label: col, aliasName: "", aggregation: "None", formula: col };
    }
    case "agg_bracket": {
      const a = agg ?? defAgg ?? "Mean";
      return { value: col, label: `${a}([${col}])`, id: `${a}([${col}])`, formula: `${a}([${col}])`, aggregation: a, aliasName: "" };
    }
    case "agg": {
      const a = agg ?? defAgg ?? "Mean";
      return { aliasName: "", aggregation: a, value: col, label: `${a}(${col})`, id: `${a}(${col})`, col, method: a, isError: false };
    }
  }
}

/** Build DataPro's chartOptions for a chart from role → columns, checking roles and columns. */
export function buildChartOptions(e: ChartEntry, table: { id: string; tableName: string; sourceType?: string }, roles: Record<string, RoleValue>, columns: string[]) {
  const have = new Set(columns);
  const opts: Record<string, unknown> = {
    dataSource: { id: table.id, tableName: table.tableName, name: table.tableName, sourceType: table.sourceType ?? "file" },
    dataFilters: { id: "0", name: "Global Filters" },
  };
  for (const r of Object.keys(e.roles)) if (!SETTING_ROLES.has(r)) opts[r] = [];
  Object.assign(opts, JSON.parse(JSON.stringify(e.fixed ?? {})));
  const bad: string[] = [];
  for (const [given, value] of Object.entries(roles)) {
    let role = e.roles[given] ? given : ROLE_ALIASES[given] && e.roles[ROLE_ALIASES[given]] ? ROLE_ALIASES[given] : null;
    if (e.yAxisMirror && (given === "YAxis" || given === "y" || given === "yAxisArr")) role = "yAxisArr";
    if (!role) throw new Error(`${e.title} has no role "${given}". Its roles: ${Object.keys(e.roles).join(", ")} (short names: ${Object.entries(ROLE_ALIASES).filter(([, v]) => e.roles[v]).map(([k]) => k).join(", ")}).`);
    if (SETTING_ROLES.has(role)) {
      opts[role] = value;
      continue;
    }
    const list = (Array.isArray(value) ? value : [value]).filter((v) => v !== "" && v !== null && v !== undefined);
    if (e.roles[role] && !e.roles[role].multiple && list.length > 1) throw new Error(`${e.title}: ${role} takes one column.`);
    opts[role] = list.map((v) => {
      if (typeof v === "object") return v; // a ready DataPro item
      const { col, agg } = parseAgg(String(v));
      if (!have.has(col) && !PSEUDO.has(col)) bad.push(col);
      return item(e.roles[role] ? styleOf(e, role) : "plain", col, agg, e.roles[role]?.aggregation);
    });
  }
  if (bad.length) throw new Error(`No column ${[...new Set(bad)].map((b) => `"${b}"`).join(", ")} in ${table.tableName}. Its columns: ${columns.slice(0, 60).join(", ")}${columns.length > 60 ? ", …" : ""}.`);
  const missing = Object.entries(e.roles)
    .filter(([k, r]) => r.required && !SETTING_ROLES.has(k) && !((opts[k] as unknown[]) ?? []).length && !(k in (e.fixed ?? {})))
    .filter(([k]) => !(e.yAxisMirror && k === "YAxis" && ((opts.yAxisArr as unknown[]) ?? []).length))
    .map(([k]) => k);
  if (missing.length) throw new Error(`${e.title} needs ${missing.join(", ")}.`);
  // Several Y columns: DataPro separates them through the "(Y-Selections)" pseudo-column in a split.
  const ys = (opts.yAxisArr as unknown[]) ?? [];
  const splits = ["SeriesSplit", "RowSplit", "ColumnSplit", "MatrixSplit"].filter((k) => Array.isArray(opts[k]));
  if (ys.length > 1 && !splits.some((k) => (opts[k] as unknown[]).includes("(Y-Selections)")) && splits.length) (opts[splits[0]] as unknown[]).push("(Y-Selections)");
  if (e.yAxisMirror) opts.YAxis = ys.map((y: any) => ({ value: y.value, label: y.value, aliasName: "" }));
  return opts;
}

/** In-page: wait until DataPro has drawn a sheet, then report its box, data and any error shown in it. */
const RENDER = `
const $render = async (sheetId, timeoutMs) => {
  const t0 = Date.now();
  let seen = 0, last = "", popup = null;
  const before = new Set($dialogs().map((d) => d.el));
  const newPopup = () => {
    const d = $dialogs().find((x) => !before.has(x.el));
    if (!d) return null;
    // DataPro Web's empty notice (a picture and a Close button) carries no message: close it and keep waiting.
    if (/^\\s*Close\\s*$/.test(d.text)) { before.add(d.el); d.close(); return null; }
    return d.text;
  };
  const busy = (el) => {
    if (!el) return true;
    const b = el.getBoundingClientRect();
    return [...document.querySelectorAll(".el-loading-mask")].some((m) => {
      const r = m.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0) || getComputedStyle(m).display === "none") return false;
      return r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
    });
  };
  const errRe = /([^\\n]*(?:Error Code|Unsupported function|No data|is required|cannot be empty|Please select|should be |must be |can ?not be |not supported)[^\\n]*)/i;
  while (Date.now() - t0 < timeoutMs) {
    await new Promise((r) => setTimeout(r, 400));
    // (DataPro's loading flag can stay on after some charts draw; settle on the data instead)
    const p = window.$DEPlotTable && window.$DEPlotTable[sheetId];
    const el = document.querySelector("#downloadContent" + sheetId);
    const txt = el ? el.innerText : "";
    const err = (txt.match(errRe) || [])[1] || null;
    popup = newPopup();
    if (popup) break;
    const has = p && p.plotChartData && Object.keys(p.plotChartData).length > 0;
    const sig = has ? JSON.stringify(p.plotChartData).length : -1;
    if ((has || err) && !busy(el)) { if (sig === last && ++seen >= 2) break; last = sig; } // settled: data steady, no spinner
  }
  if (!popup) { await new Promise((r) => setTimeout(r, 600)); popup = newPopup(); } // late popups
  const p = window.$DEPlotTable && window.$DEPlotTable[sheetId];
  const el = document.querySelector("#downloadContent" + sheetId);
  const r = el && el.getBoundingClientRect();
  const txt = el ? el.innerText : "";
  let data = null;
  try { data = p && p.plotChartData ? JSON.stringify(p.plotChartData) : null; } catch (e) {}
  if (data && data.length > 8e6) data = null;
  let ranges = null;
  try { ranges = p && p.dataObj ? JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(p.dataObj).map(([k, v]) => [k, { xmin: v.xmin, xmax: v.xmax, ymin: v.ymin, ymax: v.ymax, zmin: v.zmin, zmax: v.zmax }])))) : null; } catch (e) {}
  const legend = p && Array.isArray(p.allLegendList) ? p.allLegendList.map((l) => (l && (l.name || l.label || l.value)) ?? l).slice(0, 200) : [];
  return {
    rect: r && r.width > 0 ? { x: Math.max(0, r.x), y: Math.max(0, r.y), width: r.width, height: r.height } : null,
    error: popup ? "DataPro: " + popup.replace(/\\s+/g, " ").replace(/ ?Close$/, "").trim() : (txt.match(errRe) || [])[1] || null,
    data, ranges, legend: JSON.parse(JSON.stringify(legend)),
    rendered_ms: Date.now() - t0,
    still_drawing: busy(el),
  };
};
const $sheetType = (t) => { const o = $header.reverTypeObj || {}; return Object.keys(o).find((k) => o[k] === t) || null; };
const $show = async (sheetId) => {
  if ($s.state.report.activeId === sheetId) return;
  await Promise.race([new Promise((res) => $header.$emit("handleChangeTab", { id: sheetId, resolve: res })), new Promise((r) => setTimeout(r, 5000))]);
};
`;

export interface Rendered {
  sheet: { id: string; name: string; chart: string | null };
  rect: { x: number; y: number; width: number; height: number } | null;
  error: string | null;
  data: string | null;
  ranges: unknown;
  legend: unknown[];
  rendered_ms: number;
  still_drawing: boolean;
}

export async function createChart(
  app: Desktop,
  args: { table: string; chart: string; roles: Record<string, RoleValue>; sheet_name?: string; settings?: Record<string, unknown>; timeout_seconds?: number },
): Promise<Rendered> {
  const e = findChart(args.chart);
  const t = await resolveTableId(app, args.table);
  const columns = (await app.columns("", t.id)).map((c) => c.name);
  const tables = await app.listTables("");
  const sourceType = (tables.find((x: any) => x.id === t.id) as any)?.sourceType;
  const chartOptions = buildChartOptions(e, { id: t.id, tableName: t.tableName, sourceType }, args.roles, columns);
  const sheetName = (args.sheet_name ?? `${e.title.replace(/\s*\(.*\)/, "")} - ${t.tableName}`).slice(0, 120);
  return drawSheet(app, { key: e.key, sheetType: e.sheetType, sheetName, chartOptions, settings: args.settings, timeoutMs: (args.timeout_seconds ?? 30) * 1000 });
}

/** Create a native chart or map sheet and select its tab inside the background window. */
export async function drawSheet(app: Desktop, spec: {
  key: string; sheetType: number; sheetName: string; chartOptions: Record<string, unknown>; settings?: Record<string, unknown>; timeoutMs: number;
}): Promise<Rendered> {
  return app.run<Rendered>(
    `${RENDER}
    const R = $s.state.report;
    let name = arg.sheetName;
    if (R.sheetList.some((s) => s.name === name)) { let i = 2; while (R.sheetList.some((s) => s.name === name + " (" + i + ")")) i++; name = name + " (" + i + ")"; }
    const type = ($header.reverTypeObj || {})[arg.key] ?? arg.sheetType;
    const sheetId = crypto.randomUUID();
    await $cb("report/addSheet", { type, sheetName: name, sheetId });
    const content = JSON.stringify({ chartType: arg.key, version: R.version, chartOptions: arg.chartOptions, settingValues: arg.settings || {} });
    await $cb("report/updateSheetData", { sheetId, type, name, content });
    await $cb("report/getSheetList", {});
    $header.updateWorkspaceChange && $header.updateWorkspaceChange(true);
    await $show(sheetId);
    const out = await $render(sheetId, arg.timeoutMs);
    return { sheet: { id: sheetId, name, chart: arg.key }, ...out };`,
    spec,
  );
}

export async function listSheets(app: Desktop) {
  return app.run<{ id: string; name: string; type: number; chart: string | null; active: boolean }[]>(
    `${RENDER}
    await $cb("report/getSheetList", {});
    const R = $s.state.report;
    return R.sheetList.map((s) => ({ id: s.id, name: s.name, type: s.type, chart: $sheetType(s.type), active: R.activeId === s.id }));`,
    null,
  );
}

async function resolveSheet(app: Desktop, sheet: string) {
  const list = await listSheets(app);
  const s = list.find((x) => x.id === sheet) ?? list.find((x) => x.name === sheet) ?? list.find((x) => x.name.toLowerCase() === sheet.toLowerCase());
  if (!s) throw new Error(`No sheet "${sheet}" in the open workbook. Sheets: ${list.map((x) => x.name).join(", ") || "(none)"}.`);
  return s;
}

/** Show a sheet inside DataPro (no focus change) and read what it draws. */
export async function renderSheet(app: Desktop, sheet: string, timeoutSeconds = 30): Promise<Rendered> {
  const s = await resolveSheet(app, sheet);
  return app.run<Rendered>(
    `${RENDER}
    await $show(arg.id);
    const out = await $render(arg.id, arg.timeoutMs);
    return { sheet: { id: arg.id, name: arg.name, chart: arg.chart }, ...out };`,
    { id: s.id, name: s.name, chart: s.chart, timeoutMs: timeoutSeconds * 1000 },
  );
}

export async function renameSheet(app: Desktop, sheet: string, newName: string) {
  const s = await resolveSheet(app, sheet);
  const list = await listSheets(app);
  if (list.some((x) => x.name === newName && x.id !== s.id)) throw new Error(`A sheet named "${newName}" already exists; choose another name.`);
  await app.run(`await $cb("report/renameSheet", { sheetId: arg.id, name: arg.name }); await $cb("report/getSheetList", {}); $header.updateWorkspaceChange && $header.updateWorkspaceChange(true);`, { id: s.id, name: newName });
  return { id: s.id, name: newName, renamed_from: s.name };
}

export async function deleteSheet(app: Desktop, sheet: string) {
  const s = await resolveSheet(app, sheet);
  await app.run(
    `${RENDER}
    const wasActive = $s.state.report.activeId === arg;
    await $cb("report/deleteSheet", { sheetId: arg });
    await $cb("report/getSheetList", {});
    if (wasActive) $s.commit("report/updateActiveId", "0"); // as DataPro's own tab delete does
    $header.updateWorkspaceChange && $header.updateWorkspaceChange(true);`,
    s.id,
  );
  const left = await listSheets(app);
  if (left.some((x) => x.id === s.id)) throw new Error(`DataPro did not delete sheet ${s.name}.`);
  return { id: s.id, name: s.name };
}

/** Compact view of DataPro's plotted data: per panel, per series, point counts and value ranges. */
export function summarizePlotData(json: string | null): unknown {
  if (!json) return null;
  let d: any;
  try {
    d = JSON.parse(json);
  } catch {
    return null;
  }
  const panels: unknown[] = [];
  for (const [cell, v] of Object.entries<any>(d ?? {})) {
    const series: unknown[] = [];
    const cd = Array.isArray(v?.chartData) ? v.chartData : [];
    for (const group of cd) {
      for (const s of Array.isArray(group?.data) ? group.data : []) {
        const vars: Record<string, unknown> = {};
        for (const [name, col] of Object.entries<any>(s?.data ?? {})) {
          const arr = Array.isArray(col?.data) ? col.data : null;
          vars[name] = { n: arr ? arr.length : undefined, min: col?.min, max: col?.max, ...(col?.encodeDict ? { categories: Object.values(col.encodeDict).slice(0, 30) } : {}) };
        }
        const key = { ...(s.colorKey ?? {}), ...(s.symbolKey ?? {}), ...(s.markKey ?? {}) };
        series.push({ key, variables: vars, rows: Array.isArray(s.rowIds) ? s.rowIds.length : undefined });
      }
    }
    panels.push({ panel: cell || "(all)", series: series.length ? series : undefined, keys: series.length ? undefined : Object.keys(v ?? {}).slice(0, 20) });
  }
  return panels;
}
