import { expect, it } from "vitest";
import { bringRowsMapping, groupingPayload } from "../src/desktop/column-operations.js";

it("maps imported rows to existing and new destination columns", () => {
  expect(bringRowsMapping(["Lot"], ["LOT", "V"], [{ column: "LOT", to: "Lot" }, { column: "V", to: "Voltage" }])).toEqual([
    { fromColumn: "LOT", toColumn: "Lot", outputColumn: "" },
    { fromColumn: "V", toColumn: "", outputColumn: "Voltage" },
  ]);
  expect(() => bringRowsMapping(["Lot"], ["LOT"], [{ column: "Absent", to: "Lot" }])).toThrow(/No column/);
});
it("validates distinct multi-column grouping keys", () => {
  const op = { kind: "group_values" as const, name: "Combined", columns: ["Lot","Site"], groups: [{ name: "A", values: [["L1","S1"]] }] };
  expect(groupingPayload(op, op.columns).parameterGroupSettings).toEqual([{ groupName:"A",list:["L1>>S1"] }]);
  expect(() => groupingPayload({...op, groups: [...op.groups, {name:"B", values:[["L1","S1"]]}]}, op.columns)).toThrow(/Duplicate/);
});
