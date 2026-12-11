import { expect, it } from "vitest";
import { buildTransform } from "../src/desktop/transforms.js";

const src = [{ id: "one", columns: ["Lot", "Part", "V"] }, { id: "two", columns: ["Lot", "W"] }];

it("maps pivot roles and regexes independently", () => {
  expect(buildTransform({ type: "pivot", rows: ["Part"], columns: { regex: "^Lot$" }, values: [{ method: "Mean", column: "V" }] }, src)).toMatchObject({
    groupType: 1, colsOfGroup: ["Part"], splitByType: 2, splitByRegularExpression: "^Lot$", colsOfSplit: [{ method: "Mean", colName: "V" }],
  });
});
it("rejects invalid unpivot names and missing columns", () => {
  expect(() => buildTransform({ type: "unpivot", stack: ["V"], category_name: "K", value_name: "K" }, src)).toThrow(/must differ/);
  expect(() => buildTransform({ type: "transpose", columns: ["W"] }, src)).toThrow(/No column/);
});
it("maps stratified sampling and range boundaries", () => {
  expect(buildTransform({ type: "subset", filters: [{ type: "range", column: "V", low: 0, high: 1 }], sample: { type: "stratified", rate: 0.25, columns: ["Lot"] }, seed: 0 }, src)).toEqual({
    type: "sub_table", filterInfo: "{}", ignoredColumns: [], filters: [{ type: "range", column: "V", low: 0, high: 1, showEmpty: false }],
    sampleInfo: { sampleType: 3, sampleRate: 0.25, stratifiedColumns: ["Lot"], seed: 0 },
  });
});
it("requires custom ordering explicitly", () => {
  expect(() => buildTransform({ type: "sort", keys: [{ column: "Lot", order: "custom" }] }, src)).toThrow(/custom_order/);
});
it("uses a join's source indexes and checks the right keys", () => {
  const join = { type: "join", other_tables: ["two"], join: "left", keys: [{ left: "Lot", right: "Lot" }], columns: [{ source: 1, column: "W", as: "right value" }] } as const;
  const run = (right: string) => buildTransform({ ...join, other_tables: ["two"], keys: [{ left: "Lot", right }], columns: [...join.columns] }, src);
  expect(run("Lot")).toMatchObject({ joinType: 1, bringAllColumnsFlagMap: { 0: true, 1: false }, bringColumnList: [{ from: 2, index: 1, columnName: "W", newName: "right value" }] });
  expect(() => run("Part")).toThrow(/No column/);
});
it("maps append columns by table id and omits missing columns", () => {
  expect(buildTransform({ type: "append", other_tables: ["two"], mapping: { Value: ["V", "W"], Part: ["Part", null] } }, src)).toEqual({
    type: "row_merge", columnMatchingMap: { Value: { one: "V", two: "W" }, Part: { one: "Part" } },
  });
});
