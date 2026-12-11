import { z } from "zod";
import type { DataProDesktop } from "./app.js";

const oneOrTwo = z.union([z.literal(1),z.literal(2)]);
export const snippetSettings = z.strictObject({kind:z.literal("snippet"),expression:z.string().trim().min(1)});
export const stdfSettings = z.strictObject({
  kind:z.literal("stdf"), paramDisplay:oneOrTwo, retestMerge:z.boolean(), isShowSTDFAnalysis:z.boolean(),
  tableTypes_new:z.strictObject({Raw_Data:z.array(z.literal([1,2,3,11])),Yield_Summary:z.array(z.literal([4,6,7,8])),Other:z.array(z.literal([9,10,14,15,16,17,19,21]))}),
});
export const cpftSettings = z.strictObject({
  kind:z.literal("cpft"), filetype:oneOrTwo.describe("1 Excel or 2 CSV"), tableTypes:z.array(oneOrTwo).min(1),
  isMergeFiles:z.boolean(), dataStartRows:z.string().regex(/^[1-9]\d*$/), sameParamMergeFlag:z.boolean(),
  headerRow:z.string().regex(/^[1-9]\d*$/).optional(), specHighRow:z.string().regex(/^[1-9]\d*$/).optional(),
  specLowRow:z.string().regex(/^[1-9]\d*$/).optional(), sheetNo:z.string().regex(/^[1-9]\d*$/).optional(),
});

/** The three Config dialogs use named Electron stores shared across workbooks. */
export async function localProfile(app: DataProDesktop, op: {action:string; name?:string; config?:string; settings?:object; confirm?:boolean; overwrite?:boolean}, kind:string) {
  return app.run(`
    const {op,kind,fields} = arg;
    const store = window.$DEPlotTable.utils;
    const opts = {storeName: {snippet:"function snippet",stdf:"STDFLoaderConfig",cpft:"CPFTConfig"}[kind]};
    const key = "functionSnippet";
    const all = () => {
      if (kind === "snippet") return (store.storeGetData(key,opts)||[]).map(s => ({id:s.n,name:s.n,expression:s.s}));
      return Object.entries(store.storeGetAllData(opts)||{}).map(([id,row]) => ({id,name: kind === "cpft" ? row.name || id : id, row}));
    };
    const info = p => ({id:p.id,name:p.name});
    const detail = p => kind === "snippet" ? {...info(p),expression:p.expression} :
      {...info(p), settings:Object.fromEntries(fields.filter(k => k in p.row).map(k => [k,p.row[k]]))};
    const rows = all();
    if (op.action === "list") return {status:"ok", configs:rows.map(info)};
    const ref = op.config ?? op.name;
    const p = rows.find(p=> (op.action !== "save" && p.id === ref) || p.name.toLowerCase() === ref.toLowerCase());
    if (!p && op.action !== "save") throw new Error("Unknown configuration: "+ref);
    if (op.action === "get") return {status:"ok",config:detail(p)};
    if (op.action === "delete" && !op.confirm) return {status:"confirmation_required",config:info(p)};
    if (op.action === "save" && p && !op.overwrite) return {status:"exists",config:info(p)};
    if (kind === "snippet") {
      const data = rows.filter(v=>v!==p).map(v=>({n:v.name,s:v.expression}));
      if (op.action === "save") data.push({n:op.name,s:op.settings.expression});
      store.storeSetData(key,data,opts);
    } else {
      const id = p?.id ?? (kind === "stdf" ? ref : rows.length ? String(Math.max(1,...rows.map(p => Number(p.id)||1))+1) : "default");
      if (/[.\\\\]/.test(id) || ["__proto__","constructor","prototype"].includes(id)) throw new Error("Use a flat profile name.");
      if (op.action === "delete") store.storeDeleteData(id,opts);
      else {
        const {kind:ignored,...settings} = op.settings;
        const defaults = kind === "cpft" ? {name:ref,order:Math.max(0,...rows.map(p=>p.row.order||0))+1,dataMatchMode:"startRow"} :
          {ecidInfos:[],parsing:false,parsingLongData:false,useRetestConfig:false,tableParse:"selects"};
        store.storeSetData(id,{...defaults,...p?.row,...settings},opts);
      }
    }
    const result = all().find(v=>v.name.toLowerCase()===ref.toLowerCase() || (p && v.id === p.id));
    if (op.action === "delete" ? !!result : !result) throw new Error("Could not verify the saved configuration.");
    return result ? {status:"ok",config:detail(result)} : {status:"ok",deleted:info(p)};
  `, {op,kind,fields:Object.keys(kind === "stdf" ? stdfSettings.shape : cpftSettings.shape).filter(k=>k!=="kind")});
}
