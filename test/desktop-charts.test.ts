import { describe, expect, it } from "vitest";
import { buildChartOptions, CHART_CATALOG, findChart, summarizePlotData } from "../src/desktop/charts.js";

const T = { id: "T1", tableName: "demo", sourceType: "file" };
const cols = ["Lot", "Vth", "X1", "Y", "X2"];

describe("DataPro Desktop charts", () => {
  it("builds scatter items in DataPro's formula form, with short role names", () => {
    const o: any = buildChartOptions(findChart("scatter"), T, { x: "X1", y: "Y", color: "Lot" }, cols);
    expect(o.XAxis[0]).toEqual({ id: "X1", value: "X1", label: "X1", aliasName: "", aggregation: "None", formula: "X1" });
    expect(o.SeriesSplit).toEqual(["Lot"]);
    expect(o.dataSource).toMatchObject({ id: "T1", tableName: "demo" });
  });

  it("builds aggregated items and line X items as DataPro saves them", () => {
    const bar: any = buildChartOptions(findChart("barplot"), T, { x: "Lot", y: "Mean(Vth)" }, cols);
    expect(bar.yAxisArr[0]).toMatchObject({ aggregation: "Mean", value: "Vth", id: "Mean([Vth])", label: "Mean([Vth])", formula: "Mean([Vth])" });
    expect(bar.XAxis[0]).toEqual({ id: "Lot", value: "Lot", label: "Lot", aliasName: "", aggregation: "None", formula: "Lot" });
    const line: any = buildChartOptions(findChart("line"), T, { x: "Lot", y: "Vth" }, cols);
    expect(line.yAxisArr[0]).toMatchObject({ aggregation: "Median", formula: "Median([Vth])" });
    expect(line.XAxis[0]).toMatchObject({ aggregation: "None", formula: "Lot" });
  });

  it("separates several Y columns and mirrors YAxis where DataPro needs it", () => {
    const box: any = buildChartOptions(findChart("boxplot"), T, { y: ["Vth", "Y"] }, cols);
    expect(box.SeriesSplit).toContain("(Y-Selections)");
    const surf: any = buildChartOptions(findChart("surface"), T, { x: "X1", y: "X2", z: "Y" }, cols);
    expect(surf.yAxisArr[0].value).toBe("X2");
    expect(surf.YAxis[0].value).toBe("X2");
  });

  it("refuses unknown roles, unknown columns and missing required roles", () => {
    expect(() => buildChartOptions(findChart("scatter"), T, { x: "X1" }, cols)).toThrow(/needs yAxisArr/);
    expect(() => buildChartOptions(findChart("scatter"), T, { x: "X1", y: "Nope" }, cols)).toThrow(/No column "Nope"/);
    expect(() => buildChartOptions(findChart("pie"), T, { x: "X1" }, cols)).toThrow(/has no role "x"/);
    expect(() => findChart("spaghetti")).toThrow(/No chart/);
  });

  it("has a status for every chart and summarizes plotted data", () => {
    expect(CHART_CATALOG.every((e) => typeof e.status === "string")).toBe(true);
    const s: any = summarizePlotData(JSON.stringify({ "": { chartData: [{ data: [{ colorKey: { Lot: "L1" }, data: { X1: { data: [1, 2, 3], min: 1, max: 3 } }, rowIds: [0, 1, 2] }] }] } }));
    expect(s[0].series[0]).toEqual({ key: { Lot: "L1" }, variables: { X1: { n: 3, min: 1, max: 3 } }, rows: 3 });
  });
});
