import { binInfo, binLabel, CATEGORY_HYPOTHESES, isPassBin } from "./products.js";
import { mean, median, round } from "./stats.js";
import type { EquipmentField, ProductDefinition, WaferTest } from "./types.js";

export interface ExcessBin {
  bin: string;
  label: string;
  category: string;
  waferPct: number;
  peerMeanPct: number;
  peerMedianPct: number;
  peerMaxPct: number;
  excessPp: number;
  exceedsPeerMax: boolean;
}

export interface Finding {
  observedLoss: string;
  suspectedCause: string;
  evidenceNeeded: string[];
  status: "suspected";
}

export interface WaferInvestigation {
  recordId: string;
  waferId: string;
  lotId: string;
  stage: string;
  testTime: string;
  testProgram: string | null;
  yieldPct: number;
  peerGroup: {
    definition: string;
    records: number;
    uniqueWafers: number;
    meanYieldPct: number | null;
    medianYieldPct: number | null;
    minYieldPct: number | null;
    maxYieldPct: number | null;
  };
  gapToPeersPp: number | null;
  excessBins: ExcessBin[];
  topExcessSumPp: number;
  lotContext: { otherLowRecords: { recordId: string; waferId: string; yieldPct: number }[] };
  evidence: {
    available: { field: string; value: string; peersSameValue: number | null }[];
    gaps: string[];
  };
  findings: Finding[];
}

const DRILLDOWN_FIELDS: { field: EquipmentField | "WaferMap"; label: string }[] = [
  { field: "WaferMap", label: "wafer bin map" },
  { field: "ProbeSite", label: "probe site" },
  { field: "Tester", label: "tester" },
  { field: "Prober", label: "prober" },
  { field: "ProbeCard", label: "probe card" },
  { field: "TestProgram", label: "test program" },
];

/**
 * Compare one wafer-test record with the other wafers of the same lot and stage, and rank fail
 * bins by excess percentage points (wafer % of tested die minus peer mean %).
 */
export function investigateRecord(
  target: WaferTest,
  scope: WaferTest[],
  def: ProductDefinition,
  opts: { topBins?: number; minExcessPp?: number; lowYieldThresholdPct?: number | null; mapsAvailable?: boolean } = {},
): WaferInvestigation {
  const peers = scope.filter((r) => r.stage === target.stage && r.lotId === target.lotId && r.waferId !== target.waferId);
  const py = peers.map((p) => p.yieldPct);
  const bins = new Set([...Object.keys(target.bins), ...peers.flatMap((p) => Object.keys(p.bins))]);
  const excess: ExcessBin[] = [];
  for (const bin of bins) {
    if (isPassBin(def, bin)) continue;
    const w = target.bins[bin] ?? 0;
    const pv = peers.map((p) => p.bins[bin] ?? 0);
    const pm = pv.length ? mean(pv) : 0;
    excess.push({
      bin,
      label: binLabel(def, bin),
      category: binInfo(def, bin).category ?? "other",
      waferPct: round(w, 4),
      peerMeanPct: round(pm, 4),
      peerMedianPct: round(pv.length ? median(pv) : 0, 4),
      peerMaxPct: round(pv.length ? Math.max(...pv) : 0, 4),
      excessPp: round(w - pm, 4),
      exceedsPeerMax: pv.length > 0 && w > Math.max(...pv),
    });
  }
  excess.sort((a, b) => b.excessPp - a.excessPp || Number(a.bin) - Number(b.bin));
  const top = excess.filter((e) => e.excessPp >= (opts.minExcessPp ?? 0.5)).slice(0, opts.topBins ?? 5);

  // Evidence: which drilldown fields exist for this record, and whether peers share the value.
  const available: WaferInvestigation["evidence"]["available"] = [];
  const gaps: string[] = [];
  for (const { field, label } of DRILLDOWN_FIELDS) {
    if (field === "WaferMap") {
      if (!opts.mapsAvailable) gaps.push(`${label}: not retrieved for this record`);
      continue;
    }
    const v = field === "TestProgram" ? target.testProgram ?? undefined : target.equipment[field];
    if (v) {
      const same = peers.filter((p) => (field === "TestProgram" ? p.testProgram : p.equipment[field]) === v).length;
      available.push({ field, value: v, peersSameValue: same });
    } else {
      gaps.push(`${label}: not present in the dataset`);
    }
  }

  const findings: Finding[] = [];
  const byCategory = new Map<string, ExcessBin[]>();
  for (const e of top) (byCategory.get(e.category) ?? byCategory.set(e.category, []).get(e.category)!).push(e);
  for (const [category, list] of byCategory) {
    const h = CATEGORY_HYPOTHESES[category] ?? CATEGORY_HYPOTHESES.other;
    const sharedEquip = available.filter((a) => a.field !== "TestProgram" && a.peersSameValue === peers.length && peers.length > 0);
    const equipNote = sharedEquip.length
      ? ` Peers share the same ${sharedEquip.map((a) => a.field).join(", ")}, so those alone do not separate this wafer.`
      : "";
    findings.push({
      observedLoss: list
        .map((e) => `${e.label}: ${e.waferPct.toFixed(2)}% of tested die vs ${e.peerMeanPct.toFixed(2)}% peer mean (+${e.excessPp.toFixed(2)} pp${e.exceedsPeerMax ? ", above every peer" : ""})`)
        .join("; "),
      suspectedCause: h.suspected + equipNote,
      evidenceNeeded: [...h.confirmWith, ...gaps.filter((g) => !g.startsWith("test program")).map((g) => `Retrieve ${g.split(":")[0]}`)],
      status: "suspected",
    });
  }

  const thr = opts.lowYieldThresholdPct;
  const otherLow = scope
    .filter((r) => r.stage === target.stage && r.lotId === target.lotId && r.recordId !== target.recordId && (thr != null ? r.yieldPct < thr : r.ymsLowYieldFlag === 1))
    .sort((a, b) => a.yieldPct - b.yieldPct)
    .slice(0, 5)
    .map((r) => ({ recordId: r.recordId, waferId: r.waferId, yieldPct: round(r.yieldPct, 2) }));

  return {
    recordId: target.recordId,
    waferId: target.waferId,
    lotId: target.lotId,
    stage: target.stage,
    testTime: target.testTime,
    testProgram: target.testProgram,
    yieldPct: round(target.yieldPct, 4),
    peerGroup: {
      definition: `Other wafers of lot ${target.lotId} at ${target.stage} in the investigated scope (all their records under the run's retest policy).`,
      records: peers.length,
      uniqueWafers: new Set(peers.map((p) => p.waferId)).size,
      meanYieldPct: py.length ? round(mean(py), 4) : null,
      medianYieldPct: py.length ? round(median(py), 4) : null,
      minYieldPct: py.length ? round(Math.min(...py), 4) : null,
      maxYieldPct: py.length ? round(Math.max(...py), 4) : null,
    },
    gapToPeersPp: py.length ? round(target.yieldPct - mean(py), 4) : null,
    excessBins: top,
    topExcessSumPp: round(top.reduce((a, e) => a + e.excessPp, 0), 4),
    lotContext: { otherLowRecords: otherLow },
    evidence: { available, gaps },
    findings,
  };
}
