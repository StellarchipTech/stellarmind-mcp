/**
 * report_create_pptx: the caller picks the sections (any order, any number); each section must be
 * backed by verified results in the run record, and the written file is checked against the request.
 */
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

process.env.STELLARMIND_DATA_DIR = mkdtempSync(join(tmpdir(), "sm-report-"));
process.env.STELLARMIND_SOURCES_FILE = join(tmpdir(), "no-such-sources.json");

const { guard } = await import("../src/tools/runtime.js");
const { ymsGetYield, ymsInvestigateWafers } = await import("../src/tools/yms.js");
const { reportCreatePptx } = await import("../src/tools/report.js");
const { availableSections, defaultSections } = await import("../src/report/deck.js");
const { loadRun } = await import("../src/core/runs.js");

function fakeRuntime() {
  const rows: any[] = [];
  for (let i = 1; i <= 12; i++) {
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
  const session = { loginUrl: "https://example.invalid/sso", connectionMode: "cdp", whoami: async () => ({ userName: "tester" }), openForSignIn: async () => {}, waitForLogin: async () => null, close: async () => {} };
  const yms = {
    products: async () => ["FAKE01"],
    stages: async () => ["CP1"],
    records: async (_p: string, _s: string, w: { start: string; end: string }) => ({ tableId: "t", columns: Object.keys(rows[0]), rows: rows.filter((x) => x.TestTime.slice(0, 10) >= w.start && x.TestTime.slice(0, 10) <= w.end) }),
    dateRange: async () => ({ startDate: "2026-10-22", endDate: "2026-10-22" }),
    binLegend: async () => [
      { bin: "1", name: "Pass", pass: true },
      { bin: "2", name: "Cont_Fail", pass: false },
      { bin: "6", name: "Func_Fail", pass: false },
    ],
  };
  return { session: () => session as any, yms: () => yms as any, datapro: () => ({}) as any, now: () => new Date(2026, 11, 8, 10, 0, 0), close: async () => {} };
}

async function investigatedRun() {
  const rt = fakeRuntime();
  const y: any = await guard(() => ymsGetYield(rt as any, { product: "FAKE01", stages: ["CP1"], window: { start: "2026-10-01", end: "2026-10-31" } }));
  expect(y.status).toBe("ok");
  expect(existsSync(y.dataset_csv)).toBe(true);
  const worst = y.lowest_per_stage?.CP1?.[0]?.record_id ?? y.candidates?.[0]?.record_id ?? "5003";
  const inv: any = await guard(() => ymsInvestigateWafers(rt as any, { run_id: y.run_id, wafer_tests: [{ record_id: worst }] }));
  expect(inv.status).toBe("ok");
  return { rt, runId: y.run_id as string, recordId: String(worst) };
}

describe("report sections", () => {
  it("renders exactly the sections asked for, in order, and checks the file against that count", async () => {
    const { rt, runId, recordId } = await investigatedRun();
    const r: any = await guard(() => reportCreatePptx(rt as any, { run_id: runId, sections: ["findings", { section: "wafer_detail", record_id: recordId }] }));
    expect(r.status).toBe("ok");
    expect(r.slides).toBe(2);
    expect(r.slide_outline[0]).toMatch(/^1\. findings/);
    expect(r.check.slide_count_as_requested).toBe(true);
    expect(r.check.notes_with_run_id).toBe(2);
    expect(r.check.figures_missing).toEqual([]);
    expect(r.check.chart_mismatches).toEqual([]);

    const one: any = await guard(() => reportCreatePptx(rt as any, { run_id: runId, sections: ["title"] }));
    expect(one.status).toBe("ok");
    expect(one.slides).toBe(1);
    expect(one.path).not.toBe(r.path); // a second report never replaces the first
  });

  it("default deck = every section the run supports (no DataPro comparison without a verified DataPro analysis)", async () => {
    const { rt, runId } = await investigatedRun();
    const run = loadRun(runId);
    expect(availableSections(run)).toEqual(["title", "trend", "lowest_records", "wafer_detail", "findings"]);
    expect(defaultSections(run).map((s) => s.section)).toEqual(["trend", "lowest_records", "wafer_detail", "findings"]);
    const r: any = await guard(() => reportCreatePptx(rt as any, { run_id: runId }));
    expect(r.status).toBe("ok");
    expect(r.slides).toBe(4);
  });

  it("a section without verified data is not_ready with what it needs, and nothing is written", async () => {
    const { rt, runId } = await investigatedRun();
    const r: any = await guard(() => reportCreatePptx(rt as any, { run_id: runId, sections: ["trend", "datapro_comparison"] }));
    expect(r.status).toBe("not_ready");
    expect(r.missing).toEqual([{ position: 2, section: "datapro_comparison", needs: expect.stringMatching(/verified DataPro import/) }]);
    expect(r.path).toBeUndefined();
  });

  it("never replaces an existing output_path unless overwrite is set", async () => {
    const { rt, runId } = await investigatedRun();
    const out = join(process.env.STELLARMIND_DATA_DIR!, "mine.pptx");
    writeFileSync(out, "keep me");
    const r: any = await guard(() => reportCreatePptx(rt as any, { run_id: runId, sections: ["trend"], output_path: out }));
    expect(r.status).toBe("file_exists");
    const r2: any = await guard(() => reportCreatePptx(rt as any, { run_id: runId, sections: ["trend"], output_path: out, overwrite: true }));
    expect(r2.status).toBe("ok");
  });
});
