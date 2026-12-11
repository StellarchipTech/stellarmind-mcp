import { expect, it } from "vitest";
import { scriptInputValue, scriptOutputNames } from "../src/desktop/scripts.js";

it("resolves script output parameters without overwriting another table or alias", () => {
  const spec = [{ name: "a", table: "First" }, { name: "b", table: "Second" }];
  const tables = [{ id: "t", name: "Lot", alias: "Wafer" }];
  expect(scriptOutputNames(spec, { b: "Scores" }, tables).map((p) => p.value)).toEqual(["First", "Scores"]);
  expect(() => scriptOutputNames(spec, { a: "wafer" }, tables)).toThrow(/already exists/);
  expect(() => scriptOutputNames(spec, { b: "FIRST" }, tables)).toThrow(/Duplicate/);
  expect(() => scriptOutputNames(spec, { extra: "New" }, tables)).toThrow(/Unknown/);
});

it("resolves table inputs to DataPro ids and checks typed scalar inputs", async () => {
  const tables = [{ name: "Lot", id: "a" }, { name: "Lot", id: "b" }];
  await expect(scriptInputValue({ name: "data", type: "table", value: "b" }, tables)).resolves.toMatchObject({ tableId: "b", value: "Lot" });
  await expect(scriptInputValue({ name: "data", type: "table", value: "Lot" }, tables)).rejects.toThrow(/ambiguous/);
  await expect(scriptInputValue({ name: "n", type: "integer", value: "3" }, tables)).resolves.toMatchObject({ value: 3 });
  await expect(scriptInputValue({ name: "n", type: "integer", value: 0.5 }, tables)).rejects.toThrow(/Expected integer/);
  await expect(scriptInputValue({ name: "n", type: "number", value: " " }, tables)).rejects.toThrow(/Expected number/);
});
