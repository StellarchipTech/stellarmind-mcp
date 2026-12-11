import assert from "node:assert/strict";
import { runBatch } from "./desktop-batch-fixture.mjs";

await runBatch(4, async ({ call, ok, table, tableName }) => {
  const values = [["L1","A",2], ["L2","A",4], ["L1","A",6], ["L1","B",8], ["L2","B",10], ["L3","B",12]];
  const source = await table("source", ["Lot","Part","V"], values);
  const lookup = await table("lookup", ["Lot","Site"], [["L1","X"],["L2","Y"]]);
  const tx = (name, transform) => ok("transform", { table: source.id, output_name: tableName(name), transform });
  const read = async result => (await ok("read_rows", { table: result.table.id, count: 200 })).rows;
  const pivot = await tx("pivot", { type: "pivot", rows: ["Part"], columns: ["Lot"], values: [{ column: "V", method: "Mean" }], format: "%CN" });
  const wide = await read(pivot);
  assert.equal(wide.length, 2);
  for (const row of wide) for (const lot of ["L1","L2","L3"]) {
    const vs = values.filter(v => v[0] === lot && v[1] === row.Part);
    if (vs.length) assert.equal(row[lot], vs.reduce((s,v) => s + v[2], 0) / vs.length);
  }
  const long = await ok("transform", { table: pivot.table.id, output_name: tableName("unpivot"), transform: { type: "unpivot", stack: ["L1","L2"], pass_through: ["Part"], category_name: "Lot", value_name: "MeanV" } });
  const stacked = await read(long);
  assert.equal(stacked.length, 4);
  for (const row of stacked) assert.equal(row.MeanV, wide.find(w => w.Part === row.Part)[row.Lot]);
  const tr = await tx("transpose", { type: "transpose", columns: ["V", "Part"] });
  const transposed = await read(tr);
  assert.equal(transposed.length, 1);
  for (const v of values) assert.equal(transposed[0][String(v[2])], v[1], JSON.stringify(transposed));
  const sorted = await tx("sort", { type: "sort", keys: [{ column: "V", order: "descending" }] });
  assert.deepEqual((await read(sorted)).map(r => r.V), values.map(v => v[2]).sort((a,b) => b-a));
  const subset = await tx("subset", { type: "subset", drop_columns: ["Part"], filters: [{ type: "category", column: "Lot", selects: ["L1"] }, { type: "range", column: "V", low: 4, high: 8 }] });
  assert.deepEqual((await read(subset)).map(({ Lot, V }) => [Lot,V]), [["L1",6],["L1",8]]);
  assert(!subset.columns.some(c => c.name === "Part"));
  const sampled = await tx("sample", { type: "subset", sample: { type: "size", size: 3 }, seed: 23 });
  assert.equal(sampled.table.total_rows, 3);
  const join = { type: "join", other_tables: [lookup.id], keys: [{ left: "Lot", right: "Lot" }], columns: [{ source: 1, column: "Site", as: "Fab" }] };
  for (const kind of ["left","inner"]) {
    const joined = await read(await tx(kind, { ...join, join: kind }));
    assert.equal(joined.length, kind === "left" ? 6 : 5);
    for (const r of joined) assert.equal(r.Fab || null, ({ L1:"X", L2:"Y" })[r.Lot] ?? null);
  }
  const append = await tx("append", { type: "append", other_tables: [source.id] });
  assert.deepEqual((await read(append)).map(r => r.V), [...values, ...values].map(v => v[2]));
  const duplicate = await call("transform", { table: source.id, output_name: source.name, transform: { type: "sort", keys: [{ column: "V", order: "descending" }] } });
  assert.equal(duplicate.status, "error");
  assert.deepEqual((await read({ table: source })).map(r => r.V), values.map(v => v[2]));
  console.log("PASS seven transforms, filtered and sampled subsets, join kinds, duplicate refusal");
  const change = operation => ok("columns", { table: source.id, operation });
  const formula = await change({ kind: "formula", name: "Double", expression: "[V] * 2" });
  assert.deepEqual(formula.preview.Double, values.map(v => 2*v[2]));
  const grouped = await change({ kind: "group_values", name: "Group", columns: ["Lot"], groups: [{name:"Pair", values:[["L1"],["L2"]]}, {name:"Last",values:[["L3"]]}] });
  assert.deepEqual(grouped.preview.Group, values.map(v => v[0] === "L3" ? "Last" : "Pair"));
  const norm = await change({kind:"normalize", column:"V", name:"BC", method:"boxcox", parameters:{lambda1:1,lambda2:0}});
  assert.equal(norm.preview.BC.length, values.length);
  const inverse = await change({kind:"normalize", column:"BC", name:"Original", method:"boxcox_inv"});
  inverse.preview.Original.forEach((x,i) => assert(Math.abs(x-values[i][2]) < 1e-5));
  const brought = await change({kind:"bring_columns",source:lookup.id,on:[{left:"Lot",right:"Lot"}],columns:[{column:"Site",name:"Fab",fill:"Other"}]});
  assert.deepEqual(brought.preview.Fab, values.map(v => ({L1:"X",L2:"Y"})[v[0]] ?? "Other"));
  const more = await table("more", ["V","Lot","Part"], [[18,"L4","C"]]);
  const extended = await change({kind:"bring_rows",sources:[{table:more.id}]});
  assert.equal(extended.rows_after, 7);
  const clean = await table("edit", ["Old","Remove"], [[1,2]]);
  await ok("columns", {table:clean.id, operation:{kind:"rename", column:"Old", name:"Renamed"}});
  const deletion = {table:clean.id, operation:{kind:"delete",columns:["Remove"]}};
  assert.equal((await call("columns",deletion)).status,"confirmation_required");
  await ok("columns",{...deletion, confirm:true});
  assert.equal((await read({table:clean}))[0].Renamed,1);
  console.log("PASS formula, grouping, Box-Cox round trip, lookup, bring rows, rename and confirmed delete");
});
