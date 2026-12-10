import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
const s = new PortalSession(loadEnvironment("demo"));
try {
  const ctx = await s.context();
  const cs = await ctx.cookies("https://demo.stellarchip.tech");
  for (const c of cs) console.log(c.name, "expires", c.expires === -1 ? "session-only" : new Date(c.expires * 1000).toISOString(), "httpOnly", c.httpOnly, "valueLength", c.value.length);
  console.log("mode", s.connectionMode);
} finally { await s.close(); }
