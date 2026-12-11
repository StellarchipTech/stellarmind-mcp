import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { SERVER, WEB, tool as target } from "./datapro-target.mjs";

// Sample the foreground process throughout the run, including between MCP replies.
async function watchForeground() {
  if (WEB) return () => false; // DataPro Web runs in a hidden browser: there is no window to come forward.
  if (process.platform !== "win32") throw new Error("Run the desktop foreground check on Windows.");
  const ps = `
    Add-Type -Name Window -Namespace Batch -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out int p);'
    while ($true) {
      $handle = [Batch.Window]::GetForegroundWindow()
      $id = 0
      if ($handle -ne [IntPtr]::Zero) {
        [void][Batch.Window]::GetWindowThreadProcessId($handle, [ref]$id)
        $name = (Get-Process -Id $id -ErrorAction SilentlyContinue).ProcessName
        if ($name) { [Console]::WriteLine($name) }
      }
      Start-Sleep -Milliseconds 100
    }`;
  const child = spawn("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  let initial, prior, violation = false, buffer = "";
  child.stdout.setEncoding("utf8").on("data", chunk => {
    const lines = (buffer + chunk).split(/\r?\n/);
    buffer = lines.pop();
    for (const name of lines.filter(Boolean)) {
      initial ??= name;
      if (prior && !/APX-DataPro/i.test(prior) && /APX-DataPro/i.test(name)) violation = true;
      prior = name;
    }
  });
  try {
    for (let i = 0; !initial && child.exitCode == null && i < 50; i++) await new Promise(r => setTimeout(r, 100));
    assert(initial, "Cannot observe the interactive Windows foreground. Run this test from the desktop session.");
  } catch (e) { child.kill(); throw e; }
  return () => {
    child.kill();
    assert.equal(violation, false, "DataPro entered the foreground during the test.");
    console.log("PASS foreground monitor");
  };
}

export async function runBatch(batch, run) {
  const output = process.argv[2];
  if (!output) throw new Error(`Usage: node scripts/desktop-batch${batch}-e2e.mjs <outDir>`);
  mkdirSync(output, { recursive: true });
  const dir = mkdtempSync(join(resolve(output), `batch${batch}-`));
  const prefix = `b${batch}_${randomUUID().slice(0, 8)}_`;
  const client = new Client({ name: `desktop-batch${batch}-e2e`, version: "1" });
  const stopWatch = await watchForeground();
  const raw = (tool, args = {}) => client.callTool({ name: target(`datapro_desktop_${tool}`), arguments: args }, undefined, { timeout: 300_000 });
  const call = async (tool, args) => JSON.parse((await raw(tool, args)).content[0].text);
  const ok = async (tool, args) => {
    const r = await call(tool, args);
    assert.equal(r.status, "ok", `${tool}: ${r.message ?? r.status}`);
    assert(!r.app_messages?.length, `${tool}: ${r.app_messages}`);
    return r;
  };
  const tables = new Set(), sheets = new Set();
  const tableName = name => { const s = prefix + name; tables.add(s); return s; };
  const sheetName = name => { const s = prefix + name; sheets.add(s); return s; };
  const table = async (name, columns, rows) => (await ok("create_table", { table_name: tableName(name), columns, rows })).table;
  const errors = [];
  const ids = xs => xs.map(x => x.id).sort();
  const snapshot = async () => {
    const state = await ok("status");
    return { tables: state.tables, sheets: (await ok("sheets", { action: "list" })).sheets, dialogs: state.open_dialogs ?? [], version: state.app.version };
  };
  let start;
  try {
    const server = fileURLToPath(new URL(`../dist/${SERVER}`, import.meta.url));
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [server], env: { ...process.env, STELLARMIND_STATE_DIR: dir }, stderr: "ignore" }));
    start = await snapshot();
    assert.equal(start.dialogs.length, 0, "Close existing DataPro dialogs before running.");
    console.log(`DataPro ${start.version}, output ${dir}`);
    await run({ raw, call, ok, table, sheetName, tableName, dir });
  } catch (e) { errors.push(e); }
  try {
    if (start) {
      const current = await snapshot();
      // Reverse creation order so each dependent is removed before its sources.
      for (const [names, entries, original, tool, key] of [
        [sheets, current.sheets, start.sheets, "sheets", "sheet"], [tables, current.tables, start.tables, "table", "table"],
      ]) {
        for (const name of [...names].reverse()) {
          const hit = entries.find(x => x.name === name && !original.some(y => y.id === x.id));
          if (hit) try { await ok(tool, { action: "delete", [key]: hit.id, confirm: true }); } catch (e) { errors.push(e); }
        }
      }
      const end = await snapshot();
      assert.deepEqual(ids(end.tables), ids(start.tables), "Original tables");
      assert.deepEqual(ids(end.sheets), ids(start.sheets), "Original sheets");
      assert.equal(end.dialogs.length, 0, "Open DataPro dialogs");
      console.log("PASS original table and sheet IDs restored, no popups");
    }
  } catch (e) { errors.push(e); }
  finally {
    await client.close();
    try { stopWatch(); } catch (e) { errors.push(e); }
  }
  if (errors.length) throw new AggregateError(errors, errors.map(e => e.message).join("\n"));
  console.log(`Batch ${batch} passed.`);
}
