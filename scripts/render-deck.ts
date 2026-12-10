// Re-render a run's deck from its run record to another file, and check it.
// Usage: npx tsx scripts/render-deck.ts <run_id> <out.pptx> [section ...]   (default: every available section)
import { loadRun } from "../src/core/runs.js";
import { buildDeck, checkDeck, defaultSections, type SectionRequest } from "../src/report/deck.js";

const [runId, out, ...names] = process.argv.slice(2);
const run = loadRun(runId);
const sections: SectionRequest[] = names.length ? names.map((n) => { const [section, source] = n.split(":"); return { section: section as any, ...(source ? { source: source as any } : {}) }; }) : defaultSections(run);
const { figures, chartValues } = await buildDeck(run, out, sections);
const check = await checkDeck(out, figures, chartValues, run.runId, sections.length);
console.log(JSON.stringify({ out, sections: sections.map((s) => s.section + (s.source ? `:${s.source}` : "")), ok: check.ok, slides: check.slides, notes: check.notesSlides, figures: check.figuresChecked, missing: check.missing, chart: check.chartMismatches }, null, 1));
