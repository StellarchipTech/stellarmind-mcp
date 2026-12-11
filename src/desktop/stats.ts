// Batch 2: DataPro Desktop's statistical analyses, run by its own backend and returned as numbers.
// Every analysis is a stateless compute call (POST <endpoint> → {code, data, message}); nothing is added
// to the workbook. The parameters per analysis come from STATS_CATALOG (read from DataPro's bundle and
// checked against its backend).
import { STATS_CATALOG, type StatsEntry } from "./stats-catalog.js";
import { resolveTableId, selectRows, type Desktop, type RowSelection } from "./data.js";

export { STATS_CATALOG };

/** Parameters whose values are column names in the table (checked before running). */
const COLUMN_PARAMS = new Set([
  "variable", "variables", "responses", "response", "factor", "groupBy", "groupby", "group", "splitBy", "features",
  "dependentVariables", "independentVariables", "part", "parts", "operators", "raters", "judgement", "trialNum",
  "startTime", "censor", "pcount", "timestamp", "fcount", "orderBy", "phaseBy", "columnOfLCL", "columnOfUCL", "meas",
  "measurement", "measurements", "weight", "sampleWeight", "ID",
]);
/** Confidence-like parameters DataPro takes as fractions (0.95, not 95). */
const FRACTION_PARAMS = new Set(["confidence", "conf", "significanceLevel", "alpha", "siglevel", "significance"]);

export function findAnalysis(key: string): StatsEntry {
  const k = key.trim().toLowerCase();
  const e = STATS_CATALOG.find((x) => x.key.toLowerCase() === k) ?? STATS_CATALOG.find((x) => x.title.toLowerCase() === k);
  if (!e) {
    const near = STATS_CATALOG.filter((x) => x.key.includes(k) || x.title.toLowerCase().includes(k)).map((x) => x.key);
    throw new Error(`No analysis "${key}".${near.length ? ` Did you mean: ${near.slice(0, 8).join(", ")}?` : ""} datapro_desktop_statistics_catalog lists them.`);
  }
  return e;
}

export function catalogSummary(section?: string) {
  const list = STATS_CATALOG.filter((e) => !section || e.section.toLowerCase().includes(section.toLowerCase()));
  return list.map((e) => ({ key: e.key, title: e.title, section: e.section, status: e.status, ...(e.why ? { why: e.why } : {}), needs_table: !!e.tableField || !!e.local }));
}

export function catalogDetail(key: string) {
  const e = findAnalysis(key);
  return {
    key: e.key, title: e.title, section: e.section, status: e.status, ...(e.why ? { why: e.why } : {}),
    needs_table: !!e.tableField || !!e.local,
    rows_selectable: !!e.filterKey || !!e.local,
    params: e.params, example_params: e.example, result_fields: e.response, notes: e.notes,
  };
}

/** Cut long arrays so a result fits in a reply; the full result is saved to a file by the caller. */
export function shrink(v: unknown, max = 40, depth = 0): { value: unknown; truncated: boolean } {
  let truncated = false;
  const walk = (x: unknown, d: number): unknown => {
    if (Array.isArray(x)) {
      const keep = x.slice(0, max).map((y) => walk(y, d + 1));
      if (x.length > max) {
        truncated = true;
        keep.push(`… ${x.length - max} more (${x.length} in all; see full_result_path)`);
      }
      return keep;
    }
    if (x && typeof x === "object") {
      if (d > 8) {
        truncated = true;
        return "…";
      }
      return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y, d + 1)]));
    }
    return x;
  };
  return { value: walk(v, depth), truncated };
}

export interface StatsRun {
  analysis: { key: string; title: string; status: string };
  table?: { id: string; name: string };
  rows_used: number | "all";
  inputs: Record<string, unknown>;
  adjustments: string[];
  data: unknown;
}

export async function runStatistic(app: Desktop, key: string, table: string | undefined, params: Record<string, unknown> = {}, rows?: RowSelection): Promise<StatsRun> {
  const e = findAnalysis(key);
  if (e.status === "unavailable") throw new Error(`${e.title} can't be run: ${e.why}`);
  const needsTable = !!e.tableField || !!e.local;
  if (needsTable && !table) throw new Error(`${e.title} needs a table.`);
  if (!needsTable && rows) throw new Error(`${e.title} doesn't use a table, so rows can't be chosen.`);
  const t = needsTable ? await resolveTableId(app, table!) : null;
  const adjustments: string[] = [];

  const unknownParams = Object.keys(params).filter((k) => !(k in e.params));
  if (unknownParams.length) throw new Error(`${e.title} has no parameter ${unknownParams.join(", ")}. Its parameters: ${Object.keys(e.params).join(", ")}.`);
  const body: Record<string, unknown> = {};
  for (const [k, p] of Object.entries(e.params)) if (p.default !== undefined) body[k] = p.default;
  // Settings with no documented default (e.g. decisionModel, dists) take DataPro's example value; never
  // column names or data values.
  const fromExample: string[] = [];
  for (const [k, x] of Object.entries(e.example ?? {})) {
    if (k in params || body[k] !== undefined || COLUMN_PARAMS.has(k)) continue;
    const p = e.params[k];
    const inEnum = (s: string) => !!p?.enum && (Array.isArray(p.enum) ? (p.enum as unknown[]).map(String).includes(s) : Object.keys(p.enum as object).includes(s));
    const settingLike = (y: unknown): boolean =>
      y === null || typeof y === "number" || typeof y === "boolean" || (typeof y === "string" && (/^-?[\d.]*$/.test(y) || inEnum(y))) || (Array.isArray(y) && y.every((z) => typeof z === "number"));
    if (settingLike(x) || (x && typeof x === "object" && !Array.isArray(x) && Object.values(x).every((y) => settingLike(y) || (y && typeof y === "object")))) {
      body[k] = x;
      fromExample.push(k);
    }
  }
  if (fromExample.length) adjustments.push(`not given, DataPro's usual values used: ${fromExample.map((k) => `${k}=${JSON.stringify(body[k])}`).join(", ")}`);
  Object.assign(body, params);
  for (const k of Object.keys(body)) {
    const v = body[k];
    if (FRACTION_PARAMS.has(k) && typeof v === "number" && v > 1 && v <= 100) {
      body[k] = v / 100;
      adjustments.push(`${k} ${v} sent as ${v / 100} (DataPro takes fractions)`);
    }
  }
  const missing = Object.entries(e.params).filter(([k, p]) => p.required && (body[k] === undefined || body[k] === null || body[k] === "")).map(([k]) => k);
  if (missing.length) throw new Error(`${e.title} needs ${missing.join(", ")}. See datapro_desktop_statistics_catalog for what each means.`);

  let indexes: number[] | null = null;
  if (t) {
    const cols = (await app.columns("", t.id)).map((c) => c.name);
    const have = new Set(cols);
    const bad: string[] = [];
    const check = (v: unknown) => {
      if (typeof v === "string" && v && !have.has(v)) bad.push(v);
      else if (Array.isArray(v)) v.forEach(check);
      else if (v && typeof v === "object" && Array.isArray((v as any).vars)) (v as any).vars.forEach(check);
    };
    for (const k of Object.keys(body)) if (COLUMN_PARAMS.has(k) || k === "variables") check(body[k]);
    if (bad.length) throw new Error(`No column ${[...new Set(bad)].map((b) => `"${b}"`).join(", ")} in ${t.tableName}. Its columns: ${cols.slice(0, 60).join(", ")}${cols.length > 60 ? ", …" : ""}.`);
    if (rows) {
      indexes = (await selectRows(app, t.id, rows)).indexes;
      if (!indexes.length) throw new Error("The chosen rows match nothing.");
    }
  }

  if (e.local && e.key === "pareto") return pareto(app, e, t!, body, indexes, adjustments);

  if (t && e.tableField) body[e.tableField] = t.id;
  if (t && e.sortId && body.sortId === undefined) body.sortId = `${t.id}_`;
  if (e.filterKey) {
    const f = indexes ? [{ type: "row_id", rows: indexes }] : [];
    body[e.filterKey] = e.filterShape === "nested" ? [f] : f;
    if (e.key === "correlation" && body.excludeFilters === undefined) body.excludeFilters = [];
  }
  let res: any;
  try {
    res = await app.request<any>(e.endpoint!, { body });
  } catch (err: any) {
    const msg = String(err?.message ?? err);
    const empty = /code \d+: ?$/.test(msg) || /code \d+: null$/.test(msg);
    throw new Error(
      `DataPro could not run ${e.title}: ${empty ? "it gave no reason. Check that the columns suit this analysis (types, number of groups, layout)" : msg.replace(/^DataPro Desktop \S+ → /, "")}.${e.why ? ` ${e.why}` : ""}`,
    );
  }
  const inputs = Object.fromEntries(Object.entries(body).filter(([k]) => k !== e.tableField && k !== e.filterKey && k !== "sortId" && k !== "excludeFilters"));
  return {
    analysis: { key: e.key, title: e.title, status: e.status },
    ...(t ? { table: { id: t.id, name: t.tableName } } : {}),
    rows_used: indexes ? indexes.length : "all",
    inputs,
    adjustments,
    data: res?.data ?? res,
  };
}

async function pareto(app: Desktop, e: StatsEntry, t: { id: string; tableName: string }, body: Record<string, unknown>, indexes: number[] | null, adjustments: string[]): Promise<StatsRun> {
  const variable = String(body.variable);
  const weight = body.weight ? String(body.weight) : null;
  const top = Math.max(1, Number(body.top ?? 20));
  const data = await app.readColumns("", t.id, weight ? [variable, weight] : [variable]);
  const cats = data[variable] ?? [];
  const w = weight ? data[weight] ?? [] : null;
  const pick = indexes ?? cats.map((_, i) => i);
  const sums = new Map<string, number>();
  let nonNumeric = 0;
  for (const i of pick) {
    const c = cats[i] === null || cats[i] === undefined || cats[i] === "" ? "(empty)" : String(cats[i]);
    let v = 1;
    if (w) {
      v = Number(w[i]);
      if (!Number.isFinite(v)) {
        nonNumeric++;
        continue;
      }
    }
    sums.set(c, (sums.get(c) ?? 0) + v);
  }
  if (nonNumeric) adjustments.push(`${nonNumeric} rows skipped: ${weight} not a number`);
  const sorted = [...sums.entries()].sort((a, b) => b[1] - a[1]);
  const total = sorted.reduce((s, [, v]) => s + v, 0);
  const shown = sorted.slice(0, top);
  if (sorted.length > top) shown.push(["Other", sorted.slice(top).reduce((s, [, v]) => s + v, 0)]);
  let cum = 0;
  const categories = shown.map(([category, count]) => {
    cum += count;
    return { category, [weight ? `sum_${weight}` : "count"]: count, percent: total ? +((100 * count) / total).toFixed(3) : 0, cumulative_percent: total ? +((100 * cum) / total).toFixed(3) : 0 };
  });
  return {
    analysis: { key: e.key, title: e.title, status: e.status },
    table: { id: t.id, name: t.tableName },
    rows_used: indexes ? indexes.length : "all",
    inputs: { variable, ...(weight ? { weight } : {}), top },
    adjustments,
    data: { total, distinct_categories: sorted.length, categories },
  };
}
