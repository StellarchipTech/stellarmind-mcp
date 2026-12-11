import { loadEnvironment } from "../config.js";
import { LoginRequiredError, PortalSession } from "../browser/session.js";
import { DataProWeb, DataProWorkspaceLimitError } from "../datapro/adapter.js";
import { YmsPro } from "../yms/adapter.js";

/** Everything a tool needs from the outside world; tests substitute fakes. */
export interface Runtime {
  session(env: string): PortalSession;
  yms(env: string): YmsPro;
  datapro(env: string): DataProWeb;
  now(): Date;
  close(): Promise<void>;
}

export class DefaultRuntime implements Runtime {
  private sessions = new Map<string, PortalSession>();

  session(env: string): PortalSession {
    let s = this.sessions.get(env);
    if (!s) {
      s = new PortalSession(loadEnvironment(env));
      this.sessions.set(env, s);
    }
    return s;
  }
  yms(env: string) {
    return new YmsPro(this.session(env));
  }
  datapro(env: string) {
    return new DataProWeb(this.session(env));
  }
  now() {
    return new Date();
  }
  async close() {
    for (const s of this.sessions.values()) await s.close().catch(() => {});
    this.sessions.clear();
  }
}

export type ToolResult = Record<string, unknown> & { status: string };

/**
 * Map failures to explicit statuses. An expired or missing session is always `login_required`,
 * never an empty result, and error text never carries tokens (the session redacts them).
 */
export async function guard(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof LoginRequiredError) {
      return {
        status: "login_required",
        environment: e.environment,
        login_url: e.loginUrl,
        message:
          "The YMSPro session is missing or expired, so nothing was queried; this is not an empty result. " +
          "Call ymspro_status with sign_in: true (it opens the sign-in page in the dedicated browser and waits for you), sign in there, then retry.",
      };
    }
    if (e instanceof DataProWorkspaceLimitError) {
      return { status: "workspace_limit", message: e.message, open_workspaces: e.open.map((w) => ({ workbook_id: w.workbookId, name: w.workbookName, temporary: w.temp, workspace_id: w.workspaceId })) };
    }
    return { status: "error", message: (e as Error).message };
  }
}
