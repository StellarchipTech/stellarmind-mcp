import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import JSZip from "jszip";
import { runBatch } from "./desktop-batch-fixture.mjs";
import { testScripts } from "./desktop-batch6-scripts.mjs";

async function testConfiguration({call, ok}) {
  const prefix = "b6_" + randomUUID().slice(0,8);
  const cfg = operation => ok("configuration", {operation});
  const created = [];
  try {
    for (const settings of [
      {kind:"wafer",geometry:{diameter:150,dieWidth:8,dieHeight:12}},
      {kind:"zone",wafer:prefix+"wafer", dies:[{x:0,y:1,zone:"Edge"}],colors:{Edge:"#dd6622"}},
      {kind:"color",mode:"Gradient",color_by:"Percentile",stops:[{ratio:90,color:"#ff0000"},{ratio:10,color:"#0000ff"}]},
    ]) {
      const name = prefix + settings.kind;
      const op = {action:"save",name,settings};
      const {config} = await cfg(op);
      created.push([settings.kind,config.id]);
      assert.equal(config.name,name);
      const found = await cfg({action:"get",kind:settings.kind,config:config.id});
      if (settings.kind === "wafer") assert.equal(found.config.geometry.diameter,150);
      if (settings.kind === "zone") assert.equal(found.config.dies[0].zone,"Edge");
      if (settings.kind === "color") assert.equal(found.config.settings.colorList.length,2);
      assert.equal((await call("configuration",{operation:op})).status,"exists");
      assert.equal((await call("configuration",{operation:{action:"delete",kind:settings.kind,config:config.id}})).status,"confirmation_required");
    }
    console.log("PASS wafer, zone and color configurations");
  } finally {
    for (const [kind,config] of created.reverse()) await cfg({action:"delete",kind,config,confirm:true});
  }
}

await runBatch(6, async fixture => {
  await testConfiguration(fixture);
  await testScripts(fixture);
  const {ok,call,table,sheetName,dir} = fixture;
  const t = await table("dashboard", ["Lot","V"], [["A",1],["B",3]]);
  const ch = await ok("chart", {table:t.id,chart:"barplot",roles:{x:"Lot",y:"Mean(V)"},sheet_name:sheetName("bars")});
  assert(ch.drawn);
  const dashboard = await ok("dashboard", {name:sheetName("summary"),layout:"side_by_side",blocks:[{sheet:ch.sheet.id},{table:t.id}]});
  assert.equal(dashboard.blocks.length,2);
  const path = join(dir,"batch6.pptx");
  const spec = {sheets:[dashboard.sheet.id],path};
  const deck = await ok("export_ppt",spec);
  assert(deck.slide_count >= 1);
  const file = await readFile(path);
  const zip = await JSZip.loadAsync(file);
  assert.equal(zip.file(/^ppt\/slides\/slide\d+\.xml$/).length, deck.slide_count);
  assert.equal((await call("export_ppt",spec)).status,"file_exists");
  assert.deepEqual(await readFile(path),file);
  console.log("PASS dashboard composition, PowerPoint slide archive and overwrite refusal");
});
