import type { DatasetManifest } from "../core/dataset.js";
import { BIN_COLUMN, CANONICAL } from "../core/dataset.js";
import { DP_TYPE, type TableReader } from "./adapter.js";

export interface Check {
  name: string;
  pass: boolean;
  expected: unknown;
  actual: unknown;
  note?: string;
}

export interface TableVerification {
  ok: boolean;
  tableId: string;
  rows: number;
  columns: number;
  stageCounts: Record<string, number>;
  checks: Check[];
  mismatchedCells: number;
  comparedCells: number;
  firstMismatches: { row: number; column: string; expected: string; actual: unknown }[];
  spotChecks: { row: number; recordId: string; waferId: string; stage: string; columnsCompared: number; mismatches: number }[];
  dateTimeOffsetMinutes: number | null;
}

const NUMERIC = new Set([2, 3]);

function naiveUtcMs(s: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(s);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
}

/**
 * Compare a DataPro table with the export that was uploaded: row count, schema, types, stage counts,
 * flags and every cell (or key columns plus spot checks for very large tables).
 */
export async function verifyTable(
  dp: TableReader,
  ws: string,
  tableId: string,
  manifest: DatasetManifest,
  header: string[],
  rows: Record<string, string>[],
  spotRecordIds: string[] = [],
): Promise<TableVerification> {
  const checks: Check[] = [];
  const add = (name: string, expected: unknown, actual: unknown, pass: boolean, note?: string) => checks.push({ name, expected, actual, pass, note });

  const total = await dp.totalRows(ws, tableId);
  add("row_count", manifest.rows, total, total === manifest.rows);

  const cols = await dp.columns(ws, tableId);
  const names = cols.map((c) => c.name);
  add("column_count", header.length, names.length, names.length === header.length);
  const missing = header.filter((h) => !names.includes(h));
  const extra = names.filter((n) => !header.includes(n));
  add("column_names", "same names and order as the export", { missing, extra, sameOrder: missing.length === 0 && extra.length === 0 && names.every((n, i) => n === header[i]) }, missing.length === 0 && extra.length === 0);

  const typeOf = Object.fromEntries(cols.map((c) => [c.name, c.type]));
  const t = (n: string) => DP_TYPE[typeOf[n]] ?? String(typeOf[n]);
  add("WaferID_is_text", "String", t(CANONICAL.waferId), typeOf[CANONICAL.waferId] === 1);
  add("LotID_is_text", "String", t(CANONICAL.lotId), typeOf[CANONICAL.lotId] === 1);
  add("HBinYieldPct_is_numeric", "Double", t(CANONICAL.yieldPct), NUMERIC.has(typeOf[CANONICAL.yieldPct]));
  for (const f of [CANONICAL.ymsLowYieldFlag, CANONICAL.sourceScreenFlag]) {
    if (header.includes(f)) add(`${f}_survived_numeric`, "Integer", typeOf[f] ? t(f) : "missing", NUMERIC.has(typeOf[f]));
  }
  const nonNumericBins = header.filter((h) => BIN_COLUMN.test(h) && !NUMERIC.has(typeOf[h]));
  add("bin_columns_numeric", 0, nonNumericBins.length, nonNumericBins.length === 0, nonNumericBins.length ? `text-typed: ${nonNumericBins.slice(0, 8).join(", ")}` : undefined);

  // Values: full comparison when affordable, otherwise key columns.
  const fullCompare = total * header.length <= 2_000_000;
  const compareCols = fullCompare
    ? header.filter((h) => names.includes(h))
    : [CANONICAL.recordId, CANONICAL.stage, CANONICAL.lotId, CANONICAL.waferId, CANONICAL.yieldPct, CANONICAL.ymsLowYieldFlag, CANONICAL.sourceScreenFlag, CANONICAL.testTime].filter((h) => names.includes(h));
  const back = await dp.readColumns(ws, tableId, compareCols, Math.min(total, rows.length));

  // Stage counts and flag counts from DataPro's own values.
  const stageCounts: Record<string, number> = {};
  for (const s of back[CANONICAL.stage] ?? []) stageCounts[String(s)] = (stageCounts[String(s)] ?? 0) + 1;
  add("stage_counts", manifest.stageCounts, stageCounts, JSON.stringify(sortKeys(stageCounts)) === JSON.stringify(sortKeys(manifest.stageCounts)));
  for (const f of [CANONICAL.ymsLowYieldFlag, CANONICAL.sourceScreenFlag]) {
    if (!back[f]) continue;
    const exp = rows.filter((r) => r[f] === "1").length;
    const act = back[f].filter((v) => Number(v) === 1).length;
    add(`${f}_count`, exp, act, exp === act);
  }
  const ys = (back[CANONICAL.yieldPct] ?? []).map(Number);
  const ymin = Math.min(...ys);
  const ymax = Math.max(...ys);
  add("HBinYieldPct_scale_0_100", "0 ≤ yield ≤ 100 and max > 1", { min: ymin, max: ymax }, ymin >= 0 && ymax <= 100 && ymax > 1);

  // Cell-by-cell comparison in file order.
  const { mismatched, compared, firstMismatches, offset, offsetConsistent } = compareCells(back, rows, compareCols, typeOf);
  add(fullCompare ? "all_cells_match" : "key_cells_match", 0, mismatched, mismatched === 0, `${compared} cells compared`);
  if (offset !== null) add("TestTime_single_timezone_offset", "one constant offset", { offsetMinutes: offset / 60000, consistent: offsetConsistent }, offsetConsistent);

  // Spot checks: named records (e.g. the regression wafer) plus a deterministic sample.
  const rid = CANONICAL.recordId;
  const wanted = new Set(spotRecordIds);
  const sample = [0, Math.floor(rows.length / 3), Math.floor((2 * rows.length) / 3), rows.length - 1];
  const spotIdx = [...new Set([...rows.map((r, i) => (wanted.has(r[rid]) ? i : -1)).filter((i) => i >= 0), ...sample])];
  const spotCols = header.filter((h) => names.includes(h));
  const spotBack = fullCompare ? back : await readRowsByIndex(dp, ws, tableId, spotCols, spotIdx);
  const spotChecks = spotIdx.map((i) => {
    let mm = 0;
    for (const c of spotCols) {
      const exp = rows[i][c] ?? "";
      const act = fullCompare ? spotBack[c][i] : spotBack[c][spotIdx.indexOf(i)];
      const ok =
        typeOf[c] === 4 ? true : exp === "" ? act === null || act === "" : typeof act === "number" ? Math.abs(Number(exp) - act) <= 1e-9 * Math.max(1, Math.abs(Number(exp))) : String(act) === exp;
      if (!ok) mm++;
    }
    return { row: i, recordId: rows[i][rid], waferId: rows[i][CANONICAL.waferId], stage: rows[i][CANONICAL.stage], columnsCompared: spotCols.length, mismatches: mm };
  });
  add("spot_checks", "0 mismatches", spotChecks.reduce((a, s) => a + s.mismatches, 0), spotChecks.every((s) => s.mismatches === 0), `${spotChecks.length} rows × ${spotCols.length} columns`);

  return {
    ok: checks.every((c) => c.pass),
    tableId,
    rows: total,
    columns: names.length,
    stageCounts,
    checks,
    mismatchedCells: mismatched,
    comparedCells: compared,
    firstMismatches,
    spotChecks,
    dateTimeOffsetMinutes: offset === null ? null : offset / 60000,
  };
}

async function readRowsByIndex(dp: TableReader, ws: string, tableId: string, cols: string[], idx: number[]) {
  const out: Record<string, unknown[]> = Object.fromEntries(cols.map((c) => [c, []]));
  for (const i of idx) {
    const one = await dp.readRange(ws, tableId, cols, i, 1);
    for (const c of cols) out[c].push(one[c][0]);
  }
  return out;
}

/** Compare values read back from DataPro with the CSV text, column by column, in file order. */
export function compareCells(back: Record<string, unknown[]>, rows: Record<string, string>[], compareCols: string[], typeOf: Record<string, number>) {
  let mismatched = 0;
  let compared = 0;
  const firstMismatches: TableVerification["firstMismatches"] = [];
  let offset: number | null = null;
  let offsetConsistent = true;
  for (const c of compareCols) {
    const vals = back[c] ?? [];
    const isDate = typeOf[c] === 4;
    for (let i = 0; i < Math.min(rows.length, vals.length); i++) {
      const exp = rows[i][c] ?? "";
      const act = vals[i];
      compared++;
      let ok: boolean;
      if (isDate && typeof act === "number" && exp) {
        const off = act - naiveUtcMs(exp);
        if (offset === null) offset = off;
        ok = off === offset;
        if (!ok) offsetConsistent = false;
      } else if (exp === "") {
        ok = act === null || act === "" || act === undefined;
      } else if (typeof act === "number") {
        const e = Number(exp);
        ok = Number.isFinite(e) && Math.abs(e - act) <= 1e-9 * Math.max(1, Math.abs(e));
      } else {
        ok = String(act) === exp;
      }
      if (!ok) {
        mismatched++;
        if (firstMismatches.length < 10) firstMismatches.push({ row: i, column: c, expected: exp, actual: act });
      }
    }
  }
  return { mismatched, compared, firstMismatches, offset, offsetConsistent };
}

export interface CsvVerification {
  ok: boolean;
  tableId: string;
  rows: number;
  columns: number;
  checks: Check[];
  comparedCells: number;
  mismatchedCells: number;
  firstMismatches: TableVerification["firstMismatches"];
  dateTimeOffsetMinutes: number | null;
  columnTypes: Record<string, string>;
}

/**
 * Verify a DataPro table against any CSV it was loaded from: row count, column names and order, and
 * every cell (dates by one constant time-zone offset). Large files compare the first maxCells cells.
 */
export async function verifyCsvTable(dp: TableReader, ws: string, tableId: string, header: string[], rows: Record<string, string>[], maxCells = 2_000_000): Promise<CsvVerification> {
  const checks: Check[] = [];
  const add = (name: string, expected: unknown, actual: unknown, pass: boolean, note?: string) => checks.push({ name, expected, actual, pass, note });
  const total = await dp.totalRows(ws, tableId);
  add("row_count", rows.length, total, total === rows.length);
  const cols = await dp.columns(ws, tableId);
  const names = cols.map((c) => c.name);
  const missing = header.filter((h) => !names.includes(h));
  const extra = names.filter((n) => !header.includes(n));
  add("column_names", "same names and order as the file", { missing, extra }, missing.length === 0 && extra.length === 0 && names.every((n, i) => n === header[i]));
  const typeOf = Object.fromEntries(cols.map((c) => [c.name, c.type]));
  const compareCols = header.filter((h) => names.includes(h));
  const nRows = Math.min(total, rows.length, Math.max(1, Math.floor(maxCells / Math.max(1, compareCols.length))));
  const back = await dp.readColumns(ws, tableId, compareCols, nRows);
  const cmp = compareCells(back, rows.slice(0, nRows), compareCols, typeOf);
  add(nRows === rows.length ? "all_cells_match" : "leading_cells_match", 0, cmp.mismatched, cmp.mismatched === 0, `${cmp.compared} cells compared${nRows < rows.length ? ` (first ${nRows} of ${rows.length} rows)` : ""}`);
  if (cmp.offset !== null) add("datetime_single_offset", "one constant offset", { offsetMinutes: cmp.offset / 60000, consistent: cmp.offsetConsistent }, cmp.offsetConsistent);
  return {
    ok: checks.every((c) => c.pass),
    tableId,
    rows: total,
    columns: names.length,
    checks,
    comparedCells: cmp.compared,
    mismatchedCells: cmp.mismatched,
    firstMismatches: cmp.firstMismatches,
    dateTimeOffsetMinutes: cmp.offset === null ? null : cmp.offset / 60000,
    columnTypes: Object.fromEntries(cols.map((c) => [c.name, DP_TYPE[c.type] ?? String(c.type)])),
  };
}

function sortKeys(o: Record<string, number>) {
  return Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
}
