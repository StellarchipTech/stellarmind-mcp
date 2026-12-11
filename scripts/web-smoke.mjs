// Quick DataPro Web smoke check over MCP: status, import a CSV into a New Analysis, read it back,
// picture, close without saving. Usage: node scripts/web-smoke.mjs <csv> <outDir>
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
const [csv, out] = process.argv.slice(2);
const c = new Client({ name: "web-smoke", version: "0" });
await c.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL("../dist/web-server.js", import.meta.url))], stderr: "pipe" }));
const call = async (name, args = {}) => {
  const r = await c.callTool({ name, arguments: args }, undefined, { timeout: 600_000 });
  const j = JSON.parse(r.content[0].text);
  const img = r.content.find((x) => x.type === "image");
  return { j, img };
};
const show = (label, j) => console.log(label, JSON.stringify(j).slice(0, 700));
try {
  show("status", (await call("datapro_web_status")).j);
  show("import", (await call("datapro_web_import", { file_paths: [csv] })).j);
  show("status2", (await call("datapro_web_status")).j);
  const t = (await call("datapro_web_status")).j.tables?.[0];
  if (t) show("rows", (await call("datapro_web_read_rows", { table: t.id })).j);
  const cap = await call("datapro_web_capture", { path: join(out, "web-capture.png") });
  show("capture", cap.j);
  show("close", (await call("datapro_web_close_workbook", { discard_unsaved: true })).j);
  show("status3", (await call("datapro_web_status")).j);
} finally {
  await c.close();
}
