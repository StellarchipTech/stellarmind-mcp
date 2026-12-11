import { z } from "zod";
import type { DataProDesktop } from "./app.js";
import { localProfile, snippetSettings, cpftSettings, stdfSettings } from "./config-profiles.js";

const name = z.string().trim().min(1);
const positive = z.number().positive();
const integer = z.number().int();
const drawing = z.strictObject({
  diameter: z.number().min(10), margin: z.number().nonnegative(), dieWidth: positive, dieHeight: positive,
  reticleX: integer.positive(), reticleY: integer.positive(), centerX: integer, centerY: integer,
  notch: integer.min(1).max(4), xpositive: integer.min(1).max(2), ypositive: integer.min(1).max(2),
  offsetBy: integer.min(1).max(2), retOffsetX: integer, retOffsetY: integer, dieOffsetX: z.number(), dieOffsetY: z.number(),
  rectOffsetXInMM: z.number(), rectOffsetYInMM: z.number(), scribeLineX: z.number().nonnegative(), scribeLineY: z.number().nonnegative(),
}).partial();
const kind = z.enum(["wafer","zone","color","snippet","stdf","cpft"]);
const color = z.string().regex(/^(#[\da-f]{3,8}|rgba?\([\d., %]+\))$/i);
const settings = z.discriminatedUnion("kind", [
  z.strictObject({kind:z.literal("wafer"), geometry:drawing}),
  z.strictObject({kind:z.literal("zone"), wafer:name, dies:z.array(z.strictObject({x:integer,y:integer,zone:name})).min(1), colors:z.record(name,color).optional()}),
  z.strictObject({kind:z.literal("color"), color_by:z.enum(["Percentile","Value","ActualValue","LogValue"]), mode:z.enum(["Gradient","Segments"]), stops:z.array(z.strictObject({ratio:z.number(),color})).min(2)}),
  snippetSettings, cpftSettings, stdfSettings,
]);
export const configInput = { operation:z.discriminatedUnion("action", [
  z.strictObject({action:z.literal("list"),kind}),
  z.strictObject({action:z.literal("get"),kind,config:name}),
  z.strictObject({action:z.literal("save"),name,settings,overwrite:z.boolean().optional()}),
  z.strictObject({action:z.literal("delete"),kind,config:name,confirm:z.boolean().optional()}),
]) };

const actions = {
  wafer: ["config/getConfigurationWaferList","config/addWaferConfig","config/editConfigurationWafer","config/deleteConfigurationWafer"],
  zone: ["config/getWaferZoneList","config/addWaferZoneConfig","config/updateWaferZoneConfig","config/deleteWaferZoneConfig"],
  color: ["report/getColorMapConfigList","report/addColorMapConfig","report/updateColorMapConfig","report/deleteColorMapConfig"],
};

export async function desktopConfiguration(app: DataProDesktop, args: z.infer<z.ZodObject<typeof configInput>>) {
  const op = args.operation;
  const family = op.action === "save" ? op.settings.kind : op.kind;
  if (["snippet","cpft","stdf"].includes(family)) return localProfile(app,op,family);
  return app.run(`
    const {op, family, actions, fields} = arg;
    const list = async kind => {
      const res = await $cb(actions[kind][0], {});
      const list = res?.data?.data ?? res?.data ?? res;
      if (!Array.isArray(list)) throw new Error("DataPro did not return its " + kind + " configurations.");
      return list;
    };
    const info = c => ({id:c.id, name:c.name});
    const details = c => {
      const out = info(c);
      if (family === "wafer") out.geometry = Object.fromEntries(fields.filter(k => c[k] !== undefined).map(k => [k,c[k]]));
      if (family === "zone") Object.assign(out,{wafer:c.waferConfig, dies:c.dies, colors:c.zoneColorConfig});
      if (family === "color") out.settings = typeof c.settings === "string" ? JSON.parse(c.settings) : c.settings;
      return out;
    };
    // Serialize edits across clients using this renderer, including the existence check.
    const locks = $header.__mcpConfigLocks || ($header.__mcpConfigLocks = new Set());
    if (locks.has(family)) throw new Error("A configuration change is in progress. Retry when it finishes.");
    locks.add(family);
    try {
      const rows = await list(family);
      if (op.action === "list") return {status:"ok", configs:rows.map(info)};
      const key = op.config ?? op.name;
      const current = rows.find(c => c.id === key || c.name.toLowerCase() === key.toLowerCase());
      if (op.action !== "save" && !current) throw new Error("Unknown " + family + " configuration: " + key);
      if (op.action === "get") return {status:"ok", config:details(current)};
      if (op.action === "delete") {
        if (!op.confirm) return {status:"confirmation_required",config:info(current)};
        if (family === "wafer" && (await list("zone")).some(z => z.waferConfig === current.id)) throw new Error("A wafer zone uses this configuration.");
        await $cb(actions[family][3], family === "zone" ? {data:{id:current.id}} : {id:current.id});
      } else {
        if (current && !op.overwrite) return {status:"exists",config:info(current)};
        const s = op.settings;
        let data = {name:op.name};
        if (family === "wafer") {
          Object.assign(data, current || {}, s.geometry);
          if ((data.margin ?? 3) > (data.diameter ?? 300)/2) throw new Error("Margin exceeds the wafer radius.");
        } else if (family === "zone") {
          const wafer = (await list("wafer")).find(c => c.name === s.wafer || c.id === s.wafer);
          if (!wafer) throw new Error("Unknown wafer configuration: " + s.wafer);
          if (new Set(s.dies.map(d=>d.x+","+d.y)).size !== s.dies.length) throw new Error("Duplicate die coordinate.");
          Object.assign(data,{id:current?.id ?? crypto.randomUUID(), waferConfig:wafer.id, dies:s.dies,zoneColorConfig:s.colors ?? {}});
        } else {
          if (new Set(s.stops.map(v=>v.ratio)).size !== s.stops.length) throw new Error("Duplicate color stop.");
          if (["Value","Percentile"].includes(s.color_by) && s.stops.some(v=>v.ratio<0 || v.ratio>100)) throw new Error("Percent and percentile stops must be within 0 to 100.");
          Object.assign(data,{id:current?.id ?? crypto.randomUUID(), settings:JSON.stringify({colorBy:s.color_by,colorMode:s.mode === "Segments" ? "Segements" : s.mode,colorList:s.stops})});
        }
        await $cb(actions[family][current ? 2 : 1], {data});
      }
      $s.commit("report/updateWorkspaceChange",true);
      const after = await list(family);
      const saved = after.find(c => current ? c.id === current.id : c.name === op.name);
      if (op.action === "delete" ? !!saved : !saved) throw new Error("Could not verify the configuration change.");
      return saved ? {status:"ok",config:details(saved)} : {status:"ok",deleted:info(current)};
    } finally { locks.delete(family); }
  `, {op, family, actions, fields:Object.keys(drawing.shape)});
}
