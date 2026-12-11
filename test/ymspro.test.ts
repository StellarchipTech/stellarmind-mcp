import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { metTrend, watTrend } from "../src/ymspro/wat.js";
import { impactTableResult } from "../src/ymspro/impact.js";
import { describe, expect, it } from "vitest";
import { candidateField, cpFilter, cpSiteAnalysis, cpStackedMap, cpYieldBinPareto, toCsv } from "../src/ymspro/cp.js";
import { cleanSnapshot } from "../src/ymspro/driver.js";
import { classifyRequest } from "../src/ymspro/guard.js";
import { htmlToText, searchTopics } from "../src/ymspro/manual.js";
import { exportCapturesPptx, pngSize } from "../src/ymspro/pptx.js";

describe("read-only guard", () => {
  const w = (p: string, m = "POST") => classifyRequest(m, p).write;
  it("blocks requests that change YMSPro data", () => {
    for (const p of [
      "/api/v1/prd/comment/add",
      "/api/v1/prd/configuration/bininfo/savehbin",
      "/api/v1/prd/configuration/assy/deleteAssyBinKey/12",
      "/api/v1/prd/configuration/autoInk/inkProductCreate",
      "/api/v1/prd/configuration/autoInk/prdedit",
      "/api/v1/prd/dashboard/cp/autoInk/dhc/manualink",
      "/api/v1/prd/configuration/tagConfig/save",
      "/api/v1/prd/userconfig/saveOrUpdate",
      "/api/v1/auth/user/passwordUpdate",
      "/api/v1/prd/configuration/d0/EditD0Info",
    ])
      expect(w(p), p).toBe(true);
    expect(w("/api/v1/prd/anything", "DELETE")).toBe(true);
    expect(w("/api/v1/prd/anything", "PUT")).toBe(true);
  });
  it("lets reads and the vis engine's temporary tables through", () => {
    for (const p of [
      "/api/v1/prd/dashboard/cp/getAllCandidates",
      "/api/v1/prd/dashboard/cp/getYieldCard",
      "/api/v1/prd/visEngine/cp/getCpYieldTrendData",
      "/api/v1/prd/visEngine/data/query/640281d3-e1d1-4043-905b-bfd9b0e7ab65",
      "/api/v1/prd/configuration/tagConfig/list",
      "/api/v1/prd/configuration/settings/getAll",
      "/api/v1/prd/dashboard/cp/autoInk/checkWaferConflict",
      "/api/v1/prd/user/addUserLog",
      "/api/v1/prd/comment/query",
    ])
      expect(w(p), p).toBe(false);
    expect(w("/yms/js/app.js", "GET")).toBe(false);
  });
});

describe("CP filter", () => {
  it("builds the filter YMSPro's pages send", () => {
    const f = cpFilter({ product_family: "JSD01", test_type: "CP1", start: "2026-10-01", end: "2026-10-31", lots: ["L1"], filters: { WaferID: ["L1_01"] } });
    expect(f).toMatchObject({
      productFamily: "JSD01",
      testType: "CP1",
      lots: ["L1"],
      filterExtMap: { ProductFamily: ["JSD01"], TestType: ["CP1"], Lot: ["L1"], WaferID: ["L1_01"] },
      startTime: "2026-10-01T00:00:00.000",
      endTime: "2026-10-31T23:59:59.999",
      timeType: 1,
      rework: "Latest",
      mergeLevel: "TestProgram",
    });
    expect(cpFilter({ product_family: "A", test_type: "B", start: "2026-10-01T08:30", time_basis: "load" })).toMatchObject({ startTime: "2026-10-01T08:30:00.000", endTime: null, timeType: 2 });
  });
  it("rejects bad input instead of guessing", () => {
    expect(() => cpFilter({ product_family: "A", test_type: "B", start: "10/01/2026" })).toThrow(/not a date/);
    expect(() => cpFilter({ product_family: "A", test_type: "B", start: "2026-11-01", end: "2026-10-01" })).toThrow(/after/);
    expect(() => cpFilter({ product_family: "A", test_type: "B", filters: { Lot: ["x"] } })).toThrow(/lots/);
    expect(() => cpFilter({ product_family: "", test_type: "B" })).toThrow(/required/);
  });
  it("maps filter columns to YMSPro's candidate field names", () => {
    expect(candidateField("LotID")).toBe("lot");
    expect(candidateField("WaferID")).toBe("waferID");
    expect(candidateField("Tester")).toBe("tester");
  });
});

/** A stand-in for the hidden session: answers the CP endpoints from canned data. */
function fakeYms() {
  const rows = [
    { logID: 1, LotID: "L1", WaferID: "L1_01", WaferNo: 1, TestDate: "2026-10-22", TestTime: "2026-10-22 04:00:00", TestProgram: "P1", Tester: "T1", TestDie: 100, PassDie: 90, "HBIN_1#": 90, "HBIN_2#": 6, "HBIN_3#": 4, LowYieldFlag: 0 },
    { logID: 2, LotID: "L1", WaferID: "L1_02", WaferNo: 2, TestDate: "2026-10-22", TestTime: "2026-10-22 05:00:00", TestProgram: "P1", Tester: "T2", TestDie: 100, PassDie: 70, "HBIN_1#": 70, "HBIN_2#": 25, "HBIN_3#": 5, LowYieldFlag: 1 },
    { logID: 3, LotID: "L2", WaferID: "L2_01", WaferNo: 1, TestDate: "2026-10-23", TestTime: "2026-10-23 04:00:00", TestProgram: "P1", Tester: "T1", TestDie: 200, PassDie: 180, "HBIN_1#": 180, "HBIN_2#": 10, "HBIN_3#": 10, LowYieldFlag: 0 },
  ];
  const columns = Object.keys(rows[0]);
  const calls: string[] = [];
  return {
    calls,
    async api(path: string) {
      calls.push(path);
      if (path.endsWith("/getYieldCard")) return { yield: 0.8333, std: 0.1, lots: 2, wafers: 3, scraps: 0 };
      if (path.endsWith("/getDateRange")) return { startDate: "2026-10-22", endDate: "2026-10-23" };
      if (path.includes("/getGrossDie/")) return 210;
      if (path.endsWith("/checkBinlist")) return { code: 0, data: [{ binNumber: 1, binName: "Pass", pass: true }, { binNumber: 2, binName: "Cont_Fail", pass: false }, { binNumber: 3, binName: "Leak", pass: false }] };
      if (path.endsWith("/getCpYieldTrendData")) return { code: 0, data: { tableID: "640281d3-e1d1-4043-905b-bfd9b0e7ab65" } };
      if (path.includes("/data/columnList/")) return { code: 0, data: columns.map((name) => ({ name })) };
      if (path.includes("/data/query/")) return { code: 0, data: { columnData: Object.fromEntries(columns.map((c) => [c, rows.map((r) => (r as any)[c])])) } };
      if (path.endsWith("/getYieldStackMap"))
        return {
          diameter: 300,
          grossDie: 5,
          totalStats: { Yield: "0.8", waferCount: "3" },
          dies: [
            { x: 0, y: 0, yield: 1, count: 3 },
            { x: 4, y: 0, yield: 0.5, count: 3 },
            { x: -4, y: 0, yield: 0.9, count: 3 },
            { x: 0, y: 4, yield: 0.8, count: 3 },
            { x: 0, y: -4, yield: 0.2, count: 3 },
          ],
        };
      if (path.endsWith("/getSiteDefinitionMap")) return { siteInfo: { reticuleX: 1, reticuleY: 2 }, siteToGrid: { "1": "1:2", "2": "1:1" } };
      if (path.endsWith("/getSiteYieldDataTable"))
        return {
          code: 0,
          data: [
            { name: "1:Pass", binNo: 1, pass: true, binRatio: 0.8, zoneYieldMap: { "1": { value: 0.85, binCnt: 170 }, "2": { value: 0.75, binCnt: 150 } } },
            { name: "2:Cont_Fail", binNo: 2, pass: false, binRatio: 0.1, zoneYieldMap: { "1": { value: 0.05, binCnt: 10 }, "2": { value: 0.15, binCnt: 30 } } },
          ],
        };
      throw new Error(`unexpected ${path}`);
    },
  };
}

describe("CP typed tools", () => {
  const dir = mkdtempSync(join(tmpdir(), "ymspro-test-"));
  it("computes the bin pareto, trend and lowest wafers from YMSPro's wafer table", async () => {
    const y = fakeYms();
    const r: any = await cpYieldBinPareto(y as any, { product_family: "JSD01", test_type: "CP1", out_dir: dir, group_by: "lot" });
    expect(r.status).toBe("ok");
    expect(r.card).toMatchObject({ avg_yield_pct: 83.33, lots: 2, wafers: 3, gross_die: 210 });
    // 400 tested: Pass 340, Cont_Fail 41, Leak 19. Fail bins first, largest first.
    expect(r.bins.map((b: any) => [b.bin, b.die_count, b.pct_of_tested])).toEqual([
      [2, 41, 10.25],
      [3, 19, 4.75],
      [1, 340, 85],
    ]);
    expect(r.card.top_fail_bin.name).toBe("Cont_Fail");
    expect(r.trend.groups).toEqual([
      { group: "L1", wafers: 2, test_die: 200, pass_die: 160, yield_pct: 80, min_wafer_yield_pct: 70, max_wafer_yield_pct: 90 },
      { group: "L2", wafers: 1, test_die: 200, pass_die: 180, yield_pct: 90, min_wafer_yield_pct: 90, max_wafer_yield_pct: 90 },
    ]);
    expect(r.lowest_wafers[0]).toMatchObject({ wafer_id: "L1_02", yield_pct: 70, yms_low_yield_flag: 1 });
    expect(r.checks).toMatchObject({ die_weighted_yield_pct: 85, wafer_mean_yield_pct: 83.333, bin_counts_sum_to_tested: true });
    const csv = readFileSync(r.wafer_table.csv_file, "utf8");
    expect(csv.split("\r\n")[0]).toBe("logID,LotID,WaferID,WaferNo,TestDate,TestTime,TestProgram,Tester,TestDie,PassDie,HBIN_1#,HBIN_2#,HBIN_3#,LowYieldFlag");
    expect(csv.trim().split("\r\n")).toHaveLength(4);
  });

  it("summarises the stacked map by ring and quadrant", async () => {
    const r: any = await cpStackedMap(fakeYms() as any, { product_family: "JSD01", test_type: "CP1", out_dir: dir });
    expect(r.dies).toBe(5);
    expect(r.worst_dies[0]).toMatchObject({ x: 0, y: -4, yield_pct: 20 });
    expect(r.radial_profile[0]).toMatchObject({ label: "center", dies: 1, yield_pct: 100 });
    expect(r.radial_profile[4]).toMatchObject({ label: "edge", dies: 4, yield_pct: 60 });
    expect(JSON.parse(readFileSync(r.die_file, "utf8")).dies).toHaveLength(5);
  });

  it("reports yield and bin rates per probe site", async () => {
    const r: any = await cpSiteAnalysis(fakeYms() as any, { product_family: "JSD01", test_type: "CP1" });
    expect(r.yield_by_site).toEqual([
      { site: "1", yield_pct: 85, pass_die: 170 },
      { site: "2", yield_pct: 75, pass_die: 150 },
    ]);
    expect(r.bins[0]).toMatchObject({ bin: 2, site_spread_pp: 10 });
  });

  it("writes CSV with quoting", () => {
    expect(toCsv(["a", "b"], [{ a: 'x,"y"', b: null }])).toBe('a,b\r\n"x,""y""",\r\n');
  });
});

describe("page snapshots and the manual", () => {
  it("drops icon glyphs and empty text lines from snapshots", () => {
    const s = '- generic "Download" [ref=e1] [cursor=pointer]: \n- text:  \n- button "Query" [ref=e2]';
    expect(cleanSnapshot(s)).toBe('- generic "Download" [ref=e1] [cursor=pointer]:\n- button "Query" [ref=e2]');
  });
  it("finds manual topics by title first", () => {
    const topics = [
      { path: "topics/a.html", title: "Zonal Analysis", summary: "Analyze yield by wafer zone" },
      { path: "topics/b.html", title: "Customize the Zones of Wafers", summary: "zone editor" },
      { path: "topics/c.html", title: "Box Plot", summary: "zonal" },
    ];
    expect(searchTopics(topics, "zonal analysis").map((t) => t.path)).toEqual(["topics/a.html", "topics/c.html"]);
  });
  it("turns a manual topic into readable text", () => {
    expect(htmlToText("<h2>Procedure</h2><ol><li>Click <b>Query</b>.</li></ol><img alt='Filter panel'>")).toBe("## Procedure\n\n- Click Query.\n[image: Filter panel]");
  });
});

describe("Export to PPT", () => {
  // 1x1 PNG
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  it("reads PNG sizes", () => expect(pngSize(PNG)).toEqual({ w: 1, h: 1 }));
  it("puts one picture per slide and never overwrites a file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ymspro-pptx-"));
    const pic = join(dir, "a.png");
    writeFileSync(pic, PNG);
    const a = await exportCapturesPptx({ slides: [{ file: pic, title: "Yield trend" }, { file: pic }], title: "JSD01 CP1", outDir: dir, fileName: "deck" });
    expect(a).toMatchObject({ name: "deck.pptx", slides: 3, expected_slides: 3 });
    const b = await exportCapturesPptx({ slides: [{ file: pic }], outDir: dir, fileName: "deck" });
    expect(b.name).toBe("deck_2.pptx");
    await expect(exportCapturesPptx({ slides: [], outDir: dir })).rejects.toThrow(/No pictures/);
  });
});

describe("Batch 2: Multi Products, SP/WS, Test Check", async () => {
  const { multiFilter, cpMultiProductYield, cpWaferBinMaps, cpSpFailPareto, cpYieldSummary } = await import("../src/ymspro/cp2.js");
  const dir = mkdtempSync(join(tmpdir(), "ymspro-b2-"));
  const ok = (data: unknown) => ({ code: 0, data });

  it("builds the multi-product filter and keeps the single-product checks", () => {
    expect(multiFilter({ product_families: ["A", "B"], test_types: ["CP1"], start: "2026-10-01" })).toMatchObject({
      productFamilys: ["A", "B"],
      testTypes: ["CP1"],
      filterExtMap: { ProductFamily: ["A", "B"], TestType: ["CP1"], Lot: [] },
      startTime: "2026-10-01T00:00:00.000",
      timeType: 1,
    });
    expect(() => multiFilter({ product_families: [], test_types: ["CP1"] })).toThrow(/required/);
    expect(() => multiFilter({ product_families: ["A"], test_types: ["CP1"], filters: { TestType: ["x"] } })).toThrow(/test_type/);
  });

  it("groups the multi-product trend die-weighted and lists the lowest wafers", async () => {
    const fake = {
      async api(path: string) {
        if (path.endsWith("/getDataCardInfo")) return ok({ list: [{ productFamily: "A", testType: "CP1", yield: 0.8, waferCnt: 3 }] });
        if (path.endsWith("/getMultiProductBinLossList")) return ok({ hbinParetoDtoList: [{ attributes: { product: "A" }, binInfoVoList: [{ binNumber: 1, binName: "Pass", pass: true, cnt: 80, loss: 0.8 }, { binNumber: 2, binName: "Open", pass: false, cnt: 20, loss: 0.2 }] }] });
        if (path.endsWith("/getProductYieldTrendData"))
          return {
            productYieldTrendDataDtoList: [
              { logID: 1, attributes: { ProductFamily: "A", TestType: "CP1", LotID: "L1" }, yield: 0.9, allCount: 100 },
              { logID: 2, attributes: { ProductFamily: "A", TestType: "CP1", LotID: "L1" }, yield: 0.5, allCount: 300 },
              { logID: 3, attributes: { ProductFamily: "A", TestType: "CP1", LotID: "L2" }, yield: 0.7, allCount: 100 },
            ],
          };
        throw new Error(path);
      },
    };
    const r: any = await cpMultiProductYield(fake as any, { product_families: ["A"], test_types: ["CP1"], out_dir: dir, lowest: 1 });
    expect(r.bin_pareto[0].bins.map((b: any) => b.name)).toEqual(["Open", "Pass"]);
    // L1: (0.9*100 + 0.5*300) / 400 = 60%; the plain wafer mean would be 70%.
    expect(r.trend.groups[0]).toMatchObject({ group: "A | CP1 | L1", wafers: 2, yield_pct: 60, wafer_mean_yield_pct: 70, min_wafer_yield_pct: 50 });
    expect(r.lowest_wafers).toEqual([expect.objectContaining({ log_id: 2, yield_pct: 50 })]);
    expect(readFileSync(r.wafer_table.csv_file, "utf8").trim().split("\r\n")).toHaveLength(4);
  });

  it("labels yield summary periods and drops empty ones", async () => {
    const fake = {
      async api() {
        return ok({
          tableColumns: [{ year: 2026, month: 10, type: 3 }, { year: 2026, week: 43, type: 4 }, { year: 2026, quarter: 4, type: 2 }],
          list: [{ rowKey: { ProductFamily: "A" }, colAgg: [{ year: 2026, month: 10, type: 3, yield: 0.75, volumeWafers: 5, volumeLots: 1 }, { year: 2026, week: 42, type: 4, yield: null, volumeWafers: null }] }],
        });
      },
    };
    const r: any = await cpYieldSummary(fake as any, { product_families: ["A"], test_types: ["CP1"] });
    expect(r.periods.map((p: any) => p.period)).toEqual(["2026-10", "2026-W43", "2026-Q4"]);
    expect(r.rows[0].by_period).toEqual([{ period: "2026-10", kind: "month", yield_pct: 75, d0: undefined, wafers: 5, lots: 1 }]);
  });

  it("turns a wafer bin map into bin counts and ring yields, and refuses wafers outside the filter", async () => {
    const xs = [0, 1, -1, 0, 0, 3, -3, 0, 0];
    const ys = [0, 0, 0, 1, -1, 0, 0, 3, -3];
    const fake = {
      async api(path: string) {
        if (path.endsWith("/getYieldTrendColumnData")) return { logID: [7], ProductFamily: ["A"], LotID: ["L1"], WaferID: ["L1_01"], TestProgram: ["*"] };
        if (path.endsWith("/getBinMapByLogId"))
          return ok({ "7": { x: xs, y: ys, binId: [1, 1, 1, 1, 1, 2, 2, 1, 2], binName: ["Pass", "Pass", "Pass", "Pass", "Pass", "Open", "Open", "Pass", "Open"], totalStats: { Yield: 6 / 9 } } });
        throw new Error(path);
      },
    };
    const r: any = await cpWaferBinMaps(fake as any, { product_families: ["A"], test_types: ["CP1"], wafers: ["L1_01"], out_dir: dir });
    expect(r.maps[0].bins).toEqual([
      { bin: 1, name: "Pass", count: 6, pct: 66.67 },
      { bin: 2, name: "Open", count: 3, pct: 33.33 },
    ]);
    expect(r.maps[0].radial_yield_pct[0]).toMatchObject({ ring: "center", dies: 1, yield_pct: 100 });
    expect(r.maps[0].radial_yield_pct[4]).toMatchObject({ ring: "edge", dies: 4, yield_pct: 25 });
    await expect(cpWaferBinMaps(fake as any, { product_families: ["A"], test_types: ["CP1"], wafers: ["L9_01"], out_dir: dir })).rejects.toThrow(/Not in this filter: L9_01/);
  });

  it("fills the SP/WS lot list from YMSPro and sorts the fail pareto by count", async () => {
    const seen: any[] = [];
    const fake = {
      async api(path: string, init: any) {
        seen.push([path, init?.body]);
        if (path.endsWith("/getAllCandidates")) return ok([{ candidates: ["L1", "L2"] }]);
        if (path.endsWith("/getSpFailPareto"))
          return [
            { parameter: "P1", paramNo: 1, failCount: 5, failRate: 0.05, paramTestCount: 100, hbin: 2, hbinName: "Open", sbin: 3, sbinName: "OpenA" },
            { parameter: "P2", paramNo: 2, failCount: 9, failRate: 0.09, paramTestCount: 100, hbin: 2, hbinName: "Open", sbin: 4, sbinName: "OpenB" },
            { parameter: "P3", paramNo: 3, failCount: 0, failRate: 0, paramTestCount: 100, hbin: 1, hbinName: "Pass", sbin: 1, sbinName: "Pass" },
          ];
        if (path.endsWith("/sp/getYieldCard")) return ok({ yield: 0.9, lots: 2, wafers: 4 });
        throw new Error(path);
      },
    };
    const r: any = await cpSpFailPareto(fake as any, { product_family: "A", test_type: "CP1", out_dir: dir });
    expect(seen.find(([p]) => p.endsWith("/getSpFailPareto"))[1]).toMatchObject({ lots: ["L1", "L2"], filterExtMap: { Lot: ["L1", "L2"] }, dateType: "ALL" });
    expect(r.fail_pareto.map((p: any) => [p.parameter, p.fail_pct, p.sbin])).toEqual([
      ["P2", 9, "4:OpenB"],
      ["P1", 5, "3:OpenA"],
    ]);
    expect(r).toMatchObject({ parameters_tested: 3, parameters_failing: 2, card: { yield_pct: 90, lots: 2 } });
  });
});

describe("WAT and Metrology", () => {
  const w = { product_family: "P", test_type: "W1", lots: ["L"] };
  it("uses scalar WAT stage for capability and keeps zero distinct from absent values", async () => {
    const api = async (path:string, {body}:any) => {
      expect(body.testType).toBe("W1");
      expect(body.filterExtMap.Lot).toEqual(["L"]);
      return path.endsWith("getCpkTable") ? {code:0,data:[{param:"A",cpk:"NaN",pp:null,cp:0}]} : {wafers:1};
    };
    const r:any = await watTrend({api} as any, {...w,view:"cpk"});
    expect(r.rows).toEqual([{param:"A",cpk:null,pp:null,cp:0}]);
    expect(r.card.wafers).toBe(1);
  });
  it("keeps the WAT group statistics and omits raw points", async () => {
    const api = async (path:string,{body}:any) => {
      expect(body.filter.testType).toEqual(["W1"]);
      expect(body.parameter).toEqual(["A"]);
      return {code:0,data:path.endsWith("getSiteMap") ? [] : {list:[{key:{LotID:"L"},statsData:{count:2},pointsData:{points:[42]}}]}};
    };
    const r:any = await watTrend({api} as any,{...w,view:"by_parameter",parameter:"A"});
    expect(r.rows).toEqual([{key:{LotID:"L"},count:2}]);
  });
  it("stops when no WAT lot matches", async () => {
    const api = async (p:string) => { expect(p).toMatch(/getAllCandidates$/); return {code:0,data:[{column:"lot",candidates:[]}]}; };
    expect((await watTrend({api} as any,{...w,lots:[],view:"drift"})).status).toBe("no_data");
  });
  const params = ["K1","K2"].map(stepKey=>({parameter:"CD",pad:"P1",step:"S",stepKey,stepNo:"1",route:"R",flow:"F"}));
  it("asks for a step when a Metrology name is ambiguous", async () => {
    const r:any = await metTrend({api:async()=>({code:0,data:{rows:params}})} as any,{product_family:"P",view:"by_parameter",parameter:"CD"});
    expect(r.status).toBe("selection_required");
    expect(r.rows).toEqual(params);
  });
  it("uses the selected pad, route, step and nested time and wafer filters", async () => {
    const api = async (p:string, {body,query}:any) => {
      expect((body.filter ?? body).filterExtMap.Wafer).toEqual(["W"]);
      expect((body.filter ?? body).mainFilter.dateType).toBe("CUSTOM");
      if (p.endsWith("getParameterListNew")) return {code:0,data:{rows:params}};
      expect(body.stepAndPadDtoList).toEqual([{...params[1],pad:undefined,pads:"P1"}]);
      expect(query.logarithm).toBe("false");
      return {code:0,data:{boxPlotDataList:[{attributes:{LotID:"L"},count:4,normalPoints:[{}]}]}};
    };
    const r:any = await metTrend({api} as any,{product_family:"P",view:"by_parameter",parameter:"CD",step_key:"K2",pad:"P1",start:"2026-01-01",wafers:["W"]});
    expect(r.rows).toEqual([{attributes:{LotID:"L"},count:4}]);
  });
  it("distinguishes an empty impact table from an unsuccessful query", () => {
    const c = {status:200,response:JSON.stringify({code:0,data:null})} as any;
    expect(impactTableResult(c,10)?.status).toBe("no_data");
    expect(()=>impactTableResult({...c,response:'{"code":1,"message":"unavailable"}'},10)).toThrow("unavailable");
    expect(impactTableResult({...c,response:undefined},10)).toBeNull();
  });
});
