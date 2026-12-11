import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, isAbsolute, join, resolve } from "node:path";
import type { DataProDesktop } from "../desktop/app.js";
import { chartCatalogDetail, chartCatalogSummary, createChart, deleteSheet, findChart, listSheets, renameSheet, renderSheet, summarizePlotData, type Rendered } from "../desktop/charts.js";
import { userStateDir } from "../util/platform.js";
import type { ToolResult } from "./runtime.js";

/** Batch 3 tools: DataPro Desktop charts as sheets, with the data DataPro plotted and an off-screen picture. */

const stamp = () => new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15);
const safe = (s: string) => s.replace(/[^\w.-]+/g, "_").slice(0, 60);

export async function desktopChartCatalog(args: { chart?: string }): Promise<ToolResult> {
  if (args.chart) return { status: "ok", chart: chartCatalogDetail(args.chart) };
  return {
    status: "ok",
    charts: chartCatalogSummary(),
    note: "Ask again with chart: <key> for each role's meaning. Roles take column names; aggregated roles take \"Mean(col)\", \"Median(col)\", \"Count(col)\"… Short role names: x, y, y2, z, color, symbol, size, rows, columns, pages.",
  };
}

/** Picture of a drawn sheet plus what DataPro plotted, saved to files. */
export async function finish(app: DataProDesktop, r: Rendered, picturePath?: string): Promise<{ result: ToolResult; png: Buffer | null }> {
  let png: Buffer | null = null;
  let picture: string | null = null;
  if (r.rect) {
    png = await app.capture(r.rect);
    picture = picturePath ? (isAbsolute(picturePath) ? picturePath : resolve(picturePath)) : join(userStateDir(), "captures", `chart-${safe(r.sheet.name)}-${stamp()}-${randomUUID()}.png`);
    mkdirSync(dirname(picture), { recursive: true });
    writeFileSync(picture, png, { flag: "wx" });
  }
  let dataPath: string | null = null;
  if (r.data) {
    dataPath = join(userStateDir(), "desktop-charts", `${safe(r.sheet.name)}-${stamp()}-${randomUUID()}.json`);
    mkdirSync(dirname(dataPath), { recursive: true });
    writeFileSync(dataPath, r.data, { encoding: "utf8", flag: "wx" });
  }
  const chart = r.sheet.chart ? (() => { try { return findChart(r.sheet.chart!); } catch { return null; } })() : null;
  const drawn = !r.error && !r.still_drawing && !!r.data && r.data !== "{}";
  return {
    png,
    result: {
      status: "ok",
      sheet: r.sheet,
      drawn,
      ...(r.error ? { problem: r.error } : {}),
      ...(r.still_drawing ? { still_drawing: true, still_drawing_note: "DataPro was still drawing when the picture was taken; ask for the sheet's picture again later." } : {}),
      ...(chart && chart.status !== "verified" ? { chart_status: chart.status } : {}),
      plotted: summarizePlotData(r.data),
      axis_ranges: r.ranges,
      legend: r.legend?.length ? r.legend : undefined,
      picture_path: picture,
      data_path: dataPath,
      draw_ms: r.rendered_ms,
      note: "Drawn by DataPro in its own window (shown on the sheet's tab, not brought to the front); the picture is taken from the app, not the screen. The sheet is part of the workbook until deleted.",
    },
  };
}

/** Pictures never replace a file; say so before drawing anything. */
function refuseExisting(path?: string) {
  if (path && existsSync(isAbsolute(path) ? path : resolve(path))) throw new Error(`A file already exists at ${path}. Give a new picture_path.`);
}

export async function desktopChart(
  app: DataProDesktop,
  args: { table: string; chart: string; roles: Record<string, any>; sheet_name?: string; settings?: Record<string, unknown>; timeout_seconds?: number; picture_path?: string },
) {
  refuseExisting(args.picture_path);
  const r = await createChart(app, args);
  return finish(app, r, args.picture_path);
}

export async function desktopSheets(
  app: DataProDesktop,
  args: { action: "list" | "picture" | "rename" | "delete"; sheet?: string; new_name?: string; confirm?: boolean; picture_path?: string; timeout_seconds?: number },
): Promise<{ result: ToolResult; png: Buffer | null }> {
  if (args.action === "list") return { png: null, result: { status: "ok", sheets: await listSheets(app) } };
  if (!args.sheet) throw new Error("Say which sheet (name or id).");
  if (args.action === "picture") refuseExisting(args.picture_path);
  if (args.action === "picture") return finish(app, await renderSheet(app, args.sheet, args.timeout_seconds ?? 30), args.picture_path);
  if (args.action === "rename") {
    if (!args.new_name) throw new Error("Give new_name.");
    return { png: null, result: { status: "ok", sheet: await renameSheet(app, args.sheet, args.new_name) } };
  }
  if (!args.confirm) return { png: null, result: { status: "confirmation_required", message: `Deleting sheet "${args.sheet}" removes it from the workbook. Ask the user, then call again with confirm: true.` } };
  return { png: null, result: { status: "ok", deleted: await deleteSheet(app, args.sheet) } };
}
