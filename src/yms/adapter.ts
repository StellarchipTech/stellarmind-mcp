import type { PortalSession } from "../browser/session.js";
import type { DateWindow } from "../core/types.js";

/**
 * YMSPro (Apexis) CP adapter. Every call goes through the documented web API the YMSPro pages use,
 * with the dedicated browser profile's session; no screen scraping.
 */
export type Rework = "All" | "Latest" | "First";

export interface YmsRow {
  [column: string]: string | number | null;
}

export interface YmsBin {
  bin: string;
  name: string;
  pass: boolean;
}

const CP = "/api/v1/prd/dashboard/cp";
const VIS = "/api/v1/prd/visEngine";

/** YMS takes local wall-clock times without a zone, e.g. 2026-12-01T00:00:00.000. */
export function ymsTime(day: string, endOfDay = false): string {
  return `${day}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}`;
}

/** Values YMS uses for "not recorded". */
export function isMissing(v: unknown): boolean {
  return v === null || v === undefined || v === "" || v === "*" || v === "NA" || v === "N/A";
}

export class YmsPro {
  constructor(readonly session: PortalSession) {}

  filter(product: string, stage: string, window: Pick<DateWindow, "start" | "end"> | null, rework: Rework = "All") {
    return {
      productFamily: product,
      testType: stage,
      lots: [],
      filterExtMap: { ProductFamily: [product], TestType: [stage], Lot: [] },
      yieldRange: "",
      mergeLevel: "TestProgram",
      rework,
      statisticMethod: "TestDie",
      advanceFilter: {},
      startTime: window ? ymsTime(window.start) : null,
      endTime: window ? ymsTime(window.end, true) : null,
      timeType: 1, // 1 = data (test) time
    };
  }

  private async candidates(field: "productFamily" | "testType", product?: string): Promise<string[]> {
    const r = await this.session.api<any>(`${CP}/getAllCandidates`, {
      query: { field },
      body: {
        field,
        usePrevious: false,
        preFilter: {},
        filter: {
          ...(product ? { productFamilys: [product], filterExtMap: { ProductFamily: [product] } } : { filterExtMap: {} }),
          dataTypes: [2],
          columns: [field],
          timeType: 1,
          startTime: null,
          endTime: null,
          rework: "Latest",
          mergeLevel: "TestProgram",
          statisticMethod: "TestDie",
        },
      },
    });
    return ((r.data ?? []) as any[]).flatMap((d) => (d?.column === field ? (d.candidates ?? []) : [])).map(String);
  }

  /** Product families with CP data visible to this account. */
  products(): Promise<string[]> {
    return this.candidates("productFamily");
  }

  /** CP stages (test types) recorded for a product. */
  stages(product: string): Promise<string[]> {
    return this.candidates("testType", product);
  }

  /** First and last test dates YMS reports for a product and stage in a window (null window = all time). */
  async dateRange(product: string, stage: string, window: Pick<DateWindow, "start" | "end"> | null): Promise<{ startDate: string | null; endDate: string | null }> {
    // This endpoint answers with the bare object, not the usual {code, data} envelope.
    const r = await this.session.api<any>(`${CP}/getDateRange`, { body: this.filter(product, stage, window, "Latest") });
    const d = r?.data ?? r;
    return { startDate: d?.startDate ?? null, endDate: d?.endDate ?? null };
  }

  /** Every wafer-test record (one row per test) for a product, stage and window, all columns. */
  async records(product: string, stage: string, window: Pick<DateWindow, "start" | "end">, rework: Rework = "All"): Promise<{ tableId: string; columns: string[]; rows: YmsRow[] }> {
    const t = await this.session.api<any>(`${VIS}/cp/getCpYieldTrendData`, { body: { ...this.filter(product, stage, window, rework), binType: 1 }, timeoutMs: 300_000 });
    const tableId = t.data?.tableID;
    if (!tableId) return { tableId: "", columns: [], rows: [] };
    const cols = await this.session.api<any>(`${VIS}/data/columnList/${tableId}`);
    const columns: string[] = (cols.data ?? []).map((c: any) => c.name);
    if (!columns.length) return { tableId, columns, rows: [] };
    const q = await this.session.api<any>(`${VIS}/data/query/${tableId}`, { body: { filters: [], columns }, timeoutMs: 300_000 });
    const cd: Record<string, unknown[]> = q.data?.columnData ?? {};
    const n = (cd[columns[0]] ?? []).length;
    for (const c of columns) {
      const len = (cd[c] ?? []).length;
      if (len !== n) throw new Error(`YMS returned ${len} values for ${c}, expected ${n}`);
    }
    const rows: YmsRow[] = [];
    for (let i = 0; i < n; i++) rows.push(Object.fromEntries(columns.map((c) => [c, (cd[c][i] ?? null) as string | number | null])));
    return { tableId, columns, rows };
  }

  /** Hard-bin legend (number, name, pass/fail) for a product and stage. */
  async binLegend(product: string, stage: string, window: Pick<DateWindow, "start" | "end"> | null): Promise<YmsBin[]> {
    const { yieldRange: _y, ...f } = this.filter(product, stage, window, "Latest");
    const r = await this.session.api<any>(`${CP}/checkBinlist`, { body: { filter: { dataType: "CP", ...f }, isSP: false, binType: 1, crossRequest: null } });
    return ((r.data ?? []) as any[]).map((b) => ({ bin: String(b.binNumber), name: String(b.binName ?? ""), pass: b.pass === true }));
  }
}

/**
 * Convert YMS rows to the canonical export columns. Bin rates and yield are recomputed from die
 * counts (HBIN_n# / TestDie × 100, PassDie / TestDie × 100); YMS's own fractions are checked
 * against them. Placeholders such as "*" become blanks so missing drilldown fields stay visible.
 */
export function canonicalFromYms(rows: YmsRow[]): { rows: Record<string, string | number | null>[]; maxYieldDiffPp: number } {
  let maxYieldDiffPp = 0;
  const out = rows.map((r) => {
    const testDie = Number(r.TestDie);
    const passDie = Number(r.PassDie);
    const yieldPct = testDie > 0 ? (passDie / testDie) * 100 : null;
    if (yieldPct !== null && r.HBinYield !== null && r.HBinYield !== undefined) maxYieldDiffPp = Math.max(maxYieldDiffPp, Math.abs(yieldPct - Number(r.HBinYield) * 100));
    const o: Record<string, string | number | null> = {
      ProductFamily: r.ProductFamily as string,
      TestType: r.TestType as string,
      LotID: r.LotID as string,
      WaferID: r.WaferID as string,
      WaferNo: r.WaferNo === null ? null : String(r.WaferNo),
      TestTime: r.TestTime as string,
      TestProgram: isMissing(r.TestProgram) ? null : (r.TestProgram as string),
      logID: String(r.logID),
      HBinYieldPct: yieldPct,
      YMSLowYieldFlag: r.LowYieldFlag === null || r.LowYieldFlag === undefined ? null : Number(r.LowYieldFlag),
      TestDie: testDie,
      PassDie: passDie,
    };
    for (const f of ["Tester", "TesterType", "Prober", "ProbeCard", "Facility"]) o[f] = isMissing(r[f]) ? null : String(r[f]);
    for (const [k, v] of Object.entries(r)) {
      const m = /^HBIN_(\d+)#$/.exec(k);
      if (m) o[`HBIN_${m[1]}_Pct`] = testDie > 0 && v !== null ? (Number(v) / testDie) * 100 : null;
    }
    return o;
  });
  return { rows: out, maxYieldDiffPp };
}
