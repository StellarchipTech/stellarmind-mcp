import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { configFile } from "../config.js";
import type { DpTable, TableReader } from "../datapro/adapter.js";
import { commandExe, findProgram, regDefault } from "../util/platform.js";

/**
 * DataPro Desktop (APX-DataPro) as the engineer has it open.
 *
 * The app is an Electron window over a local backend (127.0.0.1, no sign-in) that serves the same
 * table API as DataPro Web under /api/v1/g. Reads go straight to that backend. Anything that changes
 * the workbook (load a CSV, open, save) runs through the app's own window over a local-only
 * DevTools port, so the tables appear on screen and the app's unsaved-changes tracking stays right.
 * That port only exists when the app was started with it, which this module does when it launches
 * the app; it never closes or restarts a running copy.
 */

export interface DesktopSettings {
  exe: string | null;
  debugPort: number;
  launchTimeoutMs: number;
}

export class DesktopNotConnectableError extends Error {
  readonly code = "restart_required";
  constructor(message: string) {
    super(message);
  }
}

export class DesktopNotInstalledError extends Error {
  readonly code = "not_installed";
}

export interface UiState {
  workbookPath: string | null;
  unsavedChanges: boolean;
  busy: boolean;
  windowTitle: string;
  tables: { id: string; name: string; sourceType: string }[];
}

/** Settings: env vars, then datapro-desktop.json in the settings folders, then discovery. */
export function desktopSettings(): DesktopSettings {
  let file: { exe?: string; debugPort?: number; launchTimeoutSeconds?: number } = {};
  const f = configFile("datapro-desktop.json");
  if (f) file = JSON.parse(readFileSync(f, "utf8"));
  const override = process.env.DATAPRO_DESKTOP_EXE ?? file.exe;
  let exe = override ? (existsSync(override) ? override : null) : null;
  if (!override) {
    // The app registers the datapro-app:// link handler with its own path; fall back to App Paths and install folders.
    const handler = regDefault("HKCR\\datapro-app\\shell\\open\\command");
    const fromHandler = handler ? commandExe(handler) : null;
    exe = fromHandler && existsSync(fromHandler) ? fromHandler : findProgram({ appPathsName: "APX-DataPro.exe", relativeCandidates: ["APX-DataPro/APX-DataPro.exe"] });
  }
  return {
    exe,
    debugPort: Number(process.env.DATAPRO_DESKTOP_DEBUG_PORT ?? file.debugPort ?? 9335),
    launchTimeoutMs: 1000 * Number(process.env.DATAPRO_DESKTOP_LAUNCH_TIMEOUT_S ?? file.launchTimeoutSeconds ?? 120),
  };
}

async function reachable(url: string, ms = 800): Promise<boolean> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    const r = await fetch(url, { signal: ctl.signal });
    clearTimeout(t);
    return r.ok;
  } catch {
    return false;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Process IDs of a running executable (Windows tasklist; empty elsewhere). */
function runningPids(exe: string): number[] {
  if (process.platform !== "win32") return [];
  try {
    const out = execFileSync("tasklist", ["/FI", `IMAGENAME eq ${basename(exe)}`, "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true, timeout: 8000 });
    return [...out.matchAll(/^"[^"]+","(\d+)"/gm)].map((m) => Number(m[1]));
  } catch {
    return [];
  }
}

/** Browser-side helpers, evaluated inside the DataPro window. Kept as strings-free functions. */
const IN_PAGE = {
  ready: () => {
    const root = (document.querySelector("#app") as any)?.__vue__;
    if (!root?.$store) return false;
    let header: any = null;
    (function walk(vm: any) {
      if (header) return;
      if (vm.$options.name === "reportHeader") header = vm;
      else vm.$children.forEach(walk);
    })(root);
    return !!header;
  },
  state: () => {
    const s = (document.querySelector("#app") as any).__vue__.$store;
    const r = s.state.report;
    return {
      workbookPath: r.dgFilePath || null,
      unsavedChanges: !!r.workspaceChange,
      busy: !!(r.fullScreenLoading || r.loading),
      windowTitle: document.title,
      tables: (r.tableList ?? []).map((t: any) => ({ id: t.id, name: t.tableName, sourceType: t.sourceType })),
    };
  },
  backend: () => {
    const hit = performance
      .getEntriesByType("resource")
      .map((e) => e.name)
      .find((u) => /^http:\/\/(localhost|127\.0\.0\.1):\d+\/api\/v1\/g\//.test(u));
    return hit ? new URL(hit).origin : null;
  },
};

/** Helpers available to code passed to DataProDesktop.run (see there). */
export const IN_APP_PRELUDE = `
const $root = document.querySelector("#app").__vue__;
const $s = $root.$store;
const $find = (name) => { let r = null; (function w(v) { if (r) return; if (v.$options.name === name) r = v; else v.$children.forEach(w); })($root); return r; };
const $header = $find("reportHeader");
const $msg = (e) => { const d = e && (e.data || (e.response && e.response.data)); return String((d && d.message) || (e && e.message) || e || "unknown error").split("\\n")[0].slice(0, 400); };
const $cb = (action, payload) => new Promise((resolve, reject) => {
  const p = $s.dispatch(action, Object.assign({}, payload, { success: resolve, callback: (e) => reject(new Error($msg(e))) }));
  if (p && p.then) p.then((r) => { if (r !== undefined) resolve(r); }, (e) => reject(new Error($msg(e))));
});
const $visible = (el) => !!el && el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== "hidden" && getComputedStyle(el).display !== "none";
const $dialogs = () => {
  const out = [];
  document.querySelectorAll(".swal-overlay--show-modal .swal-modal").forEach((el) => {
    const text = [el.querySelector(".swal-title"), el.querySelector(".swal-text")].filter(Boolean).map((x) => x.textContent.trim()).filter(Boolean).join(": ");
    out.push({ el, text: text || el.textContent.trim().slice(0, 400), close: () => { const b = el.querySelector(".swal-button--cancel") || el.querySelector(".swal-button"); if (b) b.click(); } });
  });
  document.querySelectorAll(".el-message-box__wrapper").forEach((el) => {
    if (!$visible(el)) return;
    const text = [el.querySelector(".el-message-box__title"), el.querySelector(".el-message-box__message")].filter(Boolean).map((x) => x.textContent.trim()).filter(Boolean).join(": ");
    out.push({ el, text, close: () => { const b = el.querySelector(".el-message-box__btns button:not(.el-button--primary)") || el.querySelector(".el-message-box__headerbtn"); if (b) b.click(); } });
  });
  return out;
};
const $wait = async (ms = 300000) => { const t0 = Date.now(); await new Promise((r) => setTimeout(r, 200)); while (Date.now() - t0 < ms && ($s.state.report.fullScreenLoading || $s.state.report.loading)) await new Promise((r) => setTimeout(r, 250)); };
`;

export class DataProDesktop implements TableReader {
  private browser: Browser | null = null;
  private page: Page | null = null;
  private base: string | null = null;

  constructor(readonly settings: DesktopSettings = desktopSettings()) {}

  get cdp() {
    return `http://127.0.0.1:${this.settings.debugPort}`;
  }

  /** Installed / running / connectable, without launching anything. */
  async probe(): Promise<{ installed: boolean; exe: string | null; running: boolean; connectable: boolean; version: string | null }> {
    const exe = this.settings.exe;
    const running = exe ? runningPids(exe).length > 0 : false;
    let version: string | null = null;
    let connectable = false;
    try {
      const r = await fetch(`${this.cdp}/json/version`, { signal: AbortSignal.timeout(800) });
      if (r.ok) {
        const v = (await r.json()) as { "User-Agent"?: string };
        const m = /APX-DataPro\/([\d.]+)/.exec(v["User-Agent"] ?? "");
        connectable = !!m; // the port must belong to DataPro, not some other app
        version = m?.[1] ?? null;
      }
    } catch {}
    return { installed: !!exe, exe, running, connectable, version };
  }

  /**
   * Attach to the open DataPro window. If DataPro is not running and launch is set, start it with a
   * local DevTools port. A copy that is already running without that port is left alone.
   */
  async connect(opts: { launch?: boolean } = {}): Promise<Page> {
    if (this.page && this.browser?.isConnected() && !this.page.isClosed()) return this.page;
    this.page = null;
    let p = await this.probe();
    if (!p.connectable) {
      if (!p.installed) throw new DesktopNotInstalledError("DataPro Desktop (APX-DataPro.exe) was not found. Install it, or set DATAPRO_DESKTOP_EXE to its path.");
      if (p.running)
        throw new DesktopNotConnectableError(
          "DataPro Desktop is open but was started without the local connector port, so it cannot be driven. Ask the user to save their work and close DataPro Desktop, then call datapro_desktop_status with launch: true to reopen it with the connector enabled.",
        );
      if (!opts.launch) throw new DesktopNotConnectableError("DataPro Desktop is not running. Call datapro_desktop_status with launch: true to start it (ask the user first if they did not ask for it).");
      const child = spawn(p.exe!, [`--remote-debugging-port=${this.settings.debugPort}`], { detached: true, stdio: "ignore", windowsHide: false });
      child.unref();
      const t0 = Date.now();
      while (Date.now() - t0 < this.settings.launchTimeoutMs && !(p = await this.probe()).connectable) await sleep(750);
      if (!p.connectable) throw new Error(`DataPro Desktop did not open its connector port within ${this.settings.launchTimeoutMs / 1000} s.`);
    }
    this.browser = await chromium.connectOverCDP(this.cdp);
    const t0 = Date.now();
    while (Date.now() - t0 < this.settings.launchTimeoutMs) {
      const page = this.browser.contexts().flatMap((c) => c.pages()).find((pg) => /\/index\.html/.test(pg.url()));
      if (page && (await page.evaluate(IN_PAGE.ready).catch(() => false))) {
        this.page = page;
        break;
      }
      await sleep(750);
    }
    if (!this.page) throw new Error("Connected to DataPro Desktop, but its main window did not finish loading.");
    await this.backendUrl();
    return this.page;
  }

  /** The local backend's origin as the window itself uses it (the app picks a free port at start). */
  async backendUrl(): Promise<string> {
    if (this.base) return this.base;
    const page = await this.connect();
    const env = process.env.DATAPRO_DESKTOP_BACKEND_URL;
    let origin = env ?? (await page.evaluate(IN_PAGE.backend));
    if (!origin) {
      await page.evaluate(() => (document.querySelector("#app") as any).__vue__.$store.dispatch("report/getAllTables")).catch(() => {});
      origin = await page.evaluate(IN_PAGE.backend);
    }
    if (!origin) throw new Error("Could not find DataPro Desktop's local backend address.");
    this.base = origin.replace("//localhost:", "//127.0.0.1:");
    if (!(await reachable(`${this.base}/actuator/health`, 3000)) && !(await reachable(`${this.base}/api/v1/g/data/tables`, 3000))) {
      this.base = null;
      throw new Error(`DataPro Desktop's backend at ${origin} is not answering.`);
    }
    return this.base;
  }

  async uiState(): Promise<UiState> {
    const page = await this.connect();
    return page.evaluate(IN_PAGE.state);
  }

  /**
   * Run an async function body inside the DataPro window, with `arg` and these helpers in scope:
   * $root (Vue root), $s (store), $find(name) (first component with that name), $header (the
   * window's header component, which owns import/save), $cb(action, payload) (dispatch a store
   * action that reports through success/callback instead of a promise), $msg(e) (error text).
   * Only DataPro's own code runs; nothing is clicked, focused or brought to the front.
   */
  async run<T = any>(body: string, arg?: unknown): Promise<T> {
    const page = await this.connect();
    const r = (await page.evaluate(`(async (arg) => {
${IN_APP_PRELUDE}
const __before = new Set($dialogs().map((d) => d.el));
const __mine = () => { const out = []; for (const d of $dialogs()) if (!__before.has(d.el)) { out.push(d.text); d.close(); } return out; };
try {
  const value = await (async () => {
${body}
  })();
  await new Promise((r) => setTimeout(r, 150));
  return { value, messages: __mine() };
} catch (e) {
  await new Promise((r) => setTimeout(r, 150));
  return { error: $msg(e), messages: __mine() };
}
})(${JSON.stringify(arg ?? null)})`)) as { value?: T; error?: string; messages: string[] };
    // A popup whose only text is its Close button (DataPro Web's empty notice) carries no message.
    const messages = r.messages.filter((m) => m && !/^\s*Close\s*$/.test(m));
    this.appMessages.push(...messages);
    if (r.error !== undefined) throw new Error(messages.length ? `${r.error} (DataPro said: ${messages.join(" | ")})` : r.error);
    return r.value as T;
  }

  /** Popups DataPro raised during tool calls (read and closed by run); taken by the tool layer. */
  appMessages: string[] = [];
  takeAppMessages(): string[] {
    return this.appMessages.splice(0);
  }

  /** Popups open in the window right now (the user's or DataPro's own), without closing them. */
  async openDialogs(): Promise<string[]> {
    return this.run(`return $dialogs().map((d) => d.text);`);
  }

  /**
   * PNG of the DataPro window as the app renders it, without looking at the screen: DevTools
   * captures the page itself, so other windows on top do not matter and nothing is focused.
   */
  /** PNG of the window, or of a region (CSS pixels) of it, e.g. one chart. */
  async capture(clip?: { x: number; y: number; width: number; height: number }): Promise<Buffer> {
    const page = await this.connect();
    const cdp = await page.context().newCDPSession(page);
    try {
      const r = (await Promise.race([
        cdp.send("Page.captureScreenshot", clip ? { format: "png", clip: { ...clip, scale: 1 } } : { format: "png" }),
        sleep(20_000).then(() => {
          throw new Error("DataPro Desktop did not render a picture within 20 s. If its window is minimized, Windows pauses its drawing; restore it (it can stay behind other windows) and try again.");
        }),
      ])) as { data: string };
      return Buffer.from(r.data, "base64");
    } finally {
      await cdp.detach().catch(() => {});
    }
  }

  async close() {
    await this.browser?.close().catch(() => {}); // disconnects only; DataPro stays open
    this.browser = null;
    this.page = null;
    this.base = null;
  }

  // ---------------------------------------------------------------- backend reads (TableReader)

  async request<T = any>(path: string, init: { method?: string; body?: unknown; query?: Record<string, string> } = {}): Promise<T> {
    const base = await this.backendUrl();
    const qs = init.query ? `?${new URLSearchParams(init.query)}` : "";
    const r = await fetch(`${base}${path}${qs}`, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: init.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(120_000),
    });
    const text = await r.text();
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`DataPro Desktop ${path} → HTTP ${r.status}: ${text.slice(0, 200)}`);
    }
    if (!r.ok || (json && typeof json === "object" && !Array.isArray(json) && "code" in json && json.code !== 0)) {
      throw new Error(`DataPro Desktop ${path} → HTTP ${r.status}, code ${json?.code}: ${String(json?.message ?? "").split("\n")[0].slice(0, 300)}`);
    }
    return json as T;
  }

  async listTables(_ws = ""): Promise<DpTable[]> {
    const r = await this.request<any>("/api/v1/g/data/tables");
    return (Array.isArray(r) ? r : (r.data ?? [])) as DpTable[];
  }

  async columns(_ws: string, tableId: string): Promise<{ name: string; type: number }[]> {
    const r = await this.request<any>("/api/v1/g/data/columns", { query: { tableId } });
    return (Array.isArray(r) ? r : (r.data ?? [])).map((c: any) => ({ name: c.name, type: c.type }));
  }

  async totalRows(_ws: string, tableId: string): Promise<number> {
    const r = await this.request<any>(`/api/v1/g/table/getTotalRows/${encodeURIComponent(tableId)}`);
    return Number(r.data);
  }

  async readColumns(ws: string, tableId: string, cols: string[], total?: number, pageSize = 2000): Promise<Record<string, unknown[]>> {
    const n = total ?? (await this.totalRows(ws, tableId));
    const out: Record<string, unknown[]> = Object.fromEntries(cols.map((c) => [c, []]));
    for (let start = 0; start < n; start += pageSize) {
      const page = await this.readRange(ws, tableId, cols, start, Math.min(pageSize, n - start));
      for (const c of cols) out[c].push(...page[c]);
    }
    return out;
  }

  async readRange(_ws: string, tableId: string, cols: string[], start: number, count: number): Promise<Record<string, unknown[]>> {
    const r = await this.request<any>("/api/v1/g/table/data/queryByIndex", { body: { cols, index: { encoded: true, data: [start, count, 1] }, tableId, sortId: `${tableId}_0` } });
    const d = r.data?.data ?? {};
    for (const c of cols) {
      const len = (d[c] ?? []).length;
      if (len !== count) throw new Error(`DataPro Desktop returned ${len} values for ${c} at rows ${start}–${start + count - 1}, expected ${count}`);
    }
    return d;
  }

  // ---------------------------------------------------------------- changes, through the app's own window

  /**
   * Load CSV files (same columns) as one new table, the way DataPro's own CSV import does, then
   * refresh the window's table list. DataPro names the table after the first file and adds a
   * suffix instead of replacing a table of the same name.
   */
  async loadCsv(files: string[]): Promise<{ id: string; tableName: string; sourceType: string }> {
    const page = await this.connect();
    const r = await page.evaluate(async (fileUri: string[]) => {
      const s = (document.querySelector("#app") as any).__vue__.$store;
      try {
        s.commit("report/updateLoading", true);
        const created = await s.dispatch("report/createOrEdit", { postData: { fileUri, type: "file" } });
        const t = Array.isArray(created) ? created[0] : created;
        if (!t?.id || (t.code && t.code !== 0)) return { error: t?.message || "DataPro did not return a table" };
        await s.dispatch("report/getAllTables");
        s.commit("report/updateWorkspaceChange", true);
        s.commit("report/updatSelectedDataSource", { id: t.id, tableName: t.tableName, sourceType: t.sourceType });
        return { id: t.id as string, tableName: t.tableName as string, sourceType: t.sourceType as string, failedFiles: t.failedFiles ?? null };
      } catch (e: any) {
        return { error: String(e?.message ?? e).split("\n")[0].slice(0, 400) };
      } finally {
        s.commit("report/updateLoading", false);
      }
    }, files);
    if ("error" in r) throw new Error(`DataPro Desktop could not load ${files.join(", ")}: ${r.error}`);
    return r as { id: string; tableName: string; sourceType: string };
  }

  /** Save the open workbook to dest (.dgz) with its data embedded, as Files ▸ Save as does. */
  async saveWorkbook(dest: string): Promise<UiState> {
    const page = await this.connect();
    const r = await page.evaluate(async (dest: string) => {
      const root = (document.querySelector("#app") as any).__vue__;
      let header: any = null;
      (function walk(vm: any) {
        if (header) return;
        if (vm.$options.name === "reportHeader") header = vm;
        else vm.$children.forEach(walk);
      })(root);
      const s = root.$store;
      header.saveFun(dest, false, null, true);
      const t0 = Date.now();
      await new Promise((res) => setTimeout(res, 300));
      while (Date.now() - t0 < 300_000 && (s.state.report.fullScreenLoading || header.disabledTopMenu)) await new Promise((res) => setTimeout(res, 300));
      return { timedOut: Date.now() - t0 >= 300_000 };
    }, dest);
    if (r.timedOut) throw new Error("DataPro Desktop did not finish saving within 5 minutes.");
    return this.uiState();
  }

  /**
   * Open a workbook file in the window. With unsaved changes DataPro shows its own Save / Don't save
   * dialog, so the engineer decides; this waits up to waitMs for the workbook to change.
   */
  async openWorkbook(file: string, waitMs = 120_000): Promise<{ opened: boolean; state: UiState }> {
    const page = await this.connect();
    await page.evaluate((file: string) => {
      const root = (document.querySelector("#app") as any).__vue__;
      let header: any = null;
      (function walk(vm: any) {
        if (header) return;
        if (vm.$options.name === "reportHeader") header = vm;
        else vm.$children.forEach(walk);
      })(root);
      header.handleClickOpenRecentDGFile({ params: [file] });
    }, file);
    const t0 = Date.now();
    const same = (a: string | null) => !!a && a.toLowerCase() === file.toLowerCase();
    while (Date.now() - t0 < waitMs) {
      await sleep(500);
      const st = await this.uiState();
      if (same(st.workbookPath) && !st.busy) return { opened: true, state: st };
    }
    return { opened: false, state: await this.uiState() };
  }
}
