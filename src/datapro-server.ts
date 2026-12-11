/**
 * The DataPro MCP servers (stdio), one set of tools for two apps: DataPro Desktop (the APX-DataPro
 * window open on this PC) and DataPro Web (a workbook of the portal's DataPro, worked in a hidden
 * browser). Both run DataPro's own front-end code, so the tools behave the same; only workbooks,
 * status and file transfer differ. stdout carries MCP messages only; diagnostics go to stderr.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { PACKAGE_VERSION } from "./config.js";
import { DataProDesktop } from "./desktop/app.js";
import { DataProWebApp } from "./web/app.js";
import { registerWebWorkbookTools, WEB_INSTRUCTIONS, webText } from "./tools/web.js";
import { desktopDescribeTable, desktopGuard, desktopImport, desktopOpenWorkbook, desktopReadRows, desktopSaveWorkbook, desktopStatus } from "./tools/desktop.js";
import { desktopCapture, desktopCreateTable, desktopEditRows, desktopExportTable, desktopFilterRows, desktopImportFiles, desktopImportFormats, desktopTable, withAppMessages } from "./tools/desktop-data.js";
import { desktopStatistics, desktopStatisticsCatalog } from "./tools/desktop-stats.js";
import { desktopChart, desktopChartCatalog, desktopSheets } from "./tools/desktop-charts.js";
import { transformSchema } from "./desktop/transforms.js";
import { desktopTransform } from "./tools/desktop-transforms.js";
import { columnsInput, desktopColumns } from "./tools/desktop-columns.js";
import { mapInput } from "./desktop/maps.js";
import { desktopMap } from "./tools/desktop-maps.js";
import { dashboardInput, desktopDashboard, desktopExportPpt, pptInput } from "./tools/desktop-publishing.js";
import { configInput, desktopConfiguration } from "./desktop/configuration.js";
import { desktopScripts, scriptsInput } from "./desktop/scripts.js";
import type { ToolResult } from "./tools/runtime.js";
import { log } from "./util/log.js";

const DESKTOP_INSTRUCTIONS = `DataPro Desktop (APX-DataPro on this PC): work in the DataPro window the user has open. Tables you load appear in that window.

- Start with datapro_desktop_status. If it says not_running, start DataPro with launch: true. If it says restart_required, ask the user to save their work and close DataPro Desktop themselves, then call it with launch: true. Never close DataPro yourself.
- datapro_desktop_import loads CSV files (file_paths) as a new table and verifies every cell against the source. DataPro never replaces an existing table: a duplicate name gets a suffix, which the result reports.
- datapro_desktop_read_rows and datapro_desktop_describe_table read values back from DataPro (summary statistics, optional group_by comparison).
- Loaded tables stay unsaved until datapro_desktop_save_workbook. It never replaces an existing file unless the user agreed (overwrite: true).
- datapro_desktop_open_workbook stops with unsaved_changes if the open workbook has unsaved work. Ask the user whether to save first or to let DataPro ask them in its own dialog (if_unsaved: "ask_in_app"). Never discard their work.

- The user keeps working while you do: every tool works through DataPro's own code, never the mouse, keyboard or screen, and never brings DataPro to the front. To see what DataPro shows (a table, a chart, a popup), use datapro_desktop_capture instead of asking the user or taking over the screen.
- Importing: datapro_desktop_import takes CSV, TXT, Excel, AD3/AD5, STDF, Klarf, Pin Board, WAT.lot, MDM, S-parameter files and DataPro's plugin parsers; datapro_desktop_import_formats lists them for this DataPro. datapro_desktop_create_table makes a table from values.
- Tables and rows: datapro_desktop_table (rename, duplicate, delete, freeze), datapro_desktop_edit_rows (add, set_value, delete), datapro_desktop_filter_rows (filter out/in, reset), datapro_desktop_export_table (CSV, Excel, HTML). Rows are chosen by index, range or where conditions. Deleting a table or rows needs the user's agreement first (confirm: true).
- Statistics: datapro_desktop_statistics_catalog lists DataPro's analyses and each one's parameters; datapro_desktop_statistics runs one with DataPro's engine and returns the numbers. Quote DataPro's numbers; don't recompute them.
- Charts: datapro_desktop_chart_catalog lists DataPro's charts and their roles; datapro_desktop_chart draws one as a sheet and returns what DataPro plotted plus a picture; datapro_desktop_sheets lists, pictures, renames or deletes sheets. Look at the picture before describing a chart.
- If a result has app_messages, DataPro showed those popups during the call; the connector closed them. Report them.
- datapro_desktop_map draws semiconductor maps as native sheets. Use the map's picture and plotted data before describing it.
- datapro_desktop_transform creates a named table by pivot, unpivot, transpose, sort, subset, column join or row append. Read rows by the returned id for the full result.
- datapro_desktop_columns changes the selected table in place. Deleting columns requires the user's agreement and confirm: true.
- datapro_desktop_dashboard lays existing sheets and tables out on a new Dashboard sheet; datapro_desktop_export_ppt writes chosen sheets to a .pptx with DataPro's own export.
- datapro_desktop_configuration manages saved wafer, zone, color-map, snippet, STDF and CP/FT configurations. Deleting one needs the user's agreement and confirm: true.
- datapro_desktop_scripts runs the user's saved Python/R scripts natively. Show the user the script and get their approval before running it (sha256 + confirm: true).

This is DataPro Desktop, not DataPro Web. Use it only when the user asks for DataPro Desktop; never use it as a silent substitute for DataPro Web. Report what the tools return (verification counts, renamed tables, unsaved state).`;

export async function runDataProServer(kind: "desktop" | "web") {
  const app: DataProDesktop = kind === "web" ? new DataProWebApp() : new DataProDesktop();
  const server = new McpServer({ name: `datapro-${kind}`, version: PACKAGE_VERSION }, { instructions: kind === "web" ? WEB_INSTRUCTIONS : DESKTOP_INSTRUCTIONS });
  // One set of tool definitions serves both apps: for DataPro Web, names and texts say datapro_web / DataPro Web.
  const T = (t: string) => (kind === "web" ? webText(t) : t);
  const register = server.registerTool.bind(server) as (...a: any[]) => any;
  (server as any).registerTool = (name: string, def: any, cb: any) => register(T(name), { ...def, title: def.title && T(def.title), description: def.description && T(def.description), inputSchema: def.inputSchema && relabel(def.inputSchema) }, cb);
  /** Rewrite parameter descriptions too (they name sibling tools). */
  function relabel(shape: Record<string, any>) {
    if (kind !== "web") return shape;
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(shape)) out[k] = v && typeof v.describe === "function" && v.description ? v.describe(T(v.description)) : v;
    return out;
  }
  /** Messages and notes in results name tools and the app too; data values are left alone. */
  function relabelResult(r: ToolResult): ToolResult {
    if (kind !== "web") return r;
    const walk = (v: any, key = ""): any => {
      if (typeof v === "string") return /message|note|hint|reason|warning|error|next|instruction|status_detail/i.test(key) ? T(v) : v;
      if (Array.isArray(v)) return /message|note|warning|error/i.test(key) ? v.map((x) => walk(x, key)) : v;
      if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
      return v;
    };
    return walk(r);
  }

  function respond(name: string, run: () => Promise<ToolResult>) {
    return async () => {
      const t0 = Date.now();
      log("info", `tool ${name} start`);
      const result = relabelResult(withAppMessages(app, await desktopGuard(run)));
      log(result.status === "error" ? "error" : "info", `tool ${name} done`, { status: result.status, ms: Date.now() - t0, ...(result.status === "error" ? { message: result.message } : {}) });
      return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 1) }], isError: result.status === "error" };
    };
  }

  /** A tool whose result may carry a PNG, returned as MCP image content next to the JSON. */
  function respondWithImage(name: string, run: () => Promise<{ result: ToolResult; png: Buffer | null }>) {
    return async () => {
      const t0 = Date.now();
      log("info", `tool ${name} start`);
      let png: Buffer | null = null;
      const result = relabelResult(withAppMessages(
        app,
        await desktopGuard(async () => {
          const r = await run();
          png = r.png;
          return r.result;
        }),
      ));
      log(result.status === "error" ? "error" : "info", `tool ${name} done`, { status: result.status, ms: Date.now() - t0 });
      const content: any[] = [{ type: "text" as const, text: JSON.stringify(result, null, 1) }];
      if (png) content.push({ type: "image" as const, data: (png as Buffer).toString("base64"), mimeType: "image/png" });
      return { content, isError: result.status === "error" };
    };
  }

  if (kind === "web") registerWebWorkbookTools(server, app as DataProWebApp, respond);

  const table = z.string().describe("Table name as shown in DataPro's Data Tables list, or its id.");

  if (kind === "desktop") {
    server.registerTool(
      "datapro_desktop_status",
      {
        title: "DataPro Desktop status",
        description:
          "Whether DataPro Desktop is installed, running and connectable; the open workbook (path, unsaved changes) and its tables with row and column counts. launch: true starts DataPro Desktop with the local connector when it is not running; a copy already running without the connector is never closed (status restart_required).",
        inputSchema: { launch: z.boolean().optional().describe("Start DataPro Desktop if it is not running.") },
      },
      (a) =>
        respond("datapro_desktop_status", async () => {
          const r = await desktopStatus(app, a);
          if (r.status !== "ok") return r;
          const dialogs = await app.openDialogs().catch(() => []);
          return dialogs.length ? { ...r, open_dialogs: dialogs, dialogs_note: "DataPro is showing these popups; they may be waiting for the user." } : r;
        })(),
    );
  }

  server.registerTool(
    "datapro_desktop_import",
    {
      title: "Load data into DataPro Desktop",
      description:
        "Load data into the open DataPro Desktop workbook as a new table, the way DataPro's own CSV import does, then verify it against the source by reading it back: row count, column names and every cell. " +
        "file_paths (CSV files are checked cell by cell; other formats: TXT, Excel, AD3/AD5, STDF, Klarf, Pin Board, WAT.lot, MDM, S-parameter, or a DataPro plugin parser such as WAT Data (S)/(T), report each table's rows and columns). The table is unsaved until datapro_desktop_save_workbook.",
      inputSchema: {
        file_paths: z.array(z.string()).min(1).max(50).describe("Absolute paths of the files to load."),
        table_name: z.string().optional().describe("Table name to show in DataPro; default the file name."),
        format: z.enum(["csv", "txt", "excel", "ad3", "stdf", "klarf", "pinboard", "wat_lot", "mdm", "snp", "parser"]).optional().describe("Default: from the file extension. klarf and pinboard files must say so."),
        parser: z.string().optional().describe("A DataPro plugin parser name or id (see datapro_desktop_import_formats), e.g. \"WAT Data (T)\"."),
        separate_tables: z.boolean().optional().describe("Load each file as its own table instead of one combined table."),
        separator: z.string().optional().describe("TXT only: column separator; default detected from the header."),
        sheets: z.union([z.array(z.string()), z.literal("all")]).optional().describe("Excel only: sheet names, or \"all\"; default the first sheet. One table per sheet unless merge_sheets."),
        merge_sheets: z.boolean().optional().describe("Excel only: load the chosen sheets (and files) as one table."),
        stdf_tables: z.array(z.string()).optional().describe("STDF only: which output tables to create (default all); names from datapro_desktop_import_formats."),
      },
    },
    (a) => {
      const plainCsv = !a.format && !a.parser && !a.separate_tables && a.file_paths.every((p) => /\.csv$/i.test(p));
      if (!plainCsv) return respond("datapro_desktop_import", () => desktopImportFiles(app, a as any))();
      return respond("datapro_desktop_import", () => desktopImport(app, a))();
    },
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

  if (kind === "desktop") {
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
  }

  if (kind === "desktop") {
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
  }

  const rowSelection = z
    .object({
      indexes: z.array(z.number().int().min(0)).optional().describe("0-based row positions in the table's original order."),
      ranges: z.array(z.object({ start: z.number().int().min(0), count: z.number().int().min(1) })).optional(),
      where: z
        .array(
          z.object({
            column: z.string(),
            op: z.enum(["eq", "ne", "lt", "le", "gt", "ge", "in", "not_in", "contains", "empty", "not_empty"]),
            value: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(),
            values: z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
          }),
        )
        .optional()
        .describe("Conditions, all of which must hold (AND). Combined with indexes/ranges, only rows meeting both are chosen."),
    })
    .describe("Which rows: indexes, ranges and/or where conditions.");

  server.registerTool(
    "datapro_desktop_import_formats",
    {
      title: "DataPro Desktop import formats",
      description: "The file formats datapro_desktop_import accepts, the STDF output tables, the plugin parsers installed in this DataPro (WAT, customer CP/WAT parsers, Python parsers) and DataPro's own Import menu for this version.",
      inputSchema: {},
    },
    () => respond("datapro_desktop_import_formats", () => desktopImportFormats(app))(),
  );

  server.registerTool(
    "datapro_desktop_create_table",
    {
      title: "Create a DataPro Desktop table from values",
      description: "Create a new table in the open workbook from column names and rows of values (like File ▸ New Data Table or pasting), then read it back to check every cell.",
      inputSchema: {
        table_name: z.string(),
        columns: z.array(z.string()).min(1).max(500),
        rows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))).max(20000),
      },
    },
    (a) => respond("datapro_desktop_create_table", () => desktopCreateTable(app, a))(),
  );

  server.registerTool(
    "datapro_desktop_table",
    {
      title: "Rename, duplicate, delete or freeze a table",
      description: "Manage a table in the open workbook: rename (new_name), duplicate, delete (needs confirm: true after the user agreed), freeze or unfreeze (a frozen table stops following changes in its source).",
      inputSchema: { table, action: z.enum(["rename", "duplicate", "delete", "freeze", "unfreeze"]), new_name: z.string().optional(), confirm: z.boolean().optional() },
    },
    (a) => respond("datapro_desktop_table", () => desktopTable(app, a))(),
  );

  server.registerTool(
    "datapro_desktop_edit_rows",
    {
      title: "Add, delete or set rows in a DataPro Desktop table",
      description:
        "add: append count empty rows. set_value: set columns to value (null empties) in the chosen rows, then read them back to check. delete: delete the chosen rows (needs confirm: true after the user agreed; rows generated from them go too). Rows are chosen by index, range or where conditions.",
      inputSchema: { table, action: z.enum(["add", "delete", "set_value"]), count: z.number().int().optional(), rows: rowSelection.optional(), columns: z.array(z.string()).optional(), value: z.union([z.string(), z.number(), z.null()]).optional(), confirm: z.boolean().optional() },
    },
    (a) => respond("datapro_desktop_edit_rows", () => desktopEditRows(app, a as any))(),
  );

  server.registerTool(
    "datapro_desktop_filter_rows",
    {
      title: "Filter rows in or out",
      description: "DataPro's Filter Out / Filter In: filter_out hides the chosen rows from charts and statistics (they stay in the table), filter_in keeps only them, reset brings all rows back. Returns how many rows are filtered out now.",
      inputSchema: { table, mode: z.enum(["filter_out", "filter_in", "reset"]), rows: rowSelection.optional() },
    },
    (a) => respond("datapro_desktop_filter_rows", () => desktopFilterRows(app, a as any))(),
  );

  server.registerTool(
    "datapro_desktop_export_table",
    {
      title: "Export a DataPro Desktop table",
      description: "Write a table (optionally only some columns) to a CSV, Excel (.xlsx) or HTML file, as Export does. Never replaces an existing file unless overwrite is true after the user agreed.",
      inputSchema: { table, path: z.string().describe("Absolute file path."), format: z.enum(["csv", "excel", "html"]).optional().describe("Default from the extension, else csv."), columns: z.array(z.string()).optional(), overwrite: z.boolean().optional() },
    },
    (a) => respond("datapro_desktop_export_table", () => desktopExportTable(app, a))(),
  );

  server.registerTool(
    "datapro_desktop_capture",
    {
      title: "Picture of the DataPro Desktop window",
      description:
        "A PNG of what DataPro Desktop shows right now (tables, charts, dialogs), taken from the app itself: it works while the window is behind other windows and never moves, focuses or clicks anything, so the user can keep working. Saved to path (default a captures folder) and returned as an image. Also lists any popups DataPro is showing.",
      inputSchema: { path: z.string().optional().describe("Where to save the PNG (absolute).") },
    },
    async (a) => {
      const t0 = Date.now();
      log("info", "tool datapro_desktop_capture start");
      let png: Buffer | null = null;
      const result = await desktopGuard(async () => {
        const r = await desktopCapture(app, a);
        png = r.png;
        return r.result;
      });
      log(result.status === "error" ? "error" : "info", "tool datapro_desktop_capture done", { status: result.status, ms: Date.now() - t0 });
      const content: any[] = [{ type: "text" as const, text: JSON.stringify(result, null, 1) }];
      if (png) content.push({ type: "image" as const, data: (png as Buffer).toString("base64"), mimeType: "image/png" });
      return { content, isError: result.status === "error" };
    },
  );

  server.registerTool(
    "datapro_desktop_statistics_catalog",
    {
      title: "DataPro Desktop statistical analyses",
      description:
        "The statistical analyses DataPro Desktop can run (descriptive, distribution, hypothesis tests, ANOVA, regression and machine-learning models, clustering, PCA/PLS, time series, CPK, SPC and control charts, gage studies, reliability, sample size). Without analysis: the list with keys and status. With analysis: its parameters (meaning, defaults, allowed values), an example and the result fields.",
      inputSchema: { analysis: z.string().optional().describe("An analysis key, e.g. one_way_anova, cpk_normal, spc_IMR."), section: z.string().optional().describe("Only list one section, e.g. \"Hypothesis\", \"Quality\".") },
    },
    (a) => respond("datapro_desktop_statistics_catalog", () => desktopStatisticsCatalog(a))(),
  );

  server.registerTool(
    "datapro_desktop_statistics",
    {
      title: "Run a DataPro Desktop statistical analysis",
      description:
        "Run one of DataPro Desktop's statistical analyses on a table with DataPro's own engine and return the numbers (test statistics, p-values, intervals, model coefficients, CPK, control limits and rule violations…). Parameters use DataPro's names from datapro_desktop_statistics_catalog; unset ones take DataPro's defaults. Confidence levels are fractions (95 is converted). rows limits the analysis to chosen rows (DataPro's Filter Out marks do not apply to statistics). Nothing is added to the workbook; long results are cut and the full result saved to full_result_path.",
      inputSchema: {
        analysis: z.string().describe("Analysis key from datapro_desktop_statistics_catalog."),
        table: z.string().optional().describe("Table name or id; not needed for the distribution calculator, sample-size and acceptance-sampling analyses."),
        params: z.record(z.string(), z.any()).optional().describe("The analysis's parameters, e.g. {\"responses\":[\"Vth\"],\"variables\":[\"LotID\"]}."),
        rows: rowSelection.optional(),
      },
    },
    (a) => respond("datapro_desktop_statistics", () => desktopStatistics(app, a as any))(),
  );

  server.registerTool(
    "datapro_desktop_chart_catalog",
    {
      title: "DataPro Desktop charts",
      description: "The charts DataPro Desktop draws (scatter, scatter matrix, line, area, box, violin, histogram, CDF, Q-Q, P-P, bar, pie, mosaic, 3D, contour, surface, heat map, ternary, parallel, sankey, gantt, cross table…) with their roles. With chart: each role's meaning.",
      inputSchema: { chart: z.string().optional() },
    },
    (a) => respond("datapro_desktop_chart_catalog", () => desktopChartCatalog(a))(),
  );

  server.registerTool(
    "datapro_desktop_chart",
    {
      title: "Draw a chart in DataPro Desktop",
      description:
        "Add a chart sheet to the open workbook from a table, as the Graph menu does, and let DataPro draw it. Returns what DataPro plotted (per panel and series: points, value ranges), axis ranges and legend, and a picture of the chart taken from the app (the window is not brought to the front). roles map DataPro roles to columns, e.g. {\"x\":\"X1\",\"y\":\"Y\",\"color\":\"Lot\"} or {\"x\":\"Lot\",\"y\":\"Mean(Vth)\"}. If DataPro shows a problem (missing role, wrong column type) it is returned as problem.",
      inputSchema: {
        table,
        chart: z.string().describe("Chart key from datapro_desktop_chart_catalog, e.g. scatter, boxplot, histogram, barplot."),
        roles: z.record(z.string(), z.any()).describe("Role → column name(s); aggregated roles accept \"Mean(col)\" etc."),
        sheet_name: z.string().optional(),
        settings: z.record(z.string(), z.any()).optional().describe("DataPro's chart settings (settingValues); default DataPro's own."),
        timeout_seconds: z.number().int().min(5).max(300).optional().describe("How long to wait for DataPro to draw (default 30)."),
        picture_path: z.string().optional().describe("Where to save the PNG (absolute); default a captures folder."),
      },
    },
    (a) => respondWithImage("datapro_desktop_chart", () => desktopChart(app, a))(),
  );

  server.registerTool(
    "datapro_desktop_sheets",
    {
      title: "DataPro Desktop sheets (charts and analyses)",
      description:
        "list: the sheets in the open workbook (charts, statistics, maps, dashboards). picture: show a sheet inside DataPro, let it draw, and return its picture and plotted data. rename: new_name. delete: needs confirm: true after the user agreed.",
      inputSchema: {
        action: z.enum(["list", "picture", "rename", "delete"]),
        sheet: z.string().optional().describe("Sheet name or id."),
        new_name: z.string().optional(),
        confirm: z.boolean().optional(),
        picture_path: z.string().optional(),
        timeout_seconds: z.number().int().min(5).max(300).optional(),
      },
    },
    (a) => respondWithImage("datapro_desktop_sheets", () => desktopSheets(app, a))(),
  );

  server.registerTool(
    "datapro_desktop_transform",
    { title: "Transform DataPro tables", description: "Create a new table from existing tables. Returns its id, total row count, columns and first five rows.", inputSchema: transformSchema },
    (a) => respond("datapro_desktop_transform", () => desktopTransform(app, a))(),
  );

  server.registerTool(
    "datapro_desktop_columns",
    { title: "Change DataPro columns", description: "Add formula, normalization, grouping, lookup or model columns, bring in rows, rename columns or delete confirmed columns.", inputSchema: columnsInput },
    (a) => respond("datapro_desktop_columns", () => desktopColumns(app, a))(),
  );

  server.registerTool(
    "datapro_desktop_map",
    { title: "Draw a semiconductor map", description: "Draw a wafer, bin, site, reticle, defect, bin-percent or composite map in DataPro. Supply column names for coordinates and grouped values, wafer geometry for composites. Returns the native sheet, plotted data and its picture.", inputSchema: mapInput },
    a => respondWithImage("datapro_desktop_map", () => desktopMap(app, a))(),
  );

  server.registerTool(
    "datapro_desktop_dashboard",
    {
      title: "Make a dashboard sheet",
      description: "Creates a new Dashboard sheet laying out existing sheets and tables (by name or id) in a grid, side by side or stacked. The name must be new. Sheet types DataPro's dashboard can't hold are refused.",
      inputSchema: dashboardInput,
    },
    (a) => respond("datapro_desktop_dashboard", () => desktopDashboard(app, a))(),
  );

  server.registerTool(
    "datapro_desktop_export_ppt",
    {
      title: "Export sheets to PowerPoint",
      description: "Exports the chosen sheets, in order, to a .pptx file with DataPro's own PowerPoint export, then checks the file has slides. Never replaces an existing file unless overwrite is true after the user agreed.",
      inputSchema: pptInput,
    },
    (a) => respond("datapro_desktop_export_ppt", () => desktopExportPpt(app, a) as Promise<ToolResult>)(),
  );

  server.registerTool(
    "datapro_desktop_configuration",
    {
      title: "List, read, save or delete DataPro configurations",
      description: "DataPro's saved configurations: wafer geometry, wafer zones, color maps, formula snippets, STDF loader and CP/FT loader profiles. save never replaces an existing one unless overwrite is true; delete needs confirm: true after the user agreed.",
      inputSchema: configInput,
    },
    (a) => respond("datapro_desktop_configuration", () => desktopConfiguration(app, a as any) as Promise<ToolResult>)(),
  );

  server.registerTool(
    "datapro_desktop_scripts",
    {
      title: "DataPro's local Python/R script library",
      description: "list saved scripts (name, language, inputs, outputs, sha256 of the source); create a new one; run one into new tables; delete one (confirm). A run executes native Python/R with the Windows user's permissions: it first returns confirmation_required with the script's sha256. Run only after the user approved that script, passing sha256 and confirm: true. Output table names must be new.",
      inputSchema: scriptsInput,
    },
    (a) => respond("datapro_desktop_scripts", () => desktopScripts(app, a as any) as Promise<ToolResult>)(),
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
  log("info", `datapro-${kind} MCP server ready on stdio`, { pid: process.pid, node: process.version });
}
