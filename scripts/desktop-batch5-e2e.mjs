import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runBatch } from "./desktop-batch-fixture.mjs";

await runBatch(5, async ({ table, sheetName, raw, call, dir }) => {
  const rows = [];
  for (const wafer of ["A", "B"]) for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) {
    rows.push([wafer, x, y, (x + y) % 3 ? "Pass" : "Fail", 10 + x + y + (wafer === "B" ? 2 : 0)]);
  }
  const source = await table("maps", ["Wafer", "X", "Y", "Bin", "Value"], rows);
  const geometry = { diameter: 100, margin: 1, dieWidth: 12, dieHeight: 12, reticleX: 2, reticleY: 2 };
  const xy = { x: "X", y: "Y" };
  const value = { column: "Value", method: "Mean" };
  const maps = [
    { type: "wafer", ...xy, value }, { type: "bin", ...xy, bins: ["Bin"] }, { type: "site", ...xy, value },
    { type: "reticle", ...xy, value }, { type: "defect", ...xy, color: ["Bin"] }, { type: "bin_percent", ...xy, bins: ["Bin"] },
    { type: "composite", main: "color", color: { ...xy, bins: ["Bin"] }, label: { ...xy, value, map_to: "die" }, scatter: { ...xy, color: ["Bin"] } },
  ];
  const errors = [];
  for (const map of maps) {
    try {
      const path = join(dir, map.type + ".png");
      const result = await raw("map", { table: source.id, map, geometry, sheet_name: sheetName(map.type), picture_path: path, timeout_seconds: 10 });
      const info = JSON.parse(result.content[0].text);
      assert.equal(info.status, "ok", info.message);
      assert(info.drawn, info.problem ?? (info.still_drawing ? "still drawing" : "no map data"));
      assert(!info.app_messages?.length, info.app_messages?.join(" | "));
      assert(result.content.some(c => c.type === "image"));
      assert(readFileSync(path).subarray(1,4).equals(Buffer.from("PNG")));
      assert(info.plotted?.length, "Empty plotted map");
      const panels = Object.values(JSON.parse(readFileSync(info.data_path, "utf8")));
      const groups = panels.flatMap(panel => panel.chartData ?? []);
      if (["wafer","site"].includes(map.type)) {
        const g = groups[0];
        assert.equal(g.rawSummary.count, rows.length);
        assert.equal(g.value.length, 25);
        g.value.forEach((v,i) => assert.equal(v, 11 + g.x[i] + g.y[i]));
      }
      if (map.type === "reticle") {
        assert.equal(groups[0].dies.length, geometry.reticleX * geometry.reticleY);
        assert.equal(groups[0].rawSummary.mean, rows.reduce((s,r) => s + r[4],0) / rows.length);
      }
      if (["bin","bin_percent"].includes(map.type)) {
        assert.equal(groups.length, 2);
        for (const g of groups) {
          const members = rows.filter(r => r[3] === g.key.Bin);
          assert.equal(map.type === "bin" ? g.dataId.length : g.binCnt, members.length);
          if (map.type === "bin_percent") {
            assert.equal(g.allCnt, rows.length);
            g.value.forEach((fraction,i) => {
              const atDie = rows.filter(r => r[1] === g.x[i] && r[2] === g.y[i]);
              assert.equal(fraction, atDie.filter(r => r[3] === g.key.Bin).length / atDie.length);
            });
          }
        }
      }
      if (map.type === "defect") assert.equal(groups.flatMap(g => g.data).reduce((n,s) => n + s.rowIds.length,0), rows.length);
      console.log("PASS", map.type, info.plotted.length, "panels");
    } catch (e) { errors.push(map.type + ": " + e.message); console.error("FAIL", errors.at(-1)); }
  }
  const refused = await call("map", { table: source.id, map: { type: "bin", ...xy, bins: ["Missing"] }, sheet_name: sheetName("invalid") });
  assert.equal(refused.status, "error");
  assert.match(refused.message, /No column/);
  const existing = await call("map", { table: source.id, map: maps[0], picture_path: join(dir,"wafer.png") });
  assert.equal(existing.status, "error");
  assert.match(existing.message, /already exists/);
  assert.deepEqual(errors, []);
});
