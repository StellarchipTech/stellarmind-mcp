import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

// Isolate run outputs from the real data directory.
process.env.STELLARMIND_DATA_DIR = mkdtempSync(join(tmpdir(), "sm-test-"));

const { saveDataset, loadDataset } = await import("../src/core/dataset.js");
const { computeYield } = await import("../src/core/yield.js");
const { investigateRecord } = await import("../src/core/investigate.js");
const { loadProduct } = await import("../src/core/products.js");

const FIXTURE = process.env.PRODUCTCS_CSV ?? "C:/Users/KennethTrongKhanhDao/Downloads/ProductCS_Yield/ProductCS_Wafer_Yield.csv";
const haveFixture = existsSync(FIXTURE);

describe.skipIf(!haveFixture)("ProductCS fixed-file regression", () => {
  let id: string;
  beforeAll(() => {
    id = saveDataset(readFileSync(FIXTURE), {
      source: { kind: "yms_export_file", file: FIXTURE },
      product: "ProductCS",
      filters: {},
      retestPolicy: "all_records",
      yieldDefinition: "test",
    }).datasetId;
  });

  it("has the expected shape: 2,613 rows × 83 columns, 1,387 CP1 / 1,226 CP2", () => {
    const { manifest } = loadDataset(id);
    expect(manifest.rows).toBe(2613);
    expect(manifest.columns).toHaveLength(83);
    expect(manifest.stageCounts).toEqual({ CP1: 1387, CP2: 1226 });
    const type = (n: string) => manifest.columns.find((c) => c.name === n)?.type;
    expect(type("WaferID")).toBe("text");
    expect(type("HBinYieldPct")).toBe("number");
    expect(type("YMSLowYieldFlag")).toBe("integer");
    expect(type("BelowStageP05")).toBe("integer");
  });

  it("re-registering identical bytes returns the same dataset id", () => {
    const again = saveDataset(readFileSync(FIXTURE), {
      source: { kind: "yms_export_file", file: FIXTURE },
      product: "ProductCS",
      filters: {},
      retestPolicy: "all_records",
      yieldDefinition: "test",
    });
    expect(again.datasetId).toBe(id);
  });

  it("reports no recent tests with the latest populated period's actual dates", () => {
    const { records } = loadDataset(id);
    const r = computeYield(records, {
      stages: ["CP1", "CP2"],
      window: { start: "2026-11-09", end: "2026-12-08", basis: "test_time" },
      retestPolicy: "all_records",
    });
    expect(r.status).toBe("no_recent_tests");
    expect(r.latestPopulatedWindow?.end).toBe("2023-06-21");
    expect(r.latestPopulatedWindow?.lastTestTime).toBe("2023-06-21 04:05:38");
  });

  it("does not invent a threshold when the prior-90-day baseline is empty", () => {
    const { records } = loadDataset(id);
    const r = computeYield(records, {
      stages: ["CP1"],
      window: { start: "2023-03-20", end: "2023-06-25", basis: "test_time" },
      retestPolicy: "all_records",
    });
    expect(r.stages[0].screen.status).toBe("insufficient_baseline");
    expect(r.stages[0].screen.thresholdPct).toBeNull();
    // The YMS flag is preserved independently of the analytical screen.
    expect(r.stages[0].ymsLowYieldFlagged).toBe(1);
    expect(r.candidates[0].waferId).toBe("S9252022_16");
  });

  it("matches the earlier review: CP1 in-window P05 ≈ 87.08%, 70 tests below", () => {
    const { records } = loadDataset(id);
    const r = computeYield(records, {
      stages: ["CP1", "CP2"],
      window: { start: "2023-03-20", end: "2023-06-25", basis: "test_time" },
      retestPolicy: "all_records",
      screen: { type: "p05_in_window", minBaseline: 30 },
    });
    const cp1 = r.stages.find((s) => s.stage === "CP1")!;
    const cp2 = r.stages.find((s) => s.stage === "CP2")!;
    expect(cp1.tests).toBe(1387);
    expect(cp1.uniqueWafers).toBe(1384);
    expect(cp1.screen.thresholdPct!).toBeCloseTo(87.08, 1);
    expect(cp1.screen.belowThreshold).toBe(70);
    expect(cp2.screen.thresholdPct!).toBeCloseTo(96.25, 1);
    expect(cp2.screen.belowThreshold).toBe(62);
  });

  it("reproduces S9252022_16: 41.12% vs 87.43% for 24 lot peers; contact and scan bins lead", () => {
    const { records } = loadDataset(id);
    const target = records.find((r) => r.waferId === "S9252022_16" && r.stage === "CP1")!;
    const inv = investigateRecord(target, records, loadProduct("ProductCS"));
    expect(inv.yieldPct).toBeCloseTo(41.12, 2);
    expect(inv.peerGroup.records).toBe(24);
    expect(inv.peerGroup.uniqueWafers).toBe(24);
    expect(inv.peerGroup.meanYieldPct!).toBeCloseTo(87.43, 2);
    expect(inv.excessBins.slice(0, 3).map((b) => b.bin)).toEqual(["7", "21", "22"]);
    expect(inv.excessBins[0].category).toBe("contact");
    expect(inv.excessBins[1].category).toBe("scan");
    expect(inv.findings.every((f) => f.status === "suspected")).toBe(true);
    expect(JSON.stringify(inv.findings)).not.toMatch(/confirmed root cause/i);
  });
});
