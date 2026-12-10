import { defaultEnvironment, loadEnvironment } from "./config.js";
import { PortalSession, launchDedicatedBrowser } from "./browser/session.js";

/**
 * Open the dedicated browser profile for an environment and wait for the user to sign in.
 * The user types credentials in the browser window; this code never sees them.
 * Exit code 0 when signed in, 2 when still not signed in after the wait.
 */
export async function runLogin(envName: string = defaultEnvironment(), minutes = 10): Promise<number> {
  const env = loadEnvironment(envName);
  const session = new PortalSession(env);
  const cdp = `http://127.0.0.1:${env.cdpPort}/json/version`;
  const up = () => fetch(cdp).then((r) => r.ok).catch(() => false);
  let who = null;
  try {
    // Reuse an already-open dedicated window if there is one, else start it with a local CDP port.
    if (!(await up())) {
      launchDedicatedBrowser(env, "about:blank");
      for (let i = 0; i < 30 && !(await up()); i++) await new Promise((r) => setTimeout(r, 500));
    }
    who = await session.whoami();
    if (who) {
      console.log(JSON.stringify({ status: "ok", environment: envName, account: who.userName, note: "already signed in" }));
    } else {
      await session.openForSignIn();
      console.log(JSON.stringify({ status: "waiting_for_sign_in", environment: envName, note: "Sign in in the browser window that opened." }));
      who = await session.waitForLogin(minutes * 60_000);
      console.log(JSON.stringify(who ? { status: "ok", environment: envName, account: who.userName } : { status: "login_required", environment: envName }));
    }
  } finally {
    await session.close(); // disconnect only; the dedicated window stays open
  }
  return who ? 0 : 2;
}
