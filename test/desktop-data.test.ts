import { describe, expect, it } from "vitest";
import { detectFormat, encodeRuns, selectRows, type Desktop } from "../src/desktop/data.js";

const fake = (cols: Record<string, unknown[]>): Desktop =>
  ({
    totalRows: async () => Object.values(cols)[0].length,
    columns: async () => Object.keys(cols).map((name) => ({ name, type: 1 })),
    readColumns: async (_ws: string, _t: string, names: string[]) => Object.fromEntries(names.map((n) => [n, cols[n]])),
  }) as unknown as Desktop;

describe("DataPro Desktop batch 1 helpers", () => {
  it("encodes row positions as DataPro's [start, count, 1] runs", () => {
    expect(encodeRuns([])).toEqual([]);
    expect(encodeRuns([0, 1, 2])).toEqual([0, 3, 1]);
    expect(encodeRuns([0, 1, 4, 6, 7, 8])).toEqual([0, 2, 1, 4, 1, 1, 6, 3, 1]);
  });

  it("detects the import format from the extension", () => {
    expect(detectFormat("a.CSV")).toBe("csv");
    expect(detectFormat("a.xlsm")).toBe("excel");
    expect(detectFormat("a.s2p")).toBe("snp");
    expect(detectFormat("a.s4p")).toBe("snp");
    expect(detectFormat("lot.stdf")).toBe("stdf");
    expect(detectFormat("x.lot")).toBe("wat_lot");
    expect(detectFormat("defects.001")).toBeNull();
  });

  it("selects rows by conditions (AND), indexes and ranges", async () => {
    const app = fake({ Lot: ["A", "A", "B", "B", "C"], V: [1, 5, 3, null, 9], Note: ["x", "", "abc", "ABD", "z"] });
    expect((await selectRows(app, "t", { where: [{ column: "Lot", op: "eq", value: "B" }] })).indexes).toEqual([2, 3]);
    expect((await selectRows(app, "t", { where: [{ column: "V", op: "gt", value: 2 }, { column: "Lot", op: "in", values: ["A", "C"] }] })).indexes).toEqual([1, 4]);
    expect((await selectRows(app, "t", { where: [{ column: "V", op: "empty" }] })).indexes).toEqual([3]);
    expect((await selectRows(app, "t", { where: [{ column: "Note", op: "contains", value: "ab" }] })).indexes).toEqual([2, 3]);
    expect((await selectRows(app, "t", { indexes: [4, 0], ranges: [{ start: 1, count: 2 }] })).indexes).toEqual([0, 1, 2, 4]);
    expect((await selectRows(app, "t", { ranges: [{ start: 0, count: 5 }], where: [{ column: "Lot", op: "ne", value: "A" }] })).indexes).toEqual([2, 3, 4]);
  });

  it("refuses unknown columns, rows outside the table and empty selections", async () => {
    const app = fake({ Lot: ["A", "B"] });
    await expect(selectRows(app, "t", { where: [{ column: "Nope", op: "eq", value: 1 }] })).rejects.toThrow(/No column Nope/);
    await expect(selectRows(app, "t", { indexes: [2] })).rejects.toThrow(/outside the table/);
    await expect(selectRows(app, "t", {})).rejects.toThrow(/Choose rows/);
  });
});
