/**
 * List or close this account's open DataPro Web workspaces (DataPro allows only a few per user).
 *   npx tsx scripts/dp-workspaces.ts [env]                 list
 *   npx tsx scripts/dp-workspaces.ts [env] close <id...>   close without saving
 */
import { loadEnvironment } from "../src/config.js";
import { PortalSession } from "../src/browser/session.js";
import { DataProWeb } from "../src/datapro/adapter.js";

const [envName = "demo", cmd, ...ids] = process.argv.slice(2);
const session = new PortalSession(loadEnvironment(envName));
const dp = new DataProWeb(session);
try {
  if (cmd === "close") {
    const { open } = await dp.openWorkspaceList();
    for (const id of ids) {
      const w = open.find((x) => x.workspaceId === id);
      if (!w) { console.log(`not open: ${id}`); continue; }
      await dp.closeWorkspace({ workspaceId: id });
      console.log(`closed ${w.workbookId} ${w.workbookName}${w.temp ? " (temporary)" : ""}`);
    }
  }
  const { max, open } = await dp.openWorkspaceList();
  console.log(`${open.length}/${max} open`);
  for (const w of open) console.log(`${w.workspaceId}  wb ${w.workbookId}  ${w.temp ? "temp " : "saved"}  changed=${w.changed}  ${w.workbookName}`);
} finally {
  await session.close();
}
