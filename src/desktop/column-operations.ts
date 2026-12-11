import { z } from "zod";
import type { DataProDesktop } from "./app.js";
import { resolveTableId } from "./data.js";

const name = z.string().trim().min(1);
const value = z.union([z.string(), z.number(), z.boolean()]);
const names = z.array(name).min(1);
const nameMap = z.record(name, name);

export const columnOperation = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("formula"), name, expression: name.describe("DataPro expression, for example [Value] * 2.") }),
  z.strictObject({
    kind: z.literal("normalize"), name, column: name, method: z.enum(["boxcox", "boxcox_inv", "johnson_sb", "johnson_sb_inv"]),
    parameters: z.strictObject({ lambda1: z.number(), lambda2: z.number() }).optional().describe("Optional forward Box-Cox parameters. Otherwise DataPro fits them."),
  }),
  z.strictObject({
    kind: z.literal("group_values"), name, columns: names,
    groups: z.array(z.strictObject({ name, values: z.array(z.array(value).min(1)).min(1) })).min(1)
      .describe("Each inner array is one combination, in the same order as columns."),
  }),
  z.strictObject({
    kind: z.literal("group_expression"), name,
    groups: z.array(z.strictObject({ name, expression: name, low: z.number().optional(), high: z.number().optional() })).min(1),
  }),
  z.strictObject({
    kind: z.literal("bring_columns"), source: name,
    on: z.array(z.strictObject({ left: name, right: name })).min(1),
    columns: z.array(z.strictObject({ column: name, name, fill: value.optional() })).min(1),
  }),
  z.strictObject({
    kind: z.literal("bring_rows"), sources: z.array(z.strictObject({
      table: name, columns: z.array(z.strictObject({ column: name, to: name })).min(1).optional()
        .describe("Map source columns to existing or new destination columns. Omit for all columns matched by name."),
    })).min(1),
  }),
  z.strictObject({ kind: z.literal("model"), model: name.describe("Saved model name or id."), inputs: nameMap.optional(), outputs: nameMap.optional() }),
  z.strictObject({ kind: z.literal("models") }),
  z.strictObject({ kind: z.literal("rename"), column: name, name }),
  z.strictObject({ kind: z.literal("delete"), columns: names }),
]);
type Operation = z.infer<typeof columnOperation>;

function unique(values: string[], label: string) {
  if (new Set(values).size !== values.length) throw new Error(`Duplicate ${label}.`);
}

function requireColumns(available: string[], expected: string[]) {
  const missing = expected.filter((c) => !available.includes(c));
  if (missing.length) throw new Error(`No column named ${missing.join(", ")}.`);
}

function newNames(existing: string[], outputs: string[]) {
  unique(outputs.map((v) => v.toLowerCase()), "output column name");
  const reserved = new Set(["id", ...existing.map((s) => s.toLowerCase())]);
  for (const n of outputs) if (reserved.has(n.toLowerCase())) throw new Error(`Column "${n}" already exists or is reserved.`);
  return outputs;
}

/** DataPro represents a combination of categorical values as one string separated by >>. */
export function groupingPayload(op: Extract<Operation, { kind: "group_values" | "group_expression" }>, available: string[]) {
  unique(op.groups.map((g) => g.name), "group name");
  if (op.kind === "group_values") {
    unique(op.columns, "grouping column");
    requireColumns(available, op.columns);
    const parameterGroupSettings = op.groups.map((g) => ({
      groupName: g.name, list: g.values.map((v) => {
        if (v.length !== op.columns.length) throw new Error(`Group ${g.name} needs one value per grouping column.`);
        if (v.length > 1 && v.some((part) => String(part).includes(">>"))) throw new Error("DataPro uses >> to separate grouping columns. A value contains that separator.");
        return v.map(String).join(">>");
      }),
    }));
    unique(parameterGroupSettings.flatMap((g) => g.list), "value combination across groups");
    return { columnName: op.name, splitType: 1, dataColumns: op.columns, parameterGroupSettings, exprGroupSettings: [] };
  }
  const exprGroupSettings = op.groups.map((g) => {
    if (g.low === undefined && g.high === undefined) throw new Error(`Group ${g.name} needs a limit.`);
    if (g.low !== undefined && g.high !== undefined && g.low >= g.high) throw new Error(`Group ${g.name} needs low < high.`);
    return { groupName: g.name, expr: g.expression, lowLimit: String(g.low ?? ""), highLimit: String(g.high ?? "") };
  });
  return { columnName: op.name, splitType: 2, dataColumns: [], parameterGroupSettings: [], exprGroupSettings };
}

export function bringRowsMapping(available: string[], source: string[], columns?: { column: string; to: string }[]) {
  const mappings = columns ?? source.map((column) => ({ column, to: column }));
  unique(mappings.map((c) => c.to.toLowerCase()), "destination column for a source");
  unique(mappings.map((c) => c.column), "source column");
  requireColumns(source, mappings.map((c) => c.column));
  newNames(available, mappings.map((m) => m.to).filter((n) => !available.includes(n)));
  return mappings.map(({ column, to }) => ({
    fromColumn: column, toColumn: available.includes(to) ? to : "", outputColumn: available.includes(to) ? "" : to,
  }));
}

interface AddCommand {
  action: string;
  columnType: string;
  payload: Record<string, unknown>;
  outputs: string[];
}

const assertEditable = `
  const table = $s.state.report.tableList.find((t) => t.id === arg.id);
  if (!table) throw new Error("The target table is no longer open.");
  if ($s.state.report.isLock === 1 && !$find("DataSplit")?.getlist()?.some((t) => t.id === arg.id))
    throw new Error("This table is protected.");
`;

async function addOperation(app: DataProDesktop, id: string, command: AddCommand) {
  return app.run<string[]>(`${assertEditable}
    const { action, columnType, payload } = arg.command;
    if (!$s._actions[action] || typeof $header.handleRebuild !== "function") throw new Error("This DataPro version does not support " + action);
    const result = await $cb(action, payload);
    if (result?.data?.code) throw new Error(result.data.message || "DataPro rejected the operation.");
    const op = result?.data?.data ?? result;
    if (!op?.operationId) throw new Error("DataPro did not return a column operation id.");
    let outputs = arg.command.outputs;
    if (columnType === "by_models") outputs = op.allColumnNames || [];
    if (columnType === "BringRows") await $s.dispatch("report/columnApply", { tableId: arg.id });
    if (columnType === "DataSplit" || columnType === "normalize_transform") payload.operationId = op.operationId;
    else payload.data.operationId = op.operationId;
    await $header.handleRebuild({
      dataSource: { id: table.id, tableName: table.tableName, sourceType: table.sourceType },
      operationId: op.operationId,
      ...(columnType === "BringRows" ? {changeColumns: []} : {changeColumns: outputs}),
      addCommandParams: { content: { newParams: payload, operationType: "addColumn", operationColumnType: columnType } }
    });
    await $s.dispatch("report/getAllTables");
    await $wait();
    return outputs;
  `, { id, command });
}

// Table Process persists a source-column rename/exclusion across reloads. The standalone
// deleteColumns endpoint only changes the loaded table, so its change disappears on rebuild.
async function processSourceColumns(app: DataProDesktop, id: string, process: Record<string, unknown>) {
  await app.run(`${assertEditable}
    const p = $find("TableProcessDialog");
    if (!p?.applyTableProcess || !p.handleBeforeProcessList) throw new Error("Table Process is unavailable in this version.");
    if ($visible(p.$el)) throw new Error("Close the open Table Process dialog before editing columns.");
    p.dataSource = {id: table.id, tableName: table.tableName, sourceType: table.sourceType};
    await p.handleBeforeProcessList();
    const before = p.getPostData(p.originalProcessList);
    const after = before.concat(arg.process);
    await p.applyTableProcess({ tableId: arg.id, processes: after, curProcesses: before, cloneColumnProperty: p.cloneColumnProperty });
    $header.handleAddCommand({id: arg.id, type: 14, content: {operationType: "tableProcesses", oldParams: before, newParams: after, doActionFn: p.applyTableProcess}});
    $s.commit("report/updateWorkspaceChange", true);
    await $wait();
  `, { id, process });
}

type SavedOperation = { operationId: string; allColumnNames?: string[]; columnName?: string; normalizeTransformRecord?: Record<string, number[]>; dependentTableConfigs?: unknown };
const outputsOf = (op: SavedOperation) => op.allColumnNames ?? (op.columnName ? [op.columnName] : []);

async function sourceFor(app: DataProDesktop, targetId: string, source: string, related: string[]) {
  const { id } = await resolveTableId(app, source);
  if (id === targetId || related.includes(id)) throw new Error("The source would create a circular table dependency.");
  return { id, columns: (await app.columns("", id)).map((c) => c.name) };
}

async function validateExpression(app: DataProDesktop, tableId: string, expr: string) {
  try {
    await app.request("/api/v1/g/table/column/validate2", { body: { tableId, expr } });
  } catch (e) {
    // DataPro 4.6 (DataPro Web) checks only conditions with validate2; formulas go to validate.
    if (!/Invalid condition/i.test((e as Error).message)) throw e;
    await app.request("/api/v1/g/table/column/validate", { body: { tableId, expr } });
  }
}

interface ModelInfo { id: string; name: string; modelType?: string; variables?: string[]; responses?: string[] }
async function savedModels(app: DataProDesktop): Promise<ModelInfo[]> {
  const r = await app.request("/api/v1/g/stats/models/list");
  return (Array.isArray(r) ? r : r.data).map((m: ModelInfo) => ({
    id: m.id, name: m.name, modelType: m.modelType, variables: m.variables ?? [], responses: m.responses ?? [],
  }));
}

export async function changeColumns(app: DataProDesktop, target: string, op: Operation, confirm: boolean) {
  if (op.kind === "models") return { status: "ok", models: await savedModels(app) };
  const t = await resolveTableId(app, target);
  const id = t.id;
  const table = { id, name: t.tableName };
  const available = (await app.columns("", id)).map((c) => c.name);
  const before = await app.totalRows("", id);
  const opsResult = await app.request("/api/v1/g/table/column/list", { query: { tableId: id } });
  const operations: SavedOperation[] = Array.isArray(opsResult) ? opsResult : opsResult.data;
  const derived = operations.flatMap(outputsOf);
  const reserved = [...available, ...derived];
  let command: AddCommand | undefined;
  let outputs: string[] = [];
  let removed: string[] = [];
  let expectedRows: number | undefined = before;

  if (op.kind === "rename" || op.kind === "delete") {
    removed = op.kind === "rename" ? [op.column] : op.columns;
    unique(removed, "column");
    requireColumns(available, removed);
    const owners = operations.filter((o) => outputsOf(o).some((c) => removed.includes(c)));
    if (op.kind === "rename") {
      outputs = newNames(reserved, [op.name]);
      if (owners.length) throw new Error("Table Process can rename source columns. Recreate the derived column under the desired name.");
      await processSourceColumns(app, id, { type: "rename_column", oldName: op.column, newName: op.name });
    } else {
      if (!confirm) return { status: "confirmation_required", table, columns: removed, message: "Ask the user before deleting these columns, then call again with confirm: true." };
      if (removed.length === available.length) throw new Error("Keep at least one column in the table.");
      if (owners.length) {
        const owned = outputsOf(owners[0]);
        if (owners.length !== 1 || removed.length !== owned.length || !owned.every((c) => removed.includes(c)))
          throw new Error("To remove a derived operation, specify all and only the columns produced by that operation.");
        if (owners[0].dependentTableConfigs) throw new Error("This operation also brought in rows. Removing it would delete those rows.");
        await app.run(`${assertEditable}
          const result = await $cb("report/deleteColumn", {data: {tableId: arg.id, operationId: arg.operationId}});
          if (result?.data?.code) throw new Error(result.data.message);
          await $header.handleRebuild({dataSource: {id: table.id, tableName: table.tableName, sourceType: table.sourceType}, operationId: arg.operationId, changeColumns: arg.columns});
          await $wait();
        `, { id, operationId: owners[0].operationId, columns: removed });
      } else await processSourceColumns(app, id, { type: "exclude_columns", excludeColumns: removed });
    }
  } else if (op.kind === "bring_columns" || op.kind === "bring_rows") {
    const relations = await app.request("/api/v1/g/table/getRelationalTablesOnly", { query: { tableId: id } });
    const related = Array.isArray(relations) ? relations : relations.data;
    if (op.kind === "bring_columns") {
      const source = await sourceFor(app, id, op.source, related);
      requireColumns(available, op.on.map((m) => m.left));
      requireColumns(source.columns, [...op.on.map((m) => m.right), ...op.columns.map((c) => c.column)]);
      outputs = newNames(reserved, op.columns.map((c) => c.name));
      const data = { tableId: id, dependentTableId: source.id, multiColumnNames: outputs,
        columnMatchingList: op.on.map((m) => ({ ...m, matchType: 1 })),
        bringColumnList: op.columns.map((c) => ({ columnName: c.column, newColName: c.name, fillValue: c.fill ?? "" })) };
      command = { action: "report/addBringColumns", columnType: "BringCols", payload: { data }, outputs };
      expectedRows = undefined; // Nonunique join keys can expand the target.
    } else {
      const dependentTableConfigs = [];
      for (const item of op.sources) {
        const s = await sourceFor(app, id, item.table, related);
        const mappings = bringRowsMapping(available, s.columns, item.columns);
        dependentTableConfigs.push({ dependentTableId: s.id, columnMappingList: mappings });
        outputs.push(...mappings.map((m) => m.outputColumn).filter(Boolean));
        expectedRows += await app.totalRows("", s.id);
      }
      unique(dependentTableConfigs.map((s) => s.dependentTableId), "bring table");
      outputs = newNames(reserved, [...new Set(outputs)]);
      command = { action: "report/addBringRows", columnType: "BringRows", payload: { data: { tableId: id, dependentTableConfigs } }, outputs };
    }
  } else if (op.kind === "model") {
    const matches = (await savedModels(app)).filter((m) => m.id === op.model || m.name === op.model);
    if (matches.length !== 1) throw new Error("Choose an existing saved model by its unique name or id. Use kind models to list them.");
    const model = matches[0];
    const inputsMap = Object.fromEntries((model.variables ?? []).map((v) => [v, op.inputs?.[v] ?? v]));
    requireColumns(available, Object.values(inputsMap));
    requireColumns(model.variables ?? [], Object.keys(op.inputs ?? {}));
    const responseNames = (model.responses ?? []).map((s) => s + "_predict");
    requireColumns(responseNames, Object.keys(op.outputs ?? {}));
    newNames(reserved, responseNames.map((n) => op.outputs?.[n] ?? n));
    command = { action: "modelManagement/insertColumnsByModels", columnType: "by_models", outputs: [],
      payload: { tableId: id, data: { modelId: model.id, inputsMap, responsesMap: op.outputs ?? {}, displayNameList: available } } };
  } else {
    outputs = newNames(reserved, [op.name]);
    if (op.kind === "formula") {
      await validateExpression(app, id, op.expression);
      command = { action: "report/addColumn", columnType: "Add", outputs,
        payload: { data: { tableId: id, expr: op.expression, columnName: op.name, operation: "add", annotation: "", display: false } } };
    } else if (op.kind === "normalize") {
      requireColumns(available, [op.column]);
      if (op.parameters && op.method !== "boxcox") throw new Error("Explicit parameters apply only to the forward Box-Cox transform.");
      let params: Record<string, number>;
      if (op.method.endsWith("_inv")) {
        const record = operations.find((o) => o.columnName === op.column)?.normalizeTransformRecord;
        const keys = op.method === "boxcox_inv" ? ["lambda1", "lambda2"] : ["xi", "delta", "gamma", "lambda"];
        if (!keys.every((k) => record?.[k]?.length === 1 && Number.isFinite(record[k][0]))) throw new Error("The source column has no matching saved forward-transform parameters.");
        params = Object.fromEntries(keys.map((k) => [k, record![k][0]]));
      } else if (op.parameters) params = op.parameters;
      else {
        const fit = await app.run("return $s.dispatch('report/runNormalizedTransform',arg);", { tableId: id, variable: op.column, method: op.method, filters: [] });
        if (!fit?.success || !fit.params) throw new Error(fit?.message || "DataPro could not fit the transform.");
        params = fit.params;
      }
      command = { action: "report/addNormalizedTransformColumn", columnType: "normalize_transform", outputs,
        payload: { tableId: id, valueColumn: op.column, method: op.method, columnName: op.name, params } };
    } else {
      const data = groupingPayload(op, available);
      for (const g of data.exprGroupSettings) await validateExpression(app, id, g.expr);
      command = { action: "report/addDataSplit", columnType: "DataSplit", outputs, payload: { tableId: id, data } };
    }
  }

  if (command) outputs = await addOperation(app, id, command);
  const columns = (await app.columns("", id)).map((c) => c.name);
  const after = await app.totalRows("", id);
  const verified = outputs.every((n) => columns.includes(n)) && removed.every((n) => !columns.includes(n))
    && (op.kind !== "model" || outputs.length > 0) && (expectedRows === undefined || expectedRows === after);
  const sample = outputs.length ? outputs.filter((n) => columns.includes(n)) : op.kind === "bring_rows" ? columns.slice(0, 10) : [];
  const start = op.kind === "bring_rows" ? before : 0;
  const count = Math.min(10, after - start);
  const preview = sample.length && count > 0 ? await app.readRange("", id, sample.slice(0, 20), start, count) : {};
  return { status: verified ? "ok" : "check_failed", table, rows_before: before, rows_after: after, added: outputs, removed, preview };
}
