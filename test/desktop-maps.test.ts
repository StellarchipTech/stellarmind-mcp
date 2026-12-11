import { describe, expect, it } from "vitest";
import { buildMapOptions, type MapInput } from "../src/desktop/maps.js";

const sources = new Map([
  ["t", { id: "1", tableName: "Main", sourceType: "file", columns: ["X","Y","V","Bin","Product"] }],
  ["labels", { id: "2", tableName: "Marks", sourceType: "file", columns: ["SX","SY","Offset"] }],
]);
const xy = { x: "X", y: "Y" };
const opts = (map: MapInput["map"], rest: Partial<MapInput> = {}) => buildMapOptions({ table: "t", map, ...rest }, sources);

describe("DataPro map sheet options", () => {
  it("stores measured values with the native aggregation and coordinate roles", () => {
    const o = opts({ type: "site", ...xy, value: { column: "V" } });
    expect(o.SiteX).toEqual([{ value: "X", label: "X", aliasName: "" }]);
    expect(o.ColorBy).toEqual([{ value: "V", aggregation: "Mean", label: "Mean(V)", id: "Mean(V)", aliasName: "" }]);
    expect(o.dataSource).toEqual({ id: "1", name: "Main", tableName: "Main", sourceType: "file" });
  });
  it("adds bin columns to percentage panels only once", () => {
    const o = opts({ type: "bin_percent", ...xy, bins: ["Bin"] }, { pages: ["Product","Bin"] });
    expect(o.SeriesSplit).toEqual(["Bin"]);
    expect(o.MatrixSplit).toEqual(["Product","Bin"]);
  });
  it("validates named wafer configurations against the split columns", () => {
    const map = { type: "bin", ...xy, bins: ["Bin"] } as const;
    expect(() => opts({ ...map, bins: ["Bin"] }, { wafer_config_by: "Product" })).toThrow(/split/);
    expect(opts({ ...map, bins: ["Bin"] }, { wafer_config_by: "Product", rows: ["Product"] }).WaferConfigBy).toMatchObject([{ value: "Product" }]);
  });
  it("validates each composite layer against its own table", () => {
    const geometry = { diameter: 300, dieWidth: 10, dieHeight: 10, reticleX: 2, reticleY: 2 };
    const map: MapInput["map"] = { type: "composite", main: "label", label: { table: "labels", x: "SX", y: "SY", value: { column: "Offset" } },
      color: { ...xy, bins: ["Bin"] } };
    const o = opts(map, { geometry });
    expect(o.colorDataSource).toMatchObject({ id: "1" });
    expect(o.labelDataSource).toMatchObject({ id: "2" });
    expect(o.MainDataSource).toBe("Label");
    expect(() => opts(map, { geometry, rows: ["Bin"] })).toThrow(/in Marks/);
    expect(() => opts(map)).toThrow(/geometry/);
    expect(() => opts({ type: "composite", main: "scatter" }, { geometry })).toThrow(/main layer/);
  });
});
