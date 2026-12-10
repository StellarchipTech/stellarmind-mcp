import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import JSZip from "jszip";
import pptxgenImport from "pptxgenjs";
import type { PresetGroup } from "../datapro/analyze.js";
import type { RunRecord } from "../core/runs.js";

// pptxgenjs ships CJS-style typings; at runtime the ESM build default-exports the class.
const PptxGen: new () => any = ((pptxgenImport as any).default ?? pptxgenImport) as any;

/**
 * A deck rendered only from a run's verified record (run.json). The caller chooses which sections
 * to include, in which order; each section is one slide. Every number on a slide is formatted here
 * from that record (the model never types figures into the deck) and is checked after writing.
 */

// ---------------------------------------------------------------------------------------------
// Section catalogue
// ---------------------------------------------------------------------------------------------

export type DataProSource = "web" | "desktop";

export const SECTIONS = {
  title: { title: "Title and scope", needs: "yield (yms_get_yield)", options: [] as string[] },
  trend: { title: "Yield trend by stage, record counts and low-yield signals", needs: "yield (yms_get_yield)", options: [] },
  lowest_records: { title: "Lowest-yield wafer-test records and their gap to lot peers", needs: "yield (yms_get_yield)", options: [] },
  wafer_detail: { title: "One investigated wafer vs its lot peers: excess fail bins and drilldown evidence", needs: "investigation (yms_investigate_wafers)", options: ["record_id"] },
  datapro_comparison: {
    title: "DataPro comparison of the investigated wafer with its peers, with import verification",
    needs: "verified DataPro import and cross-checked fail_bins_vs_lot_peers analysis (DataPro Web or DataPro Desktop)",
    options: ["record_id", "source"],
  },
  findings: { title: "Observed loss, suspected cause (not confirmed) and next checks", needs: "investigation (yms_investigate_wafers)", options: ["record_id"] },
} as const;

export type SectionName = keyof typeof SECTIONS;
export const SECTION_NAMES = Object.keys(SECTIONS) as SectionName[];

export interface SectionRequest {
  section: SectionName;
  /** Investigated record for wafer_detail / datapro_comparison / findings; default the first investigated. */
  record_id?: string;
  /** DataPro source for datapro_comparison; default the most recent verified one. */
  source?: DataProSource;
}

interface DataProRecord {
  source: DataProSource;
  label: string;
  imp: any;
  analysis: any;
}

/** Verified import plus cross-checked peer analysis per DataPro source, newest analysis first. */
function dataproRecords(run: RunRecord): DataProRecord[] {
  const out: (DataProRecord & { at: string })[] = [];
  const pick = (block: any, source: DataProSource, label: string) => {
    if (!block?.import?.verification?.ok) return;
    const an = [...(block.analyses ?? [])].reverse().find((a: any) => a.spec?.preset === "fail_bins_vs_lot_peers" && a.crossCheck?.ok);
    if (an) out.push({ source, label, imp: block.import, analysis: an, at: an.createdAt ?? "" });
  };
  pick(run.datapro, "web", "DataPro Web");
  pick((run as any).dataproDesktop, "desktop", "DataPro Desktop");
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

function investigated(run: RunRecord): any[] {
  return (run.investigation?.items as any[]) ?? [];
}

/** What a section still needs from the run, or null when it can be rendered. */
export function sectionGap(run: RunRecord, req: SectionRequest): string | null {
  if (!SECTIONS[req.section]) return `unknown section "${req.section}"`;
  if (!run.yield?.result || run.yield.result.status !== "ok") return "yield (yms_get_yield) with status ok";
  if (req.section === "title" || req.section === "trend" || req.section === "lowest_records") return null;
  const items = investigated(run);
  if (!items.length) return "investigation (yms_investigate_wafers)";
  if (req.record_id && !items.some((i) => String(i.recordId) === String(req.record_id))) return `record ${req.record_id} was not investigated in this run`;
  if (req.section !== "datapro_comparison") return null;
  const recs = dataproRecords(run).filter((r) => !req.source || r.source === req.source);
  if (!recs.length) return `verified ${req.source === "desktop" ? "DataPro Desktop" : req.source === "web" ? "DataPro Web" : "DataPro"} import and cross-checked fail_bins_vs_lot_peers analysis`;
  const rid = String(req.record_id ?? items[0].recordId);
  if (!recs.some((r) => (r.analysis.groups as PresetGroup[]).some((g) => g.recordId === rid))) return `a DataPro analysis that includes record ${rid}`;
  return null;
}

/** Sections that can be rendered from this run now, in catalogue order. */
export function availableSections(run: RunRecord): SectionName[] {
  return SECTION_NAMES.filter((s) => sectionGap(run, { section: s }) === null);
}

/** Default deck when the caller names no sections: every available section except the title slide. */
export function defaultSections(run: RunRecord): SectionRequest[] {
  return availableSections(run)
    .filter((s) => s !== "title")
    .map((section) => ({ section }));
}

// ---------------------------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------------------------

const C = {
  ink: "1F2933",
  muted: "52606D",
  faint: "9AA5B1",
  rule: "D9E2EC",
  panel: "F5F7FA",
  accent: "1F6FB2",
  accent2: "E07A1F",
  ok: "2F8F46",
  warn: "B3261E",
};
const FONT = "Calibri";
const pct = (x: number | null | undefined, d = 2) => (x === null || x === undefined ? "n/a" : `${x.toFixed(d)}%`);
const pp = (x: number | null | undefined, d = 2) => (x === null || x === undefined ? "n/a" : `${x >= 0 ? "+" : ""}${x.toFixed(d)} pp`);
const int = (x: number) => x.toLocaleString("en-US");
const th = (t: string) => ({ text: t, options: { bold: true, color: C.muted, fill: { color: C.panel } } });
const tableStyle = { fontFace: FONT, fontSize: 10, color: C.ink, border: { type: "solid", pt: 0.5, color: C.rule }, valign: "middle" };

export interface Figure {
  slide: number;
  label: string;
  text: string;
}

export interface ChartValues {
  slide: number;
  values: number[];
}

export interface DeckCheck {
  ok: boolean;
  slides: number;
  expectedSlides: number;
  notesSlides: number;
  figuresChecked: number;
  missing: Figure[];
  chartValuesChecked: number;
  chartMismatches: string[];
}

interface Ctx {
  run: RunRecord;
  pres: any;
  total: number;
  notesCommon: string[];
  sourceLine: string;
  historical: boolean;
  fig: (slide: number, label: string, text: string) => string;
  chart: (slide: number, values: number[]) => void;
}

function header(slide: any, title: string, kicker: string) {
  slide.addText(kicker.toUpperCase(), { x: 0.5, y: 0.28, w: 12.3, h: 0.3, fontFace: FONT, fontSize: 10, bold: true, color: C.accent, charSpacing: 1 });
  slide.addText(title, { x: 0.5, y: 0.55, w: 12.3, h: 0.6, fontFace: FONT, fontSize: 24, bold: true, color: C.ink });
  slide.addShape("line", { x: 0.5, y: 1.2, w: 12.33, h: 0, line: { color: C.rule, width: 1 } });
}

function footer(slide: any, text: string, n: number, total: number) {
  slide.addText(text, { x: 0.5, y: 7.0, w: 11.5, h: 0.3, fontFace: FONT, fontSize: 8, color: C.faint });
  slide.addText(`${n} / ${total}`, { x: 12.2, y: 7.0, w: 0.6, h: 0.3, fontFace: FONT, fontSize: 8, color: C.faint, align: "right" });
}

function pickItem(run: RunRecord, recordId?: string): any {
  const items = investigated(run);
  return recordId ? items.find((i) => String(i.recordId) === String(recordId)) : items[0];
}

function renderTitle(ctx: Ctx, n: number) {
  const { run, pres } = ctx;
  const y = run.yield;
  const s = pres.addSlide();
  s.addText("WAFER-YIELD INVESTIGATION", { x: 0.7, y: 1.6, w: 11.9, h: 0.4, fontFace: FONT, fontSize: 12, bold: true, color: C.accent, charSpacing: 2 });
  s.addText(`${run.product} CP yield review`, { x: 0.7, y: 2.05, w: 11.9, h: 1.0, fontFace: FONT, fontSize: 40, bold: true, color: C.ink });
  const stageLine = (y.result.stages as any[]).map((st) => `${st.stage} ${ctx.fig(n, `${st.stage} tests`, int(st.tests))} tests`).join(" · ");
  s.addText(
    [
      { text: `Stages ${y.stages.join(", ")}; test-time window ${y.window.start} to ${y.window.end}${ctx.historical ? " (historical export)" : ""}.\n`, options: { color: C.muted } },
      { text: `${stageLine}.\n`, options: { color: C.muted } },
      { text: `${ctx.sourceLine}.`, options: { color: C.muted } },
    ],
    { x: 0.7, y: 3.2, w: 11.9, h: 1.4, fontFace: FONT, fontSize: 14, valign: "top", paraSpaceAfter: 4 },
  );
  footer(s, `Run ${run.runId} · dataset ${run.datasetId}`, n, ctx.total);
  s.addNotes(["Title and scope.", ...ctx.notesCommon].join("\n"));
}

function renderTrend(ctx: Ctx, n: number) {
  const { run, pres } = ctx;
  const y = run.yield;
  const res = y.result;
  const s = pres.addSlide();
  header(s, `${run.product} CP yield trend and scope`, `${y.window.start} to ${y.window.end}${ctx.historical ? " · historical export" : ""}`);
  const weeks = [...new Set(res.stages.flatMap((st: any) => st.weekly.map((w: any) => w.weekStart)))].sort() as string[];
  const series = res.stages
    .filter((st: any) => st.weekly.length)
    .map((st: any) => ({ name: st.stage, labels: weeks, values: weeks.map((wk) => st.weekly.find((w: any) => w.weekStart === wk)?.meanYieldPct ?? null) }));
  for (const se of series) ctx.chart(n, se.values.filter((v: number | null) => v !== null));
  s.addText("Weekly mean yield by stage (weeks start Monday)", { x: 0.5, y: 1.35, w: 7.4, h: 0.3, fontFace: FONT, fontSize: 12, bold: true, color: C.ink });
  s.addChart(pres.ChartType.line, series as any, {
    x: 0.4, y: 1.65, w: 7.5, h: 4.6,
    chartColors: [C.accent, C.accent2],
    lineSize: 2, lineDataSymbol: "circle", lineDataSymbolSize: 6,
    showLegend: true, legendPos: "b", legendFontFace: FONT, legendFontSize: 10,
    catAxisLabelFontFace: FONT, catAxisLabelFontSize: 9, catAxisLabelColor: C.muted, catAxisLabelRotate: -45,
    valAxisLabelFontFace: FONT, valAxisLabelFontSize: 9, valAxisLabelColor: C.muted, valAxisLabelFormatCode: "0\"%\"",
    valAxisTitle: "Mean yield (%)", showValAxisTitle: true, valAxisTitleFontSize: 9, valAxisTitleColor: C.muted,
    valGridLine: { color: C.rule, size: 0.5 }, catGridLine: { style: "none" },
    displayBlanksAs: "gap",
  } as any);
  const rows: any[] = [[th("Stage"), th("Tests"), th("Unique wafers"), th("Lots"), th("Mean yield"), th("YMS low-yield flags")]];
  for (const st of res.stages)
    rows.push([st.stage, ctx.fig(n, `${st.stage} tests`, int(st.tests)), ctx.fig(n, `${st.stage} unique wafers`, int(st.uniqueWafers)), int(st.lots), ctx.fig(n, `${st.stage} mean yield`, pct(st.meanYieldPct)), String(st.ymsLowYieldFlagged)]);
  s.addTable(rows, { x: 8.2, y: 1.65, w: 4.65, colW: [0.6, 0.65, 0.85, 0.5, 0.95, 1.1], rowH: 0.36, ...tableStyle });
  const screens = res.stages
    .map((st: any) => (st.screen.thresholdPct === null ? `${st.stage}: no screen threshold (prior baseline has ${st.screen.baseline.records} records, fewer than required)` : `${st.stage}: screen threshold ${pct(st.screen.thresholdPct)} (${st.screen.belowThreshold} below)`))
    .join("\n");
  s.addText(
    [
      { text: "Scope\n", options: { bold: true, color: C.ink } },
      { text: `${ctx.sourceLine}.\nStages ${y.stages.join(", ")}; test-time window ${y.window.start} to ${y.window.end}.\n`, options: { color: C.muted } },
      { text: "Yield = PassDie / TestDie × 100 per wafer-test record; weekly values are unweighted means of records.\n", options: { color: C.muted } },
      { text: `Retest policy: ${y.retestPolicy.replace(/_/g, " ")}.\n`, options: { color: C.muted } },
      { text: "Low-yield signals\n", options: { bold: true, color: C.ink } },
      { text: `YMS LowYieldFlag kept as reported. Analytical screen (prior-90-day P05):\n${screens}`, options: { color: C.muted } },
    ],
    { x: 8.2, y: 3.0, w: 4.65, h: 3.6, fontFace: FONT, fontSize: 10, valign: "top", paraSpaceAfter: 2 },
  );
  footer(s, `Run ${run.runId} · dataset ${run.datasetId}`, n, ctx.total);
  s.addNotes(["Trend and scope.", ...ctx.notesCommon].join("\n"));
}

function renderLowest(ctx: Ctx, n: number) {
  const { run, pres } = ctx;
  const res = run.yield.result;
  const s = pres.addSlide();
  header(s, "Lowest-yield wafer-test records and gap to lot peers", "Low-yield records");
  const lowest = (res.lowest as any[]).slice(0, 12);
  const rows: any[] = [[th("Wafer"), th("Record"), th("Lot"), th("Stage"), th("Test time"), th("Yield"), th("Lot peers (mean)"), th("Gap"), th("YMS flag")]];
  for (const c of lowest)
    rows.push([
      c.waferId,
      c.recordId,
      c.lotId ?? "",
      c.stage,
      String(c.testTime ?? "").slice(0, 16),
      ctx.fig(n, `${c.waferId} ${c.stage} yield`, pct(c.yieldPct)),
      c.lotPeerMeanPct === null ? "n/a" : `${pct(c.lotPeerMeanPct)} (n=${c.lotPeerRecords})`,
      pp(c.gapToPeersPp),
      c.ymsLowYieldFlag === 1 ? "Low" : c.ymsLowYieldFlag === 0 ? "No" : "n/a",
    ]);
  s.addText("Lowest records per stage in scope (each retest is its own record)", { x: 0.5, y: 1.35, w: 12.3, h: 0.3, fontFace: FONT, fontSize: 12, bold: true, color: C.ink });
  s.addTable(rows, { x: 0.5, y: 1.7, w: 12.33, colW: [1.6, 1.0, 1.4, 0.7, 1.75, 1.0, 2.0, 1.2, 0.98], rowH: 0.34, ...tableStyle });
  footer(s, "Peers: other wafers of the same lot and stage in scope. Gap = record yield − peer mean.", n, ctx.total);
  s.addNotes(["Lowest-yield records and lot-peer gaps (from yms_get_yield).", ...ctx.notesCommon].join("\n"));
}

function renderWaferDetail(ctx: Ctx, n: number, req: SectionRequest) {
  const { run, pres } = ctx;
  const main = pickItem(run, req.record_id);
  const s = pres.addSlide();
  header(s, `${main.waferId} ${main.stage}: gap to lot peers and excess fail bins`, `Investigation · record ${main.recordId}`);
  const bins = (main.excessBins as any[]).slice(0, 6);
  const labels = bins.map((b) => `HBIN ${b.bin} ${(b.label as string).replace(/^Bin \d+ ?/, "")}`.trim());
  const wv = bins.map((b) => b.waferPct);
  const pv = bins.map((b) => b.peerMeanPct);
  if (bins.length) {
    ctx.chart(n, [...wv, ...pv]);
    s.addText(`Fail-bin rate vs ${main.peerGroup.uniqueWafers} same-lot wafers`, { x: 0.5, y: 1.35, w: 7.4, h: 0.3, fontFace: FONT, fontSize: 12, bold: true, color: C.ink });
    s.addChart(
      pres.ChartType.bar,
      [
        { name: main.waferId, labels, values: wv },
        { name: "Lot peers (mean)", labels, values: pv },
      ] as any,
      {
        x: 0.4, y: 1.65, w: 7.6, h: 5.1, barDir: "bar", barGrouping: "clustered", barGapWidthPct: 60,
        chartColors: [C.accent, C.faint],
        showLegend: true, legendPos: "b", legendFontFace: FONT, legendFontSize: 10,
        catAxisLabelFontFace: FONT, catAxisLabelFontSize: 9, catAxisLabelColor: C.muted, catAxisOrientation: "maxMin",
        valAxisLabelFontFace: FONT, valAxisLabelFontSize: 9, valAxisLabelColor: C.muted, valAxisLabelFormatCode: "0\"%\"",
        valGridLine: { color: C.rule, size: 0.5 },
        showValue: true, dataLabelFontSize: 8, dataLabelFormatCode: "0.0\"%\"", dataLabelColor: C.ink,
      } as any,
    );
  } else s.addText("No fail bin exceeds the peer mean by the reporting threshold.", { x: 0.5, y: 1.5, w: 7.4, h: 0.5, fontFace: FONT, fontSize: 12, color: C.muted });
  const binText = bins
    .slice(0, 4)
    .map((b) => `${b.label}: ${ctx.fig(n, `bin ${b.bin} wafer`, pct(b.waferPct))} vs ${ctx.fig(n, `bin ${b.bin} peers`, pct(b.peerMeanPct))} (${ctx.fig(n, `bin ${b.bin} excess`, pp(b.excessPp))})`)
    .join("\n");
  const ev = main.evidence ?? { available: [], gaps: [] };
  const evText = ev.available.length ? ev.available.map((e: any) => `${e.field}: ${e.value}${e.peersSameValue === null ? "" : ` (${e.peersSameValue} peers same)`}`).join("\n") : "No drilldown fields recorded for this wafer.";
  s.addText(
    [
      { text: `${main.waferId} (lot ${main.lotId}, ${main.stage}) yielded `, options: { color: C.ink } },
      { text: ctx.fig(n, "target yield", pct(main.yieldPct)), options: { bold: true, color: C.warn } },
      { text: " vs ", options: { color: C.ink } },
      { text: ctx.fig(n, "peer mean", pct(main.peerGroup.meanYieldPct)), options: { bold: true, color: C.ink } },
      { text: ` for ${ctx.fig(n, "peer count", String(main.peerGroup.uniqueWafers))} other wafers (gap ${ctx.fig(n, "gap", pp(main.gapToPeersPp))}).\n`, options: { color: C.ink } },
      { text: "Largest excess bins\n", options: { bold: true, color: C.ink } },
      { text: `${binText || "none"}\n`, options: { color: C.muted } },
      { text: "Drilldown evidence\n", options: { bold: true, color: C.ink } },
      { text: `${evText}\n`, options: { color: C.muted } },
      ...(ev.gaps.length ? [{ text: `Not available: ${ev.gaps.join(", ")}`, options: { color: C.muted } }] : []),
    ],
    { x: 8.3, y: 1.35, w: 4.55, h: 5.5, fontFace: FONT, fontSize: 10, valign: "top", paraSpaceAfter: 2 },
  );
  footer(s, "Peers: other wafers of the same lot and stage. Excess = wafer % of tested die − peer mean %.", n, ctx.total);
  s.addNotes([`Wafer detail for record ${main.recordId} (from yms_investigate_wafers).`, `Bin names: ${run.investigation.binDictionary}`, ...ctx.notesCommon].join("\n"));
}

function renderDataPro(ctx: Ctx, n: number, req: SectionRequest) {
  const { run, pres } = ctx;
  const main = pickItem(run, req.record_id);
  const rid = String(main.recordId);
  const rec = dataproRecords(run).find((r) => (!req.source || r.source === req.source) && (r.analysis.groups as PresetGroup[]).some((g) => g.recordId === rid))!;
  const { imp, analysis } = rec;
  const groups = analysis.groups as PresetGroup[];
  const g = groups.find((x) => x.recordId === rid)!;
  const v = imp.verification;
  const s = pres.addSlide();
  header(s, `${rec.label} comparison: ${g.waferId} ${g.stage} vs lot peers`, rec.label);
  const where = imp.workbook?.id != null ? `Workbook "${imp.workbook.name}" (id ${imp.workbook.id})` : imp.workbook?.path ? `Workbook ${basename(imp.workbook.path)}` : "Workbook not yet saved";
  s.addText(
    [
      { text: `Data in ${rec.label}\n`, options: { bold: true, color: C.ink } },
      { text: `${where}, table ${imp.table.name}\n`, options: { color: C.muted } },
      { text: `${ctx.fig(n, "rows verified", int(v.rows))} rows × ${v.columns} columns; ${Object.entries(v.stage_counts ?? {}).map(([k, x]) => `${k} ${int(x as number)}`).join(", ")}; `, options: { color: C.muted } },
      { text: `${ctx.fig(n, "cells mismatched", int(v.cells_mismatched))} of ${int(v.cells_compared)} cells differ from the export.\n`, options: { color: C.muted } },
      { text: `Comparison computed from values read back from ${rec.label}; recomputed from the export: ${analysis.crossCheck.ok ? "identical" : "MISMATCH"} (${analysis.crossCheck.comparedValues} values).`, options: { color: analysis.crossCheck.ok ? C.ok : C.warn } },
    ],
    { x: 0.5, y: 1.35, w: 5.6, h: 1.9, fontFace: FONT, fontSize: 10, valign: "top" },
  );
  const bins = g.bins.slice(0, 5);
  if (bins.length) {
    const labels = bins.map((b) => `HBIN ${b.bin} ${(b.label as string).replace(/^Bin \d+ ?/, "")}`.trim());
    const wv = bins.map((b) => b.waferPct);
    const pv = bins.map((b) => b.peerMeanPct);
    ctx.chart(n, [...wv, ...pv]);
    s.addText(`Fail-bin rate from ${rec.label} values`, { x: 0.5, y: 3.35, w: 5.6, h: 0.3, fontFace: FONT, fontSize: 12, bold: true, color: C.ink });
    s.addChart(
      pres.ChartType.bar,
      [
        { name: g.waferId, labels, values: wv },
        { name: "Lot peers (mean)", labels, values: pv },
      ] as any,
      {
        x: 0.4, y: 3.65, w: 5.8, h: 3.2, barDir: "bar", barGrouping: "clustered", barGapWidthPct: 60,
        chartColors: [C.accent, C.faint],
        showLegend: true, legendPos: "b", legendFontFace: FONT, legendFontSize: 9,
        catAxisLabelFontFace: FONT, catAxisLabelFontSize: 9, catAxisLabelColor: C.muted, catAxisOrientation: "maxMin",
        valAxisLabelFontFace: FONT, valAxisLabelFontSize: 8, valAxisLabelColor: C.muted, valAxisLabelFormatCode: "0\"%\"",
        valGridLine: { color: C.rule, size: 0.5 },
        showValue: true, dataLabelFontSize: 8, dataLabelFormatCode: "0.0\"%\"", dataLabelColor: C.ink,
      } as any,
    );
  }
  const rows: any[] = [[th("Measure"), th(`${g.waferId} ${g.stage}`), th("Lot peers (mean)"), th("Excess")]];
  rows.push(["Yield", ctx.fig(n, "DataPro target yield", pct(g.yieldPct)), ctx.fig(n, "DataPro peer mean", pct(g.peers.meanYieldPct)), pp(g.gapToPeersPp)]);
  for (const b of g.bins.slice(0, 8)) rows.push([b.label, pct(b.waferPct), pct(b.peerMeanPct), ctx.fig(n, `DataPro bin ${b.bin} excess`, pp(b.excessPp))]);
  s.addTable(rows, { x: 6.45, y: 1.35, w: 6.38, colW: [2.58, 1.3, 1.5, 1.0], rowH: 0.34, ...tableStyle });
  const others = groups.filter((x) => x.role !== "selected" && x.waferId === g.waferId);
  s.addText(
    others.length ? others.map((o) => `Same wafer at ${o.stage}: ${pct(o.yieldPct)} vs ${pct(o.peers.meanYieldPct)} for lot peers.`).join("\n") : `${g.waferId} has no record at another stage in scope.`,
    { x: 6.45, y: 1.45 + 0.34 * rows.length, w: 6.38, h: 0.7, fontFace: FONT, fontSize: 10, color: C.muted, valign: "top" },
  );
  footer(s, imp.workbook?.link ? `DataPro link: ${imp.workbook.link}` : `${rec.label} table ${imp.table.id}`, n, ctx.total);
  s.addNotes([`${rec.label} comparison for record ${rid} (datapro analysis ${analysis.analysisId}).`, ...(imp.workbook?.path ? [`Workbook file: ${imp.workbook.path}`] : []), ...ctx.notesCommon].join("\n"));
}

function renderFindings(ctx: Ctx, n: number, req: SectionRequest) {
  const { run, pres } = ctx;
  const main = pickItem(run, req.record_id);
  const s = pres.addSlide();
  header(s, `${main.waferId} ${main.stage}: observed loss, suspected cause and next checks`, "Findings · not a confirmed root cause");
  const f = main.findings as any[];
  const top = (main.excessBins as any[]).slice(0, 3);
  const topSum = top.reduce((a: number, b: any) => a + b.excessPp, 0);
  const gapAbs = Math.abs(main.gapToPeersPp ?? 0);
  const allNeed = [...new Set(f.flatMap((x) => x.evidenceNeeded as string[]))];
  const checks = allNeed.filter((x) => !x.startsWith("Retrieve ")).slice(0, 6);
  const missing = allNeed.filter((x) => x.startsWith("Retrieve ")).map((x) => x.slice("Retrieve ".length));
  const col = (x: number, title: string, body: any[]) => {
    s.addShape("rect", { x, y: 1.4, w: 3.95, h: 5.4, fill: { color: C.panel }, line: { color: C.panel } });
    s.addText([{ text: `${title}\n`, options: { bold: true, color: C.ink, fontSize: 13 } }, ...body], { x: x + 0.15, y: 1.5, w: 3.65, h: 5.2, fontFace: FONT, fontSize: 11, valign: "top", paraSpaceAfter: 4 });
  };
  col(0.5, "Observed loss", [
    {
      text:
        `${main.waferId} is ${ctx.fig(n, "gap abs", `${gapAbs.toFixed(2)} pp`)} below its lot peers` +
        (top.length ? `. ${top.map((b: any) => `${b.label} (${pp(b.excessPp)})`).join(", ")} account for ${ctx.fig(n, "top bins sum", `${topSum.toFixed(2)} pp`)} of that gap.` : "."),
      options: { color: C.muted },
    },
  ]);
  col(4.69, "Suspected cause (not confirmed)", f.length ? f.map((x) => ({ text: `• ${x.suspectedCause}\n`, options: { color: C.muted } })) : [{ text: "No bin-level hypothesis: no fail bin exceeds the peer mean by the threshold.", options: { color: C.muted } }]);
  col(8.88, "Evidence needed / next check", [
    ...checks.map((x) => ({ text: `• ${x}\n`, options: { color: C.muted } })),
    ...(missing.length ? [{ text: `• Not retrieved by this run: ${missing.join(", ")}\n`, options: { color: C.muted } }] : []),
  ]);
  footer(s, "Findings are suspected causes with the evidence needed to confirm or reject them; no physical root cause is claimed.", n, ctx.total);
  s.addNotes([`Findings for record ${main.recordId}. No confirmed physical root cause is claimed.`, ...ctx.notesCommon].join("\n"));
}

export async function buildDeck(run: RunRecord, outFile: string, sections: SectionRequest[] = defaultSections(run)): Promise<{ figures: Figure[]; chartValues: ChartValues[]; sections: SectionRequest[] }> {
  if (!sections.length) throw new Error("No sections to render.");
  const gaps = sections.map((r) => [r, sectionGap(run, r)] as const).filter(([, g]) => g);
  if (gaps.length) throw new Error(`Run ${run.runId} cannot render: ${gaps.map(([r, g]) => `${r.section} needs ${g}`).join("; ")}`);
  const y = run.yield;
  const figures: Figure[] = [];
  const chartValues: ChartValues[] = [];
  const src = y.source ?? {};
  const historical = src.kind === "yms_export_file";
  const sourceLine = historical
    ? `Source: YMSPro export file (${int(y.datasetRows)} records; tests ${src.coverage?.firstTestTime?.slice(0, 10)} to ${src.coverage?.lastTestTime?.slice(0, 10)}): historical data`
    : `Source: live YMSPro query (${run.environment}), ${int(y.datasetRows)} records`;
  const dpLines = dataproRecords(run).map(({ label, imp }) =>
    imp.workbook?.id != null
      ? `${label} table: workbook "${imp.workbook.name}" (id ${imp.workbook.id}), table ${imp.table.id} "${imp.table.name}", ${imp.workbook.link}`
      : `${label} table: ${imp.table.id} "${imp.table.name}"${imp.workbook?.path ? ` in ${imp.workbook.path}` : ""}`,
  );
  const ctx: Ctx = {
    run,
    pres: new PptxGen(),
    total: sections.length,
    historical,
    sourceLine,
    notesCommon: [
      `Run ID: ${run.runId}`,
      `Dataset: ${run.datasetId}`,
      `Filters: product ${run.product}; stages ${y.stages.join(", ")}; window ${y.window.start} to ${y.window.end} by test time; retest policy ${y.retestPolicy}; low-yield screen ${y.screen.type}.`,
      `Yield definition: ${y.result.yieldDefinition}`,
      `Retest policy: ${y.result.retestPolicy.text}`,
      ...dpLines,
      `${sourceLine}. Account: ${y.account ?? "n/a"}. Generated ${new Date().toISOString()} by stellarmind-yield from run.json.`,
    ],
    fig: (slide, label, text) => {
      figures.push({ slide, label, text });
      return text;
    },
    chart: (slide, values) => chartValues.push({ slide, values }),
  };
  ctx.pres.layout = "LAYOUT_WIDE";
  ctx.pres.title = `${run.product} yield investigation (${run.runId})`;
  sections.forEach((req, i) => {
    const n = i + 1;
    if (req.section === "title") renderTitle(ctx, n);
    else if (req.section === "trend") renderTrend(ctx, n);
    else if (req.section === "lowest_records") renderLowest(ctx, n);
    else if (req.section === "wafer_detail") renderWaferDetail(ctx, n, req);
    else if (req.section === "datapro_comparison") renderDataPro(ctx, n, req);
    else renderFindings(ctx, n, req);
  });
  const buf = (await ctx.pres.write({ outputType: "nodebuffer" })) as Buffer;
  writeFileSync(outFile, buf);
  return { figures, chartValues, sections };
}

const xmlText = (xml: string) =>
  [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)]
    .map((m) => m[1])
    .join("")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");

/** Reopen the written file and check slide count, notes, every figure and the chart data. */
export async function checkDeck(file: string, figures: Figure[], chartValues: ChartValues[], runId: string, expectedSlides: number): Promise<DeckCheck> {
  const zip = await JSZip.loadAsync(readFileSync(file));
  const slideFiles = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
  const notesFiles = Object.keys(zip.files).filter((f) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(f));
  const texts: Record<number, string> = {};
  for (const f of slideFiles) texts[Number(/slide(\d+)\.xml$/.exec(f)![1])] = xmlText(await zip.file(f)!.async("string"));
  let notesWithRun = 0;
  for (const f of notesFiles) if (xmlText(await zip.file(f)!.async("string")).includes(runId)) notesWithRun++;
  const missing = figures.filter((fg) => !(texts[fg.slide] ?? "").includes(fg.text));

  // Chart caches hold the plotted numbers; each expected value must be among them.
  const chartFiles = Object.keys(zip.files).filter((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f));
  const plotted: number[] = [];
  for (const f of chartFiles) {
    const xml = await zip.file(f)!.async("string");
    for (const m of xml.matchAll(/<c:v>([-0-9.eE]+)<\/c:v>/g)) plotted.push(Number(m[1]));
  }
  const chartMismatches: string[] = [];
  let checked = 0;
  for (const cv of chartValues)
    for (const v of cv.values) {
      checked++;
      if (!plotted.some((p) => Math.abs(p - v) < 1e-9)) chartMismatches.push(`slide ${cv.slide}: ${v} not found in chart data`);
    }
  return {
    ok: slideFiles.length === expectedSlides && notesWithRun === expectedSlides && missing.length === 0 && chartMismatches.length === 0,
    slides: slideFiles.length,
    expectedSlides,
    notesSlides: notesWithRun,
    figuresChecked: figures.length,
    missing,
    chartValuesChecked: checked,
    chartMismatches,
  };
}
