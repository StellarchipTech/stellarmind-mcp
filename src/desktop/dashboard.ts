import { randomUUID } from "node:crypto";
import { listSheets } from "./charts.js";
import { resolveTableId, type Desktop } from "./data.js";

export type DashboardLayout = "grid" | "side_by_side" | "stacked";
export type DashboardSource = { kind: "table" | "sheet"; id: string; name: string; type?: number };
type Sheet = Awaited<ReturnType<typeof listSheets>>[number];

export function matchSheet(sheets: Sheet[], ref: string): Sheet {
  const exact = sheets.find(s => s.id === ref);
  if (exact) return exact;
  const matches = sheets.filter(s => s.name.toLowerCase() === ref.toLowerCase());
  if (matches.length !== 1) throw new Error(matches.length ? `Ambiguous sheet name "${ref}". Use the sheet ID.` : `No sheet named "${ref}" in the open workbook.`);
  return matches[0];
}

export function dashboardBlocks(sources: DashboardSource[], layout: DashboardLayout) {
  if (!sources.length || new Set(sources.map(s => s.id)).size !== sources.length) throw new Error("Choose distinct dashboard sources.");
  const ncols = layout === "grid" ? Math.ceil(Math.sqrt(sources.length)) : layout === "stacked" ? 1 : sources.length;
  const rows = Math.ceil(sources.length / ncols);
  return sources.map((s, i) => {
    const row = Math.floor(i / ncols);
    const width = 32 / Math.min(ncols, sources.length - row * ncols);
    return { id: randomUUID(), key: s.id, label: s.name, width, height: 32 / rows, left: (i % ncols) * width, top: row * 32 / rows,
      ...(s.kind === "table" ? { tableName: s.name } : { name: s.name, chartType: s.type }) };
  });
}

// Sheet types omitted by the 4.3 dashboard's Analysis Tree. Later versions expose
// their own list through the dashboard component once mounted.
const EXCLUDED = new Set([141, 211, 234, 246, 262, 270, 271, 277, 286, 287, 288, 289, 291, 292, 293, 294, 295, 296, 297, 300]);

export async function createDashboard(app: Desktop, name: string, blocks: ({sheet:string}|{table:string})[], layout: DashboardLayout) {
  const sheets = await listSheets(app);
  const sources = await Promise.all(blocks.map(async (block): Promise<DashboardSource> => {
    if ("sheet" in block) {
      const s = matchSheet(sheets, block.sheet);
      if (EXCLUDED.has(s.type)) throw new Error(`DataPro's dashboard does not support "${s.name}" (sheet type ${s.type}).`);
      return { kind: "sheet", id: s.id, name: s.name, type: s.type };
    }
    const t = await resolveTableId(app, block.table);
    return { kind: "table", id: t.id, name: t.aliasName || t.tableName };
  }));
  const layouts = dashboardBlocks(sources, layout);
  const sheet = await app.run<{id:string;name:string;type:number}>(`
    const R = $s.state.report;
    const type = $header.reverTypeObj.dashboard ?? 300;
    const id = arg.id, name = arg.name;
    const reservations = $header.__mcpDashboardNames ??= new Set();
    const key = name.toLowerCase();
    if (reservations.has(key)) throw new Error("Dashboard creation is already in progress: " + name);
    reservations.add(key);
    try {
      await $cb("report/getSheetList", {});
      if (R.sheetList.some(s => s.name.toLowerCase() === key)) throw new Error("A sheet already has that name: " + name);
      await $cb("report/addSheet", { type, sheetName: name, sheetId: id });
      $header.updateWorkspaceChange(true);
      const content = JSON.stringify({ chartType: "dashboard", version: R.version, layoutLists: arg.layouts, settingValues: {} });
      await $cb("report/updateSheetData", { sheetId: id, type, name, content });
      await $cb("report/getSheetList", {});
      const read = await $cb("report/getSheetData", { sheetId: id });
      const record = read.data?.data ?? read.data;
      const saved = typeof record.content === "string" ? JSON.parse(record.content) : record.content;
      if (saved?.layoutLists?.length !== arg.layouts.length || saved.layoutLists.some((b, i) => b.key !== arg.layouts[i].key)) {
        throw new Error("DataPro did not return the requested dashboard layout.");
      }
      return {id, name, type};
    } finally { reservations.delete(key); }`, { id: randomUUID(), name, layouts });
  return { sheet, blocks: sources.map((s,i) => ({ kind: s.kind, source_id: s.id, name: s.name,
    left: layouts[i].left, top: layouts[i].top, width: layouts[i].width, height: layouts[i].height })) };
}
