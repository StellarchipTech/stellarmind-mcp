/**
 * Permanently delete one DataPro Web workbook that this server created (DataPro Web has no recycle bin).
 * Refuses anything not owned by the signed-in account or not named SM_*.
 *   npx tsx scripts/dp-delete-workbook.ts <workbookId> [env]
 */
import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";

const [idArg, envName = "demo"] = process.argv.slice(2);
const id = Number(idArg);
if (!Number.isInteger(id)) throw new Error("usage: dp-delete-workbook.ts <workbookId> [env]");
const s = new PortalSession(loadEnvironment(envName));
try {
  const who = await s.whoami();
  if (!who) throw new Error("login_required: sign in first (npm run login)");
  const info: any = (await s.api(`/api/v1/yms/drilldown/workbook/info/${id}`)).valueOf();
  const wb = info?.data;
  if (!wb?.id) throw new Error(`workbook ${id} not found`);
  if (wb.createBy !== who.userName) throw new Error(`workbook ${id} belongs to ${wb.createBy}, not ${who.userName}; refusing`);
  if (!String(wb.name).startsWith("SM_")) throw new Error(`workbook ${id} "${wb.name}" was not created by this server (no SM_ prefix); refusing`);
  const r: any = await s.api("/api/v1/yms/drilldown/workbook/delete", { method: "DELETE", query: { workbookId: id, user: who.userName } });
  console.log(JSON.stringify({ deleted: id, name: wb.name, code: r?.code, message: r?.message ?? null }));
} finally {
  await s.close();
}
