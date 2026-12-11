import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DataProDesktop } from "../desktop/app.js";
import type { RowSelection } from "../desktop/data.js";
import { catalogDetail, catalogSummary, runStatistic, shrink, STATS_CATALOG } from "../desktop/stats.js";
import { userStateDir } from "../util/platform.js";
import type { ToolResult } from "./runtime.js";

/** Batch 2 tools: DataPro Desktop's statistical analyses as numbers (nothing is added to the workbook). */

export async function desktopStatisticsCatalog(args: { analysis?: string; section?: string }): Promise<ToolResult> {
  if (args.analysis) return { status: "ok", analysis: catalogDetail(args.analysis) };
  const list = catalogSummary(args.section);
  const counts = STATS_CATALOG.reduce<Record<string, number>>((a, e) => ((a[e.status] = (a[e.status] ?? 0) + 1), a), {});
  return {
    status: "ok",
    analyses: list,
    counts,
    note: "Ask again with analysis: <key> for its parameters, an example and the result fields. status verified = ran on DataPro Desktop 4.3.2; app_error = DataPro itself fails on that build; unavailable = no compute call.",
  };
}

export async function desktopStatistics(
  app: DataProDesktop,
  args: { analysis: string; table?: string; params?: Record<string, unknown>; rows?: RowSelection },
): Promise<ToolResult> {
  const r = await runStatistic(app, args.analysis, args.table, args.params ?? {}, args.rows);
  const dir = join(userStateDir(), "desktop-stats");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${r.analysis.key}-${new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15)}-${Math.random().toString(36).slice(2, 6)}.json`);
  writeFileSync(file, JSON.stringify(r, null, 1), "utf8");
  const s = shrink(r.data);
  return {
    status: "ok",
    analysis: r.analysis,
    ...(r.table ? { table: r.table } : {}),
    rows_used: r.rows_used,
    inputs: r.inputs,
    ...(r.adjustments.length ? { adjustments: r.adjustments } : {}),
    result: s.value,
    ...(s.truncated ? { result_truncated: true } : {}),
    full_result_path: file,
    note: "Computed by DataPro Desktop's own statistics engine; nothing was added to the workbook.",
  };
}
