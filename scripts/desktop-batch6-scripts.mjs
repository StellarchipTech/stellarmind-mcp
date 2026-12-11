import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";

export async function testScripts({ ok, call, tableName }) {
  const run = operation => ok("scripts", { operation });
  const attempt = operation => call("scripts", { operation });
  const name = "b6_script_" + randomUUID();
  const output = tableName("script_values");
  const source = [
    "import pandas as pd",
    "def run(input):",
    "    n = int(input['n'])",
    "    return {'result': pd.DataFrame({'Value': [n, 2*n]})}",
  ].join("\n");
  const create = {
    action: "create", name, language: "python", source,
    inputs: [{ name: "n", type: "integer", value: 1 }],
    outputs: [{ name: "result", table: output }],
  };
  const existing = (await run({ action: "list" })).scripts.map(s => s.id).sort();
  const existingTables = new Set((await ok("status")).tables.map(t => t.id));
  let scriptId, tableId;
  try {
    const { script } = await run(create);
    scriptId = script.id;
    assert.equal(script.sha256, createHash("sha256").update(source).digest("hex"));
    assert.equal("source" in script || "script" in script, false);
    assert.deepEqual(script.inputs, [{ name: "n", type: "integer" }]);
    assert.equal((await attempt(create)).status, "error");
    assert((await run({ action: "list" })).scripts.some(s => s.id === scriptId));
    const execute = { action: "run", script: scriptId, inputs: { n: 7 } };
    assert.equal((await attempt(execute)).status, "confirmation_required");
    assert.equal((await attempt({ ...execute, confirm: true, sha256: "0".repeat(64) })).status, "error");
    assert.equal((await attempt({ ...execute, inputs: { n: 0.5 } })).status, "error");
    const out = await run({ ...execute, sha256: script.sha256, confirm: true });
    assert.equal(out.tables.length, 1);
    tableId = out.tables[0].id;
    assert.equal(out.tables[0].name, output);
    assert.equal(out.tables[0].rows, 2);
    assert.deepEqual((await ok("read_rows", { table: tableId, columns: ["Value"] })).rows.map(r => Number(r.Value)), [7, 14]);
    assert.equal((await attempt({ ...execute, sha256: script.sha256, confirm: true })).status, "error");
    assert.equal((await attempt({ action: "delete", script: scriptId })).status, "confirmation_required");
    assert.equal((await attempt({ action: "delete", script: scriptId, confirm: true })).status, "error");
  } finally {
    // A native run can finish before a later readback fails. Recover only the new fixture
    // ids, so a failure in verification still cleans up both the table and its saved script.
    tableId ??= (await ok("status")).tables.find(t => t.name === output && !existingTables.has(t.id))?.id;
    if (tableId && !existingTables.has(tableId)) await ok("table", { table: tableId, action: "delete", confirm: true });
    scriptId ??= (await run({ action: "list" })).scripts.find(s => s.name === name && !existing.includes(s.id))?.id;
    if (scriptId && !existing.includes(scriptId)) await run({ action: "delete", script: scriptId, confirm: true });
  }
  assert.deepEqual((await run({ action: "list" })).scripts.map(s => s.id).sort(), existing);
  console.log("PASS script create, typed inputs, source digest, run output, duplicate refusal and confirmed cleanup");
}
