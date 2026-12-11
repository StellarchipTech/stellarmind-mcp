import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import { afterEach, expect, it, vi } from "vitest";
import { dashboardBlocks, matchSheet, type DashboardSource } from "../src/desktop/dashboard.js";
import type { Desktop } from "../src/desktop/data.js";
import { exportPpt, inspectExport } from "../src/desktop/ppt.js";

const refs = [{ id: "1", name: "Scatter", chart: "scatter", type: 104, active: false }];
const sources: DashboardSource[] = [
  { kind: "sheet", id: "1", name: "Scatter", type: 104 },
  { kind: "table", id: "2", name: "Lots" },
  { kind: "table", id: "3", name: "Tests" },
];
it("uses distinct DataPro block IDs and fits the last grid row to the canvas", () => {
  const [a,b,c] = dashboardBlocks(sources, "grid");
  expect(a).toMatchObject({ key: "1", name: "Scatter", chartType: 104, width: 16, height: 16, top: 0, left: 0 });
  expect(b).toMatchObject({ key: "2", tableName: "Lots", left: 16 });
  expect(c).toMatchObject({ key: "3", width: 32, top: 16, left: 0 });
  expect(new Set([a.id,b.id,c.id]).size).toBe(3);
  expect(dashboardBlocks(sources, "stacked")[2].width).toBe(32);
  expect(dashboardBlocks(sources, "side_by_side")[2].height).toBe(32);
});
it("rejects repeated blocks and resolves ambiguous sheet names only by ID", () => {
  expect(() => dashboardBlocks([sources[0], sources[0]], "grid")).toThrow(/distinct/);
  const list = [...refs, { ...refs[0], id: "2" }];
  expect(() => matchSheet(list, "scatter")).toThrow(/Ambiguous/);
  expect(matchSheet(list, "2").id).toBe("2");
});

const temp: string[] = [];
afterEach(async () => { for (const dir of temp.splice(0)) await rm(dir, { recursive: true, force: true }); });
async function outPath() {
  const dir = await mkdtemp(join(tmpdir(), "dp-ppt-test-"));
  temp.push(dir);
  return join(dir, "report.pptx");
}
async function pptBytes() {
  const archive = new JSZip();
  archive.file("ppt/presentation.xml", "<p:presentation/>");
  archive.file("ppt/slides/slide1.xml", "<p:sld/>");
  return archive.generateAsync({ type: "nodebuffer" });
}
function mockApp(generate: (path: string) => Promise<void>) {
  return { run: vi.fn(async (_body, arg) => arg?.filename ? generate(arg.filename) : refs) } as unknown as Desktop;
}
it("publishes a verified deck with the count read from the archive", async () => {
  const path = await outPath(), bytes = await pptBytes();
  const result = await exportPpt(mockApp(staged => writeFile(staged, bytes)), { sheets: ["Scatter"], path });
  expect(result).toMatchObject({ status: "ok", slide_count: 1, sheet_count: 1, bytes: bytes.length });
  expect(await readFile(path)).toEqual(bytes);
});
it("preserves a destination that appears during native export", async () => {
  const path = await outPath(), bytes = await pptBytes();
  const result = await exportPpt(mockApp(async staged => {
    await writeFile(staged, bytes);
    await writeFile(path, "another writer");
  }), { path, sheets: ["1"] });
  expect(result.status).toBe("file_exists");
  expect(await readFile(path, "utf8")).toBe("another writer");
});
it("retains an existing deck on validation failure even after overwrite approval", async () => {
  const path = await outPath();
  await writeFile(path, "existing deck");
  await expect(exportPpt(mockApp(staged => writeFile(staged, "broken")), { path, sheets: ["Scatter"], overwrite: true })).rejects.toThrow();
  expect(await readFile(path, "utf8")).toBe("existing deck");
  await expect(inspectExport(await new JSZip().generateAsync({ type: "nodebuffer" }))).rejects.toThrow(/without PowerPoint slides/);
});
