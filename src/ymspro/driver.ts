import { randomUUID } from "node:crypto";
import { writeNewFile } from "./output.js";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page, Request } from "playwright-core";
import { redactBody, redactUrl } from "../util/redact.js";
import type { HiddenSession } from "./hidden.js";

/** One YMSPro page (menu entry) as the signed-in account sees it. */
export interface PageInfo {
  /** Route, e.g. /cp/SingleProduct/binYield. Use it (or the trail) to open the page. */
  path: string;
  /** Menu trail, e.g. ["CP", "Single Product", "Yield/Bin Pareto"]. */
  trail: string[];
  title: string;
  module: string;
}

export interface ApiCall {
  id: number;
  at: string;
  method: string;
  path: string;
  query: string | null;
  request: string | null;
  status: number | null;
  ms: number | null;
  failed: string | null;
  response_bytes: number | null;
  /** Full (redacted) response text, kept in memory for page_api_call; previews are cut. */
  response?: string;
}

export interface Download {
  file: string;
  suggested_name: string;
  at: string;
}

export interface OpenPage {
  id: string;
  page: Page;
  path: string;
  title: string;
  calls: ApiCall[];
  downloads: Download[];
  inflight: number;
  lastActivity: number;
  opened: string;
}

export type Action =
  | { action: "click" | "double_click" | "right_click" | "hover"; ref?: string; text?: string; role?: string; name?: string; position?: { x: number; y: number }; exact?: boolean }
  | { action: "fill"; ref?: string; text?: string; role?: string; name?: string; value: string; submit?: boolean }
  | { action: "press"; key: string; ref?: string }
  | { action: "select_option"; ref: string; value: string }
  | { action: "check" | "uncheck"; ref: string }
  | { action: "scroll"; ref?: string; dx?: number; dy?: number }
  | { action: "drag"; ref: string; from: { x: number; y: number }; to: { x: number; y: number } }
  | { action: "wait"; ms: number };

const MAX_RESPONSE_KEEP = 5_000_000;
const PRIVATE_USE = /[-]/g;

/**
 * Drives YMSPro pages in the hidden browser: opens any page the account can reach through
 * YMSPro's own menu, reads the page as an accessibility snapshot with element refs, acts on it,
 * captures charts and tables, and records the API calls each page makes (so the data behind a
 * chart can be fetched in full). Nothing here is visible on the engineer's screen.
 */
export class YmsDriver {
  readonly pages = new Map<string, OpenPage>();
  private seq = 0;
  private callSeq = 0;
  private catalogCache: PageInfo[] | null = null;
  private home: Page | null = null;

  constructor(
    readonly session: HiddenSession,
    private readonly outDir: () => string,
  ) {
    session.pageIdOf = (url) => [...this.pages.values()].find((p) => !p.page.isClosed() && p.page.url() === url)?.id;
  }

  private get base() {
    return this.session.env.baseUrl;
  }

  /** Load the YMSPro shell in a tab and wait until it settles. */
  private async loadShell(page: Page) {
    await page.goto(this.base + this.session.env.ymsHome, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.waitForFunction(() => !!(document.querySelector("#app") as any)?.__vue__?.$router, null, { timeout: 120_000 });
    await page.waitForLoadState("networkidle", { timeout: 60_000 }).catch(() => {});
    const hash = await page.evaluate(() => location.hash);
    if (/login/i.test(hash) || page.url().includes("/sso")) {
      await this.session.requireSignedIn(); // throws login_required with the sign-in URL
    }
    await dismissPopups(page);
  }

  /** Every page in YMSPro's menu that this account may open (live from the app, so it matches its version and permissions). */
  async catalog(refresh = false): Promise<PageInfo[]> {
    if (this.catalogCache && !refresh) return this.catalogCache;
    await this.session.requireSignedIn();
    const ctx = await this.session.context();
    if (!this.home || this.home.isClosed()) {
      this.home = await ctx.newPage();
      await this.loadShell(this.home);
    }
    const tree = await this.home.evaluate(() => {
      const st = (document.querySelector("#app") as any).__vue__.$store.state;
      for (const k of Object.keys(st)) {
        const v = st[k];
        if (v && typeof v === "object" && Array.isArray(v.permissionRouters)) return JSON.parse(JSON.stringify(v.permissionRouters));
      }
      return [];
    });
    const out: PageInfo[] = [];
    const walk = (nodes: any[], trail: string[]) => {
      for (const n of nodes ?? []) {
        const hidden = n.hidden || n.meta?.hidden || n.disabled;
        if (hidden) continue;
        const title = String(n.meta?.title ?? n.name ?? "").trim();
        const t = title ? [...trail, title] : trail;
        if (n.children?.length) walk(n.children, t);
        else if (n.path && !n.meta?.isTitle && !n.redirect) out.push({ path: n.path, trail: t, title, module: t[0] ?? "" });
      }
    };
    walk(tree, []);
    this.catalogCache = out;
    return out;
  }

  /** Resolve a page by route, trail ("CP > Single Product > Yield/Bin Pareto") or a unique title. */
  async resolve(target: string): Promise<PageInfo> {
    const pages = await this.catalog();
    const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").replace(/\s*[>›/]\s*/g, ">").trim();
    const t = norm(target);
    const byPath = pages.find((p) => p.path.toLowerCase() === target.toLowerCase().replace(/^#/, ""));
    if (byPath) return byPath;
    const byTrail = pages.filter((p) => norm(p.trail.join(">")) === t || norm(p.trail.join(">")).endsWith(">" + t));
    if (byTrail.length === 1) return byTrail[0];
    const byTitle = pages.filter((p) => norm(p.title) === t);
    if (byTitle.length === 1) return byTitle[0];
    const cands = (byTrail.length ? byTrail : byTitle.length ? byTitle : pages.filter((p) => norm(p.trail.join(">")).includes(t))).slice(0, 12);
    throw new Error(
      cands.length
        ? `"${target}" matches ${cands.length > 1 ? "several pages" : "no page exactly"}; use one of: ${cands.map((c) => `${c.trail.join(" > ")} (${c.path})`).join("; ")}`
        : `No YMSPro page matches "${target}". Call ymspro_pages to list them.`,
    );
  }

  /** Open a page in a new hidden tab, through the YMSPro menu like a user would. */
  async open(target: string): Promise<OpenPage> {
    const info = await this.resolve(target);
    const ctx = await this.session.context();
    const page = await ctx.newPage();
    const id = `p${++this.seq}`;
    const op: OpenPage = { id, page, path: info.path, title: info.trail.join(" > "), calls: [], downloads: [], inflight: 0, lastActivity: Date.now(), opened: new Date().toISOString() };
    this.pages.set(id, op);
    this.track(op);
    try {
      await this.loadShell(page);
      const how = await page.evaluate(async (path) => {
        const vm = (document.querySelector("#app") as any).__vue__;
        // Menu entries are links (#/cp/...); clicking one runs YMSPro's own navigation, which a bare router.push skips.
        const link = [...document.querySelectorAll("a[href]")].find((a) => a.getAttribute("href") === "#" + path) as HTMLElement | undefined;
        if (link) {
          link.click();
          return "menu";
        }
        await vm.$router.push(path).catch(() => {});
        return "router";
      }, info.path);
      await this.settle(op);
      const now = await page.evaluate(() => location.hash.replace(/^#/, "").split("?")[0]);
      if (now !== info.path) throw new Error(`YMSPro did not open ${info.path} (it shows ${now}; opened via ${how}).`);
      await dismissPopups(page);
    } catch (e) {
      await page.close().catch(() => {});
      this.pages.delete(id);
      throw e;
    }
    return op;
  }

  get(id: string): OpenPage {
    const p = this.pages.get(id);
    if (!p || p.page.isClosed()) throw new Error(`No open page "${id}". Open pages: ${[...this.pages.keys()].join(", ") || "none"}.`);
    return p;
  }

  async close(id: string) {
    const p = this.pages.get(id);
    this.pages.delete(id);
    await p?.page.close().catch(() => {});
  }

  private track(op: OpenPage) {
    const host = new URL(this.base).host;
    const started = new Map<Request, { call: ApiCall; t0: number }>();
    const isApi = (r: Request) => {
      try {
        const u = new URL(r.url());
        return u.host === host && u.pathname.startsWith("/api/");
      } catch {
        return false;
      }
    };
    op.page.on("request", (r) => {
      if (!isApi(r)) return;
      const u = new URL(r.url());
      const call: ApiCall = {
        id: ++this.callSeq,
        at: new Date().toISOString(),
        method: r.method(),
        path: u.pathname,
        query: u.search ? redactUrl(u.search).replace(/[?&]time=\d+/, "").replace(/^&/, "?") || null : null,
        request: redactBody(r.postData(), 200_000),
        status: null,
        ms: null,
        failed: null,
        response_bytes: null,
      };
      op.calls.push(call);
      if (op.calls.length > 2000) op.calls.splice(0, op.calls.length - 2000);
      started.set(r, { call, t0: Date.now() });
      op.inflight++;
      op.lastActivity = Date.now();
    });
    const finish = async (r: Request, failed: string | null) => {
      const s = started.get(r);
      if (!s) return;
      started.delete(r);
      s.call.ms = Date.now() - s.t0;
      s.call.failed = failed;
      try {
        const res = failed ? null : await r.response();
        if (res) {
          s.call.status = res.status();
          const body = await res.text().catch(() => "");
          s.call.response_bytes = body.length;
          s.call.response = body.length > MAX_RESPONSE_KEEP ? undefined : (redactBody(body, MAX_RESPONSE_KEEP) ?? undefined);
        }
      } catch {
        /* page closed */
      }
      op.inflight = Math.max(0, op.inflight - 1);
      op.lastActivity = Date.now();
    };
    op.page.on("requestfinished", (r) => void finish(r, null));
    op.page.on("requestfailed", (r) => void finish(r, r.failure()?.errorText ?? "failed"));
    op.page.on("download", async (d) => {
      const dir = join(this.outDir(), "downloads");
      mkdirSync(dir, { recursive: true });
      const name = d.suggestedFilename().replace(/[<>:"/\\|?*]/g, "_");
      const file = join(dir, `${stamp()}_${randomUUID()}_${name}`);
      await d.saveAs(file).catch(() => {});
      op.downloads.push({ file, suggested_name: name, at: new Date().toISOString() });
      op.lastActivity = Date.now();
    });
  }

  /** Wait until the page has no API calls in flight, no loading mask, and has been quiet for a moment. */
  async settle(op: OpenPage, maxMs = 180_000, quietMs = 900) {
    const t0 = Date.now();
    await op.page.waitForTimeout(250);
    while (Date.now() - t0 < maxMs) {
      const loading = await op.page
        .evaluate(() =>
          [...document.querySelectorAll(".el-loading-mask, .vxe-loading.is--visible, .vxe-table--loading")].some((e) => {
            const r = (e as HTMLElement).getBoundingClientRect();
            return r.width > 0 && r.height > 0 && getComputedStyle(e as HTMLElement).display !== "none" && getComputedStyle(e as HTMLElement).visibility !== "hidden";
          }),
        )
        .catch(() => false);
      if (op.inflight === 0 && !loading && Date.now() - op.lastActivity >= quietMs) return { settled: true, ms: Date.now() - t0 };
      await op.page.waitForTimeout(200);
    }
    return { settled: false, ms: Date.now() - t0 };
  }

  locate(op: OpenPage, t: { ref?: string; text?: string; role?: string; name?: string; exact?: boolean }): Locator {
    const p = op.page;
    if (t.ref) return p.getByRef(t.ref);
    if (t.role) return p.getByRole(t.role as any, t.name ? { name: t.name, exact: t.exact ?? false } : undefined).first();
    if (t.text) return p.getByText(t.text, { exact: t.exact ?? true }).locator("visible=true").first();
    throw new Error("Give ref (from the snapshot), or text, or role and name.");
  }

  /** Accessibility snapshot with refs (e12) the agent can act on. Icon glyphs are dropped. */
  async snapshot(op: OpenPage, opts: { ref?: string; maxChars?: number } = {}) {
    const raw = opts.ref ? await op.page.getByRef(opts.ref).ariaSnapshot({ mode: "ai" } as any) : await op.page.ariaSnapshot({ mode: "ai" });
    const cleaned = cleanSnapshot(raw);
    const max = opts.maxChars ?? 30_000;
    return { text: cleaned.length > max ? cleaned.slice(0, max) + `\n…[cut: ${cleaned.length - max} more chars; snapshot a ref for one part of the page]` : cleaned, chars: cleaned.length, truncated: cleaned.length > max };
  }

  async act(op: OpenPage, actions: Action[]) {
    const done: string[] = [];
    for (const [i, a] of actions.entries()) {
      try {
        await this.actOne(op, a);
        done.push(`${i + 1}. ${a.action} ok`);
      } catch (e) {
        throw new Error(`Step ${i + 1} (${a.action}) failed: ${String((e as Error).message).split("\n")[0]}${done.length ? ` — steps done before it: ${done.join(", ")}` : ""}`);
      }
      if (a.action !== "wait" && a.action !== "hover") await this.settle(op, 180_000, 600);
    }
    return done;
  }

  private async actOne(op: OpenPage, a: Action) {
    const p = op.page;
    const T = { timeout: 20_000 };
    switch (a.action) {
      case "click":
        return this.locate(op, a).click({ ...T, position: a.position });
      case "double_click":
        return this.locate(op, a).dblclick({ ...T, position: a.position });
      case "right_click":
        return this.locate(op, a).click({ ...T, button: "right", position: a.position });
      case "hover":
        return this.locate(op, a).hover({ ...T, position: a.position });
      case "fill": {
        const l = this.locate(op, a);
        await l.fill(a.value, T);
        if (a.submit) await l.press("Enter", T);
        return;
      }
      case "press":
        return a.ref ? p.getByRef(a.ref).press(a.key, T) : p.keyboard.press(a.key);
      case "select_option":
        return void (await p.getByRef(a.ref).selectOption(a.value, T));
      case "check":
        return p.getByRef(a.ref).check(T);
      case "uncheck":
        return p.getByRef(a.ref).uncheck(T);
      case "scroll": {
        if (a.ref) {
          const l = p.getByRef(a.ref);
          await l.scrollIntoViewIfNeeded(T);
          if (a.dx || a.dy) await l.evaluate((el, d) => el.scrollBy(d.dx, d.dy), { dx: a.dx ?? 0, dy: a.dy ?? 0 });
          return;
        }
        return p.mouse.wheel(a.dx ?? 0, a.dy ?? 600);
      }
      case "drag": {
        const box = await p.getByRef(a.ref).boundingBox(T);
        if (!box) throw new Error(`Element ${a.ref} is not visible`);
        await p.mouse.move(box.x + a.from.x, box.y + a.from.y);
        await p.mouse.down();
        await p.mouse.move(box.x + a.to.x, box.y + a.to.y, { steps: 12 });
        await p.mouse.up();
        return;
      }
      case "wait":
        return p.waitForTimeout(Math.min(Math.max(a.ms, 0), 60_000));
    }
  }

  /** Messages YMSPro is showing (toasts, notifications, open dialogs' titles). */
  async messages(op: OpenPage): Promise<string[]> {
    return op.page
      .evaluate(() => {
        const vis = (e: Element) => {
          const r = (e as HTMLElement).getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        };
        const t = (s: string | null) => (s ?? "").replace(/[-]/g, "").replace(/\s+/g, " ").trim();
        const out: string[] = [];
        for (const e of document.querySelectorAll(".el-message, .el-notification, .el-message-box, .vxe-modal--wrapper.is--visible .vxe-modal--title, .el-dialog__wrapper:not([style*='display: none']) .el-dialog__title")) {
          if (vis(e) && t(e.textContent)) out.push(t(e.textContent).slice(0, 300));
        }
        return [...new Set(out)];
      })
      .catch(() => []);
  }

  /** PNG of the page or of one element (chart, map, table), saved under the captures folder. */
  async capture(op: OpenPage, opts: { ref?: string; name?: string; fullPage?: boolean }) {
    const dir = join(this.outDir(), "captures");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${stamp()}_${(opts.name ?? op.title.split(" > ").pop() ?? "page").replace(/[^\w.-]+/g, "_").slice(0, 60)}.png`);
    const png = opts.ref ? await op.page.getByRef(opts.ref).screenshot({ timeout: 30_000, animations: "disabled" }) : await op.page.screenshot({ fullPage: opts.fullPage ?? false, animations: "disabled" });
    return { file: writeNewFile(file, png), png };
  }

  /**
   * Read the tables under a ref (or every visible table): headers and rows as YMSPro shows them.
   * Virtual-scrolled tables are scrolled through so all rows are read, up to maxRows.
   */
  async readTables(op: OpenPage, opts: { ref?: string; maxRows?: number }) {
    const root = opts.ref ? op.page.getByRef(opts.ref) : op.page.locator("body");
    const maxRows = Math.min(opts.maxRows ?? 500, 20_000);
    return root.evaluate(async (el, maxRows) => {
      // innerText skips hidden parts (colour pickers, tooltips) that textContent would include.
      const txt = (e: Element | null) => ((e as HTMLElement | null)?.innerText ?? e?.textContent ?? "").replace(/[-]/g, "").replace(/\s+/g, " ").trim();
      const visible = (e: Element) => {
        const r = (e as HTMLElement).getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const tables: { kind: string; headers: string[]; rows: string[][]; total_rows_read: number; complete: boolean }[] = [];
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
      // vxe-table (most YMSPro tables): rows are virtualised, so scroll the body and collect by row id.
      const vxes = [...(el.matches(".vxe-table") ? [el] : []), ...el.querySelectorAll(".vxe-table")].filter((t) => visible(t) && !t.parentElement?.closest(".vxe-table"));
      for (const t of vxes) {
        const headerRow = t.querySelectorAll(".vxe-table--header-wrapper.body--wrapper tr, .vxe-table--header-wrapper tr");
        const lastHeader = headerRow[headerRow.length - 1];
        const headers = lastHeader ? [...lastHeader.querySelectorAll("th")].map((th) => txt(th)) : [];
        const body = t.querySelector(".vxe-table--body-wrapper.body--wrapper, .vxe-table--body-wrapper") as HTMLElement | null;
        const rows = new Map<string, string[]>();
        const collect = () => {
          for (const tr of t.querySelectorAll(".vxe-table--body-wrapper.body--wrapper tr.vxe-body--row, .vxe-table--body-wrapper tr.vxe-body--row")) {
            const id = tr.getAttribute("rowid") ?? String(rows.size);
            if (!rows.has(id)) rows.set(id, [...tr.querySelectorAll("td")].map((td) => txt(td)));
          }
        };
        collect();
        let complete = true;
        if (body && body.scrollHeight > body.clientHeight + 4) {
          const start = body.scrollTop;
          body.scrollTop = 0;
          await sleep(120);
          for (let guard = 0; guard < 2000 && rows.size < maxRows; guard++) {
            collect();
            if (body.scrollTop + body.clientHeight >= body.scrollHeight - 2) break;
            body.scrollTop += Math.max(body.clientHeight - 40, 40);
            await sleep(90);
          }
          collect();
          complete = body.scrollTop + body.clientHeight >= body.scrollHeight - 2;
          body.scrollTop = start;
        }
        const list = [...rows.values()];
        tables.push({ kind: "vxe-table", headers, rows: list.slice(0, maxRows), total_rows_read: list.length, complete: complete && list.length <= maxRows });
      }
      // YMSPro's own grid (bin legends, ranking tables): header labels plus positioned cells, drawn
      // only for the rows in view. Group cells into rows by position; wheel-scroll to reach the rest.
      const grids = [...(el.matches(".listTbale") ? [el] : []), ...el.querySelectorAll(".listTbale")].filter((t) => visible(t));
      for (const t of grids) {
        const headers = [...t.querySelectorAll(".scrollTableHeader .label .header-content")].map((h) => txt(h));
        const noData = [...t.querySelectorAll(".noDataTitle")].some((n) => visible(n));
        const rows = new Map<string, string[]>();
        const collect = () => {
          const byTop = new Map<number, { left: number; text: string }[]>();
          for (const c of t.querySelectorAll(".scrollTableContent .cell")) {
            if (!visible(c)) continue;
            const r = (c as HTMLElement).getBoundingClientRect();
            const top = Math.round(r.top);
            byTop.set(top, [...(byTop.get(top) ?? []), { left: r.left, text: txt(c) }]);
          }
          let added = 0;
          for (const top of [...byTop.keys()].sort((a, b) => a - b)) {
            const cells = byTop.get(top)!.sort((a, b) => a.left - b.left).map((c) => c.text);
            const key = cells.join("\u0001");
            if (!rows.has(key)) {
              rows.set(key, cells);
              added++;
            }
          }
          return added;
        };
        collect();
        const scroller = t.querySelector(".scrollContainerParent") as HTMLElement | null;
        let complete = true;
        if (scroller && !noData) {
          let idle = 0;
          for (let i = 0; i < 400 && rows.size < maxRows && idle < 3; i++) {
            const box = scroller.getBoundingClientRect();
            scroller.dispatchEvent(new WheelEvent("wheel", { deltaY: Math.max(box.height - 40, 60), bubbles: true, cancelable: true, clientX: box.left + 10, clientY: box.top + 10 }));
            await sleep(80);
            idle = collect() ? 0 : idle + 1;
          }
          complete = rows.size < maxRows;
        }
        const list = noData ? [] : [...rows.values()];
        tables.push({ kind: "ymstable", headers, rows: list.slice(0, maxRows), total_rows_read: list.length, complete });
      }
      // Element UI tables.
      const els = [...(el.matches(".el-table") ? [el] : []), ...el.querySelectorAll(".el-table")].filter((t) => visible(t) && !t.parentElement?.closest(".el-table"));
      for (const t of els) {
        const headers = [...t.querySelectorAll(".el-table__header-wrapper th")].map((th) => txt(th));
        const rows = [...t.querySelectorAll(".el-table__body-wrapper tr.el-table__row")].map((tr) => [...tr.querySelectorAll("td")].map((td) => txt(td)));
        tables.push({ kind: "el-table", headers, rows: rows.slice(0, maxRows), total_rows_read: rows.length, complete: rows.length <= maxRows });
      }
      // Plain HTML tables (legends, cards).
      const plain = [...(el.matches("table") ? [el] : []), ...el.querySelectorAll("table")].filter((t) => visible(t) && !t.closest(".vxe-table, .el-table"));
      for (const t of plain.slice(0, 20)) {
        const trs = [...t.querySelectorAll("tr")];
        const headers = trs.length && trs[0].querySelector("th") ? [...trs[0].querySelectorAll("th,td")].map((c) => txt(c)) : [];
        const rows = trs.slice(headers.length ? 1 : 0).map((tr) => [...tr.querySelectorAll("th,td")].map((c) => txt(c)));
        if (rows.length) tables.push({ kind: "table", headers, rows: rows.slice(0, maxRows), total_rows_read: rows.length, complete: rows.length <= maxRows });
      }
      return tables;
    }, maxRows);
  }

  async closeAll() {
    for (const id of [...this.pages.keys()]) await this.close(id);
    await this.home?.close().catch(() => {});
    this.home = null;
  }
}

/** Close YMSPro's start-up popups (version notes and similar) that sit on top of the page. */
export async function dismissPopups(page: Page) {
  for (let i = 0; i < 4; i++) {
    const closer = page.locator("#modal-close-icon:visible").first();
    if ((await closer.count()) === 0) return;
    await closer.click({ timeout: 5_000 }).catch(() => {});
    await page.waitForTimeout(300);
  }
}

/** Drop icon-font glyphs and empty lines so the snapshot stays small and readable. */
export function cleanSnapshot(s: string): string {
  return s
    .replace(PRIVATE_USE, "")
    .split("\n")
    .map((l) => l.replace(/\s+$/, "").replace(/"\s+"/g, '""').replace(/ "\s*" \[/g, " ["))
    .filter((l) => !/^\s*- text:\s*$/.test(l) && !/^\s*- text:\s*["']?\s*["']?$/.test(l))
    .join("\n");
}

export function stamp(d = new Date()) {
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${p(d.getMilliseconds(), 3)}`;
}
