import { stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { z } from "zod";
import type { DataProDesktop } from "./app.js";

const name = z.string().trim().min(1);
const fileName = name.refine((s) => {
  const compact = s.replace(/\s/g, "");
  return compact.length <= 225 && !/[\\%=?:*"<>|]|\/{2}|\/$|^\//.test(compact);
}, "Choose a DataPro name within 225 non-space characters, without reserved characters.");
const scalar = z.union([z.string(), z.number()]);
const parameter = z.strictObject({ name, type: z.enum(["number", "integer", "string", "file", "table"]), value: scalar });
const outputs = z.array(z.strictObject({ name, table: fileName })).min(1);
export const scriptsInput = {
  operation: z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("list") }),
    z.strictObject({
      action: z.literal("create"), name: fileName, language: z.enum(["python", "r"]), source: z.string().min(1),
      inputs: z.array(parameter).default([]), outputs,
    }),
    z.strictObject({
      action: z.literal("run"), script: name, inputs: z.record(name, scalar).optional(),
      outputs: z.record(name, fileName).optional().describe("Output parameter to new table name. Unspecified names use the saved settings."),
      sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
      confirm: z.boolean().optional().describe("After the user agrees to run this trusted native Python/R script, pass its current sha256 and confirm true."),
    }),
    z.strictObject({ action: z.literal("delete"), script: name, confirm: z.boolean().optional() }),
  ]),
};

type Operation = z.infer<typeof scriptsInput.operation>;
type Input = z.infer<typeof parameter>;
interface Table { id: string; name: string; alias?: string }
interface Script {
  id: string; name: string; language: string; sha256: string;
  inputs: { name: string; type: string }[];
  outputs: { name: string; table: string }[];
}

function distinct(values: string[], label: string) {
  if (new Set(values).size !== values.length) throw new Error(`Duplicate ${label}.`);
}

export function scriptOutputNames(specs: Script["outputs"], overrides: Record<string, string>, tables: Table[]) {
  for (const n of Object.keys(overrides)) if (!specs.some((s) => s.name === n)) throw new Error(`Unknown output parameter "${n}".`);
  const names = specs.map((s) => ({ name: s.name, value: fileName.parse(Object.hasOwn(overrides, s.name) ? overrides[s.name] : s.table), type: "table", description: "" }));
  if (!names.length) throw new Error("The script must declare an output table.");
  distinct(names.map((o) => o.name), "output parameter");
  distinct(names.map((o) => o.value.toLowerCase()), "output table name");
  const used = new Set(tables.flatMap((t) => [t.name.toLowerCase(), t.alias?.toLowerCase()]));
  for (const o of names) if (used.has(o.value.toLowerCase())) throw new Error(`Table "${o.value}" already exists. Choose a new output table name.`);
  return names;
}

export async function scriptInputValue(input: Input, tables: Table[]) {
  const base = { name: input.name, type: input.type, description: "" };
  if (input.type === "number" || input.type === "integer") {
    const n = typeof input.value === "number" ? input.value : input.value.trim() === "" ? NaN : Number(input.value);
    if (!Number.isFinite(n) || (input.type === "integer" && !Number.isSafeInteger(n))) throw new Error(`Expected ${input.type} for "${input.name}".`);
    return { ...base, value: n };
  }
  if (typeof input.value !== "string") throw new Error(`Expected ${input.type} for "${input.name}".`);
  if (input.type === "table") {
    const matches = tables.filter((t) => t.id === input.value || t.name === input.value || t.alias === input.value);
    if (matches.length !== 1) throw new Error(`Input "${input.name}" requires one open table. Use its id to resolve an ambiguous name.`);
    return { ...base, value: matches[0].name, tableId: matches[0].id };
  }
  if (input.type === "file") {
    if (!isAbsolute(input.value) || !(await stat(input.value).catch(() => null))?.isFile())
      throw new Error(`Input "${input.name}" requires an existing absolute file path.`);
    return { ...base, value: input.value, fileUri: input.value };
  }
  return { ...base, value: input.value };
}

// Keep the script text and its saved example input values inside the DataPro page. Only
// identifiers, parameter types, declared output names and the reviewed digest cross MCP.
const library = `
  const scripts = async () => {
    const all = [];
    for (let page = 1;; page++) {
      const r = await $s.dispatch("report/getAllOrSearchScripts", {page, size: 100, name: ""});
      if (!Array.isArray(r?.list)) throw new Error("DataPro's Local Script Library is unavailable.");
      all.push(...r.list);
      if (!r.list.length || all.length >= r.total || r.list.length < 100) return all;
    }
  };
  const findScript = async (name) => {
    const list = await scripts();
    const exactId = list.find((s) => s.uuid === name);
    if (exactId) return exactId;
    const byName = list.filter((s) => s.name === name);
    if (byName.length !== 1) throw new Error("Choose a script from the local library by its unique name or id.");
    return byName[0];
  };
  const metadata = async (script) => {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(script.script));
    return {id: script.uuid, name: script.name, language: script.language, sha256: Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2,"0")).join(""),
      inputs: (script.inputs || []).map((p) => ({name: p.name, type: p.type})),
      outputs: (script.outputs || []).map((p) => ({name: p.name, table: p.value}))};
  };
  const freshTables = async () => {
    await $s.dispatch("report/getAllTables");
    return $s.state.report.tableList;
  };
`;

export async function desktopScripts(app: DataProDesktop, args: { operation: Operation }) {
  const op = args.operation;
  await app.connect();
  if (op.action === "list") return { status: "ok", scripts: await app.run<Script[]>(library + "return Promise.all((await scripts()).map(metadata));") };
  const tableList = async () => (await app.listTables("")).map((t) => ({ id: t.id, name: t.tableName, alias: "aliasName" in t && typeof t.aliasName === "string" ? t.aliasName : undefined }));
  if (op.action === "create") {
    distinct(op.inputs.map((p) => p.name), "input parameter");
    const tables = await tableList();
    const inputs = await Promise.all(op.inputs.map((p) => scriptInputValue(p, tables)));
    const outputList = scriptOutputNames(op.outputs, {}, []); // Saved examples do not create tables.
    const script = await app.run<Script>(library + `
      if ((await scripts()).some((s) => s.name.toLowerCase() === arg.name.toLowerCase())) throw new Error("A local script already has this name.");
      let saved;
      try { saved = await $s.dispatch("report/createAndEditScript", arg); } catch { throw new Error("DataPro could not save the local script."); }
      if (!saved?.uuid) throw new Error("DataPro did not return the saved script id.");
      return metadata(await findScript(saved.uuid));
    `, { name: op.name, language: op.language === "python" ? "Python" : "R", scriptType: op.language === "python" ? 0 : 1,
      script: op.source, inputs, outputs: outputList, uuid: "", description: "", createBy: "", embed: true });
    return { status: "ok", script };
  }
  const script = await app.run<Script>(library + "return metadata(await findScript(arg));", op.script);
  if (op.action === "delete") {
    if (!op.confirm) return { status: "confirmation_required", script, message: "Ask the user before deleting the saved script, then pass confirm true." };
    await app.run(library + `
      const entry = await findScript(arg.id);
      if ((await freshTables()).some((t) => t.sourceType === "from_script_v2" && t.scriptBO?.uuid === entry.uuid))
        throw new Error("The script generated tables still open in this workbook. Remove them with the user's agreement first.");
      await $s.dispatch("report/deleteScripte", entry.uuid);
      if ((await scripts()).some((s) => s.uuid === entry.uuid)) throw new Error("The script is still present after deletion.");
    `, { id: script.id });
    return { status: "ok", deleted: script.id };
  }

  const tables = await tableList();
  const outputList = scriptOutputNames(script.outputs, op.outputs ?? {}, tables);
  const inputSpec = new Map(script.inputs.map((p) => [p.name, p.type]));
  const overrides = [];
  for (const [key, value] of Object.entries(op.inputs ?? {})) {
    if (!inputSpec.has(key)) throw new Error(`Unknown script input "${key}".`);
    overrides.push(await scriptInputValue(parameter.parse({ name: key, type: inputSpec.get(key), value }), tables));
  }
  if (!op.confirm || !op.sha256) return { status: "confirmation_required", script, output_tables: outputList.map((o) => o.value),
    message: "The native Python/R interpreter runs this script with the Windows user's permissions. Ask the user to approve this trusted script and its side effects, then pass its sha256 and confirm true." };
  if (script.sha256 !== op.sha256) throw new Error("The saved script has changed. Review its current version before running it.");
  const created = await app.run<Table[]>(library + `
    const entry = await findScript(arg.id);
    const current = await metadata(entry);
    if (JSON.stringify(current) !== JSON.stringify(arg.script)) throw new Error("The script or its parameters changed before execution.");
    const before = await freshTables();
    const taken = new Set(before.flatMap((t) => [t.tableName,t.aliasName].filter(Boolean).map((n) => n.toLowerCase())));
    if (arg.outputList.some((p) => taken.has(p.value.toLowerCase()))) throw new Error("An output table name is already in use.");
    const resolved = new Map(arg.overrides.map((p) => [p.name,p]));
    const inputs = (entry.inputs || []).map((p) => ({...p,...(resolved.get(p.name) || {})}));
    for (const p of inputs) {
      if (p.type === "table" && !before.some((t) => t.id === p.tableId)) throw new Error("A script input table is no longer open.");
      if (p.type === "file" && !resolved.has(p.name)) throw new Error("Provide an explicit existing path for file input " + p.name + ".");
      if (!["table","file","number","integer","string"].includes(p.type)) throw new Error("Unsupported script input type: " + p.type);
      if (["number","integer"].includes(p.type) && (p.value == null || String(p.value).trim() === "" || !Number.isFinite(Number(p.value)) || (p.type === "integer" && !Number.isSafeInteger(Number(p.value))))) throw new Error("Invalid numeric script input " + p.name);
    }
    const scriptBO = {uuid:entry.uuid, name:entry.name, script:entry.script, scriptType:entry.scriptType, language:entry.language, version:entry.version,
      createBy:entry.createBy,updateAt:entry.updateAt,description:entry.description,inputs,outputs:arg.outputList};
    const existing = new Set(before.map((t) => t.id));
    let result;
    try { result = await $s.dispatch("report/createOrEdit", {postData:{type:"from_script_v2",tableName:entry.name,tableId:"",embed:true,scriptBO}}); }
    catch { throw new Error("DataPro could not run the saved script. Check the configured interpreter, script inputs and declared DataFrame outputs."); }
    if (!Array.isArray(result) || !result.length || result.some((t) => !t?.id || existing.has(t.id))) throw new Error("DataPro did not return new output tables.");
    await $header.addTransformTableOk_V2(result,{isFromCreateRunScript:false});
    const ids = result.map((t) => t.id);
    for (const id of ids) await $cb("report/updateLinkTables",{tableId:id,data:{linkedIds:ids}});
    await $wait();
    return result.map((t) => ({id:t.id,name:t.tableName}));
  `, { id: script.id, script, outputList, overrides });
  const result: {id: string; name: string; rows: number; columns: string[]}[] = [];
  for (const t of created) result.push({ ...t, rows: await app.totalRows("", t.id), columns: (await app.columns("", t.id)).map((c) => c.name) });
  const ok = result.length === outputList.length && outputList.every((p) => result.some((t) => t.name === p.value));
  return { status: ok ? "ok" : "check_failed", script, tables: result };
}
