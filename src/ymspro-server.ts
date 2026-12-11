#!/usr/bin/env node
/**
 * YMSPro MCP server (stdio). Operates APX-YMSPro for the agent in a hidden (headless) browser that
 * reuses the dedicated sign-in, so the engineer keeps using the PC while the agent works. Read-only:
 * requests that would change YMSPro data are blocked. stdout carries MCP messages only.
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
import type { ToolResult } from "./tools/runtime.js";
import {
  ymsproWatTrend, ymsproMetTrend, ymsproImpact,
  ymsproCpMultiProduct,
  ymsproCpRetest,
  ymsproCpSpBySite,
  ymsproCpSpFailPareto,
  ymsproCpSpParameterDetail,
  ymsproCpSpParameters,
  ymsproCpTestPerformance,
  ymsproCpWaferBinMaps,
  ymsproCpYieldSummary,
  YmsProRuntime,
  ymsproAct,
  ymsproApiCalls,
  ymsproCapture,
  ymsproClosePage,
  ymsproCpReticle,
  ymsproCpSite,
  ymsproCpStackedMap,
  ymsproCpYield,
  ymsproCpZonal,
  ymsproExportPptx,
  ymsproFilterValues,
  ymsproGuard,
  ymsproManual,
  ymsproOpenPage,
  ymsproPages,
  ymsproQueryTable,
  ymsproReadTables,
  ymsproSnapshot,
  ymsproStatus,
} from "./tools/ymspro.js";
import { log } from "./util/log.js";

const INSTRUCTIONS = `APX-YMSPro (yield management) for this engineer, operated in a hidden browser: nothing appears on their screen, so they can keep working while you use YMSPro. Read-only: anything that would change YMSPro data (settings, specs, comments, tags, saved filters, the account's saved page layout) is blocked and reported as blocked_writes.

Start with ymspro_status. If it says login_required, call it again with sign_in: true; that opens the sign-in page in a browser window and waits while the user signs in. Never ask for or type passwords.

Two ways to work:
1. Typed tools (fast, exact numbers, same requests YMSPro's pages send): ymspro_filter_values (product families, test types, lots, any filter column); CP Single Product: ymspro_cp_yield_bin_pareto, ymspro_cp_stacked_map, ymspro_cp_site_analysis, ymspro_cp_zonal_analysis, ymspro_cp_reticle_analysis; CP Multi Products: ymspro_cp_multi_product_yield, ymspro_cp_yield_summary, ymspro_cp_wafer_bin_maps; CP SP/WS (parametric tests): ymspro_cp_sp_parameters, ymspro_cp_sp_fail_pareto, ymspro_cp_sp_parameter_detail, ymspro_cp_sp_by_site; CP Test Check: ymspro_cp_test_performance, ymspro_cp_retest; and ymspro_query_table. Pages without a typed tool yet (e.g. SP/WS Correlation, Parameter Gallery, P/F Map, Sensitivity, Compare to FT, Test Commonality, and the other modules) are used through the page tools below.
For WAT and Metrology use ymspro_wat_trend or ymspro_metrology_trend for parameter, Cpk and drift tables and trends. Use ymspro_wat_impact or ymspro_metrology_impact for an impact wizard. Continue selection_required with the returned page_id and close it when finished.
2. Any YMSPro page, like an engineer would use it: ymspro_pages lists every page this account can open (all modules: CP, FT, WAT, Metrology, Defect, WIP, FDC, RMA, AOI, BUMP, Assembly, Special/Monitor Analysis, SLT, Summary, Config). ymspro_open_page opens one and returns an accessibility snapshot whose refs (e123) you act on with ymspro_act (click, fill, select, hover, right_click, drag for box-selection, press). Typical flow: set filters in the Filters panel (Time/Lots tab, ALL or D/W/M/Q/Y, product family, test type, lots), click Query, then read: ymspro_read_tables for tables, ymspro_capture for charts and wafer maps (PNG), ymspro_page_api_calls for the exact data behind a chart (responses with a tableID can be read in full with ymspro_query_table). Downloads a page makes are saved and reported.

Use ymspro_manual to look up how a page or feature works (the live APX-YMSPro user manual) before driving an unfamiliar page. Captures form a picture cart; ymspro_export_pptx turns it into a PowerPoint file.

Report numbers exactly as returned, say which page and filter they came from, and pass on YMSPro's own messages (for example "There isn't enough data") instead of guessing.`;

const rt = new YmsProRuntime();
const server = new McpServer({ name: "ymspro", version: PACKAGE_VERSION }, { instructions: INSTRUCTIONS });

function text(result: ToolResult) {
  return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 1) }], isError: result.status === "error" };
}

function respond<A>(name: string, run: (a: A) => Promise<ToolResult>) {
  return async (a: A) => {
    const t0 = Date.now();
    log("info", `tool ${name} start`);
    const result = await ymsproGuard(() => run(a));
    log(result.status === "error" ? "error" : "info", `tool ${name} done`, { status: result.status, ms: Date.now() - t0 });
    return text(result);
  };
}

// ---- filters shared by the typed CP tools ----
const cpFilterShape = {
  product_family: z.string().describe("Product family, e.g. JSD01 (ymspro_filter_values column ProductFamily lists them)."),
  test_type: z.string().describe("CP test type (stage), e.g. CP1."),
  start: z.string().optional().describe("Start date YYYY-MM-DD or date-time YYYY-MM-DDTHH:mm:ss. Omit start and end for all time."),
  end: z.string().optional().describe("End date (inclusive) or date-time."),
  time_basis: z.enum(["test", "load"]).optional().describe("test (default) = Data Time; load = Load Time."),
  lots: z.array(z.string()).optional().describe("Only these lots (LotID)."),
  filters: z.record(z.string(), z.array(z.string())).optional().describe('Extra filter columns by YMSPro name, e.g. {"WaferID":["JSD01lot1_01"],"Tester":["T01"]}. ymspro_filter_values without column lists the columns.'),
  rework: z.enum(["Latest", "All"]).optional().describe("Latest (default): last test of each wafer; All: every retest."),
  merge_level: z.enum(["TestProgram", "TestType", "All"]).optional().describe("How retests are merged (default TestProgram, YMSPro's default)."),
};
const binType = z.enum(["hbin", "sbin"]).optional().describe("Hard bins (default) or soft bins.");
const pageId = z.string().describe("page_id from ymspro_open_page.");

server.registerTool(
  "ymspro_status",
  {
    title: "YMSPro status and sign-in",
    description: "Signed-in YMSPro account, version, read-only mode, open hidden pages and picture-cart size. sign_in: true opens the YMSPro sign-in page in a visible browser window and waits (wait_minutes, default 5) while the user signs in.",
    inputSchema: { sign_in: z.boolean().optional(), wait_minutes: z.number().int().min(1).max(15).optional() },
  },
  respond("ymspro_status", (a) => ymsproStatus(rt, a)),
);

server.registerTool(
  "ymspro_pages",
  {
    title: "List YMSPro pages",
    description: "Every YMSPro page this account can open, from YMSPro's own menu (module > group > page, and its route). Filter by module (e.g. CP, WAT, Defect, Config) or search text.",
    inputSchema: { module: z.string().optional(), search: z.string().optional(), refresh: z.boolean().optional() },
  },
  respond("ymspro_pages", (a) => ymsproPages(rt, a)),
);

server.registerTool(
  "ymspro_manual",
  {
    title: "APX-YMSPro user manual",
    description: "Search the live APX-YMSPro user manual (search: words from a page, chart, setting or task) and read a topic (topic: its path from the search results). Use it to learn how a page works before operating it.",
    inputSchema: { search: z.string().optional(), topic: z.string().optional().describe("Topic path, e.g. topics/....html"), limit: z.number().int().min(1).max(40).optional() },
  },
  respond("ymspro_manual", (a) => ymsproManual(rt, a)),
);

server.registerTool(
  "ymspro_open_page",
  {
    title: "Open a YMSPro page (hidden)",
    description: 'Open a YMSPro page in the hidden browser through YMSPro\'s menu, e.g. "CP > Single Product > Yield/Bin Pareto", a unique title, or a route like /wat/... . Returns page_id and an accessibility snapshot with element refs.',
    inputSchema: { page: z.string(), snapshot: z.boolean().optional().describe("Include the snapshot (default true)."), max_chars: z.number().int().min(2000).max(200000).optional() },
  },
  respond("ymspro_open_page", (a) => ymsproOpenPage(rt, a)),
);

server.registerTool(
  "ymspro_snapshot",
  {
    title: "Read an open YMSPro page",
    description: "Accessibility snapshot of an open page (or of one element's subtree via ref), with refs to act on, plus new API calls, blocked writes, downloads and YMSPro messages since the last look.",
    inputSchema: { page_id: pageId, ref: z.string().optional(), max_chars: z.number().int().min(2000).max(200000).optional() },
  },
  respond("ymspro_snapshot", (a) => ymsproSnapshot(rt, a)),
);

const target = {
  ref: z.string().optional().describe("Element ref from the latest snapshot, e.g. e123."),
  text: z.string().optional().describe("Visible text of the element (exact unless exact: false)."),
  role: z.string().optional().describe("ARIA role, with name."),
  name: z.string().optional(),
  exact: z.boolean().optional(),
};
const point = z.object({ x: z.number(), y: z.number() });
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["click", "double_click", "right_click", "hover"]), ...target, position: point.optional().describe("Point inside the element in CSS px from its top-left (for charts and maps).") }),
  z.object({ action: z.literal("fill"), ...target, value: z.string(), submit: z.boolean().optional().describe("Press Enter after typing.") }),
  z.object({ action: z.literal("press"), key: z.string().describe("Key, e.g. Enter, Escape, Control+a."), ref: z.string().optional() }),
  z.object({ action: z.literal("select_option"), ref: z.string(), value: z.string() }),
  z.object({ action: z.enum(["check", "uncheck"]), ref: z.string() }),
  z.object({ action: z.literal("scroll"), ref: z.string().optional(), dx: z.number().optional(), dy: z.number().optional() }),
  z.object({ action: z.literal("drag"), ref: z.string(), from: point, to: point }).describe("Drag inside an element, e.g. box-select points on a chart."),
  z.object({ action: z.literal("wait"), ms: z.number().int().min(0).max(60000) }),
]);

server.registerTool(
  "ymspro_act",
  {
    title: "Act on a YMSPro page",
    description: "Run up to 25 steps on an open page (click, double_click, right_click, hover, fill, press, select_option, check, scroll, drag, wait), waiting for YMSPro to finish loading after each. Returns the new snapshot, the API calls the steps caused, blocked writes, downloads and YMSPro messages. Writes are blocked (read-only).",
    inputSchema: { page_id: pageId, actions: z.array(actionSchema).min(1).max(25), snapshot: z.boolean().optional(), max_chars: z.number().int().min(2000).max(200000).optional() },
  },
  respond("ymspro_act", (a) => ymsproAct(rt, a as any)),
);

server.registerTool(
  "ymspro_capture",
  {
    title: "Capture a chart, map or page",
    description: "PNG of an element (ref: a chart, wafer map, table, card) or of the visible page, saved to disk, returned as an image, and added to the session's picture cart for ymspro_export_pptx.",
    inputSchema: { page_id: pageId, ref: z.string().optional(), title: z.string().optional().describe("Caption, used as the slide title on export."), full_page: z.boolean().optional() },
  },
  async (a) => {
    log("info", "tool ymspro_capture start");
    let png: Buffer | null = null;
    const result = await ymsproGuard(async () => {
      const r = await ymsproCapture(rt, a);
      png = r.png;
      return r.result;
    });
    const content: any[] = [{ type: "text", text: JSON.stringify(result, null, 1) }];
    if (png) content.push({ type: "image", data: (png as Buffer).toString("base64"), mimeType: "image/png" });
    return { content, isError: result.status === "error" };
  },
);

server.registerTool(
  "ymspro_read_tables",
  {
    title: "Read tables on a YMSPro page",
    description: "Headers and rows of the tables under a ref (or every visible table): bin legends, data tables, cards. Scrolls virtual tables to read all rows up to max_rows; save_csv writes them to a CSV file.",
    inputSchema: { page_id: pageId, ref: z.string().optional(), max_rows: z.number().int().min(1).max(20000).optional(), save_csv: z.boolean().optional() },
  },
  respond("ymspro_read_tables", (a) => ymsproReadTables(rt, a)),
);

server.registerTool(
  "ymspro_page_api_calls",
  {
    title: "Data behind a YMSPro page",
    description: "The YMSPro API calls an open page made (path, request filter, status, size); call_id returns one call's full JSON response (large ones are also saved to a file). This is the exact data behind the page's charts and tables.",
    inputSchema: { page_id: pageId, contains: z.string().optional().describe("Only calls whose path contains this."), call_id: z.number().int().optional(), last: z.number().int().min(1).max(500).optional(), max_chars: z.number().int().min(1000).max(200000).optional() },
  },
  respond("ymspro_page_api_calls", (a) => ymsproApiCalls(rt, a)),
);

server.registerTool(
  "ymspro_close_page",
  { title: "Close a hidden YMSPro page", description: "Close a page opened with ymspro_open_page.", inputSchema: { page_id: pageId } },
  respond("ymspro_close_page", (a) => ymsproClosePage(rt, a)),
);

server.registerTool(
  "ymspro_export_pptx",
  {
    title: "Export captures to PowerPoint",
    description: "YMSPro's Picture Shopping Cart + Export to PPT: puts captures (all of this session's, or the chosen capture_ids in order, with optional slide titles and notes) into a new .pptx, one picture per slide, after an optional title slide. Never overwrites a file.",
    inputSchema: {
      captures: z.array(z.object({ capture_id: z.string(), title: z.string().optional(), notes: z.string().optional() })).optional(),
      title: z.string().optional(),
      subtitle: z.string().optional(),
      file_name: z.string().optional(),
    },
  },
  respond("ymspro_export_pptx", (a) => ymsproExportPptx(rt, a)),
);

server.registerTool(
  "ymspro_filter_values",
  {
    title: "CP filter columns and values",
    description: "Without column: the filter columns YMSPro offers for CP data. With column (ProductFamily, TestType, LotID, WaferID, Tester, TestProgram, ProbeCard, Fab…): the values it takes under the other filters given.",
    inputSchema: { column: z.string().optional(), ...Object.fromEntries(Object.entries(cpFilterShape).map(([k, v]) => [k, (v as any).optional()])) },
  },
  respond("ymspro_filter_values", (a) => ymsproFilterValues(rt, a as any)),
);

server.registerTool(
  "ymspro_query_table",
  {
    title: "Read a YMSPro analysis table",
    description: "All rows of a YMSPro analysis table by its table_id (the tableID in a page's API response or in a typed tool's result), optionally only some columns. Shows max_rows (default 100) and writes all rows to CSV.",
    inputSchema: { table_id: z.string(), columns: z.array(z.string()).optional(), max_rows: z.number().int().min(0).max(2000).optional(), save_csv: z.boolean().optional() },
  },
  respond("ymspro_query_table", (a) => ymsproQueryTable(rt, a)),
);

server.registerTool(
  "ymspro_cp_yield_bin_pareto",
  {
    title: "CP Yield/Bin Pareto",
    description: "CP > Single Product > Yield/Bin Pareto as data: the card (average yield, std, lots, wafers, gross die, top fail bin), the bin pareto (die count and % of tested per bin), the yield trend grouped by lot/wafer/day/week/month/test_program/tester/probe_card, the lowest wafers, and the full wafer table as CSV.",
    inputSchema: {
      ...cpFilterShape,
      bin_type: binType,
      group_by: z.enum(["lot", "wafer", "day", "week", "month", "test_program", "tester", "probe_card"]).optional(),
      lowest: z.number().int().min(0).max(200).optional().describe("How many lowest-yield wafers to list (default 15)."),
    },
  },
  respond("ymspro_cp_yield_bin_pareto", (a) => ymsproCpYield(rt, a)),
);

server.registerTool(
  "ymspro_cp_stacked_map",
  {
    title: "CP stacked wafer map",
    description: "The stacked wafer map (die-level yield over the selected wafers; one wafer with filters.WaferID): radial profile centre to edge, quadrants, worst and best dies, and every die saved to a JSON file.",
    inputSchema: { ...cpFilterShape, worst: z.number().int().min(0).max(200).optional() },
  },
  respond("ymspro_cp_stacked_map", (a) => ymsproCpStackedMap(rt, a)),
);

server.registerTool(
  "ymspro_cp_site_analysis",
  {
    title: "CP Site Analysis",
    description: "CP > Single Product > Site Analysis: probe-site layout, yield per site and each bin's rate per site, sorted by the spread between sites.",
    inputSchema: { ...cpFilterShape, bin_type: binType },
  },
  respond("ymspro_cp_site_analysis", (a) => ymsproCpSite(rt, a)),
);

server.registerTool(
  "ymspro_cp_zonal_analysis",
  {
    title: "CP Zonal Analysis",
    description: "CP > Single Product > Zonal Analysis: the zone sets defined for the product, and with zone (name or id) the yield per zone. Returns YMSPro's own message when a zone has no data.",
    inputSchema: { ...cpFilterShape, zone: z.string().optional(), bin_type: binType },
  },
  respond("ymspro_cp_zonal_analysis", (a) => ymsproCpZonal(rt, a)),
);

server.registerTool(
  "ymspro_cp_reticle_analysis",
  {
    title: "CP Reticle Analysis",
    description: "CP > Single Product > Reticle Analysis: the reticle layout (dies per reticle), the reticle zones defined, and the yield per reticle position or zone. Returns YMSPro's own message when there is no data.",
    inputSchema: { ...cpFilterShape, zone: z.string().optional(), bin_type: binType },
  },
  respond("ymspro_cp_reticle_analysis", (a) => ymsproCpReticle(rt, a)),
);

// ---- Batch 2: CP Multi Products, SP/WS Analysis, Test Check ----
const multiShape = {
  product_families: z.array(z.string()).min(1).describe("One or more product families, e.g. [\"JSD01\"]."),
  test_types: z.array(z.string()).min(1).describe("One or more CP test types, e.g. [\"CP1\"]."),
  ...Object.fromEntries(Object.entries(cpFilterShape).filter(([k]) => !["product_family", "test_type"].includes(k))),
} as Record<string, z.ZodTypeAny>;

server.registerTool(
  "ymspro_cp_multi_product_yield",
  {
    title: "CP Multi Products Yield/Bin Pareto",
    description: "CP > Multi Products > Yield/Bin Pareto: yield card per product and test type, the bin pareto per product, the yield trend split by lot, day, week, month, test program or tester, and the lowest wafers. Saves every wafer's yield as CSV.",
    inputSchema: { ...multiShape, bin_type: binType, split_by: z.enum(["lot", "day", "week", "month", "test_program", "tester", "product"]).optional().describe("Trend groups (default lot)."), lowest: z.number().int().min(0).max(100).optional().describe("How many lowest-yield wafers to list (default 10).") },
  },
  respond("ymspro_cp_multi_product_yield", (a: any) => ymsproCpMultiProduct(rt, a)),
);

server.registerTool(
  "ymspro_cp_yield_summary",
  {
    title: "CP Yield Summary",
    description: "CP > Multi Products > Yield Summary: yield, D0, wafer and lot volume per product row (Tech, Fab, ProductFamily, ProductID, TestType) for recent years, quarters, months and weeks.",
    inputSchema: {
      ...multiShape,
      rows: z.array(z.enum(["Tech", "Fab", "ProductFamily", "ProductID", "TestType"])).optional().describe("Row grouping (default all five)."),
      years: z.number().int().min(0).max(5).optional(),
      quarters: z.number().int().min(0).max(8).optional(),
      months: z.number().int().min(0).max(12).optional().describe("Recent months to show (default 3)."),
      weeks: z.number().int().min(0).max(26).optional().describe("Recent weeks to show (default 4)."),
    },
  },
  respond("ymspro_cp_yield_summary", (a: any) => ymsproCpYieldSummary(rt, a)),
);

server.registerTool(
  "ymspro_cp_wafer_bin_maps",
  {
    title: "CP wafer bin maps",
    description: "CP > Multi Products > BinMap Gallery: lists the wafers in the filter; with wafers (WaferID) or lowest (n), returns each wafer's bin map as numbers: bin counts, yield, yield in five rings from centre to edge, and a die-level JSON file (x, y, bin). Up to 25 wafers per call. For the picture, open the page and use ymspro_capture.",
    inputSchema: { ...multiShape, wafers: z.array(z.string()).optional().describe("WaferIDs to map."), lowest: z.number().int().min(1).max(25).optional().describe("Map the n lowest-yield wafers instead."), bin_type: binType },
  },
  respond("ymspro_cp_wafer_bin_maps", (a: any) => ymsproCpWaferBinMaps(rt, a)),
);

server.registerTool(
  "ymspro_cp_sp_parameters",
  {
    title: "CP SP/WS parameter overview and Cpk",
    description: "CP > SP/WS Analysis > Parameter Overview and Cpk Trend: every parametric test (SP/WS) with spec limits, mean, std, min/max, out-of-spec count and rate, Cpk/Cp/Pp/Ppk and the bins it fails into. Sorted by out-of-spec rate (or Cpk); every parameter is saved as CSV.",
    inputSchema: { ...cpFilterShape, search: z.string().optional().describe("Only parameters (or bins) containing this text."), sort_by: z.enum(["oos_ratio", "cpk", "test_number"]).optional(), limit: z.number().int().min(1).max(500).optional().describe("Parameters returned (default 30).") },
  },
  respond("ymspro_cp_sp_parameters", (a: any) => ymsproCpSpParameters(rt, a)),
);

server.registerTool(
  "ymspro_cp_sp_fail_pareto",
  {
    title: "CP SP/WS fail pareto",
    description: "CP > SP/WS Analysis > Fail Pareto: the parametric tests that fail most, with fail count and rate and the hard/soft bin each fails into, plus the SP yield card.",
    inputSchema: { ...cpFilterShape, limit: z.number().int().min(1).max(500).optional().describe("Parameters returned (default 25).") },
  },
  respond("ymspro_cp_sp_fail_pareto", (a: any) => ymsproCpSpFailPareto(rt, a)),
);

server.registerTool(
  "ymspro_cp_sp_parameter_detail",
  {
    title: "CP SP/WS one parameter",
    description: "CP > SP/WS Analysis > By Parameter: one parametric test's statistics, its distribution (box plot numbers) split by lot, wafer, tester, test program, probe card, date or site, and its die-level mean map summarised in five rings from centre to edge (die file saved).",
    inputSchema: { ...cpFilterShape, parameter: z.string().describe("Parameter name or test number (ymspro_cp_sp_parameters lists them)."), split_by: z.enum(["LotID", "WaferID", "Tester", "TestProgram", "ProbeCard", "TestDate", "Site"]).optional().describe("Default LotID.") },
  },
  respond("ymspro_cp_sp_parameter_detail", (a: any) => ymsproCpSpParameterDetail(rt, a)),
);

server.registerTool(
  "ymspro_cp_sp_by_site",
  {
    title: "CP SP/WS by test site",
    description: "CP > SP/WS Analysis > By Test Sites: for every parametric test, fail rate, mean and std on each probe site, sorted by how much the sites differ. Every parameter is saved as CSV.",
    inputSchema: { ...cpFilterShape, search: z.string().optional(), limit: z.number().int().min(1).max(500).optional().describe("Parameters returned (default 20).") },
  },
  respond("ymspro_cp_sp_by_site", (a: any) => ymsproCpSpBySite(rt, a)),
);

server.registerTool(
  "ymspro_cp_test_performance",
  {
    title: "CP test performance and tester usage",
    description: "CP > Test Check > Test Performance and Tester Usage: lots and wafers tested and retested, first-test and final yield and retest recovery by facility, tester or probe card; and tester time use (hours, wafers per hour) by year, quarter, month and week.",
    inputSchema: { ...multiShape, by: z.enum(["facility", "tester", "probe_card"]).optional().describe("Default facility."), usage_by: z.array(z.enum(["Facility", "Tester", "TesterType", "ProbeCard"])).optional().describe("Tester usage rows (default Facility, Tester).") },
  },
  respond("ymspro_cp_test_performance", (a: any) => ymsproCpTestPerformance(rt, a)),
);

server.registerTool(
  "ymspro_cp_retest",
  {
    title: "CP retest analysis",
    description: "CP > Test Check > Retest Analysis and Retest Die Analysis: lots, wafers and dies retested, first-test vs final yield, yield recovered by retest, retest time and efficiency, and the retested dies.",
    inputSchema: { ...Object.fromEntries(Object.entries(cpFilterShape).filter(([k]) => k !== "rework")), dies: z.number().int().min(1).max(1000).optional().describe("Retested dies listed (default 100).") },
  },
  respond("ymspro_cp_retest", (a: any) => ymsproCpRetest(rt, a)),
);


const trendShape = {
  product_family: z.string().min(1), lots: cpFilterShape.lots, start: cpFilterShape.start, end: cpFilterShape.end,
  time_basis: cpFilterShape.time_basis, rework: cpFilterShape.rework, parameter: z.string().min(1).optional(),
  split_by: z.enum(["LotID","WaferID","TestDate"]).optional(),
  limit: z.number().int().min(1).max(500).optional(), offset: z.number().int().nonnegative().optional(),
};
server.registerTool("ymspro_wat_trend", {
  description: "Read WAT overview, By Parameter box statistics and site maps, OOS Ratio, Cpk or drift. Select parameter for detail. Missing capability is null. Use next_offset to page through rows.",
  inputSchema: { ...trendShape, test_type: z.string().min(1), view: z.enum(["overview","by_parameter","oos","cpk","drift"]) },
}, respond("ymspro_wat_trend", a => ymsproWatTrend(rt,a)));
server.registerTool("ymspro_metrology_trend", {
  description: "Read Metrology overview, grouped box statistics, Cpk or drift. Select parameter from overview, using step_key and pad to distinguish measurements. Use next_offset to page through rows.",
  inputSchema: { ...trendShape, view: z.enum(["overview","by_parameter","cpk","drift"]), wafers: z.array(z.string()).optional(),
    steps: z.array(z.string()).optional(), step_nos: z.array(z.string()).optional(), step_descriptions: z.array(z.string()).optional(),
    step_key: z.string().optional(), pad: z.string().optional() },
}, respond("ymspro_metrology_trend", a => ymsproMetTrend(rt,a)));
const impactShape = {
  level: z.enum(["wafer","zone","site_zone"]).default("wafer"), product_family: z.string().optional(), test_type: z.string().optional(), lot: z.string().optional(),
  configure_only: z.boolean().optional(), page_id: pageId.optional(), limit: z.number().int().min(1).max(500).optional(),
};
const impactDescription = "Run the impact wizard with all-time and the page's default selections. Set configure_only to choose filters or parameters with ymspro_act. Resume with target, level and page_id. Returns the page's table or prompts. Close page_id after use.";
server.registerTool("ymspro_wat_impact", { description: impactDescription, inputSchema: { ...impactShape, target: z.enum(["cp","sp_ws","ft","ft_sp"]) } },
  respond("ymspro_wat_impact", a => ymsproImpact(rt,"WAT",a)));
server.registerTool("ymspro_metrology_impact", { description: impactDescription, inputSchema: { ...impactShape, target: z.enum(["cp","sp_ws","wat"]) } },
  respond("ymspro_metrology_impact", a => ymsproImpact(rt,"Metrology",a)));

async function shutdown() {
  await rt.close();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.stdin.on("close", shutdown);

await server.connect(new StdioServerTransport());
log("info", "ymspro MCP server ready", { version: PACKAGE_VERSION });
