import { existsSync, mkdirSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { dataDir } from "../config.js";
import { loadRun, updateRun } from "../core/runs.js";
import { availableSections, buildDeck, checkDeck, defaultSections, SECTIONS, sectionGap, type SectionName, type SectionRequest } from "../report/deck.js";
import type { Runtime, ToolResult } from "./runtime.js";

export type SectionArg = SectionName | SectionRequest;

/** First free path: base.pptx, base_2.pptx, ... so an earlier report is never replaced silently. */
function freePath(p: string): string {
  if (!existsSync(p)) return p;
  const ext = extname(p);
  const stem = p.slice(0, p.length - ext.length);
  for (let i = 2; ; i++) if (!existsSync(`${stem}_${i}${ext}`)) return `${stem}_${i}${ext}`;
}

export function sectionCatalogue(run?: Parameters<typeof availableSections>[0]) {
  const avail = run ? new Set(availableSections(run)) : null;
  return Object.entries(SECTIONS).map(([name, s]) => ({
    section: name,
    shows: s.title,
    needs: s.needs,
    ...(s.options.length ? { options: s.options } : {}),
    ...(avail ? { available_now: avail.has(name as SectionName) } : {}),
  }));
}

export async function reportCreatePptx(rt: Runtime, args: { run_id: string; sections?: SectionArg[]; output_path?: string; overwrite?: boolean }): Promise<ToolResult> {
  const run = loadRun(args.run_id);
  const requested: SectionRequest[] = args.sections?.length ? args.sections.map((s) => (typeof s === "string" ? { section: s } : s)) : defaultSections(run);
  if (!requested.length) {
    return { status: "not_ready", run_id: run.runId, message: "Nothing to report yet: the run has no yield result with status ok.", sections: sectionCatalogue(run) };
  }
  const gaps = requested.map((r, i) => ({ position: i + 1, section: r.section, needs: sectionGap(run, r) })).filter((g) => g.needs);
  if (gaps.length) {
    return {
      status: "not_ready",
      run_id: run.runId,
      missing: gaps,
      available_sections: availableSections(run),
      message: "The deck is rendered only from verified results. Drop these sections or run the steps they need first.",
    };
  }
  let out = args.output_path ?? join(dataDir(), "reports", `${run.product}_yield_${run.runId}.pptx`);
  if (extname(out).toLowerCase() !== ".pptx") out += ".pptx";
  if (args.output_path && existsSync(out) && !args.overwrite) {
    return { status: "file_exists", path: out, message: "A file already exists at output_path. Ask the user whether to replace it (then pass overwrite: true) or choose another path." };
  }
  if (!args.output_path) out = freePath(out);
  mkdirSync(dirname(out), { recursive: true });
  const { figures, chartValues, sections } = await buildDeck(run, out, requested);
  const check = await checkDeck(out, figures, chartValues, run.runId, sections.length);
  updateRun(
    run.runId,
    (r) => {
      r.report = { path: out, createdAt: rt.now().toISOString(), slides: check.slides, sections, check };
    },
    "report_create_pptx",
    `${out}: ${check.slides} slides (${sections.map((s) => s.section).join(", ")}), check ${check.ok ? "ok" : "FAILED"}`,
  );
  return {
    status: check.ok ? "ok" : "check_failed",
    run_id: run.runId,
    path: out,
    slides: check.slides,
    slide_outline: sections.map((s, i) => `${i + 1}. ${s.section}${s.record_id ? ` (record ${s.record_id})` : ""}${s.source ? ` [${s.source}]` : ""}: ${SECTIONS[s.section].title}`),
    check: {
      slide_count_as_requested: check.slides === check.expectedSlides,
      notes_with_run_id: check.notesSlides,
      figures_checked: check.figuresChecked,
      figures_missing: check.missing,
      chart_values_checked: check.chartValuesChecked,
      chart_mismatches: check.chartMismatches,
    },
    speaker_notes: "Each slide's notes record the run ID, filters, yield definition, retest policy and the DataPro table reference(s).",
  };
}
