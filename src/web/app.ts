import { mkdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import type { BrowserContext, Page } from "playwright-core";
import { loadEnvironment, type EnvironmentConfig } from "../config.js";
import { LoginRequiredError } from "../browser/session.js";
import { DataProWeb, type DpWorkbook } from "../datapro/adapter.js";
import { DataProDesktop, IN_APP_PRELUDE, type UiState } from "../desktop/app.js";
import { HiddenSession } from "../ymspro/hidden.js";
import { userStateDir } from "../util/platform.js";

/**
 * DataPro Web, driven the way DataProDesktop drives the Desktop window: DataPro Web is the same
 * front-end app, so every DataPro Desktop tool runs here unchanged through `run` (DataPro's own
 * store and components, in a workbook page of a hidden browser) and `request` (the same backend
 * calls, under the portal's /api/v1/yms/drilldown paths for this workbook's workspace).
 *
 * Differences from the Desktop app, and nothing else:
 * - The workbook lives on the server, in a workspace. Opening one takes one of the account's few
 *   workspace slots; close() gives it back. A New Analysis is a temporary workbook until saved.
 * - Files travel: imports upload the PC's files first (stageFiles); exports and PowerPoint decks
 *   arrive as browser downloads, saved to the PC (downloadsDir).
 * - It signs in with the YMSPro sign-in (stellarmind-mcp login); nothing is shown on screen.
 */

/** Desktop backend paths (/api/v1/g/...) whose DataPro Web path takes no workspace segment. */
const NO_WORKSPACE = new Set([
  "plugin/parser",
  "plugin/parser/multi",
  "plugin/pyParser",
  "plugin/pyParser/multi",
  "stats/anovaInteraction/run",
  "stats/asplan/run",
  "stats/bibd/run",
  "stats/customDesign/run",
  "stats/distributionProfiler/run",
  "stats/doe/run",
  "stats/doeoptmizer/run",
  "stats/mixturedesign/run",
  "stats/newDoetaguchiDesign/run",
  "stats/oneSampleMean/run",
  "stats/oneSampleProportion/run",
  "stats/pfaScale/run",
  "stats/powerAnova/run",
  "stats/sigmaql/run",
  "stats/twoSampleMean/run",
  "stats/twoSampleProportion/run",
]);
/** Paths that carry ids after the workspace: /api/v1/g/<base>/<id> → .../<base>/<ws>/<id>. */
const ID_SUFFIXED = ["table/getTotalRows"];

/** The DataPro Web path for a DataPro Desktop backend path, in workspace ws. */
export function webPath(path: string, ws: string): string {
  const m = /^\/api\/v1\/g\/(.*)$/.exec(path);
  if (!m) return path;
  const rest = m[1].replace(/\/$/, "");
  for (const base of ID_SUFFIXED) if (rest.startsWith(base + "/")) return `/api/v1/yms/drilldown/${base}/${ws}/${rest.slice(base.length + 1)}`;
  if (NO_WORKSPACE.has(rest)) return `/api/v1/yms/drilldown/${rest}`;
  return `/api/v1/yms/drilldown/${rest}/${ws}`;
}

export class NoWorkbookError extends Error {
  readonly code = "no_workbook";
}

export interface WebWorkbook {
  workbookId: number;
  workspaceId: string;
  name: string | null;
  /** A New Analysis: lost when closed unless saved under a name. */
  temporary: boolean;
}

const WB_URL = /\/drilldown\/workbook\/(\d+)\/([0-9a-f-]{36})/;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const READY = `(() => {
  const r = document.querySelector("#app") && document.querySelector("#app").__vue__;
  if (!r || !r.$store) return false;
  let h = null;
  (function w(v) { if (h) return; if (v.$options.name === "reportHeader") h = v; else v.$children.forEach(w); })(r);
  return !!h && !!r.$store.state.report.workspaceId;
})()`;

const STATE = `(() => {
  const s = document.querySelector("#app").__vue__.$store;
  const r = s.state.report;
  return {
    workspaceId: r.workspaceId || null,
    unsavedChanges: !!r.workspaceChange,
    busy: !!(r.fullScreenLoading || r.loading),
    windowTitle: document.title,
    tables: (r.tableList || []).map((t) => ({ id: t.id, name: t.tableName, sourceType: t.sourceType })),
  };
})()`;

export class DataProWebApp extends DataProDesktop {
  readonly kind = "web" as const;
  readonly env: EnvironmentConfig;
  readonly session: HiddenSession;
  readonly portal: DataProWeb;
  private wb: (WebWorkbook & { page: Page }) | null = null;
  private opening: Promise<Page> | null = null;
  /** When set, files DataPro downloads during run() are saved here (exports, decks). */
  downloadsDir: string | null = null;

  constructor(env: EnvironmentConfig = loadEnvironment()) {
    super({ exe: null, debugPort: 0, launchTimeoutMs: 0 });
    this.env = env;
    this.session = new HiddenSession(env, false);
    this.portal = new DataProWeb(this.session);
  }

  get workbook(): WebWorkbook | null {
    if (!this.wb) return null;
    const { page: _p, ...w } = this.wb;
    return w;
  }

  // ---------------------------------------------------------------- the workbook page

  /** The open workbook's page; opens a New Analysis when no workbook is open yet. */
  override async connect(_opts: { launch?: boolean } = {}): Promise<Page> {
    if (this.wb && !this.wb.page.isClosed()) return this.wb.page;
    this.wb = null;
    if (!this.opening) this.opening = this.newAnalysis().finally(() => (this.opening = null));
    return this.opening;
  }

  private async context(): Promise<BrowserContext> {
    await this.session.requireSignedIn();
    return this.session.context();
  }

  private async attach(page: Page, temporary: boolean, name: string | null): Promise<Page> {
    const t0 = Date.now();
    while (Date.now() - t0 < 120_000) {
      if (page.url().includes("/sso")) throw new LoginRequiredError(this.env.name, this.session.loginUrl, "DataPro Web sent the workbook to the sign-in page");
      if (await page.evaluate(READY).catch(() => false)) break;
      await sleep(500);
    }
    if (!(await page.evaluate(READY).catch(() => false))) throw new Error("The DataPro Web workbook did not finish loading within 2 minutes.");
    await this.dismissStartupNotices(page);
    const m = WB_URL.exec(page.url());
    const st = (await page.evaluate(STATE)) as { workspaceId: string };
    this.wb = { page, workbookId: m ? Number(m[1]) : 0, workspaceId: st.workspaceId ?? m?.[2] ?? "", name, temporary };
    page.on("download", (d) => void this.keepDownload(d));
    return page;
  }

  /**
   * DataPro Web opens a workbook with its own notices on top (Version Upgrade, a welcome popup).
   * Nobody sees this hidden browser, so they are closed; otherwise pictures would show them.
   */
  private async dismissStartupNotices(page: Page) {
    for (let i = 0; i < 6; i++) {
      await sleep(i ? 600 : 1500);
      const left = await page
        .evaluate(`(() => {
          const vis = (el) => !!el && el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== "hidden" && getComputedStyle(el).display !== "none";
          let n = 0;
          for (const b of document.querySelectorAll("button, .el-button, span")) {
            if (!vis(b) || b.children.length > 1) continue;
            if (/^\\s*Close\\s*$/.test(b.textContent || "") && b.closest(".el-dialog, .el-dialog__wrapper, .vxe-modal--wrapper, .swal-modal, .el-message-box, [class*=modal], [class*=dialog], [class*=notice], [class*=upgrade]")) { b.click(); n++; }
          }
          for (const el of document.querySelectorAll("*")) {
            if (el.children.length === 0 && /^Version Upgrade$/.test((el.textContent || "").trim()) && vis(el)) {
              let box = el; for (let k = 0; k < 8 && box; k++, box = box.parentElement) {
                const x = box.querySelector && box.querySelector(".el-icon-close, .el-dialog__headerbtn, [class*=close]");
                if (x && vis(x)) { x.click(); n++; break; }
              }
            }
          }
          return n;
        })()`)
        .catch(() => 0);
      // Popups DataPro raises itself (the same ones the tools report as app_messages).
      const popups = await page.evaluate(`(() => { ${IN_APP_PRELUDE}\n const d = $dialogs(); d.forEach((x) => x.close()); return d.length; })()`).catch(() => 0);
      if (!left && !popups && i > 1) return;
    }
  }

  /** Files ▸ New Analysis: a temporary workbook in its own workspace. */
  async newAnalysis(): Promise<Page> {
    await this.closeWorkbook({ discard: false });
    await this.ensureSlot();
    const ctx = await this.context();
    const list = await ctx.newPage();
    try {
      await list.goto(`${this.env.baseUrl}${this.env.dataproHome}`, { waitUntil: "domcontentloaded" });
      await list.waitForFunction("/New Analysis/.test(document.body.innerText)", null, { timeout: 60_000 }).catch(() => {});
      if (list.url().includes("/sso")) throw new LoginRequiredError(this.env.name, this.session.loginUrl, "DataPro Web sent the workbook list to the sign-in page");
      const popup = ctx.waitForEvent("page", { timeout: 90_000 });
      // A synthetic click reaches DataPro's own handler even under the list's notices; no screen is involved.
      await list.getByText("New Analysis", { exact: true }).first().dispatchEvent("click");
      const page = await popup;
      await page.waitForURL(WB_URL, { timeout: 90_000 });
      return await this.attach(page, true, null);
    } finally {
      await list.close().catch(() => {});
    }
  }

  /** Open a saved workbook (by id) in a new workspace and its page. */
  async openSaved(workbook: DpWorkbook): Promise<Page> {
    await this.ensureSlot();
    const ctx = await this.context();
    const page = await ctx.newPage();
    try {
      await page.goto(`${this.env.baseUrl}/drilldown#/drilldown/workbook/${workbook.id}/0?from=share`, { waitUntil: "domcontentloaded" });
      return await this.attach(page, false, workbook.name);
    } catch (e) {
      await page.close().catch(() => {});
      throw e;
    }
  }

  async ensureSlot() {
    const { max, open } = await this.portal.openWorkspaceList();
    if (open.length >= max) {
      const { DataProWorkspaceLimitError } = await import("../datapro/adapter.js");
      throw new DataProWorkspaceLimitError(
        `DataPro Web allows ${max} open workspaces per user and ${open.length} are open: ${open.map((w) => `${w.workbookName} (${w.workbookId}${w.temp ? ", temporary" : ""})`).join("; ")}. Close one (datapro_web_close_workbook with workspace_id, or in DataPro Web) and retry.`,
        open,
      );
    }
  }

  /**
   * Close the open workbook's workspace on the server, freeing its slot. Refuses while there are
   * unsaved changes unless discard is true (the user agreed to lose them).
   */
  async closeWorkbook(opts: { discard: boolean }): Promise<{ closed: WebWorkbook | null; discarded_unsaved: boolean }> {
    if (!this.wb) return { closed: null, discarded_unsaved: false };
    const wb = this.wb;
    let unsaved = false;
    if (!wb.page.isClosed()) unsaved = ((await wb.page.evaluate(STATE).catch(() => ({ unsavedChanges: false }))) as UiState).unsavedChanges;
    if (unsaved && !opts.discard) {
      const e = new Error(`The open DataPro Web workbook (${wb.name ?? "New Analysis"}) has unsaved changes. Save it (datapro_web_save_workbook) or, if the user agrees to lose them, close it with discard_unsaved: true.`);
      (e as any).code = "unsaved_changes";
      throw e;
    }
    await this.portal.closeWorkspace({ workspaceId: wb.workspaceId, page: wb.page }).catch(() => {});
    this.wb = null;
    const { page: _p, ...closed } = wb;
    return { closed, discarded_unsaved: unsaved };
  }

  /** Save under the workbook's own name, or as a new named private workbook (saveAs). */
  async saveAs(name: string, description = ""): Promise<DpWorkbook> {
    const wb = this.requireOpen();
    const saved = await this.portal.saveAs(wb.workspaceId, name, description);
    await this.run(`$s.commit("report/updateWorkspaceChange", false);`).catch(() => {});
    this.wb = { ...wb, name: saved.name, workbookId: saved.id, temporary: false };
    return saved;
  }

  async save(): Promise<void> {
    const wb = this.requireOpen();
    const user = await this.portal.userName();
    await this.session.api("/api/v1/yms/drilldown/workbook/save", { method: "POST", body: { workspaceId: wb.workspaceId, user, browserWidth: 1600, browserHeight: 1000, autoRun: false } });
    await this.run(`$s.commit("report/updateWorkspaceChange", false);`).catch(() => {});
  }

  private requireOpen() {
    if (!this.wb || this.wb.page.isClosed()) throw new NoWorkbookError("No DataPro Web workbook is open. Open one with datapro_web_open_workbook.");
    return this.wb;
  }

  // ---------------------------------------------------------------- what the Desktop tools use

  override async probe() {
    return { installed: true, exe: null, running: !!this.wb, connectable: true, version: null };
  }

  override async backendUrl(): Promise<string> {
    return this.env.baseUrl;
  }

  override async uiState(): Promise<UiState> {
    const page = await this.connect();
    const st = (await page.evaluate(STATE)) as UiState & { workspaceId: string };
    return { workbookPath: this.wb?.name ?? null, unsavedChanges: st.unsavedChanges, busy: st.busy, windowTitle: st.windowTitle, tables: st.tables };
  }

  /**
   * As DataProDesktop.run. DataPro Web also raises some popups just after a call returns (e.g.
   * after an import); in the hidden browser nobody could close them and they would cover every
   * later picture, so they are read, closed and reported like the others.
   */
  override async run<T = any>(body: string, arg?: unknown): Promise<T> {
    const page = await this.connect();
    try {
      return await super.run<T>(body, arg);
    } finally {
      await this.closeLatePopups(page);
    }
  }

  private async closeLatePopups(page: Page) {
    await sleep(600);
    const late = (await page
      .evaluate(`(() => { ${IN_APP_PRELUDE}\n const d = $dialogs(); const t = d.map((x) => x.text); d.forEach((x) => x.close()); return t; })()`)
      .catch(() => [])) as string[];
    // A popup with nothing but its Close button carries no message.
    this.appMessages.push(...late.filter((t) => t && t !== "Close"));
  }

  override async capture(clip?: { x: number; y: number; width: number; height: number }): Promise<Buffer> {
    await this.closeLatePopups(await this.connect());
    return super.capture(clip);
  }

  /**
   * The DataPro Desktop backend call, sent from the workbook page the way DataPro Web's own front
   * end sends it (same session, same headers). Results and errors read as on Desktop: DataPro's
   * code and message, which for DataPro is not always about sign-in (it answers code 401 for an
   * invalid expression, for example).
   */
  override async request<T = any>(path: string, init: { method?: string; body?: unknown; query?: Record<string, string> } = {}): Promise<T> {
    const page = await this.connect();
    const ws = this.wb!.workspaceId;
    const p = webPath(path, ws);
    const qs = new URLSearchParams({ workspaceId: ws, ...(init.query ?? {}) }).toString();
    const r = (await page.evaluate(
      `(async (a) => {
        let tok = "";
        for (const c of document.cookie.split("; ")) {
          const i = c.indexOf("=");
          if (c.slice(0, i) === "apx_token" || (!tok && c.slice(0, i) === "de_token")) { try { tok = JSON.parse(decodeURIComponent(c.slice(i + 1))).token || tok; } catch (e) {} }
        }
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 300000);
        try {
          const res = await fetch(a.url, { method: a.method, headers: Object.assign({ token: tok, Accept: "application/json, text/plain, */*" }, a.body === undefined ? {} : { "Content-Type": "application/json" }), body: a.body === undefined ? undefined : JSON.stringify(a.body), credentials: "include", signal: ctl.signal });
          return { status: res.status, text: await res.text() };
        } finally { clearTimeout(timer); }
      })(${JSON.stringify({ url: `${p}?${qs}`, method: init.method ?? (init.body === undefined ? "GET" : "POST"), body: init.body })})`,
    )) as { status: number; text: string };
    let json: any;
    try {
      json = JSON.parse(r.text);
    } catch {
      throw new Error(`DataPro Web ${p} → HTTP ${r.status}: ${r.text.slice(0, 200)}`);
    }
    if (json && typeof json === "object" && !Array.isArray(json) && "code" in json && json.code !== 0) {
      const msg = String(json.message ?? "").split("\n")[0].slice(0, 300);
      if (/token (illegal|invalid|expired)|login (expired|required)|not logged in/i.test(msg)) throw new LoginRequiredError(this.env.name, this.session.loginUrl, msg);
      throw new Error(`DataPro Web ${p.replace(/\/[0-9a-f-]{36}/, "")} → code ${json.code}: ${msg}`);
    }
    if (r.status >= 400) throw new Error(`DataPro Web ${p} → HTTP ${r.status}`);
    return json as T;
  }

  /**
   * Upload the PC's files into this workspace with DataPro's own uploader; returns the server-side
   * paths DataPro's loaders read, in the same order.
   */
  async stageFiles(paths: string[]): Promise<string[]> {
    const page = await this.connect();
    const out: string[] = [];
    for (const p of paths) {
      if (!statSync(p).isFile()) throw new Error(`File not found: ${p}`);
      await page.evaluate(`(() => { let i = document.getElementById("__sm_upload"); if (!i) { i = document.createElement("input"); i.type = "file"; i.id = "__sm_upload"; i.style.display = "none"; document.body.appendChild(i); } })()`);
      await page.setInputFiles("#__sm_upload", p);
      const r = await this.run<unknown>(
        `const files = [...document.getElementById("__sm_upload").files];
         const r = await $s.dispatch("report/uploadFiles", { fileArr: files });
         return r;`,
      );
      const uri = pickUri(r, basename(p));
      if (!uri) throw new Error(`DataPro Web did not return a server path for the uploaded ${basename(p)}.`);
      out.push(uri);
    }
    return out;
  }

  override async loadCsv(files: string[]) {
    const t = await super.loadCsv(await this.stageFiles(files));
    await this.closeLatePopups(await this.connect());
    return t;
  }

  override async saveWorkbook(_dest: string): Promise<UiState> {
    throw new Error("DataPro Web workbooks are saved on the server: use datapro_web_save_workbook.");
  }

  override async openWorkbook(_file: string): Promise<{ opened: boolean; state: UiState }> {
    throw new Error("DataPro Web workbooks open from the server: use datapro_web_open_workbook.");
  }

  private async keepDownload(d: import("playwright-core").Download) {
    const dir = this.downloadsDir ?? join(userStateDir(), "web-downloads");
    mkdirSync(dir, { recursive: true });
    await d.saveAs(join(dir, basename(d.suggestedFilename()))).catch(() => {});
  }

  /** Leave nothing behind on the server: close the workspace (an unsaved New Analysis is lost). */
  override async close() {
    if (this.wb) await this.closeWorkbook({ discard: true }).catch(() => {});
    await this.session.close().catch(() => {});
  }
}

/** The server path DataPro's uploader returned for a file (its result shape varies by version). */
function pickUri(r: unknown, name: string): string | null {
  const strings: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") strings.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(r);
  return strings.find((s) => s.endsWith(name) || s.includes("/" + name) || s.includes("\\" + name)) ?? strings.find((s) => /[\\/]/.test(s)) ?? null;
}
