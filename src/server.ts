#!/usr/bin/env node
/**
 * stellarmind-yield MCP server (stdio). stdout carries MCP messages only; diagnostics go to stderr.
 * Browser automation stays inside the YMSPro and DataPro Web adapters; tools exchange run, dataset
 * and table IDs rather than rows.
 */
process.env.STELLARMIND_HEADLESS ??= "1"; // no visible window unless sign-in is needed

// Subcommands for an installed copy. With no argument the process is the MCP server goose starts.
const HELP = `stellarmind-yield: MCP server for goose (stdio); goose starts it with no arguments.

  Set up goose and sign in with the stellarmind-mcp command:
  stellarmind-mcp setup         add the three servers to goose (setup --help)
  stellarmind-mcp login         sign in to YMSPro / DataPro Web in the dedicated browser window
  stellarmind-yield --version`;
// setup and login below also stay here for notes that still use the older stellarmind-yield commands.
const sub = process.argv[2];
if (sub === "setup") {
  const { runSetup } = await import("./setup/goose.js");
  process.exit(await runSetup(process.argv.slice(3)));
}
if (sub === "login") {
  const { runLogin } = await import("./login.js");
  process.exit(await runLogin(process.argv[3], Number(process.argv[4] ?? 10)));
}
if (sub === "--version") {
  const { PACKAGE_VERSION } = await import("./config.js");
  console.log(PACKAGE_VERSION);
  process.exit(0);
}
if (sub !== undefined) {
  // A typo must not leave a silent server waiting on stdin.
  const known = sub === "--help" || sub === "-h" || sub === "help";
  (known ? console.log : console.error)(known ? HELP : `Unknown command "${sub}".\n\n${HELP}`);
  process.exit(known ? 0 : 1);
}

import { PACKAGE_VERSION } from "./config.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { dataproAnalyze, dataproImport } from "./tools/datapro.js";
import { SECTION_NAMES, SECTIONS, type SectionName } from "./report/deck.js";
import { reportCreatePptx } from "./tools/report.js";
import { DefaultRuntime, guard, type ToolResult } from "./tools/runtime.js";
import { ymsGetYield, ymsInvestigateWafers, ymsOpenSession } from "./tools/yms.js";
import { log } from "./util/log.js";

const INSTRUCTIONS = `Wafer-yield investigation across YMSPro (CP test yield) and DataPro Web (analysis workbooks), with a PowerPoint summary built from verified results.

Use only the steps the user's request needs, passing IDs between tools (never rows):
- yms_open_session: confirms the environment, signed-in account and visible products.
- yms_get_yield(product, ...): trend, record counts and low-yield records. "Recent" means the default last 30 calendar days by test time. Returns run_id, dataset_id and dataset_csv.
  - status no_recent_tests: tell the user plainly that the requested period has no tests and give the offered period with its actual dates. Never present historical data as recent. If the user asked for the whole workflow, continue with the recommended offer's window and label every later result as historical with those dates.
  - The result says which source was used (live YMSPro or a configured YMSPro export file) and why; repeat that to the user.
- yms_investigate_wafers(run_id, wafer_tests): choose the records yourself from candidates / lowest_per_stage (use record_id).
- datapro_import / datapro_analyze: DataPro Web only. If the user asked for DataPro Desktop, use the separate DataPro Desktop extension instead (it accepts the same run_id); never switch between Web and Desktop without the user asking.
- report_create_pptx(run_id, sections): you choose which sections to include and their order to fit the request (see the tool's section list; each section is one slide). Omit sections to get every section the run can support. Give the user the returned path and slide outline.

Rules: if any tool returns login_required, stop, tell the user to sign in in the browser window that opens (call yms_open_session with wait_for_login_minutes), then retry; it never means zero wafers. Findings are suspected causes with the evidence needed; never describe them as a confirmed root cause. Report the filters applied, record counts and any missing evidence the tools return.`;

const rt = new DefaultRuntime();
const server = new McpServer({ name: "stellarmind-yield", version: PACKAGE_VERSION }, { instructions: INSTRUCTIONS });

function respond(name: string, run: () => Promise<ToolResult>) {
  return async () => {
    const t0 = Date.now();
    log("info", `tool ${name} start`);
    const result = await guard(run);
    log(result.status === "error" ? "error" : "info", `tool ${name} done`, { status: result.status, ms: Date.now() - t0, ...(result.status === "error" ? { message: result.message } : {}) });
    return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 1) }], isError: result.status === "error" };
  };
}

const env = z.string().optional().describe("Configured environment name; default the configured default environment.");
const runId = z.string().optional().describe("run_id returned by yms_get_yield.");

server.registerTool(
  "yms_open_session",
  {
    title: "Open YMSPro / DataPro Web session",
    description:
      "Reuse the authorized session in the dedicated browser profile and verify the environment, signed-in account, products visible in YMSPro and DataPro Web reachability. If no one is signed in it opens the sign-in page in a visible dedicated browser window and returns login_required (or waits up to wait_for_login_minutes for the user to sign in). No credentials pass through this tool.",
    inputSchema: { environment: env, wait_for_login_minutes: z.number().min(0).max(15).optional().describe("Wait this long for the user to finish signing in (0 = return at once).") },
  },
  (a) => respond("yms_open_session", () => ymsOpenSession(rt, a))(),
);

server.registerTool(
  "yms_get_yield",
  {
    title: "CP yield trend and low-yield wafers",
    description:
      "Weekly CP yield trend, tested and unique wafer counts, and low-yield candidates for a product, per stage, over a test-time window (default: last 30 calendar days, CP1 and CP2). Yield = PassDie/TestDie x 100 per wafer-test record. Keeps YMS's LowYieldFlag separate from an analytical screen (stage-specific P05 of the prior 90 days; no threshold is set when that baseline is too small). " +
      "Source auto: live YMSPro when it has the product, otherwise the product's configured YMSPro export file (the result says which and why). Returns run_id and dataset_id for the next tools, the filters applied and record counts. status no_recent_tests means the requested period is empty: report that and the offered period with its dates.",
    inputSchema: {
      environment: env,
      product: z.string().describe("Product family name as YMSPro shows it (yms_open_session lists the products with CP data)."),
      stages: z.array(z.string()).optional().describe('Test stages, default ["CP1","CP2"].'),
      window: z
        .object({ last_days: z.number().int().min(1).max(730).optional(), start: z.string().optional().describe("YYYY-MM-DD"), end: z.string().optional().describe("YYYY-MM-DD") })
        .optional()
        .describe("Test-time window: {last_days} (default 30) or {start, end} inclusive."),
      retest_policy: z.enum(["all_records", "latest_per_wafer_stage", "first_per_wafer_stage"]).optional().describe("Default all_records: every wafer-test record counts; retests stay distinct by record ID."),
      screen: z.enum(["p05_prior_baseline", "p05_in_window"]).optional().describe("Analytical low-yield screen; default p05_prior_baseline."),
      source: z.union([z.enum(["auto", "yms"]), z.object({ export_file: z.string() })]).optional().describe("Default auto. Only pass export_file if the user names a file."),
      max_candidates: z.number().int().min(1).max(50).optional(),
    },
  },
  (a) => respond("yms_get_yield", () => ymsGetYield(rt, a))(),
);

server.registerTool(
  "yms_investigate_wafers",
  {
    title: "Investigate wafers against lot peers",
    description:
      "For each selected wafer-test record: gap to the other wafers of the same lot and stage, fail bins ranked by excess percentage points over the peer mean, available drilldown evidence (tester, prober, probe card, test program, probe site, wafer map) and what is missing. Findings separate observed loss, suspected cause and evidence needed. Prefer record_id (repeat tests of one wafer are separate records).",
    inputSchema: {
      run_id: runId,
      dataset_id: z.string().optional(),
      wafer_tests: z
        .array(z.union([z.object({ record_id: z.string() }), z.object({ wafer_id: z.string(), stage: z.string() })]))
        .min(1)
        .max(10)
        .describe("Records to investigate: [{record_id}] from yms_get_yield's candidates or lowest_per_stage, or [{wafer_id, stage}]."),
      top_bins: z.number().int().min(1).max(10).optional(),
      min_excess_pp: z.number().min(0).optional().describe("Smallest excess over the peer mean worth reporting, in pp; default 1."),
    },
  },
  (a) => respond("yms_investigate_wafers", () => ymsInvestigateWafers(rt, a as any))(),
);

server.registerTool(
  "datapro_import",
  {
    title: "Import run data into DataPro Web",
    description:
      "Export every in-scope record of a run (or dataset) to a new private DataPro Web workbook and verify it against the export: row count, schema and types, stage counts, flags, every cell, spot checks. Returns the workbook link and table ID. Idempotent by checksum: a retry reopens and re-verifies the earlier import instead of uploading again; an existing workbook is never overwritten. DataPro Web only; DataPro Desktop has its own extension.",
    inputSchema: { run_id: runId, dataset_id: z.string().optional(), workbook_name: z.string().optional().describe("Optional workbook name; default SM_<product>_<dataset_id>."), environment: env },
  },
  (a) => respond("datapro_import", () => dataproImport(rt, a))(),
);

server.registerTool(
  "datapro_analyze",
  {
    title: "Compare wafers with lot peers in DataPro Web",
    description:
      "Run an analysis on the run's verified DataPro Web table. Default preset fail_bins_vs_lot_peers: the investigated wafers vs the other wafers of their lot, split by stage, fail-bin rates and excess pp, computed from values read back from DataPro and cross-checked against the export. Preset custom_compare compares numeric columns for a selection vs peers. Returns the result and a chart reference.",
    inputSchema: {
      run_id: z.string().describe("run_id with a verified datapro_import."),
      table_id: z.string().optional(),
      workbook_id: z.number().int().optional(),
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
        .optional()
        .describe("Default: fail_bins_vs_lot_peers for the investigated records."),
      environment: env,
    },
  },
  (a) => respond("datapro_analyze", () => dataproAnalyze(rt, a as any))(),
);

const sectionName = z.enum(SECTION_NAMES as [SectionName, ...SectionName[]]);
server.registerTool(
  "report_create_pptx",
  {
    title: "PowerPoint report from verified results",
    description:
      "Render a .pptx from the run's verified record, one slide per requested section, in the order given. Sections: " +
      SECTION_NAMES.map((n) => `${n} (${SECTIONS[n].title}; needs ${SECTIONS[n].needs})`).join("; ") +
      ". A section can repeat with a different record_id. Omit sections for every section the run supports (title slide only when asked). Every figure comes from the run record; speaker notes record run ID, filters, yield definition and DataPro table references. The file is reopened and checked (slide count, notes, every figure, chart values). status not_ready lists what each missing section needs; an existing output_path is never replaced unless overwrite is true.",
    inputSchema: {
      run_id: z.string(),
      sections: z
        .array(z.union([sectionName, z.object({ section: sectionName, record_id: z.string().optional(), source: z.enum(["web", "desktop"]).optional() })]))
        .max(20)
        .optional()
        .describe('Sections in slide order, e.g. ["trend", {"section":"wafer_detail","record_id":"..."}, "findings"]. record_id applies to wafer_detail, datapro_comparison and findings; source (web or desktop) to datapro_comparison.'),
      output_path: z.string().optional().describe("Optional .pptx path; default a new file under the reports folder of the server's data directory."),
      overwrite: z.boolean().optional().describe("Replace an existing output_path; only after the user agreed."),
    },
  },
  (a) => respond("report_create_pptx", () => reportCreatePptx(rt, a as any))(),
);

async function shutdown(code = 0) {
  await rt.close().catch(() => {});
  process.exit(code);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
process.stdin.on("close", () => void shutdown());
process.on("uncaughtException", (e) => log("error", "uncaught", { message: e.message }));
process.on("unhandledRejection", (e) => log("error", "unhandled rejection", { message: (e as Error)?.message ?? String(e) }));

await server.connect(new StdioServerTransport());
log("info", "stellarmind-yield MCP server ready on stdio", { pid: process.pid, node: process.version });
