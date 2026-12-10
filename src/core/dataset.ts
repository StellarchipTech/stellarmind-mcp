import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "csv-parse/sync";
import { dataDir } from "../config.js";
import { EQUIPMENT_FIELDS, type WaferTest } from "./types.js";

/**
 * Canonical export format: one row per wafer-test record. It is the file that goes to DataPro,
 * so DataPro receives every in-scope record (low wafers and their comparison group alike).
 */
export const CANONICAL = {
  recordId: "logID",
  productFamily: "ProductFamily",
  stage: "TestType",
  lotId: "LotID",
  waferId: "WaferID",
  waferNo: "WaferNo",
  testTime: "TestTime",
  testProgram: "TestProgram",
  yieldPct: "HBinYieldPct",
  ymsLowYieldFlag: "YMSLowYieldFlag",
  sourceScreenFlag: "BelowStageP05",
} as const;
export const BIN_COLUMN = /^HBIN_(\d+)_Pct$/;
/** Columns that must stay text in any downstream tool even when they look numeric. */
export const TEXT_COLUMNS = new Set(["LotID", "WaferID", "WaferNo", "logID", "ProductFamily", "TestType", "TestProgram", "Tester", "Prober", "ProbeCard", "Facility", "TesterType"]);

export type ColumnType = "text" | "integer" | "number" | "datetime";

export interface DatasetManifest {
  datasetId: string;
  sha256: string;
  bytes: number;
  rows: number;
  columns: { name: string; type: ColumnType }[];
  stageCounts: Record<string, number>;
  uniqueWafers: Record<string, number>;
  lots: number;
  coverage: { firstTestTime: string | null; lastTestTime: string | null };
  source: {
    kind: "yms_api" | "yms_export_file";
    environment?: string;
    file?: string;
    query?: unknown;
    note?: string;
  };
  product: string;
  filters: Record<string, unknown>;
  retestPolicy: string;
  yieldDefinition: string;
  createdAt: string;
}

export function sha256(buf: Buffer | string): string {
  return createHash("sha256").update(buf).digest("hex");
}

export function datasetDir(id: string): string {
  return join(dataDir(), "datasets", id);
}

export function parseCsv(text: string): { header: string[]; rows: Record<string, string>[] } {
  const rows = parse(text, { columns: true, skip_empty_lines: true, bom: true, relax_column_count: false }) as Record<string, string>[];
  const header = (parse(text.split(/\r?\n/, 1)[0], { bom: true }) as string[][])[0];
  return { header, rows };
}

function inferType(name: string, values: string[]): ColumnType {
  if (TEXT_COLUMNS.has(name)) return "text";
  const nonEmpty = values.filter((v) => v !== "");
  if (!nonEmpty.length) return "number"; // an all-empty bin column is still a numeric measure
  if (nonEmpty.every((v) => /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(v))) return "datetime";
  if (nonEmpty.every((v) => /^-?\d+$/.test(v))) return "integer";
  if (nonEmpty.every((v) => /^-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(v))) return "number";
  return "text";
}

export function toRecords(rows: Record<string, string>[]): WaferTest[] {
  return rows.map((r) => {
    const bins: Record<string, number> = {};
    for (const [k, v] of Object.entries(r)) {
      const m = BIN_COLUMN.exec(k);
      if (m) bins[m[1]] = v === "" ? 0 : Number(v);
    }
    const equipment: WaferTest["equipment"] = {};
    for (const f of EQUIPMENT_FIELDS) if (r[f]) equipment[f] = r[f];
    const num = (v: string | undefined) => (v === undefined || v === "" ? null : Number(v));
    return {
      recordId: r[CANONICAL.recordId],
      productFamily: r[CANONICAL.productFamily],
      stage: r[CANONICAL.stage],
      lotId: r[CANONICAL.lotId],
      waferId: r[CANONICAL.waferId],
      waferNo: r[CANONICAL.waferNo],
      testTime: r[CANONICAL.testTime],
      testProgram: r[CANONICAL.testProgram] || null,
      yieldPct: Number(r[CANONICAL.yieldPct]),
      ymsLowYieldFlag: num(r[CANONICAL.ymsLowYieldFlag]),
      sourceScreenFlag: num(r[CANONICAL.sourceScreenFlag]),
      bins,
      equipment,
    };
  });
}

export function describe(header: string[], rows: Record<string, string>[]) {
  const columns = header.map((name) => ({ name, type: inferType(name, rows.map((r) => r[name] ?? "")) }));
  const stageCounts: Record<string, number> = {};
  const wafers: Record<string, Set<string>> = {};
  for (const r of rows) {
    const s = r[CANONICAL.stage];
    stageCounts[s] = (stageCounts[s] ?? 0) + 1;
    (wafers[s] ??= new Set()).add(r[CANONICAL.waferId]);
  }
  const times = rows.map((r) => r[CANONICAL.testTime]).filter(Boolean).sort();
  return {
    columns,
    stageCounts,
    uniqueWafers: Object.fromEntries(Object.entries(wafers).map(([k, v]) => [k, v.size])),
    lots: new Set(rows.map((r) => r[CANONICAL.lotId])).size,
    coverage: { firstTestTime: times[0] ?? null, lastTestTime: times.at(-1) ?? null },
  };
}

/**
 * Store an export (exact bytes) under a content-derived ID. Re-registering identical bytes returns
 * the same dataset, which is what lets datapro_import detect a retry of an earlier upload.
 */
export function saveDataset(
  csvBytes: Buffer,
  meta: Pick<DatasetManifest, "source" | "product" | "filters" | "retestPolicy" | "yieldDefinition">,
): DatasetManifest {
  const hash = sha256(csvBytes);
  const datasetId = `ds_${hash.slice(0, 12)}`;
  const dir = datasetDir(datasetId);
  const manifestPath = join(dir, "manifest.json");
  if (existsSync(manifestPath)) return JSON.parse(readFileSync(manifestPath, "utf8"));
  const { header, rows } = parseCsv(csvBytes.toString("utf8"));
  const manifest: DatasetManifest = {
    datasetId,
    sha256: hash,
    bytes: csvBytes.length,
    rows: rows.length,
    ...describe(header, rows),
    ...meta,
    createdAt: new Date().toISOString(),
  };
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "export.csv"), csvBytes);
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return manifest;
}

export function loadDataset(datasetId: string): { manifest: DatasetManifest; records: WaferTest[]; rows: Record<string, string>[]; header: string[]; csvPath: string } {
  const dir = datasetDir(datasetId);
  const manifestPath = join(dir, "manifest.json");
  if (!existsSync(manifestPath)) throw new Error(`Unknown dataset_id ${datasetId}`);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as DatasetManifest;
  const csvPath = join(dir, "export.csv");
  const bytes = readFileSync(csvPath);
  if (sha256(bytes) !== manifest.sha256) throw new Error(`Dataset ${datasetId} export.csv no longer matches its checksum`);
  const { header, rows } = parseCsv(bytes.toString("utf8"));
  return { manifest, records: toRecords(rows), rows, header, csvPath };
}

/** Write rows in canonical column order (fixed columns, die counts, equipment, then bins in numeric order). */
export function toCanonicalCsv(rows: Record<string, string | number | null>[]): Buffer {
  const fixed = Object.values(CANONICAL) as string[];
  const present = new Set(rows.flatMap((r) => Object.keys(r)));
  const equipment = EQUIPMENT_FIELDS.filter((f) => f !== "TestProgram" && present.has(f));
  const bins = [...present].filter((k) => BIN_COLUMN.test(k)).sort((a, b) => Number(BIN_COLUMN.exec(a)![1]) - Number(BIN_COLUMN.exec(b)![1]));
  const counts = ["TestDie", "PassDie"].filter((c) => present.has(c));
  const header = [...fixed.filter((f) => present.has(f)), ...counts, ...equipment, ...bins];
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [header.join(","), ...rows.map((r) => header.map((h) => esc(r[h])).join(","))];
  return Buffer.from(lines.join("\n") + "\n", "utf8");
}
