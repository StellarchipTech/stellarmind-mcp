/**
 * Live end-to-end check of the ymspro MCP server, run the way goose runs it (stdio, built server).
 * Needs a signed-in dedicated profile (`stellarmind-yield login`). Writes the results to
 * a timestamped file under <data dir>/ymspro and exits 1 if any check fails.
 *   npm run build && npx tsx scripts/ymspro-e2e.ts
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import JSZip from "jszip";
import { readFileSync } from "node:fs";
import { dataDir, loadEnvironment, PACKAGE_ROOT } from "../src/config.js";
import { HiddenSession } from "../src/ymspro/hidden.js";
import { YmsDriver } from "../src/ymspro/driver.js";
import { ReadOnlyBlockedError } from "../src/ymspro/guard.js";

const checks: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: boolean, detail = "") => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};

const client = new Client({ name: "ymspro-e2e", version: "1" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(PACKAGE_ROOT, "dist", "ymspro-server.js")], stderr: "ignore" }));
async function call(name: string, args: Record<string, unknown> = {}) {
  const t0 = Date.now();
  console.log("Calling", name);
  const r: any = await client.callTool({ name, arguments: args }, undefined, { timeout: 600_000 });
  const json = JSON.parse(r.content[0].text);
  return { ...json, _ms: Date.now() - t0, _images: (r.content as any[]).filter((c) => c.type === "image").length };
}

const F = { product_family: "JSD01", test_type: "CP1" };
try {
  const st = await call("ymspro_status");
  check("status: signed in, read-only, hidden", st.status === "ok" && st.read_only === true && /headless/.test(st.hidden_browser), `account ${st.account}, ${st._ms} ms`);

  const pages = await call("ymspro_pages");
  check("pages: whole menu listed", pages.status === "ok" && pages.count >= 100 && ["CP", "WAT", "Metrology", "Defect", "WIP", "Config"].every((m) => pages.modules.includes(m)), `${pages.count} pages; modules ${pages.modules.join(", ")}`);
  const cpPages = await call("ymspro_pages", { module: "CP" });
  check("pages: CP module", cpPages.pages.some((p: any) => p.page === "CP > Single Product > Yield/Bin Pareto" && p.path === "/cp/SingleProduct/binYield"), `${cpPages.count} CP pages`);

  const ms = await call("ymspro_manual", { search: "Zonal Analysis" });
  const topic = ms.results?.[0];
  check("manual: search", ms.status === "ok" && !!topic && /zonal/i.test(topic.title), topic ? `${topic.title} (${topic.path})` : JSON.stringify(ms).slice(0, 200));
  const mt = topic ? await call("ymspro_manual", { topic: topic.path }) : null;
  check("manual: topic text", mt?.status === "ok" && mt.text.length > 200, mt ? `${mt.title}: ${mt.text.length} chars` : "");

  const cols = await call("ymspro_filter_values", {});
  check("filter columns", cols.status === "ok" && cols.columns.some((c: any) => c.column === "WaferID"), `${cols.columns?.length} columns`);
  const pf = await call("ymspro_filter_values", { column: "ProductFamily" });
  const tt = await call("ymspro_filter_values", { column: "TestType", product_family: "JSD01" });
  const lots = await call("ymspro_filter_values", { column: "LotID", ...F });
  check("filter values", pf.values?.includes("JSD01") && tt.values?.includes("CP1") && lots.count === 20, `families ${pf.values}; test types ${tt.values}; ${lots.count} lots`);

  const y = await call("ymspro_cp_yield_bin_pareto", { ...F, group_by: "lot", lowest: 5 });
  const cont = y.bins?.find((b: any) => b.name === "Cont_Fail");
  const pass = y.bins?.find((b: any) => b.pass);
  // The page shows: Avg.Yield 78.39%, 20 lots, 500 wafers, Gross Die 957, Pass 371557 (78.39%), Cont_Fail 41414 (8.74%).
  check(
    "CP yield/bin pareto matches the page",
    y.status === "ok" && y.card.avg_yield_pct === 78.388 && y.card.lots === 20 && y.card.wafers === 500 && y.card.gross_die === 957 && pass?.die_count === 371557 && cont?.die_count === 41414 && Math.abs(cont.pct_of_tested - 8.737) < 0.001,
    `avg ${y.card?.avg_yield_pct}%, ${y.card?.lots} lots, ${y.card?.wafers} wafers, gross ${y.card?.gross_die}; Pass ${pass?.die_count}, Cont_Fail ${cont?.die_count} (${cont?.pct_of_tested}%); ${y._ms} ms`,
  );
  check("CP yield: bins add up, table saved", y.checks?.bin_counts_sum_to_tested === true && existsSync(y.wafer_table?.csv_file) && y.wafer_table.rows === 500 && y.trend.total_groups === 20, `${y.wafer_table?.rows} rows → ${y.wafer_table?.csv_file}`);
  const sb = await call("ymspro_cp_yield_bin_pareto", { ...F, bin_type: "sbin", group_by: "week", lowest: 0 });
  check("CP yield: soft bins", sb.status === "ok" && sb.bin_type === "sbin" && sb.bins.length > 10 && sb.checks.bin_counts_sum_to_tested, `${sb.bins?.length} soft bins`);
  const one = await call("ymspro_cp_yield_bin_pareto", { ...F, lots: ["JSD01lot1"], filters: { WaferID: ["JSD01lot1_01", "JSD01lot1_02"] }, group_by: "wafer" });
  check("CP yield: lot + wafer filter", one.status === "ok" && one.card.wafers === 2 && one.trend.groups.length === 2, `${one.card?.wafers} wafers, avg ${one.card?.avg_yield_pct}%`);

  const sm = await call("ymspro_cp_stacked_map", { ...F, worst: 5 });
  check("stacked map", sm.status === "ok" && sm.dies > 900 && sm.wafers === 500 && sm.radial_profile.length === 5 && existsSync(sm.die_file), `${sm.dies} dies, edge ${sm.radial_profile?.[4]?.yield_pct}% vs centre ${sm.radial_profile?.[0]?.yield_pct}%, worst ${JSON.stringify(sm.worst_dies?.[0])}`);

  const site = await call("ymspro_cp_site_analysis", F);
  check("site analysis", site.status === "ok" && site.sites.length === 4 && site.yield_by_site.length === 4, JSON.stringify(site.yield_by_site));

  const zon = await call("ymspro_cp_zonal_analysis", F);
  check("zonal: zone list", zon.status === "ok" && zon.zones.length >= 1, zon.zones?.map((z: any) => z.name).join(", "));
  const zon1 = await call("ymspro_cp_zonal_analysis", { ...F, zone: zon.zones?.[0]?.name });
  check("zonal: YMSPro's own message when the zone has no data", zon1.status === "ok" || (zon1.status === "no_data" && /zonal information is empty/i.test(zon1.message)), zon1.message ?? "data returned");
  const ret = await call("ymspro_cp_reticle_analysis", F);
  check("reticle analysis", (ret.status === "ok" || ret.status === "no_data") && ret.reticle?.reticuleX >= 1, `${JSON.stringify(ret.reticle)}; ${ret.message ?? "data"}`);

  // Batch 2: Multi Products, SP/WS Analysis, Test Check — cross-checked against Batch 1 and each other.
  const M = { product_families: ["JSD01"], test_types: ["CP1"] };
  const mp = await call("ymspro_cp_multi_product_yield", { ...M, lowest: 3 });
  const mpCont = mp.bin_pareto?.[0]?.bins.find((b: any) => b.name === "Cont_Fail");
  check("multi product yield = single product", mp.status === "ok" && mp.products[0].yield_pct === y.card.avg_yield_pct && mpCont?.die_count === cont?.die_count && mp.trend.groups.length === 20, `${mp.products?.[0]?.yield_pct}% vs ${y.card.avg_yield_pct}%; Cont_Fail ${mpCont?.die_count}`);
  const ys = await call("ymspro_cp_yield_summary", M);
  const ysYear = ys.rows?.[0]?.by_period.find((p: any) => p.kind === "year");
  check("yield summary", ys.status === "ok" && ysYear?.yield_pct === y.card.avg_yield_pct && ysYear?.wafers === 500 && ysYear?.lots === 20, JSON.stringify(ysYear));
  const bm = await call("ymspro_cp_wafer_bin_maps", { ...M, lowest: 2 });
  const w0 = bm.maps?.[0];
  const passCount = w0?.bins.find((b: any) => b.name === "Pass")?.count;
  check(
    "bin map of the lowest wafer",
    bm.status === "ok" && w0.wafer_id === y.lowest_wafers[0].wafer_id && w0.bins.reduce((t: number, b: any) => t + b.count, 0) === w0.dies && Math.abs((passCount / w0.dies) * 100 - w0.yield_pct) < 0.01 && existsSync(w0.die_file),
    `${w0?.wafer_id} ${w0?.yield_pct}% (Yield/Bin Pareto's lowest: ${y.lowest_wafers[0].wafer_id}); edge ${w0?.radial_yield_pct?.[4]?.yield_pct}% vs centre ${w0?.radial_yield_pct?.[0]?.yield_pct}%`,
  );
  const spp = await call("ymspro_cp_sp_parameters", { product_family: "JSD01", test_type: "CP1", limit: 5 });
  const spf = await call("ymspro_cp_sp_fail_pareto", { product_family: "JSD01", test_type: "CP1", limit: 5 });
  check(
    "SP/WS parameters agree with the fail pareto",
    spp.status === "ok" && spf.status === "ok" && spp.parameters_total === 100 && spp.parameters[0].parameter === spf.fail_pareto[0].parameter && spp.parameters[0].oos === spf.fail_pareto[0].fail_count && existsSync(spp.csv_file),
    `${spp.parameters_total} parameters; worst ${spp.parameters?.[0]?.parameter} OOS ${spp.parameters?.[0]?.oos} (${spp.parameters?.[0]?.oos_pct}%), Cpk ${spp.parameters?.[0]?.cpk}; fail pareto ${spf.fail_pareto?.[0]?.fail_count}`,
  );
  const spd = await call("ymspro_cp_sp_parameter_detail", { product_family: "JSD01", test_type: "CP1", parameter: spp.parameters?.[0]?.parameter ?? "CONT_VDD_R" });
  const spdCount = spd.groups?.reduce((t: number, g: any) => t + g.count, 0);
  check("SP/WS one parameter by lot", spd.status === "ok" && spd.groups.length === 20 && spdCount === spp.parameters[0].count && spd.die_map?.dies > 900, `${spd.groups?.length} lots, ${spdCount} values; die map ${spd.die_map?.dies} dies`);
  const sps = await call("ymspro_cp_sp_by_site", { product_family: "JSD01", test_type: "CP1", limit: 3 });
  check("SP/WS by test site", sps.status === "ok" && sps.sites.length === 4 && sps.card.parameters === 100, `${sps.parameters?.[0]?.parameter}: ${JSON.stringify(sps.parameters?.[0]?.fail_pct_by_site)}`);
  const tp = await call("ymspro_cp_test_performance", { ...M, by: "tester" });
  check("test performance", tp.status === "ok" && tp.performance[0].wafers_tested === 500 && tp.performance[0].final_yield_pct === y.card.avg_yield_pct, JSON.stringify(tp.performance?.[0]).slice(0, 200));
  const rt2 = await call("ymspro_cp_retest", { product_family: "JSD01", test_type: "CP1" });
  check("retest analysis", rt2.status === "ok" && rt2.counts.wafers === 500 && rt2.retest.final_yield_pct === y.card.avg_yield_pct, `${rt2.counts?.retests} retests; ${rt2.note}`);

  const wat = { product_family: "JSD01", test_type: "WAT1" };
  const met = { product_family: "JSD01" };
  const overview = await call("ymspro_wat_trend", { ...wat, view: "overview" });
  const wp = overview.rows?.[0];
  check("WAT overview preserves absent specs", overview.status === "ok" && wp?.Cpk === null && wp.Count === 441);
  for (const view of ["by_parameter","cpk"]) {
    const box = await call("ymspro_wat_trend", { ...wat, view, parameter: wp?.Parameter });
    check("WAT " + view + " groups agree with overview", box.status === "ok" && box.rows.reduce((n: number,r: any)=>n+r.count,0) === wp.Count && !JSON.stringify(box.rows).includes("pointsData"));
  }
  const oos = await call("ymspro_wat_trend", { ...wat, view: "oos" });
  check("WAT empty OOS list", oos.status === "no_data" && oos.total === 0);
  const wc = await call("ymspro_wat_trend", { ...wat, view: "cpk" });
  check("WAT Cpk table and card", wc.rows?.[0]?.cpk === null && wc.card?.wafers === 49);
  const wd = await call("ymspro_wat_trend", { ...wat, view: "drift" });
  const wt = await call("ymspro_wat_trend", { ...wat, view: "drift", parameter: wp?.Parameter });
  check("WAT drift and wafer trend", wd.total === 38 && /statistical/i.test(wd.message) && wt.total === wc.card?.wafers && wd.rows?.[0]?.cpk === null);
  const mo = await call("ymspro_metrology_trend", { ...met, view: "overview", parameter: "CD" });
  const cd = mo.rows?.[0];
  check("Metrology CD overview", cd?.allCount === 6500 && cd?.specLow === 56 && cd?.oos === 91);
  const mc = await call("ymspro_metrology_trend", { ...met, view: "cpk" });
  check("Metrology capability agrees across pages", mc.card?.wafers === 500 && Math.abs(mc.rows?.find((r:any)=>r.param==="CD")?.cpk - cd?.cpk) < 1e-8);
  for (const view of ["by_parameter","cpk"]) {
    const box = await call("ymspro_metrology_trend", { ...met, view, parameter: "CD", step_key: cd?.stepKey });
    check("Metrology " + view + " box counts", box.status === "ok" && box.rows.reduce((n:number,r:any)=>n+r.count,0) === cd.allCount);
  }
  const md = await call("ymspro_metrology_trend", { ...met, view: "drift", parameter: "CD" });
  check("Metrology drift wafer series", md.total === mc.card?.wafers && md.limits?.target === cd?.target);
  const impact = await call("ymspro_metrology_impact", { target: "cp", product_family: "JSD01", test_type: "CP1" });
  check("Metrology impact matches the recorded OVL correlation", impact.status === "ok" && impact.total === 3 && impact.rows.some((r:any)=>r.metroParamDto.param === "OVL" && r.cnt === 500 && Math.abs(r.r + 0.059949514) < 1e-7), impact.message);
  if (impact.page_id) await call("ymspro_close_page", { page_id: impact.page_id });
  const wz = await call("ymspro_wat_impact", { target: "cp", level: "site_zone" });
  check("WAT impact returns site zone prompt", wz.status === "selection_required" && /define site zone/i.test([wz.message,...(wz.messages ?? [])].join(" ")), wz.message);
  if (wz.page_id) await call("ymspro_close_page", { page_id: wz.page_id });

  // Hidden page driver on the same page.
  const op = await call("ymspro_open_page", { page: "CP > Single Product > Yield/Bin Pareto", max_chars: 60000 });
  check("open page (hidden)", op.status === "ok" && /Query/.test(op.snapshot) && /ProductFamily/.test(op.snapshot), `${op.page_id}, ${op.api_calls?.length} API calls, ${op._ms} ms`);
  const act = await call("ymspro_act", { page_id: op.page_id, actions: [{ action: "click", text: "ALL" }, { action: "click", text: "Query" }], max_chars: 60000 });
  check("act: time ALL + Query", act.status === "ok" && act.api_calls.some((c: any) => c.path.endsWith("/getCpYieldTrendData") && c.status === 200), `${act.api_calls?.length} calls; messages ${JSON.stringify(act.messages)}`);
  check("act: the account's saved page state was not changed", act.blocked_writes.every((b: any) => b.path.endsWith("/userconfig/saveOrUpdate")) && act.blocked_writes.length >= 1, `${act.blocked_writes.length} blocked: ${[...new Set(act.blocked_writes.map((b: any) => b.path))].join(", ")}`);
  const tabs = await call("ymspro_read_tables", { page_id: op.page_id });
  const legend = tabs.tables?.find((t: any) => t.headers.includes("BinName"));
  const passRow = legend?.rows.find((r: string[]) => r.includes("Pass"));
  check("read tables: bin legend as shown", !!passRow && passRow.includes("371557") && passRow.includes("78.39%"), JSON.stringify(passRow));
  const calls = await call("ymspro_page_api_calls", { page_id: op.page_id, contains: "getCpYieldTrendData" });
  const last = calls.calls?.[calls.calls.length - 1];
  const full = last ? await call("ymspro_page_api_calls", { page_id: op.page_id, call_id: last.id }) : null;
  const tableId = full ? JSON.parse(full.response).data.tableID : null;
  check("page API call → table id", !!tableId, String(tableId));
  const qt = tableId ? await call("ymspro_query_table", { table_id: tableId, columns: ["WaferID", "LotID", "HBinYield"], max_rows: 3 }) : null;
  check("query table behind the chart", qt?.status === "ok" && qt.total_rows === 500 && existsSync(qt.csv_file), `${qt?.total_rows} rows`);

  const snap = await call("ymspro_snapshot", { page_id: op.page_id, max_chars: 200000 });
  const chartRef = /generic "Maximize Visualization" \[ref=(e\d+)\]/.exec(snap.snapshot)?.[1];
  const cap1 = await call("ymspro_capture", { page_id: op.page_id, title: "JSD01 CP1 Yield/Bin Pareto (all time)" });
  check("capture page", cap1.status === "ok" && cap1._images === 1 && existsSync(cap1.file), cap1.file);
  const legendRef = /generic "Bin Legend"|- generic \[ref=(e\d+)\]:\n\s+- generic \[ref=e\d+\]:\n\s+- generic \[ref=e\d+\] \[cursor=pointer\]: HBin/.exec(snap.snapshot)?.[1];
  const cap2 = await call("ymspro_capture", { page_id: op.page_id, ref: legendRef ?? chartRef, title: "Bin legend" });
  check("capture one element", cap2.status === "ok" && cap2._images === 1, `ref ${legendRef ?? chartRef}: ${cap2.file ?? cap2.message}`);
  const ppt = await call("ymspro_export_pptx", { title: "YMSPro e2e", subtitle: "JSD01 CP1", file_name: "ymspro-e2e" });
  let pptOk = false;
  if (ppt.status === "ok") {
    const zip = await JSZip.loadAsync(readFileSync(ppt.file));
    pptOk = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).length === 3;
  }
  check("export to PPT", pptOk, `${ppt.file} (${ppt.slides} slides, ${ppt.pictures} pictures)`);
  await call("ymspro_close_page", { page_id: op.page_id });

  // Other modules open through the same driver.
  for (const p of ["WAT > Trend > By Parameter", "Metrology > Trend > By Parameter", "Config > Bin & Parameter > Bin & SP Info"]) {
    const o = await call("ymspro_open_page", { page: p, snapshot: false }).catch((e) => ({ status: "error", message: String(e) }));
    check(`open ${p}`, o.status === "ok", o.status === "ok" ? `${o.page_id}, ${o._ms} ms` : String(o.message).slice(0, 200));
    if (o.status === "ok") await call("ymspro_close_page", { page_id: o.page_id });
  }
} finally {
  await client.close();
}

// Read-only guard, live: a write is never sent, whether a typed call or a page tries it.
{
  const s = new HiddenSession(loadEnvironment(), true);
  const d = new YmsDriver(s, () => join(dataDir(), "ymspro"));
  try {
    const err = await s.api("/api/v1/prd/comment/add", { body: { comment: "e2e" } }).then(
      () => null,
      (e) => e,
    );
    check("guard: typed write refused", err instanceof ReadOnlyBlockedError, String(err?.message ?? "sent!").slice(0, 120));
    const op = await d.open("CP > Single Product > Yield/Bin Pareto");
    const status = await op.page.evaluate(async () => {
      try {
        const r = await fetch("/api/v1/prd/comment/add", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        return `sent: HTTP ${r.status}`;
      } catch (e) {
        return `not sent: ${String(e)}`;
      }
    });
    check("guard: page write blocked before leaving the PC", status.startsWith("not sent") && s.blocked.some((b) => b.path === "/api/v1/prd/comment/add"), status);
  } finally {
    await d.closeAll();
    await s.close();
  }
}

const failed = checks.filter((c) => !c.ok);
mkdirSync(join(dataDir(), "ymspro"), { recursive: true });
const out = join(dataDir(), "ymspro", `e2e-${Date.now()}.json`);
writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), passed: checks.length - failed.length, total: checks.length, checks }, null, 1));
console.log(`\n${checks.length - failed.length}/${checks.length} passed → ${out}`);
process.exit(failed.length ? 1 : 0);
