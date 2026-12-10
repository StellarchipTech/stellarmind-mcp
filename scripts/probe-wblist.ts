import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
import { DataProWeb } from "../src/datapro/adapter.js";
const s = new PortalSession(loadEnvironment("demo"));
try {
  const dp = new DataProWeb(s);
  const all = await dp.listWorkbooks();
  const me = await dp.userName();
  const mine = all.filter((w) => w.createBy === me);
  console.log("total", all.length, "mine", mine.length);
  for (const w of mine) console.log(w.id, w.name, w.isPublic, w.updateAt, JSON.stringify(Object.keys(w)));
} finally { await s.close(); }
