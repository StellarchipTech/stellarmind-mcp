import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { PortalSession, LoginRequiredError } from "../browser/session.js";
import type { DpWorkbook } from "../datapro/adapter.js";
import type { DataProWebApp } from "../web/app.js";
import type { ToolResult } from "./runtime.js";
export { webText } from "./web-text.js";

/**
 * DataPro Web's own tools: sign-in, workspace slots and server-side workbooks. Every other DataPro
 * Web tool is the DataPro Desktop tool of the same name, run on the open DataPro Web workbook.
 */

export const WEB_INSTRUCTIONS = `DataPro Web (the portal's DataPro, APX DataPro Web): work in a DataPro Web workbook. The tools run DataPro Web's own code in a hidden browser with the user's YMSPro sign-in, so nothing appears on the user's screen. They are the same tools as DataPro Desktop's, named datapro_web_*.

- Start with datapro_web_status. If it says login_required, call it with sign_in: true; that opens the portal's sign-in page in a browser window for the user. Never ask for or type passwords.
- Workbooks live on the server. datapro_web_list_workbooks lists them; datapro_web_open_workbook opens one by name or id, or new: true starts a New Analysis (a temporary workbook). The first tool that needs a workbook opens a New Analysis by itself.
- DataPro Web allows only a few open workbooks (workspaces) per user. If a tool returns workspace_limit, show the user the open ones and ask which to close (datapro_web_close_workbook with workspace_id).
- A New Analysis is lost when it is closed. Before you finish, save the work the user wants to keep: datapro_web_save_workbook with a name (never reuses an existing workbook name unless the user agreed, overwrite: true). Closing with unsaved changes needs the user's agreement (discard_unsaved: true).
- datapro_web_import uploads the files from this PC (CSV checked cell by cell; TXT, Excel, AD3/AD5, STDF, Klarf, Pin Board, WAT.lot, MDM, S-parameter, DataPro parsers). DataPro never replaces an existing table: a duplicate name gets a suffix, which the result reports.
- datapro_web_read_rows and datapro_web_describe_table read values back. Tables and rows: datapro_web_table, datapro_web_edit_rows, datapro_web_filter_rows, datapro_web_export_table (saves the file on this PC). Deleting tables, rows or columns needs the user's agreement first (confirm: true).
- Statistics: datapro_web_statistics_catalog, then datapro_web_statistics (DataPro's engine; quote its numbers). Charts: datapro_web_chart_catalog, datapro_web_chart (returns a picture; look at it before describing), datapro_web_sheets. Maps: datapro_web_map. Transforms: datapro_web_transform; columns: datapro_web_columns.
- datapro_web_dashboard lays sheets out on a Dashboard sheet; datapro_web_export_ppt writes chosen sheets to a .pptx on this PC.
- datapro_web_configuration manages saved wafer, zone, color-map and other configurations; datapro_web_scripts runs the user's saved scripts after they approved that script (sha256 + confirm: true).
- datapro_web_capture shows what the workbook looks like. If a result has app_messages, DataPro showed those popups; report them.

This is DataPro Web, not DataPro Desktop. Use DataPro Desktop only when the user asks for it. Report what the tools return (verification counts, renamed tables, unsaved state).`;

type Respond = (name: string, run: () => Promise<ToolResult>) => () => Promise<any>;

async function tablesOf(app: DataProWebApp) {
  const out = [];
  for (const t of (await app.listTables("")).slice(0, 50)) {
    const [rows, cols] = await Promise.all([app.totalRows("", t.id).catch(() => null), app.columns("", t.id).catch(() => [])]);
    out.push({ id: t.id, name: t.tableName, rows, columns: cols.length });
  }
  return out;
}

async function workbookInfo(app: DataProWebApp) {
  const wb = app.workbook;
  if (!wb) return null;
  const st = await app.uiState();
  return { workbook_id: wb.workbookId, workspace_id: wb.workspaceId, name: wb.name ?? "New Analysis (temporary, not saved yet)", temporary: wb.temporary, unsaved_changes: st.unsavedChanges, tables: await tablesOf(app) };
}

async function findWorkbook(app: DataProWebApp, ref: string): Promise<DpWorkbook> {
  const all = await app.portal.listWorkbooks();
  const byId = all.find((w) => String(w.id) === ref.trim());
  if (byId) return byId;
  const byName = all.filter((w) => w.name === ref);
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) throw new Error(`${byName.length} workbooks are named "${ref}"; pass the id (${byName.map((w) => w.id).join(", ")}).`);
  const near = all.filter((w) => w.name.toLowerCase().includes(ref.toLowerCase())).slice(0, 10);
  throw new Error(`No DataPro Web workbook "${ref}".${near.length ? ` Similar: ${near.map((w) => `${w.name} (${w.id})`).join(", ")}.` : ""}`);
}

export function registerWebWorkbookTools(server: McpServer, app: DataProWebApp, respond: Respond) {
  server.registerTool(
    "datapro_web_status",
    {
      title: "DataPro Web status",
      description:
        "Signed-in portal account, DataPro Web's open workspaces (the per-user limit and which are open), and the workbook these tools work in: id, name, temporary or saved, unsaved changes, its tables with row and column counts. sign_in: true opens the portal's sign-in page in a browser window and waits (wait_minutes, default 5) while the user signs in.",
      inputSchema: { sign_in: z.boolean().optional(), wait_minutes: z.number().int().min(1).max(15).optional() },
    },
    (a) =>
      respond("datapro_web_status", async () => {
        const s = app.session;
        let who = await s.whoami().catch(() => null);
        if (!who) {
          await s.refreshSignIn().catch(() => {});
          who = await s.whoami().catch(() => null);
        }
        if (!who && a.sign_in) {
          const visible = new PortalSession(app.env);
          try {
            who = await visible.waitForLogin(Math.min(Math.max(a.wait_minutes ?? 5, 1), 15) * 60_000);
          } finally {
            await visible.close().catch(() => {});
          }
          if (who) await s.refreshSignIn();
        }
        if (!who) throw new LoginRequiredError(app.env.name, s.loginUrl, "not signed in");
        const slots = await app.portal.openWorkspaceList();
        return {
          status: "ok",
          environment: { name: app.env.name, base_url: app.env.baseUrl },
          account: who.userName,
          workspaces: {
            max_open: slots.max,
            open: slots.open.map((w) => ({ workbook_id: w.workbookId, name: w.workbookName, temporary: w.temp, workspace_id: w.workspaceId, this_session: w.workspaceId === app.workbook?.workspaceId })),
          },
          app: { version: null, backend: app.env.baseUrl },
          ...(await (async () => {
            const wb = await workbookInfo(app);
            // Same shape as DataPro Desktop's status: the workbook, and its tables at the top level.
            return wb ? { workbook: { ...wb, tables: undefined }, tables: wb.tables } : { workbook: null, tables: [] };
          })()),
          note: app.workbook ? "Tools work in this workbook." : "No workbook open yet: the first tool that needs one opens a New Analysis, or use datapro_web_open_workbook.",
        };
      })(),
  );

  server.registerTool(
    "datapro_web_list_workbooks",
    {
      title: "List DataPro Web workbooks",
      description: "The user's DataPro Web workbooks (private, public and shared ones the account can open): id, name, owner, last update, description. Optional name filter.",
      inputSchema: { name_contains: z.string().optional(), limit: z.number().int().min(1).max(500).optional() },
    },
    (a) =>
      respond("datapro_web_list_workbooks", async () => {
        const all = await app.portal.listWorkbooks();
        const hits = all.filter((w) => !a.name_contains || w.name.toLowerCase().includes(a.name_contains.toLowerCase()));
        return {
          status: "ok",
          total: hits.length,
          workbooks: hits.slice(0, a.limit ?? 100).map((w: any) => ({ id: w.id, name: w.name, owner: w.createBy, updated_at: w.updateTime ?? w.updatedAt ?? null, description: w.description || undefined })),
        };
      })(),
  );

  server.registerTool(
    "datapro_web_open_workbook",
    {
      title: "Open a DataPro Web workbook",
      description:
        "Open a saved DataPro Web workbook (by name or id) and load its tables, or start a New Analysis (new: true), in a hidden browser; later tools work in it. The workbook these tools had open is closed first, which needs no unsaved changes there: otherwise this stops with unsaved_changes (save it, or discard_unsaved: true after the user agreed). Uses one of the account's open-workspace slots.",
      inputSchema: {
        workbook: z.string().optional().describe("Workbook name or id, from datapro_web_list_workbooks."),
        new: z.boolean().optional().describe("Start a New Analysis (temporary until saved) instead."),
        discard_unsaved: z.boolean().optional().describe("Close the current workbook even with unsaved changes; only after the user agreed."),
      },
    },
    (a) =>
      respond("datapro_web_open_workbook", async () => {
        if (!a.new && !a.workbook) throw new Error("Pass workbook (name or id) or new: true.");
        const target = a.workbook ? await findWorkbook(app, a.workbook) : null;
        const prev = await app.closeWorkbook({ discard: !!a.discard_unsaved });
        if (target) await app.openSaved(target);
        else await app.newAnalysis();
        return { status: "ok", closed_previous: prev.closed ? { name: prev.closed.name ?? "New Analysis", discarded_unsaved_changes: prev.discarded_unsaved } : null, workbook: await workbookInfo(app) };
      })(),
  );

  server.registerTool(
    "datapro_web_save_workbook",
    {
      title: "Save the DataPro Web workbook",
      description:
        "Save the open workbook on the server. With name: save as a new private workbook of that name (required for a New Analysis); an existing workbook of that name is never replaced unless overwrite is true after the user agreed. Without name: save the opened saved workbook in place. Checks the workbook list afterwards.",
      inputSchema: { name: z.string().min(1).max(200).optional(), description: z.string().max(500).optional(), overwrite: z.boolean().optional() },
    },
    (a) =>
      respond("datapro_web_save_workbook", async () => {
        await app.connect();
        const wb = app.workbook!;
        if (!a.name) {
          if (wb.temporary) return { status: "name_required", message: "This is a New Analysis; give it a name to save it (name)." };
          await app.save();
          return { status: "ok", saved: { workbook_id: wb.workbookId, name: wb.name }, workbook: await workbookInfo(app) };
        }
        const user = await app.portal.userName();
        const clash = (await app.portal.listWorkbooks()).find((w) => w.name === a.name && w.createBy === user);
        if (clash && clash.id !== wb.workbookId && !a.overwrite)
          return { status: "workbook_exists", workbook: { id: clash.id, name: clash.name }, message: "A workbook with this name exists. Ask the user whether to replace it (overwrite: true) or choose another name." };
        const saved = await app.saveAs(a.name, a.description ?? "");
        return { status: "ok", saved: { workbook_id: saved.id, name: saved.name, link: app.portal.workbookLink(saved.id) }, workbook: await workbookInfo(app) };
      })(),
  );

  server.registerTool(
    "datapro_web_close_workbook",
    {
      title: "Close a DataPro Web workbook",
      description:
        "Close the workbook these tools work in, freeing its workspace slot. Stops with unsaved_changes unless discard_unsaved is true after the user agreed (a New Analysis is then lost). workspace_id instead closes another open workspace of this account (from datapro_web_status), e.g. one left open, after the user agreed: its unsaved changes are lost.",
      inputSchema: { discard_unsaved: z.boolean().optional(), workspace_id: z.string().optional(), confirm: z.boolean().optional().describe("Required with workspace_id.") },
    },
    (a) =>
      respond("datapro_web_close_workbook", async () => {
        if (a.workspace_id && a.workspace_id !== app.workbook?.workspaceId) {
          const open = (await app.portal.openWorkspaceList()).open.find((w) => w.workspaceId === a.workspace_id);
          if (!open) throw new Error(`No open workspace ${a.workspace_id} for this account.`);
          if (!a.confirm) return { status: "confirmation_required", workspace: { name: open.workbookName, workbook_id: open.workbookId, temporary: open.temp }, message: "Closing it discards its unsaved changes. Ask the user, then pass confirm: true." };
          await app.portal.closeWorkspace({ workspaceId: a.workspace_id });
          return { status: "ok", closed: { name: open.workbookName, workbook_id: open.workbookId } };
        }
        const r = await app.closeWorkbook({ discard: !!a.discard_unsaved });
        return { status: "ok", closed: r.closed ? { name: r.closed.name ?? "New Analysis", workbook_id: r.closed.workbookId } : null, discarded_unsaved_changes: r.discarded_unsaved };
      })(),
  );
}
