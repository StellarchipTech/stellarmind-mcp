/**
 * The four failure cases from the plan, driven through the tool layer with fake YMSPro / DataPro
 * back ends (plus one live check of an expired session against the real portal):
 *   1. expired login          -> login_required, never "no data"
 *   2. no recent data          -> no_recent_tests with the latest populated period and its dates
 *   3. missing drilldown fields -> reported as evidence gaps, not guessed
 *   4. upload timeout after the table may already exist -> recovered, never uploaded twice
 */
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

process.env.STELLARMIND_DATA_DIR = mkdtempSync(join(tmpdir(), "sm-fail-"));
process.env.STELLARMIND_SOURCES_FILE = join(tmpdir(), "no-such-sources.json"); // no export fallback in these tests

const { LoginRequiredError, PortalSession } = await import("../src/browser/session.js");
const { loadEnvironment } = await import("../src/config.js");
const { saveDataset, toCanonicalCsv, loadDataset } = await import("../src/core/dataset.js");
const { DataProTimeoutError } = await import("../src/datapro/adapter.js");
const { importDataset, readLedger } = await import("../src/datapro/importer.js");
const { guard } = await import("../src/tools/runtime.js");
const { ymsGetYield, ymsInvestigateWafers, ymsOpenSession } = await import("../src/tools/yms.js");
const { dataproImport } = await import("../src/tools/datapro.js");

// ------------------------------------------------------------------ fakes

/** YMS rows like the demo's JSD01: equipment fields are "*" or null (not recorded). */
function ymsRows(n = 12) {
  const rows: any[] = [];
  for (let i = 1; i <= n; i++) {
    const testDie = 1000;
    const contact = i === 3 ? 250 : 5 + (i % 4);
    const other = 20 + (i % 3);
    const pass = testDie - contact - other;
    rows.push({
      logID: String(5000 + i), ProductFamily: "FAKE01", TestType: "CP1", TestProgram: "*", Facility: "*", TesterType: "*", Tester: "*", Prober: null, ProbeCard: null,
      LotID: "LOT1", WaferNo: String(i), WaferID: `LOT1_${String(i).padStart(2, "0")}`, TestTime: `2026-10-22 0${i % 10}:00:00`,
      HBinYield: pass / testDie, TestDie: testDie, PassDie: pass, LowYieldFlag: i === 3 ? 1 : 0,
      "HBIN_1#": pass, "HBIN_1%": pass / testDie, "HBIN_2#": contact, "HBIN_2%": contact / testDie, "HBIN_6#": other, "HBIN_6%": other / testDie,
    });
  }
  return rows;
}

function fakeRuntime(opts: { signedIn?: boolean; recordsThrowLogin?: boolean } = {}) {
  const rows = ymsRows();
  const calls = { openForSignIn: 0 };
  const session = {
    loginUrl: "https://example.invalid/sso#/login/",
    connectionMode: "cdp",
    whoami: async () => (opts.signedIn === false ? null : { userName: "tester" }),
    openForSignIn: async () => void calls.openForSignIn++,
    waitForLogin: async () => null,
    close: async () => {},
  };
  const yms = {
    products: async () => ["FAKE01"],
    stages: async () => ["CP1"],
    records: async (_p: string, _s: string, w: { start: string; end: string }) => {
      if (opts.recordsThrowLogin) throw new LoginRequiredError("demo", session.loginUrl, "token rejected mid-query");
      const r = rows.filter((x) => x.TestTime.slice(0, 10) >= w.start && x.TestTime.slice(0, 10) <= w.end);
      return { tableId: "t", columns: Object.keys(rows[0]), rows: r };
    },
    dateRange: async () => ({ startDate: "2026-10-22", endDate: "2026-10-22" }),
    binLegend: async () => [
      { bin: "1", name: "Pass", pass: true },
      { bin: "2", name: "Cont_Fail", pass: false },
      { bin: "6", name: "Func_Fail", pass: false },
    ],
  };
  const datapro = {
    listWorkbooks: async () => {
      if (opts.signedIn === false) throw new LoginRequiredError("demo", session.loginUrl, "expired");
      return [];
    },
    openWorkspaceList: async () => ({ max: 5, open: [] }),
  };
  return {
    calls,
    rt: {
      session: () => session as any,
      yms: () => yms as any,
      datapro: () => datapro as any,
      now: () => new Date(2026, 11, 8, 10, 0, 0), // 2026-12-08 local
      close: async () => {},
    },
  };
}

/** In-memory DataPro Web: tables appear when the fake "server" finishes loading. */
function fakeDataPro(datasetId: string, behaviour: { importTimesOut?: boolean; tableAppearsAfterPolls?: number | null; existingNames?: string[] }) {
  const ds = loadDataset(datasetId);
  const typeCode = (t: string) => ({ text: 1, integer: 2, number: 3, datetime: 1 })[t] ?? 1;
  const types = Object.fromEntries(ds.manifest.columns.map((c) => [c.name, typeCode(c.type)]));
  const value = (c: string, v: string) => (v === "" ? null : types[c] === 1 ? v : Number(v));
  const tables = new Map<string, { id: string; tableName: string; ws: string }>(); // visible tables
  const pendingLoads: { id: string; tableName: string; ws: string; visibleAfter: number }[] = [];
  const workbooks: any[] = (behaviour.existingNames ?? []).map((name, i) => ({ id: 100 + i, name, createBy: "someone-else" }));
  const open = new Map<string, number>(); // workspaceId -> workbookId
  let n = 0;
  let polls = 0;
  const calls = { importCsv: 0, saveAs: 0, openNewAnalysis: 0, openWorkbook: 0, closed: [] as string[] };
  const dp = {
    calls,
    finishPendingLoads() {
      for (const p of pendingLoads.splice(0)) tables.set(p.id, p);
    },
    workbookLink: (id: number) => `fake://workbook/${id}`,
    listWorkbooks: async () => workbooks,
    openWorkspaceList: async () => ({ max: 5, open: [...open.entries()].map(([workspaceId, workbookId]) => ({ workspaceId, workbookId, workbookName: "tmp", temp: true })) }),
    openNewAnalysis: async () => {
      calls.openNewAnalysis++;
      const ws = `ws-${++n}`;
      open.set(ws, 900 + n);
      return { workspaceId: ws, workbookId: 900 + n };
    },
    openWorkbook: async (id: number) => {
      calls.openWorkbook++;
      const ws = `ws-${++n}`;
      open.set(ws, id);
      // A saved workbook carries its table into every workspace it is opened in.
      const wb = workbooks.find((w) => w.id === id);
      if (wb?.table) tables.set(`${wb.table.id}@${ws}`, { ...wb.table, ws });
      return { workspaceId: ws, workbookId: id };
    },
    closeWorkspace: async (ws: { workspaceId: string }) => {
      calls.closed.push(ws.workspaceId);
      open.delete(ws.workspaceId);
    },
    listTables: async (ws: string) => {
      polls++;
      if (behaviour.tableAppearsAfterPolls != null && polls >= behaviour.tableAppearsAfterPolls) dp.finishPendingLoads();
      return [...tables.values()].filter((t) => t.ws === ws).map((t) => ({ id: t.id, tableName: t.tableName }));
    },
    importCsv: async (ws: { workspaceId: string }, file: string) => {
      calls.importCsv++;
      const tableName = file.replace(/^.*[\\/]/, "").replace(/\.csv$/, "");
      const t = { id: `tbl-${calls.importCsv}`, tableName, ws: ws.workspaceId };
      if (behaviour.importTimesOut) {
        pendingLoads.push({ ...t, visibleAfter: 0 });
        throw new DataProTimeoutError("DataPro did not confirm the load within 1 s; the table may still have been created");
      }
      tables.set(t.id, t);
      return { table: { id: t.id, tableName }, requestOptions: { hideEmptyRows: false, hideEmptyCols: false } };
    },
    saveAs: async (ws: string, name: string) => {
      calls.saveAs++;
      const t = [...tables.values()].find((x) => x.ws === ws)!;
      const wb = { id: 700 + calls.saveAs, name, createBy: "tester", table: { id: t.id, tableName: t.tableName } };
      workbooks.push(wb);
      return wb;
    },
    totalRows: async () => ds.rows.length,
    columns: async () => ds.header.map((name) => ({ name, type: types[name] })),
    readColumns: async (_ws: string, _t: string, cols: string[]) => Object.fromEntries(cols.map((c) => [c, ds.rows.map((r) => value(c, r[c] ?? ""))])),
    readRange: async (_ws: string, _t: string, cols: string[], start: number, count: number) =>
      Object.fromEntries(cols.map((c) => [c, ds.rows.slice(start, start + count).map((r) => value(c, r[c] ?? ""))])),
  };
  return dp;
}

function smallDataset(tag: string) {
  const rows = ymsRows(8).map((r) => ({
    ProductFamily: "FAKE01", TestType: "CP1", LotID: r.LotID, WaferID: r.WaferID, WaferNo: r.WaferNo, TestTime: r.TestTime, TestProgram: tag,
    logID: r.logID, HBinYieldPct: (r.PassDie / r.TestDie) * 100, YMSLowYieldFlag: r.LowYieldFlag, HBIN_2_Pct: (r["HBIN_2#"] / r.TestDie) * 100,
  }));
  return saveDataset(toCanonicalCsv(rows), { source: { kind: "yms_api" }, product: "FAKE01", filters: {}, retestPolicy: "all_records", yieldDefinition: "test" }).datasetId;
}

// ------------------------------------------------------------------ 1. expired login

describe("1. expired login", () => {
  it("yms_get_yield returns login_required when nobody is signed in, not an empty result", async () => {
    const { rt } = fakeRuntime({ signedIn: false });
    const r: any = await guard(() => ymsGetYield(rt as any, { product: "FAKE01" }));
    expect(r.status).toBe("login_required");
    expect(r.login_url).toContain("/sso");
    expect(r.message).toMatch(/not an empty result/);
    expect(JSON.stringify(r)).not.toMatch(/no_recent_tests|"tests":\s*0/);
  });

  it("a session that expires mid-query is login_required, not zero wafers", async () => {
    const { rt } = fakeRuntime({ recordsThrowLogin: true });
    const r: any = await guard(() => ymsGetYield(rt as any, { product: "FAKE01", window: { start: "2026-10-01", end: "2026-10-31" } }));
    expect(r.status).toBe("login_required");
  });

  it("yms_open_session opens the sign-in page and reports login_required", async () => {
    const { rt, calls } = fakeRuntime({ signedIn: false });
    const r: any = await guard(() => ymsOpenSession(rt as any, {}));
    expect(r.status).toBe("login_required");
    expect(calls.openForSignIn).toBe(1);
  });

  it("datapro_import maps an expired DataPro session to login_required", async () => {
    const id = smallDataset("login");
    const { rt } = fakeRuntime({ signedIn: false });
    const r: any = await guard(() => dataproImport(rt as any, { dataset_id: id }));
    expect(r.status).toBe("login_required");
  });

  const edge = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].some(existsSync);
  it.skipIf(!edge || process.env.STELLARMIND_SKIP_LIVE === "1")(
    "live portal: an expired token in a throwaway profile is login_required",
    async () => {
      process.env.STELLARMIND_HEADLESS = "1";
      const env = { ...loadEnvironment("demo"), profileDir: mkdtempSync(join(tmpdir(), "sm-prof-")), cdpPort: 1 };
      const s = new PortalSession(env);
      try {
        const ctx = await s.context({ headless: true, shared: false });
        await ctx.addCookies([{ name: "de_token", value: encodeURIComponent(JSON.stringify({ token: "expired-test-token" })), domain: new URL(env.baseUrl).hostname, path: "/" }]);
        expect(await s.whoami()).toBeNull();
        await expect(s.api("/api/v1/prd/dashboard/cp/getAllCandidates", { query: { field: "productFamily" }, body: { field: "productFamily", usePrevious: false, preFilter: {}, filter: { dataTypes: [2], columns: ["productFamily"], timeType: 1, startTime: null, endTime: null, filterExtMap: {}, rework: "Latest", mergeLevel: "TestProgram", statisticMethod: "TestDie" } } })).rejects.toBeInstanceOf(LoginRequiredError);
      } finally {
        await s.close();
      }
    },
    60_000,
  );
});

// ------------------------------------------------------------------ 2. no recent data

describe("2. no recent data", () => {
  it("reports the empty period and offers the latest populated period with actual dates; no run is created", async () => {
    const { rt } = fakeRuntime();
    const r: any = await guard(() => ymsGetYield(rt as any, { product: "FAKE01", stages: ["CP1"] }));
    expect(r.status).toBe("no_recent_tests");
    expect(r.requested_window).toMatchObject({ start: "2026-11-09", end: "2026-12-08" });
    expect(r.message).toMatch(/requested period is empty/);
    expect(r.offers.latest_same_length_period.window).toEqual({ start: "2026-09-23", end: "2026-10-22" });
    expect(r.offers.latest_same_length_period.first_test_time).toBe("2026-10-22 00:00:00");
    expect(r.offers.latest_same_length_period.last_test_time).toBe("2026-10-22 09:00:00");
    expect(r.run_id).toBeUndefined();
    expect(r.dataset_id).toBeUndefined();
  });

  it("the export-file source also refuses to substitute history for a recent request", async () => {
    const fixture = process.env.PRODUCTCS_CSV ?? "C:/Users/KennethTrongKhanhDao/Downloads/ProductCS_Yield/ProductCS_Wafer_Yield.csv";
    if (!existsSync(fixture)) return;
    const { rt } = fakeRuntime();
    const r: any = await guard(() => ymsGetYield(rt as any, { product: "ProductCS", source: { export_file: fixture } }));
    expect(r.status).toBe("no_recent_tests");
    expect(r.run_id).toBeUndefined();
    expect(r.offers.full_export_period).toMatchObject({ window: { start: "2023-03-24", end: "2023-06-21" }, records: 2613 });
  });
});

// ------------------------------------------------------------------ 3. missing drilldown fields

describe("3. missing drilldown fields", () => {
  it("reports unrecorded equipment fields and the wafer map as gaps and asks for them as evidence", async () => {
    const { rt } = fakeRuntime();
    const y: any = await guard(() => ymsGetYield(rt as any, { product: "FAKE01", stages: ["CP1"], window: { start: "2026-09-23", end: "2026-10-22" } }));
    expect(y.status).toBe("ok");
    expect(y.record_counts.dataset).toBe(12);
    for (const f of ["Tester", "Prober", "ProbeCard", "ProbeSite", "TestProgram"]) expect(y.drilldown_fields[f]).toBe("not recorded");
    const low = y.candidates[0];
    expect(low.waferId).toBe("LOT1_03");
    const inv: any = await guard(() => ymsInvestigateWafers(rt as any, { run_id: y.run_id, wafer_tests: [{ record_id: low.recordId }] }));
    const item = inv.results[0];
    expect(item.evidence.available).toEqual([]);
    const gaps = item.evidence.gaps.join(" | ");
    for (const g of ["wafer bin map", "probe site", "tester", "prober", "probe card", "test program"]) expect(gaps).toContain(g);
    expect(item.excessBins[0]).toMatchObject({ bin: "2", category: "contact" }); // category inferred from the YMS legend name
    expect(item.findings[0].evidenceNeeded.join(" ")).toMatch(/Retrieve tester/);
    expect(item.findings.every((f: any) => f.status === "suspected")).toBe(true);
  });
});

// ------------------------------------------------------------------ 4. upload timeout

describe("4. upload timeout after the destination table may already exist", () => {
  const fast = { pollMs: 1, polls: 3 };

  it("finds the table created by the unconfirmed upload, verifies it and saves once", async () => {
    const id = smallDataset("timeout-a");
    const dp = fakeDataPro(id, { importTimesOut: true, tableAppearsAfterPolls: 2 });
    const r = await importDataset(dp as any, "demo", id, fast);
    expect(r.status).toBe("recovered_after_timeout");
    expect(r.verification?.ok).toBe(true);
    expect(dp.calls.importCsv).toBe(1);
    expect(dp.calls.saveAs).toBe(1);
    const again = await importDataset(dp as any, "demo", id, fast);
    expect(again.status).toBe("already_imported");
    expect(dp.calls.importCsv).toBe(1);
    expect(dp.calls.saveAs).toBe(1);
  });

  it("keeps the workspace after an unconfirmed upload and recovers the table on retry without uploading again", async () => {
    const id = smallDataset("timeout-b");
    const dp = fakeDataPro(id, { importTimesOut: true, tableAppearsAfterPolls: null });
    const first = await importDataset(dp as any, "demo", id, fast);
    expect(first.status).toBe("upload_timeout");
    expect(dp.calls.closed).toEqual([]); // the workspace that may hold the table stays open
    expect(readLedger(id).at(-1)?.status).toBe("upload_timeout");
    dp.finishPendingLoads(); // the server finishes the load after the client gave up
    const retry = await importDataset(dp as any, "demo", id, fast);
    expect(retry.status).toBe("recovered_after_timeout");
    expect(retry.verification?.ok).toBe(true);
    expect(dp.calls.importCsv).toBe(1);
    expect(dp.calls.saveAs).toBe(1);
  });

  it("starts a fresh import when the timed-out workspace is gone, and never overwrites an existing workbook", async () => {
    const id = smallDataset("timeout-c");
    const name = `SM_FAKE01_${id}`;
    const dp = fakeDataPro(id, { importTimesOut: true, tableAppearsAfterPolls: null, existingNames: [name] });
    const first = await importDataset(dp as any, "demo", id, fast);
    expect(first.status).toBe("upload_timeout");
    await dp.closeWorkspace({ workspaceId: readLedger(id).at(-1)!.workspaceId! }); // e.g. DataPro expired it
    const dp2 = Object.assign(dp, {});
    (dp2 as any).importCsv = async (ws: any, file: string) => {
      dp.calls.importCsv++;
      const tableName = file.replace(/^.*[\\/]/, "").replace(/\.csv$/, "");
      const tables = await dp.listTables(ws.workspaceId);
      void tables;
      (dp as any).finishPendingLoads();
      return { table: { id: "tbl-fresh", tableName }, requestOptions: {} };
    };
    // Register the fresh table in the fake store under the new workspace.
    const origList = dp.listTables;
    (dp2 as any).listTables = async (ws: string) => {
      const l = await origList(ws);
      return l.length ? l : [{ id: "tbl-fresh", tableName: `FAKE01_export__${id}` }];
    };
    (dp2 as any).saveAs = async (_ws: string, n: string) => {
      dp.calls.saveAs++;
      const wb = { id: 801, name: n, createBy: "tester" };
      (await dp.listWorkbooks()).push(wb as any);
      return wb;
    };
    const retry = await importDataset(dp2 as any, "demo", id, fast);
    expect(retry.status).toBe("imported");
    expect(retry.notes.join(" ")).toMatch(/left no table/);
    expect(retry.workbook?.name).toBe(`${name}_2`); // the existing workbook is left untouched
    expect(retry.notes.join(" ")).toMatch(/instead of overwriting/);
  });
});
