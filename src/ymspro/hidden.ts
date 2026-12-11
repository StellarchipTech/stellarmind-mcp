import { chromium, type Browser, type BrowserContext, type Cookie } from "playwright-core";
import type { EnvironmentConfig } from "../config.js";
import { browserExecutable, LoginRequiredError, PortalSession } from "../browser/session.js";
import { classifyRequest, ReadOnlyBlockedError } from "./guard.js";

export interface BlockedWrite {
  at: string;
  method: string;
  path: string;
  reason: string;
  /** Hidden-browser page that tried it, when it came from a page. */
  page_id?: string;
}

/**
 * Copy the portal cookies out of the dedicated sign-in profile (the one `stellarmind-mcp login`
 * signs in to). Attaches to the open dedicated window over its local debugging port when it is
 * running, else opens the profile headless just long enough to read them. Cookies stay in memory.
 */
export async function profileCookies(env: EnvironmentConfig): Promise<Cookie[]> {
  const s = new PortalSession(env);
  try {
    const ctx = await s.context({ headless: true });
    return await ctx.cookies(env.baseUrl);
  } catch (e) {
    const msg = String((e as Error).message ?? e);
    if (/user data directory is already in use|ProcessSingleton|lock/i.test(msg)) {
      throw new Error(
        "The dedicated YMSPro browser profile is open in another program without its debugging port, so the sign-in cannot be shared. Close that browser window (or restart goose) and try again.",
      );
    }
    throw e;
  } finally {
    await s.close().catch(() => {});
  }
}

/**
 * The portal sign-in cookies, plus the same values under the names DataPro Web's pages read
 * (apx_token / apx_user_info); YMSPro and the sign-in page write de_token / de_user_info.
 */
export function withAppCookieNames(cookies: Cookie[]): Cookie[] {
  const out = [...cookies];
  for (const c of cookies) {
    const alias = c.name.replace(/^de_(token|user_info)$/, "apx_$1");
    if (alias !== c.name && !cookies.some((k) => k.name === alias && k.domain === c.domain)) out.push({ ...c, name: alias });
  }
  return out;
}

/** Sign-out calls: a hidden page must never end the user's portal session (see HiddenSession). */
export const SIGN_OUT_PATH = /\/(loginOut|logout|logOut|signOut|signout)(\/|$)/;

/**
 * A YMSPro session that lives entirely in an invisible (headless) browser. It reuses the sign-in
 * of the dedicated profile, never shows a window and never touches the engineer's own browser,
 * so the engineer keeps using the PC while the agent works. In read-only mode every request that
 * would change YMSPro data is blocked, whether a page or a typed tool sends it.
 */
export class HiddenSession extends PortalSession {
  private hBrowser: Browser | null = null;
  private hCtx: BrowserContext | null = null;
  private starting: Promise<BrowserContext> | null = null;
  readonly blocked: BlockedWrite[] = [];
  /** Set by the page driver so blocked requests can be attributed to a page. */
  pageIdOf: (pageUrl: string | undefined) => string | undefined = () => undefined;

  constructor(
    env: EnvironmentConfig,
    readonly readOnly = true,
  ) {
    super(env);
  }

  override get connectionMode() {
    return this.hCtx ? ("hidden" as any) : null;
  }

  override async context(): Promise<BrowserContext> {
    if (this.hCtx) return this.hCtx;
    if (!this.starting) this.starting = this.start().finally(() => (this.starting = null));
    return this.starting;
  }

  private async start(): Promise<BrowserContext> {
    const cookies = await profileCookies(this.env);
    const exe = browserExecutable(this.env.browserChannel);
    if (!exe) throw new Error(`No ${this.env.browserChannel} browser found; install it or set STELLARMIND_BROWSER_PATH.`);
    this.hBrowser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-first-run", "--no-default-browser-check"] });
    const ctx = await this.hBrowser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true, locale: "en-US" });
    await ctx.addCookies(withAppCookieNames(cookies));
    const host = new URL(this.env.baseUrl).host;
    // The portal's sign-in page signs the session out when it opens. A hidden page that gets sent
    // there (an app that does not recognise the session) would end the user's sign-in on every
    // program that shares it, so sign-out calls never leave this browser.
    await ctx.route(
      (u) => u.host === host && SIGN_OUT_PATH.test(u.pathname),
      async (route) => {
        this.blocked.push({ at: new Date().toISOString(), method: route.request().method(), path: new URL(route.request().url()).pathname, reason: "sign-out (would end the user's session)" });
        await route.abort("blockedbyclient");
      },
    );
    if (this.readOnly) {
      await ctx.route(
        (u) => u.host === host && u.pathname.startsWith("/api/"),
        async (route) => {
          const req = route.request();
          const path = new URL(req.url()).pathname;
          const c = classifyRequest(req.method(), path);
          if (c.write) {
            let pageUrl: string | undefined;
            try {
              pageUrl = req.frame().page().url();
            } catch {
              pageUrl = undefined;
            }
            this.blocked.push({ at: new Date().toISOString(), method: req.method(), path, reason: c.reason ?? "write", page_id: this.pageIdOf(pageUrl) });
            await route.abort("blockedbyclient");
            return;
          }
          await route.fallback();
        },
      );
    }
    this.hCtx = ctx;
    return ctx;
  }

  /** Typed tools go through here too, so they obey the same read-only rule as pages. */
  override async api<T = unknown>(path: string, init: Parameters<PortalSession["api"]>[1] = {}): Promise<T> {
    const method = init.method ?? (init.body === undefined ? "GET" : "POST");
    const c = classifyRequest(method, new URL(path, this.env.baseUrl).pathname);
    if (this.readOnly && c.write) {
      this.blocked.push({ at: new Date().toISOString(), method, path, reason: c.reason ?? "write" });
      throw new ReadOnlyBlockedError(path, c.reason ?? "write");
    }
    return super.api<T>(path, init);
  }

  /** Re-read the sign-in from the dedicated profile (after the user signed in again). */
  async refreshSignIn(): Promise<void> {
    const ctx = await this.context();
    const cookies = await profileCookies(this.env);
    await ctx.clearCookies();
    await ctx.addCookies(withAppCookieNames(cookies));
  }

  /** Throw login_required unless the hidden browser has a valid YMSPro session. */
  async requireSignedIn() {
    let who = await this.whoami();
    if (!who) {
      // The user may have signed in again since the hidden browser started.
      await this.refreshSignIn().catch(() => {});
      who = await this.whoami();
    }
    if (!who) throw new LoginRequiredError(this.env.name, this.loginUrl, "no signed-in account in the dedicated browser profile");
    return who;
  }

  override async close() {
    await this.hCtx?.close().catch(() => {});
    await this.hBrowser?.close().catch(() => {});
    this.hCtx = null;
    this.hBrowser = null;
  }
}
