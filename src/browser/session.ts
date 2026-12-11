import { spawn } from "node:child_process";
import { closeSync, mkdirSync, openSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import type { EnvironmentConfig } from "../config.js";
import { findProgram } from "../util/platform.js";
import { redactUrl } from "../util/redact.js";

/** Thrown whenever the portal says the session is missing or expired. Never mapped to "no data". */
export class LoginRequiredError extends Error {
  readonly code = "login_required";
  constructor(
    readonly environment: string,
    readonly loginUrl: string,
    detail: string,
  ) {
    super(`login_required: ${detail}`);
  }
}

export class PortalApiError extends Error {
  constructor(
    readonly status: number,
    readonly apiCode: unknown,
    readonly path: string,
    message: string,
  ) {
    super(`${path} → HTTP ${status}, code ${String(apiCode)}: ${message}`);
  }
}

export interface Account {
  userName: string;
  displayName?: string;
}

/** The installed browser for a channel: STELLARMIND_BROWSER_PATH, App Paths registration, or the usual install folders. */
export function browserExecutable(channel: "msedge" | "chrome"): string | null {
  return channel === "chrome"
    ? findProgram({ override: process.env.STELLARMIND_BROWSER_PATH, appPathsName: "chrome.exe", relativeCandidates: ["Google/Chrome/Application/chrome.exe"] })
    : findProgram({ override: process.env.STELLARMIND_BROWSER_PATH, appPathsName: "msedge.exe", relativeCandidates: ["Microsoft/Edge/Application/msedge.exe"] });
}

/**
 * Apexis API session codes: 10001 login expired (SSO bundle's response interceptor), 10003
 * "Token illegal" (seen live for an expired/invalid token, on HTTP 200), plus 401/403.
 */
const LOGIN_EXPIRED_CODES = new Set([10001, 10002, 10003, 10004, 401, 403]);
const LOGIN_MESSAGE = /token (illegal|invalid|expired)|login (expired|required)|not logged in/i;

/**
 * One dedicated browser profile per environment. The profile is never the user's everyday
 * browser profile. Tokens stay inside this process: they are read from the profile's cookie
 * jar for API calls and never returned, logged or written to disk by this code.
 */
export class PortalSession {
  private browser: Browser | null = null;
  private ctx: BrowserContext | null = null;
  private mode: "cdp" | "persistent" | null = null;

  constructor(readonly env: EnvironmentConfig) {}

  get loginUrl(): string {
    const redirect = `${this.env.baseUrl}${this.env.ymsHome}`;
    return `${this.env.baseUrl}${this.env.ssoLogin}?redirectUrl=${redirect}`;
  }

  /**
   * Connect to the dedicated browser over its local debugging port. When it is not running, start
   * it hidden (headless) with that port and leave it running, so every Stellarmind server and
   * script shares the one profile without locking it, and nothing appears on the engineer's screen.
   * `headless: false` or STELLARMIND_HEADLESS=0 opens the profile in a visible window owned by this
   * process instead (the behaviour before version 0.3); `shared: false` opens it headless in this
   * process without starting the shared browser (throwaway profiles in tests).
   */
  async context(opts: { headless?: boolean; shared?: boolean } = {}): Promise<BrowserContext> {
    if (this.ctx) return this.ctx;
    const cdp = `http://127.0.0.1:${this.env.cdpPort}`;
    const visible = opts.headless === false || process.env.STELLARMIND_HEADLESS === "0";
    if (!visible && opts.shared !== false && !(await isReachable(`${cdp}/json/version`))) {
      // Several servers may start at once; only the one holding the start lock launches the browser.
      const lock = acquireStartLock(this.env);
      try {
        if (lock && !(await isReachable(`${cdp}/json/version`))) launchDedicatedBrowser(this.env, undefined, { headless: true });
        for (let i = 0; i < 80 && !(await isReachable(`${cdp}/json/version`)); i++) await new Promise((r) => setTimeout(r, 250));
      } finally {
        lock?.release();
      }
    }
    if (opts.shared !== false && (await isReachable(`${cdp}/json/version`))) {
      this.browser = await chromium.connectOverCDP(cdp, { timeout: 30_000 });
      this.ctx = this.browser.contexts()[0] ?? (await this.browser.newContext());
      this.mode = "cdp";
    } else {
      mkdirSync(this.env.profileDir, { recursive: true });
      this.ctx = await chromium.launchPersistentContext(this.env.profileDir, {
        channel: this.env.browserChannel,
        headless: !visible,
        viewport: { width: 1440, height: 900 },
        acceptDownloads: true,
      });
      this.mode = "persistent";
    }
    await this.installSsoAssetFix(this.ctx);
    return this.ctx;
  }

  get connectionMode() {
    return this.mode;
  }

  /**
   * The demo's SSO page is served at /sso/ but its assets resolve to /sso/tools/* and /sso/sso/*,
   * which the gateway answers with index.html, so the login form never renders. The real assets
   * live at /tools/* and /sso/*. Rewrite those requests inside the dedicated profile only.
   */
  private async installSsoAssetFix(ctx: BrowserContext) {
    if (!this.env.ssoAssetPathFix) return;
    const base = new URL(this.env.baseUrl);
    await ctx.route(
      (url) => url.host === base.host && /^\/sso\/(tools|sso)\//.test(url.pathname),
      async (route) => {
        const u = new URL(route.request().url());
        u.pathname = u.pathname.replace(/^\/sso\/tools\//, "/tools/").replace(/^\/sso\/sso\//, "/sso/");
        const response = await route.fetch({ url: u.toString() });
        await route.fulfill({ response });
      },
    );
  }

  /** Session token from the profile's cookie jar (cookie `de_token` holds JSON with `.token`). */
  private async token(): Promise<string | null> {
    const ctx = await this.context();
    const cookies = await ctx.cookies(this.env.baseUrl);
    const c = cookies.find((k) => k.name === "de_token");
    if (!c) return null;
    try {
      const parsed = JSON.parse(decodeURIComponent(c.value)) as { token?: string };
      return parsed.token ?? null;
    } catch {
      return null;
    }
  }

  /** Call an Apexis API with the profile's session. Throws LoginRequiredError on expiry. */
  async api<T = unknown>(
    path: string,
    init: {
      method?: "GET" | "POST" | "PUT" | "DELETE";
      body?: unknown;
      query?: Record<string, string | number>;
      timeoutMs?: number;
      /** Some auth endpoints also expect the token as a query parameter. It is redacted in every error/log path. */
      tokenInQuery?: boolean;
    } = {},
  ): Promise<T> {
    const tok = await this.token();
    if (!tok) throw new LoginRequiredError(this.env.name, this.loginUrl, "no session cookie in the dedicated profile");
    const ctx = await this.context();
    const url = new URL(path, this.env.baseUrl);
    for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, String(v));
    if (!url.searchParams.has("time")) url.searchParams.set("time", String(Date.now()));
    if (init.tokenInQuery) url.searchParams.set("token", tok);
    const method = init.method ?? (init.body === undefined ? "GET" : "POST");
    const res = await ctx.request.fetch(url.toString(), {
      method,
      headers: { token: tok, Accept: "application/json", "Content-Type": "application/json; charset=utf-8" },
      data: init.body === undefined ? undefined : JSON.stringify(init.body),
      timeout: init.timeoutMs ?? 120_000,
      failOnStatusCode: false,
    }).catch(() => {
      // Playwright transport errors include request headers and the full sign-in query.
      throw new Error("Portal request failed for " + url.pathname + ". Check connectivity and retry.");
    });
    const text = await res.text();
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      if (res.status() === 401 || /<html/i.test(text)) {
        throw new LoginRequiredError(this.env.name, this.loginUrl, `${redactUrl(url.pathname)} returned a login page`);
      }
      throw new PortalApiError(res.status(), null, url.pathname, text.slice(0, 200));
    }
    const code = json?.code;
    if (res.status() === 401 || LOGIN_EXPIRED_CODES.has(Number(code)) || (code !== 0 && code !== 200 && LOGIN_MESSAGE.test(String(json?.message ?? "")))) {
      // Some DataPro endpoints answer 401 for "not permitted" while the session is fine.
      // Only report login_required when the account check fails too.
      const stillSignedIn = path.includes("infoMyselfNew") ? false : (await this.whoami()) !== null;
      if (!stillSignedIn) throw new LoginRequiredError(this.env.name, this.loginUrl, `${url.pathname} answered code ${code}`);
      throw new PortalApiError(res.status(), code, url.pathname, "not permitted for this account (session is valid)");
    }
    if (res.status() >= 400 || (code !== undefined && code !== 0 && code !== 200)) {
      throw new PortalApiError(res.status(), code, url.pathname, String(json?.message ?? "").slice(0, 300));
    }
    return json as T;
  }

  /** Verify the signed-in account. Returns null when no valid session exists. */
  async whoami(): Promise<Account | null> {
    try {
      const r = await this.api<any>("/api/v1/auth/user/infoMyselfNew", { tokenInQuery: true });
      const d = r?.data ?? {};
      if (!d.userName) return null;
      return { userName: String(d.userName), displayName: d.nickName || undefined };
    } catch (e) {
      if (e instanceof LoginRequiredError) return null;
      throw e;
    }
  }

  /** Open the login page in the dedicated browser and wait (bounded) for the user to sign in. */
  async waitForLogin(timeoutMs: number): Promise<Account | null> {
    await this.openForSignIn();
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const who = await this.whoami();
      if (who) return who;
      await new Promise((r) => setTimeout(r, 2000));
    }
    return null;
  }

  /**
   * Show the sign-in page in a visible dedicated browser window. The hidden dedicated browser (or a
   * headless context on the same profile) is closed first, since one profile runs in one browser;
   * the window keeps running after this process exits, and later calls attach to it over the local
   * CDP port. The sign-in cookie is persistent, so the hidden browser started later keeps it.
   */
  async openForSignIn(): Promise<void> {
    const cdp = `http://127.0.0.1:${this.env.cdpPort}`;
    if ((await isReachable(`${cdp}/json/version`)) && (await isHeadless(cdp))) {
      await this.close();
      await closeDedicatedBrowser(cdp);
      for (let i = 0; i < 40 && (await isReachable(`${cdp}/json/version`)); i++) await new Promise((r) => setTimeout(r, 250));
    }
    if (!(await isReachable(`${cdp}/json/version`))) {
      await this.close();
      launchDedicatedBrowser(this.env, this.loginUrl);
      for (let i = 0; i < 40 && !(await isReachable(`${cdp}/json/version`)); i++) await new Promise((r) => setTimeout(r, 500));
    }
    const ctx = await this.context();
    // Reload (or open) the sign-in page now that the SSO asset fix is installed in this context.
    const page = ctx.pages().find((p) => p.url().includes("/sso")) ?? (await ctx.newPage());
    await page.goto(this.loginUrl, { waitUntil: "domcontentloaded" }).catch(() => {});
    await page.bringToFront().catch(() => {});
  }

  async newPage(): Promise<Page> {
    return (await this.context()).newPage();
  }

  async close() {
    if (this.mode === "persistent") await this.ctx?.close();
    else await this.browser?.close(); // disconnects CDP; the user's dedicated window stays open
    this.ctx = null;
    this.browser = null;
    this.mode = null;
  }
}

async function isReachable(url: string): Promise<boolean> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 800);
    const r = await fetch(url, { signal: ctl.signal });
    clearTimeout(t);
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * A short-lived lock file next to the profile, so only one process starts the hidden browser.
 * A lock older than 30 s is left over from a crash and is taken over.
 */
function acquireStartLock(env: EnvironmentConfig): { release(): void } | null {
  const file = `${env.profileDir}.start.lock`;
  mkdirSync(dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      closeSync(openSync(file, "wx"));
      return { release: () => rmSync(file, { force: true }) };
    } catch {
      try {
        if (Date.now() - statSync(file).mtimeMs > 30_000) rmSync(file, { force: true });
        else return null;
      } catch {
        /* removed meanwhile; retry */
      }
    }
  }
  return null;
}

/** True when the dedicated browser on this debugging port runs without a window. */
export async function isHeadless(cdp: string): Promise<boolean> {
  try {
    const r = await fetch(`${cdp}/json/version`);
    const j = (await r.json()) as Record<string, string>;
    return /headless/i.test(`${j["User-Agent"] ?? ""} ${j.Browser ?? ""}`);
  } catch {
    return false;
  }
}

/** Shut down the dedicated browser on this debugging port (used only for the hidden one). */
async function closeDedicatedBrowser(cdp: string) {
  try {
    const b = await chromium.connectOverCDP(cdp, { timeout: 15_000 });
    const s = await b.newBrowserCDPSession();
    await s.send("Browser.close").catch(() => {});
    await b.close().catch(() => {});
  } catch {
    /* already gone */
  }
}

/**
 * Launch the dedicated profile with a local-only CDP port: as a normal browser window (for signing
 * in), or hidden (headless) for the servers to share. Either keeps running after this process exits.
 */
export function launchDedicatedBrowser(env: EnvironmentConfig, url?: string, opts: { headless?: boolean } = {}) {
  const exe = browserExecutable(env.browserChannel);
  if (!exe) throw new Error(`No ${env.browserChannel} browser found; install it or set STELLARMIND_BROWSER_PATH.`);
  mkdirSync(env.profileDir, { recursive: true });
  const args = [
    `--remote-debugging-port=${env.cdpPort}`,
    "--remote-debugging-address=127.0.0.1",
    `--user-data-dir=${env.profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    ...(opts.headless ? ["--headless=new", "--window-size=1440,900"] : []),
    url ?? (opts.headless ? "about:blank" : `${env.baseUrl}${env.ymsHome}`),
  ];
  const child = spawn(exe, args, { detached: true, stdio: "ignore" });
  child.unref();
  return { exe, port: env.cdpPort };
}
