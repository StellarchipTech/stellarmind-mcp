import { z } from "zod";
import { resolveTableId, type Desktop } from "./data.js";

const name = z.string().trim().min(1);
const names = z.array(name);
const value = z.union([z.number(), z.string()]);
const pattern = z.object({ regex: name });
const selection = z.union([names, pattern]);
const measure = z.object({ column: name, method: name });
const filter = z.discriminatedUnion("type", [
  z.object({ type: z.literal("category"), column: name, selects: z.array(value).min(1) }),
  z.object({ type: z.literal("range"), column: name, low: z.number(), high: z.number(), showEmpty: z.boolean().optional() }),
]);
const rate = z.number().positive().max(1);
const sample = z.discriminatedUnion("type", [
  z.object({ type: z.literal("size"), size: z.number().int().positive() }),
  z.object({ type: z.literal("rate"), rate }),
  z.object({ type: z.literal("stratified"), rate, columns: names.min(1) }),
]);

export const transformSchema = {
  table: name.describe("Source table name or id. For a join or append this is the first table."),
  output_name: name.describe("New table name, unique in the workbook."),
  transform: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("pivot"), rows: selection, columns: selection, values: z.union([z.array(measure), z.object({ regex: name, method: name })]), format: name.optional(), fill_missing: value.optional() }),
    z.strictObject({ type: z.literal("unpivot"), stack: selection, pass_through: selection.optional(), category_name: name, value_name: name, include_empty: z.boolean().optional() }),
    z.strictObject({ type: z.literal("transpose"), columns: names.min(1), name_column: name.optional().describe("DataPro transpose rename setting (pivotRename).") }),
    z.strictObject({ type: z.literal("sort"), keys: z.array(z.object({ column: name, order: z.enum(["ascending", "descending", "custom"]), custom_order: z.array(value).min(1).optional() })).min(1) }),
    z.strictObject({ type: z.literal("subset"), drop_columns: names.optional(), filters: z.array(filter).optional(), sample: sample.optional(), seed: z.number().int().nonnegative().optional() }),
    z.strictObject({ type: z.literal("join"), other_tables: names.min(1), join: z.enum(["left", "inner", "full"]), keys: z.array(z.object({ left: name, right: name })).min(1), only_first: z.boolean().optional(),
      columns: z.array(z.object({ source: z.number().int().nonnegative(), column: name, as: name.optional() })).optional().describe("Explicit columns. Source 0 is the first table, source 1 the next. Sources omitted here bring all columns.") }),
    z.strictObject({ type: z.literal("append"), other_tables: names.min(1), mapping: z.record(name, z.array(name.nullable())).optional().describe("Output column to source columns in table order. Use null for a missing column. Default matches names.") }),
  ]),
};

type Transform = z.infer<typeof transformSchema.transform>;
type ColumnSource = { id: string; columns: string[] };

export function buildTransform(spec: Transform, sources: ColumnSource[], seed = Date.now()) {
  function column(c: string, index = 0) {
    if (!sources[index]) throw new Error(`No source table at index ${index}.`);
    if (!sources[index].columns.includes(c)) throw new Error(`No column "${c}" in source table ${index + 1}.`);
    return c;
  }
  const list = (cols: string[]) => cols.map(c => column(c));
  function select(input: z.infer<typeof selection>, typeKey: string, arrayKey: string, regexKey: string) {
    return Array.isArray(input) ? { [typeKey]: 1, [arrayKey]: list(input) } : { [typeKey]: 2, [regexKey]: input.regex };
  }
  switch (spec.type) {
    case "pivot": {
      if (spec.format?.toLowerCase() === "id") throw new Error("DataPro reserves the pivot format 'id'.");
      const values = Array.isArray(spec.values)
        ? { splitsType: 1, colsOfSplit: spec.values.map(v => ({ method: v.method, colName: column(v.column) })) }
        : { splitsType: 2, splitsRegularExpression: spec.values.regex, splitsMethod: spec.values.method };
      return { type: "pivot", ...select(spec.rows, "groupType", "colsOfGroup", "groupRegularExpression"),
        ...select(spec.columns, "splitByType", "colsOfSplitBy", "splitByRegularExpression"), ...values,
        format: spec.format ?? "%STAT(%V) for %CN", fillMissingWith: spec.fill_missing ?? "" };
    }
    case "unpivot": {
      if (spec.category_name === spec.value_name) throw new Error("Category and value names must differ.");
      if (Array.isArray(spec.stack) && !spec.stack.length) throw new Error("Select at least one column to stack.");
      return { type: "unpivot", colsStack: [], regularExpression: "", ...select(spec.stack, "stackType", "colsStack", "regularExpression"),
        ...select(spec.pass_through ?? [], "passThroughType", "colsPassThrough", "passThroughRegularExpression"),
        nameOfCategory: spec.category_name, nameOfValue: spec.value_name, includeEmptyValues: spec.include_empty ?? false };
    }
    case "transpose":
      return { type: "transpose", selectedColumns: list(spec.columns), pivotRename: spec.name_column ?? "Column" };
    case "sort":
      return { type: "sort", sortInfos: spec.keys.map(k => {
        if ((k.order === "custom") !== !!k.custom_order) throw new Error("Give custom_order exactly when order is custom.");
        return { sortCol: column(k.column), sortType: { ascending: 0, descending: 1, custom: 2 }[k.order], ...(k.custom_order && { customOrder: k.custom_order }) };
      }) };
    case "subset": {
      const filters = (spec.filters ?? []).map(f => {
        column(f.column);
        if (f.type === "range" && f.low > f.high) throw new Error("Filter low must be at most high.");
        return f.type === "range" ? { ...f, showEmpty: f.showEmpty ?? false } : f;
      });
      const s = spec.sample;
      const sampling = !s ? { sampleType: 0 } : s.type === "size" ? { sampleType: 1, sampleSize: s.size }
        : s.type === "rate" ? { sampleType: 2, sampleRate: s.rate } : { sampleType: 3, sampleRate: s.rate, stratifiedColumns: list(s.columns) };
      return { type: "sub_table", ignoredColumns: list(spec.drop_columns ?? []), filters, filterInfo: "{}", sampleInfo: { ...sampling, seed: spec.seed ?? seed } };
    }
    case "join": {
      const keys = spec.keys.map(k => {
        column(k.left);
        for (let i = 1; i < sources.length; i++) column(k.right, i);
        return { ...k, matchType: 1 };
      });
      const all = Object.fromEntries(sources.map((_, i) => [i, true]));
      const explicit = (spec.columns ?? []).map(c => {
        column(c.column, c.source);
        all[c.source] = false;
        return { from: c.source === 0 ? 1 : 2, columnName: c.column, newName: c.as ?? c.column, index: c.source };
      });
      if (new Set(explicit.map(c => c.newName)).size !== explicit.length) throw new Error("Joined column names must be unique.");
      return { type: "column_merge", joinType: { left: 1, inner: 2, full: 3 }[spec.join], columnMatchingList: keys,
        bringColumnList: explicit, onlyFirstMatching: spec.only_first ?? false, bringAllColumnsFlagMap: all };
    }
    case "append": {
      const entries = Object.entries(spec.mapping ?? {}).map(([out, cols]) => {
        if (cols.length !== sources.length || cols.every(c => c === null)) throw new Error(`Map "${out}" to a column or null for each source.`);
        return [out, Object.fromEntries(cols.flatMap((c, i) => c === null ? [] : [[sources[i].id, column(c, i)]]))];
      });
      return { type: "row_merge", columnMatchingMap: Object.fromEntries(entries) };
    }
  }
}

export async function createTransform(app: Desktop, table: string, outputName: string, spec: Transform) {
  const refs = [table, ...("other_tables" in spec ? spec.other_tables : [])];
  const sources = await Promise.all(refs.map(async ref => {
    const { id } = await resolveTableId(app, ref);
    return { id, columns: (await app.columns("", id)).map(c => c.name) };
  }));
  const postData = { type: "transform", outputName, sourceTables: sources.map(s => s.id), transform: buildTransform(spec, sources) };
  return app.run<{ id: string; name: string }>(`
    const taken = name => $s.state.report.tableList.some(t => [t.tableName, t.aliasName].some(n => n && n.toLowerCase() === name.toLowerCase()));
    const pending = $header.__mcpTransformNames || ($header.__mcpTransformNames = new Set());
    const key = arg.outputName.toLowerCase();
    if (pending.has(key) || taken(arg.outputName)) throw new Error("Table already exists or is being created: " + arg.outputName);
    pending.add(key);
    try {
      await $s.dispatch("report/getAllTables");
      if (taken(arg.outputName)) throw new Error("Table already exists: " + arg.outputName);
      const result = await $s.dispatch("report/createOrEdit", { postData: arg });
      const t = Array.isArray(result) ? result[0] : result;
      if (!t?.id) throw new Error(t?.message || "DataPro did not return the new table.");
      await $header.addTransformTableOk([t]);
      await $wait();
      return { id: t.id, name: t.tableName };
    } finally { pending.delete(key); }`, postData);
}
