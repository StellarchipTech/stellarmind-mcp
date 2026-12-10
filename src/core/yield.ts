import { addDays, mean, quantile, round, weekStart } from "./stats.js";
import type { DateWindow, RetestPolicy, WaferTest } from "./types.js";

export const YIELD_DEFINITION =
  "Hard-bin yield per wafer-test record = PassDie / TestDie × 100, where pass dies are those in the product's pass bins. " +
  "Weekly and period yields are unweighted means of record yields (each wafer-test record counts once); weeks start Monday.";

export type ScreenSpec =
  | { type: "p05_prior_baseline"; baselineDays: number; minBaseline: number }
  | { type: "p05_in_window"; minBaseline: number };

export const DEFAULT_SCREEN: ScreenSpec = { type: "p05_prior_baseline", baselineDays: 90, minBaseline: 30 };

export function retestPolicyText(p: RetestPolicy): string {
  switch (p) {
    case "all_records":
      return "All wafer-test records are kept; a retested wafer contributes one record per test (record IDs keep them distinct).";
    case "latest_per_wafer_stage":
      return "Only the latest test of each wafer at each stage is kept.";
    case "first_per_wafer_stage":
      return "Only the first test of each wafer at each stage is kept.";
  }
}

export function applyRetestPolicy(records: WaferTest[], policy: RetestPolicy): WaferTest[] {
  if (policy === "all_records") return records;
  const isLater = (a: WaferTest, b: WaferTest) => a.testTime > b.testTime || (a.testTime === b.testTime && a.recordId > b.recordId);
  const keep = new Map<string, WaferTest>();
  for (const r of records) {
    const k = `${r.stage}|${r.waferId}`;
    const cur = keep.get(k);
    if (!cur || (policy === "latest_per_wafer_stage" ? isLater(r, cur) : isLater(cur, r))) keep.set(k, r);
  }
  return [...keep.values()];
}

export function inWindow(r: WaferTest, w: Pick<DateWindow, "start" | "end">): boolean {
  const d = r.testTime.slice(0, 10);
  return d >= w.start && d <= w.end;
}

/** Local calendar date (YYYY-MM-DD) on this machine, which is how YMS stores test times. */
export function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function lastNDays(n: number, today = new Date()): DateWindow {
  const end = localDate(today);
  return { start: addDays(end, -(n - 1)), end, basis: "test_time" };
}

export interface StageYield {
  stage: string;
  tests: number;
  uniqueWafers: number;
  lots: number;
  meanYieldPct: number | null;
  coverage: { first: string | null; last: string | null };
  weekly: { weekStart: string; weekEnd: string; partial: boolean; tests: number; uniqueWafers: number; meanYieldPct: number }[];
  screen: {
    type: ScreenSpec["type"];
    description: string;
    baseline: { start: string | null; end: string | null; records: number };
    thresholdPct: number | null;
    status: "ok" | "insufficient_baseline";
    belowThreshold: number;
  };
  ymsLowYieldFlagged: number;
}

export interface Candidate {
  rank: number;
  recordId: string;
  waferId: string;
  lotId: string;
  stage: string;
  testTime: string;
  yieldPct: number;
  ymsLowYieldFlag: number | null;
  belowScreen: boolean | null;
  lotPeerMeanPct: number | null;
  lotPeerRecords: number;
  gapToPeersPp: number | null;
}

export interface YieldResult {
  window: DateWindow;
  status: "ok" | "no_recent_tests";
  message?: string;
  latestPopulatedWindow?: DateWindow & { firstTestTime: string; lastTestTime: string };
  yieldDefinition: string;
  retestPolicy: { policy: RetestPolicy; text: string };
  stages: StageYield[];
  candidates: Candidate[];
  /** Lowest-yield records per stage in the window, whether or not anything flagged them. */
  lowest: Candidate[];
}

function stageScreen(all: WaferTest[], windowRecs: WaferTest[], window: DateWindow, spec: ScreenSpec) {
  let baseline: WaferTest[];
  let bStart: string | null;
  let bEnd: string | null;
  let description: string;
  if (spec.type === "p05_prior_baseline") {
    bStart = addDays(window.start, -spec.baselineDays);
    bEnd = addDays(window.start, -1);
    baseline = all.filter((r) => inWindow(r, { start: bStart!, end: bEnd! }));
    description = `Analytical screen: strictly below the ${spec.baselineDays}-day prior, stage-specific empirical 5th percentile (linear interpolation). Not a product specification.`;
  } else {
    baseline = windowRecs;
    bStart = window.start;
    bEnd = window.end;
    description = "Analytical screen: strictly below the stage-specific empirical 5th percentile of the selected window itself (linear interpolation). Not a product specification.";
  }
  const ok = baseline.length >= spec.minBaseline;
  const threshold = ok ? quantile(baseline.map((r) => r.yieldPct), 0.05) : null;
  return {
    type: spec.type,
    description: ok ? description : `${description} Baseline has ${baseline.length} records (< ${spec.minBaseline}); no threshold was set.`,
    baseline: { start: bStart, end: bEnd, records: baseline.length },
    thresholdPct: threshold === null ? null : round(threshold, 4),
    status: ok ? ("ok" as const) : ("insufficient_baseline" as const),
    threshold,
  };
}

export function computeYield(
  records: WaferTest[],
  opts: { stages: string[]; window: DateWindow; retestPolicy: RetestPolicy; screen?: ScreenSpec; maxCandidates?: number },
): YieldResult {
  const screen = opts.screen ?? DEFAULT_SCREEN;
  const policyRecs = applyRetestPolicy(records.filter((r) => opts.stages.includes(r.stage)), opts.retestPolicy);
  const windowRecs = policyRecs.filter((r) => inWindow(r, opts.window));
  const base = {
    window: opts.window,
    yieldDefinition: YIELD_DEFINITION,
    retestPolicy: { policy: opts.retestPolicy, text: retestPolicyText(opts.retestPolicy) },
  };

  if (!windowRecs.length) {
    const last = policyRecs.map((r) => r.testTime).sort().at(-1);
    let latest: YieldResult["latestPopulatedWindow"];
    if (last) {
      const days = Math.round((Date.parse(opts.window.end) - Date.parse(opts.window.start)) / 86400000) + 1;
      const end = last.slice(0, 10);
      const start = addDays(end, -(days - 1));
      const inLatest = policyRecs.filter((r) => inWindow(r, { start, end })).map((r) => r.testTime).sort();
      latest = { start, end, basis: "test_time", firstTestTime: inLatest[0], lastTestTime: inLatest.at(-1)! };
    }
    return {
      ...base,
      status: "no_recent_tests",
      message: last
        ? `No ${opts.stages.join("/")} tests between ${opts.window.start} and ${opts.window.end}. The latest populated period of the same length is ${latest!.start} to ${latest!.end} (tests from ${latest!.firstTestTime} to ${latest!.lastTestTime}).`
        : `No ${opts.stages.join("/")} tests in this dataset.`,
      latestPopulatedWindow: latest,
      stages: [],
      candidates: [],
      lowest: [],
    };
  }

  const stages: StageYield[] = [];
  const below = new Map<string, boolean | null>();
  for (const stage of opts.stages) {
    const recs = windowRecs.filter((r) => r.stage === stage);
    const allStage = policyRecs.filter((r) => r.stage === stage);
    const sc = stageScreen(allStage, recs, opts.window, screen);
    for (const r of recs) below.set(r.recordId, sc.threshold === null ? null : r.yieldPct < sc.threshold);
    const weeks = new Map<string, WaferTest[]>();
    for (const r of recs) {
      const w = weekStart(r.testTime);
      (weeks.get(w) ?? weeks.set(w, []).get(w)!).push(r);
    }
    const times = recs.map((r) => r.testTime).sort();
    stages.push({
      stage,
      tests: recs.length,
      uniqueWafers: new Set(recs.map((r) => r.waferId)).size,
      lots: new Set(recs.map((r) => r.lotId)).size,
      meanYieldPct: recs.length ? round(mean(recs.map((r) => r.yieldPct)), 4) : null,
      coverage: { first: times[0] ?? null, last: times.at(-1) ?? null },
      weekly: [...weeks.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([ws, rs]) => {
          const we = addDays(ws, 6);
          return {
            weekStart: ws,
            weekEnd: we,
            partial: ws < opts.window.start || we > opts.window.end,
            tests: rs.length,
            uniqueWafers: new Set(rs.map((r) => r.waferId)).size,
            meanYieldPct: round(mean(rs.map((r) => r.yieldPct)), 4),
          };
        }),
      screen: {
        type: sc.type,
        description: sc.description,
        baseline: sc.baseline,
        thresholdPct: sc.thresholdPct,
        status: sc.status,
        belowThreshold: recs.filter((r) => below.get(r.recordId)).length,
      },
      ymsLowYieldFlagged: recs.filter((r) => r.ymsLowYieldFlag === 1).length,
    });
  }

  const describe = (r: WaferTest, i: number): Candidate => {
    const peers = windowRecs.filter((p) => p.stage === r.stage && p.lotId === r.lotId && p.waferId !== r.waferId);
    const pm = peers.length ? mean(peers.map((p) => p.yieldPct)) : null;
    return {
      rank: i + 1,
      recordId: r.recordId,
      waferId: r.waferId,
      lotId: r.lotId,
      stage: r.stage,
      testTime: r.testTime,
      yieldPct: round(r.yieldPct, 4),
      ymsLowYieldFlag: r.ymsLowYieldFlag,
      belowScreen: below.get(r.recordId) ?? null,
      lotPeerMeanPct: pm === null ? null : round(pm, 4),
      lotPeerRecords: peers.length,
      gapToPeersPp: pm === null ? null : round(r.yieldPct - pm, 4),
    };
  };
  const byYield = (a: WaferTest, b: WaferTest) => a.yieldPct - b.yieldPct || a.recordId.localeCompare(b.recordId);
  const flagged = windowRecs.filter((r) => r.ymsLowYieldFlag === 1 || below.get(r.recordId) === true);
  const candidates = flagged.sort(byYield).slice(0, opts.maxCandidates ?? 20).map(describe);
  const lowest = opts.stages.flatMap((stage) => windowRecs.filter((r) => r.stage === stage).sort(byYield).slice(0, 5).map(describe));

  return { ...base, status: "ok", stages, candidates, lowest };
}
