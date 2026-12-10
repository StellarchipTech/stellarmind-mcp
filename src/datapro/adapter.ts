import { randomUUID } from "node:crypto";
import type { BrowserContext, Locator, Page, Response } from "playwright-core";
import { LoginRequiredError, type PortalSession } from "../browser/session.js";

/** DataPro column type codes as returned by data/columns and dataLoading/*. */
export const DP_TYPE = { 1: "String", 2: "Integer", 3: "Double", 4: "DateTime" } as Record<number, string>;

export interface DpTable {
  id: string;
  tableName: string;
  defaultTypeOfCol?: Record<string, number>;
  failedFiles?: unknown[];
  code?: number;
  message?: string;
}

/**
 * Table reads shared by DataPro Web and DataPro Desktop (same API shapes, different base path).
 * `ws` is the Web workspace ID; Desktop has a single workspace and ignores it.
 */
export interface TableReader {
  listTables(ws: string): Promise<DpTable[]>;
  columns(ws: string, tableId: string): Promise<{ name: string; type: number }[]>;
  totalRows(ws: string, tableId: string): Promise<number>;
  readColumns(ws: string, tableId: string, cols: string[], total?: number, pageSize?: number): Promise<Record<string, unknown[]>>;
  readRange(ws: string, tableId: string, cols: string[], start: number, count: number): Promise<Record<string, unknown[]>>;
}

export interface DpWorkspace {
  /** Browser tab showing the workspace; only UI steps (New Analysis, import) need one. */
  page?: Page;
  workbookId: number;
  workspaceId: string;
}

export interface DpWorkbook {
  id: number;
  name: string;
  createBy: string;
  description: string;
  isPublic: boolean;
  updateAt: string;
}

export interface DpOpenWorkspace {
  workspaceId: string;
  workbookId: number;
  workbookName: string;
  temp: boolean;
  changed: boolean;
  openAt: string;
  lastAccess: string;
  user: string;
}

export class DataProTimeoutError extends Error {
  readonly code = "upload_timeout";
}

export class DataProWorkspaceLimitError extends Error {
  readonly code = "workspace_limit";
  constructor(message: string, readonly open: DpOpenWorkspace[]) {
    super(message);
  }
}

const WB_URL = /\/drilldown\/workbook\/(\d+)\/([0-9a-f-]{36})/;

/**
 * DataPro Web adapter. UI steps (open a workspace, import a file) are driven by Playwright because
 * the workspace is stateful in the browser; every read and every verification goes through the
 * workspace-scoped REST API with the dedicated profile's session.
 */
export class DataProWeb implements TableReader {
  constructor(private readonly session: PortalSession) {}

  private get base() {
    return this.session.env.baseUrl;
  }

  workbookLink(workbookId: number): string {
    return `${this.base}/drilldown#/drilldown/workbook/${workbookId}/0?from=share`;
  }

  async userName(): Promise<string> {
    const who = await this.session.whoami();
    if (!who) throw new LoginRequiredError(this.session.env.name, this.session.loginUrl, "DataPro needs a signed-in session");
    return who.userName;
  }

  async listWorkbooks(): Promise<DpWorkbook[]> {
    const user = await this.userName();
    const r = await this.session.api<any>("/api/v1/yms/drilldown/workbook/list", { query: { user } });
    return (r.data ?? []) as DpWorkbook[];
  }

  // ---------- UI: workspaces ----------

  private async dismissNotices(page: Page) {
    // "Version Upgrade" notice on the workbook list covers the toolbar on first visit.
    for (let i = 0; i < 3; i++) {
      const notice = page.getByText("Version Upgrade", { exact: true }).first();
      if (!(await notice.isVisible().catch(() => false))) return;
      await page.locator("span.el-icon-close:visible").first().click().catch(() => {});
      await page.waitForTimeout(600);
    }
  }

  private async openFromList(click: (list: Page) => Promise<void>): Promise<DpWorkspace> {
    const ctx: BrowserContext = await this.session.context();
    const list = await ctx.newPage();
    try {
      await list.goto(`${this.base}${this.session.env.dataproHome}`, { waitUntil: "domcontentloaded" });
      await list.getByText("New Analysis", { exact: false }).first().waitFor({ timeout: 30_000 });
      if (list.url().includes("/sso")) throw new LoginRequiredError(this.session.env.name, this.session.loginUrl, "DataPro redirected to sign-in");
      await this.dismissNotices(list);
      const popupP = ctx.waitForEvent("page", { timeout: 60_000 });
      await click(list);
      const page = await popupP;
      await page.waitForURL(WB_URL, { timeout: 60_000 });
      const m = WB_URL.exec(page.url())!;
      await page.getByText("Data Tables", { exact: true }).first().waitFor({ timeout: 60_000 });
      return { page, workbookId: Number(m[1]), workspaceId: m[2] };
    } finally {
      await list.close().catch(() => {});
    }
  }

  /** Files ▸ New Analysis: a temporary private workbook with its own workspace. */
  async openNewAnalysis(): Promise<DpWorkspace> {
    await this.ensureWorkspaceSlot();
    return this.openFromList(async (list) => {
      await list.getByText("New Analysis", { exact: false }).first().click();
    });
  }

  /** Workspaces this account has open on the server (DataPro allows only a few per user). */
  async openWorkspaceList(): Promise<{ max: number; open: DpOpenWorkspace[] }> {
    const user = await this.userName();
    const [max, open] = await Promise.all([
      this.session.api<any>("/api/v1/yms/drilldown/workbook/workspaceMaxSize"),
      this.session.api<any>("/api/v1/yms/drilldown/workbook/workspaceCount", { query: { user } }),
    ]);
    return { max: Number(max.data), open: (open.data ?? []) as DpOpenWorkspace[] };
  }

  private async ensureWorkspaceSlot() {
    const { max, open } = await this.openWorkspaceList();
    if (open.length >= max)
      throw new DataProWorkspaceLimitError(
        `DataPro allows ${max} open workspaces per user and ${open.length} are open: ${open.map((w) => `${w.workbookName} (${w.workbookId}${w.temp ? ", temporary" : ""})`).join("; ")}. Close one in DataPro Web and retry.`,
        open,
      );
  }

  /**
   * Open an existing workbook in a fresh server-side workspace and load its tables, using the same
   * calls as DataPro's own workbook page: workbook/open (client-generated workspace id, parameters
   * in the query), then dataLoading/getLoadingPlan and applyLoadingOp for each step. No browser tab
   * is opened, so nothing else races the load. Until the plan is applied, tables are listed but
   * report 0 rows and no columns.
   */
  async openWorkbook(workbookId: number, timeoutMs = 120_000): Promise<DpWorkspace> {
    const user = await this.userName();
    await this.ensureWorkspaceSlot();
    const r = await this.session.api<any>("/api/v1/yms/drilldown/workbook/open", {
      method: "POST",
      body: {},
      query: { workbookId, autoSave: "false", openRecent: "false", user, autoRun: "false", workspaceId: randomUUID() },
    });
    const workspaceId = String(r.data);
    const ws: DpWorkspace = { workbookId, workspaceId };
    try {
      await this.session.api(`/api/v1/yms/drilldown/workspace/activate/${workspaceId}`, { method: "PUT", body: {}, query: { workspaceId } }).catch(() => {});
      const plan = await this.session.api<any>(`/api/v1/yms/drilldown/dataLoading/getLoadingPlan/${workspaceId}`, {
        method: "POST",
        body: [],
        query: { cleanEmbed: "false", tableProcessClean: "false", workspaceId },
        timeoutMs,
      });
      for (const op of (plan.data ?? []) as Record<string, unknown>[]) {
        const res = await this.session.api<any>(`/api/v1/yms/drilldown/dataLoading/applyLoadingOp/${workspaceId}`, { method: "POST", body: op, query: { workspaceId }, timeoutMs });
        const bad = ((res.data ?? []) as DpTable[]).filter((t) => (t.code ?? 0) !== 0 || t.failedFiles?.length);
        if (bad.length) throw new Error(`DataPro could not load ${bad.map((t) => `${t.tableName}: ${t.message || JSON.stringify(t.failedFiles)}`).join("; ")}`);
      }
      return ws;
    } catch (e) {
      await this.closeWorkspace(ws).catch(() => {});
      throw e;
    }
  }

  /**
   * Close a workspace on the server without saving (as DataPro's own close does: release the
   * workspace license, then workspace/close), and close its browser tab. Saved workbooks are not
   * affected; an unsaved temporary workspace's contents are discarded.
   */
  async closeWorkspace(ws: Pick<DpWorkspace, "workspaceId"> & { page?: Page }): Promise<void> {
    const user = await this.userName();
    await this.session.api("/api/v3/auth/authority/releaseLicenseByUniqueId", { method: "POST", body: { uniqueId: ws.workspaceId } }).catch(() => {});
    await this.session.api("/api/v1/yms/drilldown/workspace/close", { method: "POST", body: {}, query: { workspaceId: ws.workspaceId, autoSave: "false", user } });
    const page = ws.page ?? (await this.findOpenWorkspace(ws.workspaceId))?.page;
    await page?.close().catch(() => {});
  }

  // ---------- UI: import ----------

  /**
   * Files ▸ Import Data from ▸ Local Files ▸ CSV (Single). Turns off "Hide Empty Rows/Cols" so no
   * column or row is dropped, then waits for dataLoading/createAndEdit to report the table.
   * The preview's type guesses use only the first 100 rows; the final load re-infers types from
   * the whole file, and verifyTable checks the result rather than trusting either.
   */
  async importCsv(ws: DpWorkspace, filePath: string, timeoutMs = 180_000): Promise<{ table: DpTable; requestOptions: Record<string, unknown> }> {
    const p = ws.page;
    if (!p) throw new Error("Importing a file needs the workspace open in a browser tab (use openNewAnalysis)");
    await p.bringToFront();
    await p.getByText("Files", { exact: true }).first().click();
    await p.getByText("Import Data from", { exact: false }).first().hover();
    await p.getByText("Local Files", { exact: true }).first().hover();
    const fcP = p.waitForEvent("filechooser", { timeout: 20_000 });
    await p.getByText("CSV/TXT/XLS/XLSX/AD3/AD5(Single)", { exact: true }).first().click();
    const fc = await fcP;
    await fc.setFiles(filePath);

    // The preview is a vxe-modal (position: fixed), not an el-dialog.
    const dialog = p.locator(".import-preview-modal").first();
    await dialog.getByText("Contains Headers", { exact: true }).waitFor({ timeout: timeoutMs });
    for (const label of ["Hide Empty Rows", "Hide Empty Cols"]) await this.setDialogCheckbox(dialog, label, false);

    const loadP = p.waitForResponse((r: Response) => r.url().includes("/dataLoading/createAndEdit/") && r.request().method() === "POST", { timeout: timeoutMs });
    await dialog.locator("button.ok-footer-btn").click();
    let res: Response;
    try {
      res = await loadP;
    } catch {
      throw new DataProTimeoutError(`DataPro did not confirm the load within ${Math.round(timeoutMs / 1000)} s; the table may still have been created`);
    }
    const req = JSON.parse(res.request().postData() ?? "{}");
    const body = await res.json();
    if (body.code !== 0) throw new Error(`DataPro load failed: ${body.message}`);
    const t = (body.data ?? [])[0] as DpTable | undefined;
    if (!t?.id) throw new Error("DataPro load returned no table");
    if (t.failedFiles?.length) throw new Error(`DataPro reported failed files: ${JSON.stringify(t.failedFiles)}`);
    const { fileUri: _f, ...requestOptions } = req;
    return { table: t, requestOptions };
  }

  private async setDialogCheckbox(dialog: Locator, label: string, checked: boolean) {
    const item = dialog.locator(".ip-settings__item").filter({ has: dialog.page().getByText(label, { exact: true }) }).first();
    const box = item.locator(".el-checkbox, .vxe-checkbox, input[type=checkbox]").first();
    const isChecked = async () =>
      box.evaluate((el) => {
        const input = el.matches("input") ? (el as HTMLInputElement) : el.querySelector("input[type=checkbox]");
        return el.classList.contains("is-checked") || el.classList.contains("is--checked") || !!(input as HTMLInputElement | null)?.checked;
      });
    if ((await isChecked()) !== checked) await box.click();
    if ((await isChecked()) !== checked) throw new Error(`Could not set Import Preview option "${label}" to ${checked}`);
  }

  /** A workspace tab still open in the dedicated browser (e.g. after an MCP server restart). */
  async findOpenWorkspace(workspaceId: string): Promise<DpWorkspace | null> {
    const ctx = await this.session.context();
    const page = ctx.pages().find((p) => p.url().includes(workspaceId));
    if (!page) return null;
    const m = WB_URL.exec(page.url());
    return m ? { page, workbookId: Number(m[1]), workspaceId: m[2] } : null;
  }

  // ---------- API: workspace-scoped reads ----------

  private wsApi<T = any>(ws: string, path: string, init: { body?: unknown; query?: Record<string, string | number> } = {}) {
    return this.session.api<T>(path, { ...init, query: { workspaceId: ws, ...(init.query ?? {}) } });
  }

  async listTables(ws: string): Promise<DpTable[]> {
    const r = await this.wsApi<any>(ws, `/api/v1/yms/drilldown/data/tables/${ws}`);
    return r.data ?? [];
  }

  async columns(ws: string, tableId: string): Promise<{ name: string; type: number }[]> {
    const r = await this.wsApi<any>(ws, `/api/v1/yms/drilldown/data/columns/${ws}`, { query: { tableId } });
    return (r.data ?? []).map((c: any) => ({ name: c.name, type: c.type }));
  }

  async totalRows(ws: string, tableId: string): Promise<number> {
    const r = await this.wsApi<any>(ws, `/api/v1/yms/drilldown/table/getTotalRows/${ws}/${tableId}`);
    return Number(r.data);
  }

  /** Read whole columns back from DataPro, paging through table/data/queryByIndex. */
  async readColumns(ws: string, tableId: string, cols: string[], total?: number, pageSize = 1000): Promise<Record<string, unknown[]>> {
    const n = total ?? (await this.totalRows(ws, tableId));
    const out: Record<string, unknown[]> = Object.fromEntries(cols.map((c) => [c, []]));
    for (let start = 0; start < n; start += pageSize) {
      const page = await this.readRange(ws, tableId, cols, start, Math.min(pageSize, n - start));
      for (const c of cols) out[c].push(...page[c]);
    }
    return out;
  }

  /** Rows [start, start+count) of the table in its stored order. */
  async readRange(ws: string, tableId: string, cols: string[], start: number, count: number): Promise<Record<string, unknown[]>> {
    const r = await this.wsApi<any>(ws, `/api/v1/yms/drilldown/table/data/queryByIndex/${ws}`, {
      body: { cols, index: { encoded: true, data: [start, count, 1] }, tableId, sortId: `${tableId}_0` },
    });
    const d = r.data?.data ?? {};
    for (const c of cols) {
      const len = (d[c] ?? []).length;
      if (len !== count) throw new Error(`DataPro returned ${len} values for ${c} at rows ${start}–${start + count - 1}, expected ${count}`);
    }
    return d;
  }

  /** Persist the workspace as a named private workbook (Files ▸ Save as). */
  async saveAs(ws: string, name: string, description: string): Promise<DpWorkbook> {
    const user = await this.userName();
    await this.session.api("/api/v1/yms/drilldown/workbook/saveAs", {
      method: "POST",
      body: {},
      query: { workspaceId: ws, user, name, description, browserWidth: 1024, browserHeight: 768 },
    });
    const wb = (await this.listWorkbooks()).find((w) => w.name === name && w.createBy === user);
    if (!wb) throw new Error(`Saved workbook "${name}" not found in the workbook list`);
    return wb;
  }
}
