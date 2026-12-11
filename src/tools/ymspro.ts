import { writeNewFile } from "../ymspro/output.js";
import { watTrend, metTrend, type WatArgs, type MetArgs } from "../ymspro/wat.js";
import { impactWizard, type ImpactArgs } from "../ymspro/impact.js";
import { join } from "node:path";
import { LoginRequiredError, PortalApiError, PortalSession } from "../browser/session.js";
import { dataDir, defaultEnvironment, loadEnvironment } from "../config.js";
import { cpFilterValues, cpReticle, cpSiteAnalysis, cpStackedMap, cpYieldBinPareto, cpZonal, queryTable, saveTable, type CpFilterArgs, type GroupBy } from "../ymspro/cp.js";
import { cpMultiProductYield, cpRetest, cpSpBySite, cpSpFailPareto, cpSpParameterDetail, cpSpParameters, cpTestPerformance, cpWaferBinMaps, cpYieldSummary } from "../ymspro/cp2.js";
import { YmsDriver, type Action, type OpenPage } from "../ymspro/driver.js";
import { ReadOnlyBlockedError } from "../ymspro/guard.js";
import { HiddenSession } from "../ymspro/hidden.js";
import { manualTopic, manualTopics, searchTopics } from "../ymspro/manual.js";
import { exportCapturesPptx } from "../ymspro/pptx.js";
import type { ToolResult } from "./runtime.js";

export interface Capture {
  id: string;
  file: string;
  title: string;
  page: string;
  at: string;
}

/** One hidden YMSPro session per server process, opened on first use. */
export class YmsProRuntime {
  private s: HiddenSession | null = null;
  private d: YmsDriver | null = null;
  readonly captures: Capture[] = [];
  private seen = new Map<string, { calls: number; blocked: number; downloads: number }>();
  readonly envName: string;

  constructor(envName = process.env.STELLARMIND_ENV ?? defaultEnvironment()) {
    this.envName = envName;
  }

  get outDir() {
    return join(dataDir(), "ymspro");
  }

  session(): HiddenSession {
    if (!this.s) this.s = new HiddenSession(loadEnvironment(this.envName));
    return this.s;
  }

  driver(): YmsDriver {
    if (!this.d) this.d = new YmsDriver(this.session(), () => this.outDir);
    return this.d;
  }

  /** What happened on a page since the last tool call that reported on it. */
  delta(op: OpenPage) {
    const prev = this.seen.get(op.id) ?? { calls: 0, blocked: 0, downloads: 0 };
    const blocked = this.session().blocked.filter((b) => b.page_id === op.id);
    const cur = { calls: op.calls.length, blocked: blocked.length, downloads: op.downloads.length };
    this.seen.set(op.id, cur);
    const calls = op.calls.slice(prev.calls > op.calls.length ? 0 : prev.calls);
    return {
      api_calls: calls.map((c) => ({ id: c.id, path: c.path, status: c.status, ms: c.ms, bytes: c.response_bytes, ...(c.failed ? { failed: c.failed } : {}) })),
      blocked_writes: blocked.slice(prev.blocked).map((b) => ({ path: b.path, reason: b.reason })),
      downloads: op.downloads.slice(prev.downloads),
    };
  }

  async close() {
    await this.d?.closeAll().catch(() => {});
    await this.s?.close().catch(() => {});
    this.d = null;
    this.s = null;
  }
}

export async function ymsproGuard(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof LoginRequiredError) {
      return {
        status: "login_required",
        environment: e.environment,
        message:
          "There is no valid YMSPro sign-in, so nothing was read; this is not an empty result. Call ymspro_status with sign_in: true: it opens the YMSPro sign-in page in a separate browser window and waits while the user signs in (SSO or password, typed by the user only). Then retry.",
      };
    }
    if (e instanceof ReadOnlyBlockedError) return { status: "read_only", path: e.path, message: e.message };
    if (e instanceof PortalApiError) return { status: "error", source: "YMSPro", message: e.message };
    return { status: "error", message: String((e as Error).message ?? e).split("\nCall log:")[0].slice(0, 2000) };
  }
}

// --------------------------------------------------------------------------------------------
// Session, catalog and manual
// --------------------------------------------------------------------------------------------

export async function ymsproStatus(rt: YmsProRuntime, a: { sign_in?: boolean; wait_minutes?: number }): Promise<ToolResult> {
  const s = rt.session();
  let who = await s.whoami().catch(() => null);
  if (!who) {
    await s.refreshSignIn().catch(() => {});
    who = await s.whoami().catch(() => null);
  }
  if (!who && a.sign_in) {
    // The only visible step: a browser window with the YMSPro sign-in page, for the user to sign in.
    const visible = new PortalSession(loadEnvironment(rt.envName));
    try {
      const minutes = Math.min(Math.max(a.wait_minutes ?? 5, 1), 15);
      who = await visible.waitForLogin(minutes * 60_000);
    } finally {
      await visible.close().catch(() => {});
    }
    if (who) await s.refreshSignIn();
  }
  if (!who) throw new LoginRequiredError(rt.envName, s.loginUrl, "not signed in");
  const info: any = await s.api("/api/v1/prd/dashboard/getAppInfo").catch(() => null);
  const d = rt.driver();
  return {
    status: "ok",
    environment: { name: s.env.name, label: s.env.label, base_url: s.env.baseUrl },
    account: who.userName,
    ymspro: info?.data ? { version: info.data.version ?? info.data.appVersion ?? null, name: info.data.name ?? null } : null,
    read_only: s.readOnly,
    hidden_browser: "headless; nothing is shown on screen",
    open_pages: [...d.pages.values()].map((p) => ({ page_id: p.id, page: p.title })),
    captures: rt.captures.length,
    blocked_writes_total: s.blocked.length,
  };
}

export async function ymsproPages(rt: YmsProRuntime, a: { module?: string; search?: string; refresh?: boolean }): Promise<ToolResult> {
  let pages = await rt.driver().catalog(a.refresh);
  const modules = [...new Set(pages.map((p) => p.module))];
  if (a.module) pages = pages.filter((p) => p.module.toLowerCase() === a.module!.toLowerCase());
  if (a.search) {
    const q = a.search.toLowerCase();
    pages = pages.filter((p) => p.trail.join(" > ").toLowerCase().includes(q) || p.path.toLowerCase().includes(q));
  }
  return { status: "ok", modules, count: pages.length, pages: pages.map((p) => ({ page: p.trail.join(" > "), path: p.path })) };
}

export async function ymsproManual(rt: YmsProRuntime, a: { search?: string; topic?: string; limit?: number }): Promise<ToolResult> {
  const s = rt.session();
  await s.requireSignedIn();
  if (a.topic) return { status: "ok", ...(await manualTopic(s, a.topic)) };
  const topics = await manualTopics(s);
  if (!a.search) return { status: "ok", topics: topics.length, note: "Pass search (words from a page or feature name) to find topics, then topic to read one." };
  const hits = searchTopics(topics, a.search, Math.min(a.limit ?? 12, 40));
  return { status: "ok", query: a.search, results: hits.map(({ score: _s, ...t }) => t) };
}

// --------------------------------------------------------------------------------------------
// Page driver
// --------------------------------------------------------------------------------------------

async function pageState(rt: YmsProRuntime, op: OpenPage, opts: { snapshot?: boolean; maxChars?: number }) {
  const d = rt.driver();
  const out: Record<string, unknown> = { page_id: op.id, page: op.title, ...rt.delta(op), messages: await d.messages(op) };
  if (opts.snapshot !== false) {
    const snap = await d.snapshot(op, { maxChars: opts.maxChars ?? 24_000 });
    out.snapshot = snap.text;
    if (snap.truncated) out.snapshot_note = `Snapshot cut at ${opts.maxChars ?? 24_000} of ${snap.chars} chars; call ymspro_snapshot with a ref for one part.`;
  }
  return out;
}

export async function ymsproOpenPage(rt: YmsProRuntime, a: { page: string; snapshot?: boolean; max_chars?: number }): Promise<ToolResult> {
  const op = await rt.driver().open(a.page);
  return {
    status: "ok",
    ...(await pageState(rt, op, { snapshot: a.snapshot, maxChars: a.max_chars })),
    how_to: "Refs like e123 in the snapshot are elements; act on them with ymspro_act (click, fill, select…). Charts are canvases: capture them with ymspro_capture, or read their data with ymspro_page_api_calls / ymspro_query_table.",
  };
}

export async function ymsproSnapshot(rt: YmsProRuntime, a: { page_id: string; ref?: string; max_chars?: number }): Promise<ToolResult> {
  const op = rt.driver().get(a.page_id);
  const snap = await rt.driver().snapshot(op, { ref: a.ref, maxChars: a.max_chars ?? 40_000 });
  return { status: "ok", page_id: op.id, page: op.title, ...rt.delta(op), messages: await rt.driver().messages(op), snapshot: snap.text, chars: snap.chars, truncated: snap.truncated };
}

export async function ymsproAct(rt: YmsProRuntime, a: { page_id: string; actions: Action[]; snapshot?: boolean; max_chars?: number }): Promise<ToolResult> {
  const d = rt.driver();
  const op = d.get(a.page_id);
  if (!a.actions?.length) throw new Error("actions is empty");
  if (a.actions.length > 25) throw new Error("At most 25 actions per call.");
  try {
    const done = await d.act(op, a.actions);
    return { status: "ok", done, ...(await pageState(rt, op, { snapshot: a.snapshot, maxChars: a.max_chars })) };
  } catch (e) {
    // Report the page as it is now, so the agent can see why a step failed.
    return { status: "action_failed", message: String((e as Error).message), ...(await pageState(rt, op, { snapshot: a.snapshot, maxChars: a.max_chars })) };
  }
}

export async function ymsproCapture(rt: YmsProRuntime, a: { page_id: string; ref?: string; title?: string; full_page?: boolean }) {
  const d = rt.driver();
  const op = d.get(a.page_id);
  const { file, png } = await d.capture(op, { ref: a.ref, name: a.title, fullPage: a.full_page });
  const cap: Capture = { id: `c${rt.captures.length + 1}`, file, title: a.title ?? op.title, page: op.title, at: new Date().toISOString() };
  rt.captures.push(cap);
  return { result: { status: "ok", capture_id: cap.id, file, title: cap.title, page: op.title, note: "Added to this session's picture cart; ymspro_export_pptx puts the cart (or chosen captures) into a PowerPoint file." } as ToolResult, png };
}

export async function ymsproReadTables(rt: YmsProRuntime, a: { page_id: string; ref?: string; max_rows?: number; save_csv?: boolean }): Promise<ToolResult> {
  const d = rt.driver();
  const op = d.get(a.page_id);
  const tables = await d.readTables(op, { ref: a.ref, maxRows: a.max_rows });
  const out = tables.map((t, i) => {
    let csv_file: string | undefined;
    if (a.save_csv && t.rows.length) {
      const cols = t.headers.length ? t.headers.map((h, j) => h || `col${j + 1}`) : t.rows[0].map((_, j) => `col${j + 1}`);
      csv_file = saveTable(join(rt.outDir, "tables"), `${op.title.split(" > ").pop()}_table${i + 1}_${Date.now()}`, cols, t.rows.map((r) => Object.fromEntries(cols.map((c, j) => [c, r[j] ?? ""]))));
    }
    return { ...t, rows: t.rows.slice(0, 200), rows_shown: Math.min(200, t.rows.length), ...(csv_file ? { csv_file } : {}) };
  });
  return { status: "ok", page_id: op.id, tables: out, note: out.some((t) => t.total_rows_read > 200) ? "Only the first 200 rows are shown; save_csv: true writes all rows read." : undefined };
}

export async function ymsproApiCalls(rt: YmsProRuntime, a: { page_id: string; contains?: string; call_id?: number; last?: number; max_chars?: number }): Promise<ToolResult> {
  const op = rt.driver().get(a.page_id);
  if (a.call_id !== undefined) {
    const c = op.calls.find((x) => x.id === a.call_id);
    if (!c) throw new Error(`No call ${a.call_id} on ${op.id}`);
    const max = Math.min(a.max_chars ?? 30_000, 200_000);
    const resp = c.response ?? null;
    let file: string | undefined;
    if (resp && resp.length > max) {
      const { mkdirSync } = await import("node:fs");
      mkdirSync(join(rt.outDir, "responses"), { recursive: true });
      file = writeNewFile(join(rt.outDir, "responses", `${Date.now()}_${op.id}_call${c.id}_${c.path.split("/").pop()}.json`), resp);
    }
    const { response: _r, ...meta } = c;
    return { status: "ok", call: meta, response: resp ? resp.slice(0, max) : null, response_truncated: !!resp && resp.length > max, ...(file ? { response_file: file } : {}) };
  }
  let calls = op.calls;
  if (a.contains) calls = calls.filter((c) => c.path.toLowerCase().includes(a.contains!.toLowerCase()));
  calls = calls.slice(-Math.min(a.last ?? 60, 500));
  return {
    status: "ok",
    page_id: op.id,
    calls: calls.map((c) => ({ id: c.id, method: c.method, path: c.path, query: c.query, status: c.status, ms: c.ms, bytes: c.response_bytes, request: c.request ? c.request.slice(0, 600) : null })),
    note: "call_id returns one call's full response. Responses with a tableID can be read in full with ymspro_query_table.",
  };
}

export async function ymsproClosePage(rt: YmsProRuntime, a: { page_id: string }): Promise<ToolResult> {
  await rt.driver().close(a.page_id);
  return { status: "ok", closed: a.page_id, open_pages: [...rt.driver().pages.keys()] };
}

export async function ymsproExportPptx(rt: YmsProRuntime, a: { captures?: { capture_id: string; title?: string; notes?: string }[]; title?: string; subtitle?: string; file_name?: string }): Promise<ToolResult> {
  const chosen = a.captures?.length
    ? a.captures.map((c) => {
        const cap = rt.captures.find((x) => x.id === c.capture_id);
        if (!cap) throw new Error(`No capture ${c.capture_id}. Captures: ${rt.captures.map((x) => x.id).join(", ") || "none"}`);
        return { file: cap.file, title: c.title ?? cap.title, notes: c.notes ?? `From YMSPro: ${cap.page} (${cap.at})` };
      })
    : rt.captures.map((c) => ({ file: c.file, title: c.title, notes: `From YMSPro: ${c.page} (${c.at})` }));
  const r = await exportCapturesPptx({ slides: chosen, title: a.title, subtitle: a.subtitle, outDir: join(rt.outDir, "reports"), fileName: a.file_name });
  return { status: r.slides === r.expected_slides ? "ok" : "error", ...r };
}

// --------------------------------------------------------------------------------------------
// Typed data tools
// --------------------------------------------------------------------------------------------

export async function ymsproFilterValues(rt: YmsProRuntime, a: Partial<CpFilterArgs> & { column?: string }): Promise<ToolResult> {
  const s = rt.session();
  await s.requireSignedIn();
  if (a.column && a.column !== "ProductFamily" && !a.product_family) throw new Error("product_family is required (list them with column: \"ProductFamily\")");
  if (a.column && !["ProductFamily", "TestType"].includes(a.column) && !a.test_type) throw new Error("test_type is required (list them with column: \"TestType\")");
  return { status: "ok", data_type: "CP", ...(await cpFilterValues(s, a)) };
}

export async function ymsproQueryTable(rt: YmsProRuntime, a: { table_id: string; columns?: string[]; max_rows?: number; save_csv?: boolean }): Promise<ToolResult> {
  const s = rt.session();
  const t = await queryTable(s, a.table_id, a.columns);
  const max = Math.min(a.max_rows ?? 100, 2000);
  const csv_file = a.save_csv === false ? undefined : saveTable(join(rt.outDir, "tables"), `table_${a.table_id.slice(0, 8)}_${Date.now()}`, t.columns, t.rows);
  return { status: "ok", table_id: a.table_id, columns: t.columns, total_rows: t.rows.length, rows: t.rows.slice(0, max), rows_shown: Math.min(max, t.rows.length), ...(csv_file ? { csv_file } : {}) };
}

export async function ymsproCpYield(rt: YmsProRuntime, a: CpFilterArgs & { bin_type?: "hbin" | "sbin"; group_by?: GroupBy; lowest?: number }): Promise<ToolResult> {
  const s = rt.session();
  await s.requireSignedIn();
  return (await cpYieldBinPareto(s, { ...a, out_dir: rt.outDir })) as ToolResult;
}

export async function ymsproCpStackedMap(rt: YmsProRuntime, a: CpFilterArgs & { worst?: number }): Promise<ToolResult> {
  const s = rt.session();
  await s.requireSignedIn();
  return (await cpStackedMap(s, { ...a, out_dir: rt.outDir })) as ToolResult;
}

export async function ymsproCpSite(rt: YmsProRuntime, a: CpFilterArgs & { bin_type?: "hbin" | "sbin" }): Promise<ToolResult> {
  const s = rt.session();
  await s.requireSignedIn();
  return (await cpSiteAnalysis(s, a)) as ToolResult;
}

export async function ymsproCpZonal(rt: YmsProRuntime, a: CpFilterArgs & { zone?: string; bin_type?: "hbin" | "sbin" }): Promise<ToolResult> {
  const s = rt.session();
  await s.requireSignedIn();
  return (await cpZonal(s, a)) as ToolResult;
}

export async function ymsproCpReticle(rt: YmsProRuntime, a: CpFilterArgs & { zone?: string; bin_type?: "hbin" | "sbin" }): Promise<ToolResult> {
  const s = rt.session();
  await s.requireSignedIn();
  return (await cpReticle(s, a)) as ToolResult;
}

// ------------------------------------------------------------------ Batch 2: Multi Products, SP/WS, Test Check

/** Runs a typed read with the signed-in hidden session; tools that save files get the output folder. */
async function typed<A>(rt: YmsProRuntime, a: A, fn: (s: HiddenSession, a: A & { out_dir: string }) => Promise<unknown>): Promise<ToolResult> {
  const s = rt.session();
  await s.requireSignedIn();
  return (await fn(s, { ...a, out_dir: rt.outDir })) as ToolResult;
}

export const ymsproCpMultiProduct = (rt: YmsProRuntime, a: Parameters<typeof cpMultiProductYield>[1]) => typed(rt, a, cpMultiProductYield);
export const ymsproCpYieldSummary = (rt: YmsProRuntime, a: Parameters<typeof cpYieldSummary>[1]) => typed(rt, a, cpYieldSummary);
export const ymsproCpWaferBinMaps = (rt: YmsProRuntime, a: Parameters<typeof cpWaferBinMaps>[1]) => typed(rt, a, cpWaferBinMaps);
export const ymsproCpSpParameters = (rt: YmsProRuntime, a: Parameters<typeof cpSpParameters>[1]) => typed(rt, a, cpSpParameters);
export const ymsproCpSpFailPareto = (rt: YmsProRuntime, a: Parameters<typeof cpSpFailPareto>[1]) => typed(rt, a, cpSpFailPareto);
export const ymsproCpSpParameterDetail = (rt: YmsProRuntime, a: Parameters<typeof cpSpParameterDetail>[1]) => typed(rt, a, cpSpParameterDetail);
export const ymsproCpSpBySite = (rt: YmsProRuntime, a: Parameters<typeof cpSpBySite>[1]) => typed(rt, a, cpSpBySite);
export const ymsproCpTestPerformance = (rt: YmsProRuntime, a: Parameters<typeof cpTestPerformance>[1]) => typed(rt, a, cpTestPerformance);
export const ymsproCpRetest = (rt: YmsProRuntime, a: Parameters<typeof cpRetest>[1]) => typed(rt, a, cpRetest);

export const ymsproWatTrend = (rt: YmsProRuntime, a: WatArgs) => typed(rt, a, watTrend);
export const ymsproMetTrend = (rt: YmsProRuntime, a: MetArgs) => typed(rt, a, metTrend);
export const ymsproImpact = (rt: YmsProRuntime, source: "WAT" | "Metrology", a: ImpactArgs) => impactWizard(rt.driver(), source, a);
