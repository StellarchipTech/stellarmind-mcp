import { z } from "zod";
import { resolveTableId, type Desktop } from "./data.js";
import { drawSheet } from "./charts.js";

const column = z.string().min(1);
const xy = { x: column, y: column };
const layer = { ...xy, table: column.optional().describe("Defaults to the map's table.") };
const measure = z.object({ column, method: column.optional().describe("DataPro aggregation, default Mean.") });
const bin = z.array(column).min(1);
const scatter = { color: z.array(column).optional(), symbol: z.array(column).optional(), size: column.optional() };
const colorLayer = z.union([
  z.strictObject({ ...layer, bins: bin }),
  z.strictObject({ ...layer, value: measure }),
]);
const geometry = z.strictObject({
  diameter: z.number().positive(), dieWidth: z.number().positive(), dieHeight: z.number().positive(),
  reticleX: z.number().int().positive(), reticleY: z.number().int().positive(),
  margin: z.number().nonnegative().optional(), centerX: z.number().optional(), centerY: z.number().optional(),
  dieOffsetX: z.number().optional(), dieOffsetY: z.number().optional(), retOffsetX: z.number().optional(), retOffsetY: z.number().optional(),
  xpositive: z.union([z.literal(1), z.literal(2)]).optional(), ypositive: z.union([z.literal(1), z.literal(2)]).optional(),
}).describe("Wafer dimensions in mm, dies per reticle on X/Y. Required for composite maps.");
export const mapInput = {
  table: column,
  map: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("wafer"), ...xy, value: measure }),
    z.strictObject({ type: z.literal("site"), ...xy, value: measure }),
    z.strictObject({ type: z.literal("reticle"), ...xy, value: measure }),
    z.strictObject({ type: z.literal("bin"), ...xy, bins: bin }),
    z.strictObject({ type: z.literal("bin_percent"), ...xy, bins: bin }),
    z.strictObject({ type: z.literal("defect"), ...xy, ...scatter, stack: z.enum(["wafer", "reticle", "die"]).optional() }),
    z.strictObject({ type: z.literal("composite"), main: z.enum(["color", "label", "scatter"]),
      color: colorLayer.optional(), label: z.strictObject({ ...layer, value: measure, map_to: z.enum(["die", "reticle"]).optional() }).optional(),
      scatter: z.strictObject({ ...layer, ...scatter }).optional() }),
  ]),
  geometry: geometry.optional(),
  wafer_config_by: column.optional().describe("Column containing saved wafer config names, also selected in rows, columns or pages."),
  rows: z.array(column).optional(), columns: z.array(column).optional(), pages: z.array(column).optional(),
  sheet_name: z.string().min(1).max(120).optional(), picture_path: z.string().optional(),
  timeout_seconds: z.number().int().min(5).max(300).optional(),
};
export type MapInput = z.infer<z.ZodObject<typeof mapInput>>;
type Source = { id: string; tableName: string; sourceType: string; columns: string[] };
export const mapTypes = {
  wafer: ["waferMap", 110], bin: ["binMap", 111], site: ["siteMap", 112], reticle: ["reticleMap_new", 117],
  defect: ["defectMap", 114], bin_percent: ["binpercentmap", 122], composite: ["compositeMap", 141],
} as const;

export function buildMapOptions(args: MapInput, sources: Map<string, Source>): Record<string, unknown> {
  const m = args.map;
  const source = (ref?: string) => sources.get(ref ?? args.table)!;
  function columns(values: string[] | undefined, ref?: string) {
    const t = source(ref);
    for (const value of values ?? []) if (!t.columns.includes(value)) throw new Error(`No column "${value}" in ${t.tableName}.`);
    return values ?? [];
  }
  function items(col: string, ref?: string) {
    return columns([col], ref).map(value => ({ value, label: value, aliasName: "" }));
  }
  function measured(v: z.infer<typeof measure>, ref?: string) {
    const [{ value }] = items(v.column, ref);
    const aggregation = v.method ?? "Mean";
    const id = `${aggregation}(${value})`;
    return [{ value, aggregation, id, label: id, aliasName: "" }];
  }
  function data(ref?: string) {
    const { id, tableName, sourceType } = source(ref);
    return { id, tableName, sourceType, name: tableName };
  }
  const main = m.type === "composite" ? m[m.main] : undefined;
  if (m.type === "composite" && !main) throw new Error("Supply the selected main layer.");
  const opts: Record<string, unknown> = {
    dataSource: data(), dataFilters: { id: "0", name: "Global Filters" },
    RowSplit: columns(args.rows, main?.table), ColumnSplit: columns(args.columns, main?.table), MatrixSplit: columns(args.pages, main?.table),
    Wafer: args.geometry ? [{ id: "", name: "", label: "", notch: 1, margin: 3, xpositive: 1, ypositive: 1, ...args.geometry }] : [],
  };
  if (args.wafer_config_by) {
    if (m.type === "composite" || ![...(args.rows ?? []), ...(args.columns ?? []), ...(args.pages ?? [])].includes(args.wafer_config_by))
      throw new Error("Wafer Config By requires a row, column or page split on the same column and a single-layer map.");
    opts.WaferConfigBy = items(args.wafer_config_by);
  }
  if (m.type === "composite") {
    if (!args.geometry) throw new Error("Composite maps need wafer geometry.");
    opts.MainDataSource = { color: "Color", label: "Label", scatter: "Scatter" }[m.main];
    opts.dataSource = m.scatter ? data(m.scatter.table) : {};
    if (m.color) {
      opts.colorDataSource = data(m.color.table);
      opts.DieX = items(m.color.x, m.color.table); opts.DieY = items(m.color.y, m.color.table);
      opts.ColorMapType = "bins" in m.color ? "binMap" : "waferMap";
      opts.ColorMapConfig = { colorMapTo: "Die", colorXPositive: 1, colorYPositive: 1 };
      if ("bins" in m.color) opts.realSeriesSplit = columns(m.color.bins, m.color.table);
      else opts.ColorBy = measured(m.color.value, m.color.table);
    }
    if (m.label) {
      opts.labelDataSource = data(m.label.table);
      opts.SiteX = items(m.label.x, m.label.table); opts.SiteY = items(m.label.y, m.label.table);
      opts.SizeBy = measured(m.label.value, m.label.table);
      opts.LabelMapConfig = { labelMapTo: m.label.map_to === "die" ? "Die" : "Site", labelXPositive: 1, labelYPositive: 1 };
    }
    if (m.scatter) {
      opts.LocationX = items(m.scatter.x, m.scatter.table); opts.LocationY = items(m.scatter.y, m.scatter.table);
      opts.SeriesSplit = columns(m.scatter.color, m.scatter.table); opts.SymbolSplit = columns(m.scatter.symbol, m.scatter.table);
      opts.SizeSplit = columns(m.scatter.size ? [m.scatter.size] : [], m.scatter.table);
    }
    return opts;
  }
  const prefix = m.type === "site" ? "Site" : "Die";
  opts[prefix + "X"] = items(m.x); opts[prefix + "Y"] = items(m.y);
  if ("value" in m) opts.ColorBy = measured(m.value);
  if ("bins" in m) {
    opts.SeriesSplit = columns(m.bins);
    if (m.type === "bin_percent") opts.MatrixSplit = [...new Set([...(args.pages ?? []), ...m.bins])];
  }
  if (m.type === "defect") {
    opts.stackBy = { wafer: "byWafer", reticle: "byReticle", die: "byDie" }[m.stack ?? "wafer"];
    opts.SeriesSplit = columns(m.color); opts.SymbolSplit = columns(m.symbol); opts.SizeSplit = columns(m.size ? [m.size] : []);
  }
  return opts;
}

export async function createMap(app: Desktop, args: MapInput) {
  const refs = new Set([args.table]);
  const m = args.map;
  if (m.type === "composite") for (const l of [m.color, m.label, m.scatter]) if (l?.table) refs.add(l.table);
  const sources = new Map<string, Source>();
  for (const ref of refs) {
    const t = await resolveTableId(app, ref);
    sources.set(ref, { id: t.id, tableName: t.tableName, sourceType: (t as { sourceType?: string }).sourceType ?? "file", columns: (await app.columns("", t.id)).map(c => c.name) });
  }
  const [key, sheetType] = mapTypes[m.type];
  return drawSheet(app, { key, sheetType, sheetName: args.sheet_name ?? `${key} - ${sources.get(args.table)!.tableName}`, chartOptions: buildMapOptions(args, sources), timeoutMs: (args.timeout_seconds ?? 35) * 1000 });
}
