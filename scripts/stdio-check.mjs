// Launch each server exactly as goose does and check that stdout carries only JSON-RPC messages.
// Usage: node scripts/stdio-check.mjs   (run `npm run build` first)
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const SERVERS = [
  { file: "desktop-server.js", tools: 25, call: "datapro_desktop_status" },
  { file: "web-server.js", tools: 27, call: "datapro_web_list_workbooks" },
  { file: "ymspro-server.js", tools: 31, call: "ymspro_status" },
];

async function check({ file, tools: expectedTools, call: callName }) {
  const server = fileURLToPath(new URL(`../dist/${file}`, import.meta.url));
  const child = spawn(process.execPath, [server], { stdio: ["pipe", "pipe", "pipe"] });
  let out = "";
  let err = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (err += d));
  const send = (m) => child.stdin.write(JSON.stringify(m) + "\n");
  send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "stdio-check", version: "0" } } });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: callName, arguments: {} } });

  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline && !/"id":3/.test(out)) await new Promise((r) => setTimeout(r, 200));
  child.kill();

  const lines = out.split("\n").filter((l) => l.trim());
  const msgs = lines.map((l) => {
    try {
      return JSON.parse(l);
    } catch {
      return null;
    }
  });
  const bad = msgs.filter((m) => m?.jsonrpc !== "2.0").length;
  const init = msgs.find((m) => m?.id === 1)?.result;
  const tools = msgs.find((m) => m?.id === 2)?.result?.tools?.map((t) => t.name) ?? [];
  const call = msgs.find((m) => m?.id === 3)?.result;
  const status = call ? JSON.parse(call.content[0].text).status : "no reply";
  console.log(`server: ${init?.serverInfo?.name} ${init?.serverInfo?.version}; instructions ${init?.instructions ? "present" : "missing"}`);
  console.log(`  tools (${tools.length}): ${tools.join(", ")}`);
  console.log(`  ${callName} -> ${status}`);
  console.log(`  stdout: ${lines.length} lines, ${bad} not JSON-RPC; stderr: ${err.split("\n").filter(Boolean).length} diagnostic lines`);
  return bad === 0 && tools.length === expectedTools && status !== "no reply";
}

let ok = true;
for (const s of SERVERS) ok = (await check(s)) && ok;
process.exit(ok ? 0 : 1);
