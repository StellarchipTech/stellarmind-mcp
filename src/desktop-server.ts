#!/usr/bin/env node
/**
 * DataPro Desktop MCP server (stdio). Drives the APX-DataPro window the engineer has open: loads
 * data, reads and summarises tables, compares wafers with their peers, opens and saves workbooks.
 * stdout carries MCP messages only; diagnostics go to stderr.
 */
if (process.argv[2] === "--version") {
  const { PACKAGE_VERSION } = await import("./config.js");
  console.log(PACKAGE_VERSION);
  process.exit(0);
}
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { PACKAGE_VERSION } from "./config.js";
import { DataProDesktop } from "./desktop/app.js";
import { desktopAnalyze, desktopDescribeTable, desktopGuard, desktopImport, desktopOpenWorkbook, desktopReadRows, desktopSaveWorkbook, desktopStatus } from "./tools/desktop.js";
import type { ToolResult } from "./tools/runtime.js";
import { log } from "./util/log.js";


const INSTRUCTIONS = `DataPro Desktop (APX-DataPro on this PC): work in the DataPro window the user has open. Tables you load appear in that window.

- Start with datapro_desktop_status. If it says not_running, start DataPro with launch: true. If it says restart_required, ask the user to save their work and close DataPro Desktop themselves, then call it with launch: true. Never close DataPro yourself.
- datapro_desktop_import loads CSV files (file_paths) or a Stellarmind dataset (run_id from yms_get_yield) as a new table and verifies every cell against the source. DataPro never replaces an existing table: a duplicate name gets a suffix, which the result reports.
- datapro_desktop_read_rows and datapro_desktop_describe_table read values back from DataPro (summary statistics, optional group_by comparison).
- datapro_desktop_analyze(run_id) compares the run's investigated wafers with their same-lot peers from DataPro Desktop's values and cross-checks against the source. Afterwards report_create_pptx (Stellarmind Yield extension) can include {"section":"datapro_comparison","source":"desktop"}.
- Loaded tables stay unsaved until datapro_desktop_save_workbook. It never replaces an existing file unless the user agreed (overwrite: true).
- datapro_desktop_open_workbook stops with unsaved_changes if the open workbook has unsaved work. Ask the user whether to save first or to let DataPro ask them in its own dialog (if_unsaved: "ask_in_app"). Never discard their work.

This is DataPro Desktop, not DataPro Web. Use it only when the user asks for DataPro Desktop; never use it as a silent substitute for DataPro Web. Report what the tools return (verification counts, renamed tables, unsaved state).`;

const app = new DataProDesktop();
const server = new McpServer({ name: "datapro-desktop", version: PACKAGE_VERSION }, { instructions: INSTRUCTIONS });

function respond(name: string, run: () => Promise<ToolResult>) {
  return async () => {
    const t0 = Date.now();
    log("info", `tool ${name} start`);
    const result = await desktopGuard(run);
    log(result.status === "error" ? "error" : "info", `tool ${name} done`, { status: result.status, ms: Date.now() - t0, ...(result.status === "error" ? { message: result.message } : {}) });
    return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 1) }], isError: result.status === "error" };
  };
}

const table = z.string().describe("Table name as shown in DataPro's Data Tables list, or its id.");

server.registerTool(
  "datapro_desktop_status",
  {
    title: "DataPro Desktop status",
    description:
      "Whether DataPro Desktop is installed, running and connectable; the open workbook (path, unsaved changes) and its tables with row and column counts. launch: true starts DataPro Desktop with the local connector when it is not running; a copy already running without the connector is never closed (status restart_required).",
    inputSchema: { launch: z.boolean().optional().describe("Start DataPro Desktop if it is not running.") },
  },
  (a) => respond("datapro_desktop_status", () => desktopStatus(app, a))(),
);

server.registerTool(
  "datapro_desktop_import",
  {
    title: "Load data into DataPro Desktop",
    description:
      "Load data into the open DataPro Desktop workbook as a new table, the way DataPro's own CSV import does, then verify it against the source by reading it back: row count, column names and every cell. " +
      "Either file_paths (one or more CSV files with the same header, loaded as one table) or run_id / dataset_id (a Stellarmind dataset from yms_get_yield; adds the yield-specific checks and records the import in the run). " +
      "A retry for the same run reuses the verified table if it is still open. The table is unsaved until datapro_desktop_save_workbook.",
    inputSchema: {
      file_paths: z.array(z.string()).min(1).max(50).optional().describe("Absolute paths of CSV files to load as one table."),
      run_id: z.string().optional(),
      dataset_id: z.string().optional(),
      table_name: z.string().optional().describe("Table name to show in DataPro; default the file name (or SM_<product>_<dataset_id> for a run)."),
    },
  },
  (a) => respond("datapro_desktop_import", () => desktopImport(app, a))(),
);

server.registerTool(
  "datapro_desktop_read_rows",
  {
    title: "Read rows from a DataPro Desktop table",
    description: "Read up to 200 rows (optionally selected columns) from a table in the open DataPro Desktop workbook, starting at a row offset. Returns column types and the total row count.",
    inputSchema: { table, columns: z.array(z.string()).optional(), start: z.number().int().min(0).optional(), count: z.number().int().min(1).max(200).optional() },
  },
  (a) => respond("datapro_desktop_read_rows", () => desktopReadRows(app, a))(),
);

server.registerTool(
  "datapro_desktop_describe_table",
  {
    title: "Summarise a DataPro Desktop table",
    description:
      "Summary statistics computed from every row read back from DataPro Desktop: numeric columns (n, mean, sd, min, P05, median, P95, max), text columns (distinct values, most frequent). With group_by, the row count and mean/median of each numeric column per group (largest groups first).",
    inputSchema: { table, columns: z.array(z.string()).optional().describe("Default: every column."), group_by: z.string().optional(), max_groups: z.number().int().min(1).max(200).optional() },
  },
  (a) => respond("datapro_desktop_describe_table", () => desktopDescribeTable(app, a))(),
);

server.registerTool(
  "datapro_desktop_analyze",
  {
    title: "Compare wafers with lot peers in DataPro Desktop",
    description:
      "For a run imported with datapro_desktop_import: default preset fail_bins_vs_lot_peers compares the investigated wafers with the other wafers of their lot, per stage (yield gap and fail-bin excess pp), from values read back from DataPro Desktop, and cross-checks every number against the source dataset. Preset custom_compare compares numeric columns for a selection vs peers. Recorded in the run for the report's datapro_comparison section.",
    inputSchema: {
      run_id: z.string(),
      analysis_spec: z
        .union([
          z.object({ preset: z.literal("fail_bins_vs_lot_peers"), record_ids: z.array(z.string()).optional(), include_other_stages: z.boolean().optional(), top_bins: z.number().int().optional(), min_excess_pp: z.number().optional() }),
          z.object({
            preset: z.literal("custom_compare"),
            measures: z.array(z.string()).min(1),
            selection: z.object({ column: z.string(), values: z.array(z.string()).min(1) }),
            peers: z.union([z.object({ rule: z.literal("same_lot_same_stage") }), z.object({ rule: z.literal("same_stage") }), z.object({ rule: z.literal("values"), column: z.string(), values: z.array(z.string()) })]),
            split_by: z.string().optional(),
            statistic: z.enum(["mean", "median"]).optional(),
          }),
        ])
        .optional(),
    },
  },
  (a) => respond("datapro_desktop_analyze", () => desktopAnalyze(app, a as any))(),
);

server.registerTool(
  "datapro_desktop_open_workbook",
  {
    title: "Open a DataPro Desktop workbook",
    description:
      "Open a workbook file (.dgz, .dgx, .dgs) in the DataPro Desktop window. If the open workbook has unsaved changes it stops with unsaved_changes (default), or with if_unsaved: \"ask_in_app\" lets DataPro ask the user in its own Save / Don't save dialog. This tool never discards work.",
    inputSchema: { path: z.string().describe("Absolute path of the workbook file."), if_unsaved: z.enum(["stop", "ask_in_app"]).optional() },
  },
  (a) => respond("datapro_desktop_open_workbook", () => desktopOpenWorkbook(app, a))(),
);

server.registerTool(
  "datapro_desktop_save_workbook",
  {
    title: "Save the DataPro Desktop workbook",
    description:
      "Save the open workbook, with its tables' data embedded, to path (.dgz), or to its current file. Never replaces an existing file, including the open workbook's own file, unless overwrite is true after the user agreed. Checks that the file was written and the window shows no unsaved changes.",
    inputSchema: { path: z.string().optional().describe("Absolute .dgz path; default the workbook's current file."), overwrite: z.boolean().optional() },
  },
  (a) => respond("datapro_desktop_save_workbook", () => desktopSaveWorkbook(app, a))(),
);

async function shutdown(code = 0) {
  await app.close().catch(() => {});
  process.exit(code);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
process.stdin.on("close", () => void shutdown());
process.on("uncaughtException", (e) => log("error", "uncaught", { message: e.message }));
process.on("unhandledRejection", (e) => log("error", "unhandled rejection", { message: (e as Error)?.message ?? String(e) }));

await server.connect(new StdioServerTransport());
log("info", "datapro-desktop MCP server ready on stdio", { pid: process.pid, node: process.version });
