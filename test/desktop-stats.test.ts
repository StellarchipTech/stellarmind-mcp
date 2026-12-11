import { describe, expect, it } from "vitest";
import type { Desktop } from "../src/desktop/data.js";
import { catalogSummary, runStatistic, shrink, STATS_CATALOG } from "../src/desktop/stats.js";

function fakeApp(cols: Record<string, unknown[]>) {
  const sent: { path: string; body: any }[] = [];
  const app = {
    listTables: async () => [{ id: "T1", tableName: "demo" }],
    columns: async () => Object.keys(cols).map((name) => ({ name, type: 1 })),
    totalRows: async () => Object.values(cols)[0].length,
    readColumns: async (_w: string, _t: string, names: string[]) => Object.fromEntries(names.map((n) => [n, cols[n]])),
    request: async (path: string, init: { body: any }) => {
      sent.push({ path, body: init.body });
      return { code: 0, data: { ok: true } };
    },
  } as unknown as Desktop;
  return { app, sent };
}
const cols = { Lot: ["A", "A", "B", "B"], Vth: [1, 2, 3, 4], Bin: [1, 1, 2, 3] };

describe("DataPro Desktop statistics", () => {
  it("has a consistent catalog", () => {
    for (const e of STATS_CATALOG) {
      if (e.status === "verified" && !e.local) expect(e.endpoint, e.key).toMatch(/^\/api\/v1\/g\//);
      if (e.filterKey) expect(["nested", "flat"], e.key).toContain(e.filterShape);
      expect(Object.keys(e.params).some((k) => /[<>]/.test(k)), e.key).toBe(false);
    }
    expect(catalogSummary("Hypothesis").length).toBeGreaterThan(10);
  });

  it("sends the table, nested or flat filters, and rows as a row_id filter", async () => {
    const { app, sent } = fakeApp(cols);
    await runStatistic(app, "normality_test", "demo", { variables: ["Vth"] });
    expect(sent[0].body).toMatchObject({ tableId: "T1", filters: [[]], variables: ["Vth"] });
    await runStatistic(app, "one_way_anova", "demo", { responses: ["Vth"], variables: ["Lot"] }, { where: [{ column: "Lot", op: "eq", value: "B" }] });
    expect(sent[1].body.filters).toEqual([{ type: "row_id", rows: [2, 3] }]);
    await runStatistic(app, "linear_regression", "demo", { variables: [{ vars: ["Vth"], powers: [1], group: [], levels: [] }], responses: ["Bin"] });
    expect(sent[2].body.filters).toEqual([]);
  });

  it("converts percent confidence to a fraction and fills settings but never example columns", async () => {
    const { app, sent } = fakeApp(cols);
    const r = await runStatistic(app, "decision_tree_classification", "demo", { variables: ["Vth"], response: "Bin", fraction: 0.3 });
    expect(sent[0].body.decisionModel).toBe(1);
    expect(sent[0].body.variables).toEqual(["Vth"]);
    expect(r.adjustments.join(" ")).toMatch(/decisionModel=1/);
    await runStatistic(app, "paired_t_test", "demo", { variables: ["Vth", "Bin"], confidence: 95 });
    expect(sent[1].body.confidence).toBe(0.95);
    const m = await runStatistic(app, "mann_whitney_u", "demo", { variables: ["Vth"], groupBy: ["Lot"] }).catch((e) => e);
    if (!(m instanceof Error)) expect(sent[2].body.groupA).not.toBe("LOT1");
  });

  it("refuses unknown columns and parameters, and unavailable analyses", async () => {
    const { app } = fakeApp(cols);
    await expect(runStatistic(app, "one_way_anova", "demo", { responses: ["Nope"], variables: ["Lot"] })).rejects.toThrow(/No column "Nope"/);
    await expect(runStatistic(app, "one_way_anova", "demo", { response: "Vth" })).rejects.toThrow(/has no parameter response/);
    await expect(runStatistic(app, "variance_component", "demo", {})).rejects.toThrow(/can't be run/);
    await expect(runStatistic(app, "anova_typo", "demo", {})).rejects.toThrow(/No analysis/);
  });

  it("computes a Pareto from the table's values", async () => {
    const { app } = fakeApp(cols);
    const r = await runStatistic(app, "pareto", "demo", { variable: "Bin" });
    expect((r.data as any).categories[0]).toEqual({ category: "1", count: 2, percent: 50, cumulative_percent: 50 });
  });

  it("cuts long arrays", () => {
    const s = shrink({ a: Array.from({ length: 100 }, (_, i) => i) }, 10);
    expect(s.truncated).toBe(true);
    expect((s.value as any).a).toHaveLength(11);
  });
});
