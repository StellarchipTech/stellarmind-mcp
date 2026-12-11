/**
 * End-to-end check over the real MCP stdio protocol: spawns the built server exactly as goose does
 * (node dist/server.js), then drives the six tools for the ProductCS fixture and asserts the
 * acceptance numbers. Needs a signed-in session (stellarmind-yield login). Usage: npm run build && npx tsx scripts/mcp-e2e.ts
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "../src/config.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/server.js"], stderr: "pipe",
  env: Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string,string] => entry[0].startsWith("STELLARMIND_") && entry[1] !== undefined)),
});
const stderr: string[] = [];
transport.stderr?.on("data", (d) => stderr.push(String(d)));
const client = new Client({ name: "stellarmind-e2e", version: "0.1.0" });
await client.connect(transport);

const results: { step: string; ok: boolean; detail: string }[] = [];
const check = (step: string, ok: boolean, detail: string) => {
  results.push({ step, ok, detail });
  console.error(`${ok ? "PASS" : "FAIL"}  ${step}: ${detail}`);
};
async function call(name: string, args: Record<string, unknown>): Promise<any> {
  const t0 = Date.now();
  const r: any = await client.callTool({ name, arguments: args }, undefined, { timeout: 900_000 });
  const out = JSON.parse(r.content[0].text);
  console.error(`  ${name} -> ${out.status} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  return out;
}

try {
  const tools = (await client.listTools()).tools.map((t) => t.name).sort();
  check("six tools", JSON.stringify(tools) === JSON.stringify(["datapro_analyze", "datapro_import", "report_create_pptx", "yms_get_yield", "yms_investigate_wafers", "yms_open_session"]), tools.join(", "));

  const s = await call("yms_open_session", {});
  check("session", s.status === "ok", `${s.account} on ${s.environment?.base_url}; YMS products ${JSON.stringify(s.yms?.products_with_cp_data)}`);

  const recent = await call("yms_get_yield", { product: "ProductCS" });
  check("recent period reported empty", recent.status === "no_recent_tests" && !recent.run_id, `${recent.requested_window?.start}..${recent.requested_window?.end}; offer ${JSON.stringify(recent.offers?.full_export_period?.window)}`);

  const y = await call("yms_get_yield", { product: "ProductCS", window: recent.offers.full_export_period.window });
  check("2,613 records", y.record_counts?.dataset === 2613 && y.record_counts?.per_stage?.CP1 === 1387 && y.record_counts?.per_stage?.CP2 === 1226, JSON.stringify(y.record_counts));
  check("source stated", y.source?.kind === "yms_export_file" && /no CP data in YMSPro/.test(y.source?.why ?? ""), y.source?.why);
  const cand = y.candidates?.[0];
  check("lowest flagged candidate", cand?.waferId === "S9252022_16" && cand?.stage === "CP1", `${cand?.waferId} ${cand?.stage} ${cand?.yieldPct}% record ${cand?.recordId}`);

  const inv = await call("yms_investigate_wafers", { run_id: y.run_id, wafer_tests: [{ record_id: cand.recordId }] });
  const i0 = inv.results?.[0];
  check("41.12% vs 87.43% for 24 peers", i0?.yieldPct?.toFixed(2) === "41.12" && i0?.peerGroup?.meanYieldPct?.toFixed(2) === "87.43" && i0?.peerGroup?.records === 24, `${i0?.yieldPct} vs ${i0?.peerGroup?.meanYieldPct} (n=${i0?.peerGroup?.records})`);
  check("contact and scan bins lead", JSON.stringify(i0?.excessBins?.slice(0, 3).map((b: any) => b.bin)) === '["7","21","22"]', i0?.excessBins?.map((b: any) => `${b.bin}:+${b.excessPp}`).join(" "));
  check("no confirmed root cause", i0?.findings?.every((f: any) => f.status === "suspected") && !/confirmed root cause/i.test(JSON.stringify(i0?.findings)), `${i0?.findings?.length} suspected findings`);

  const imp1 = await call("datapro_import", { run_id: y.run_id });
  check("DataPro import verified", imp1.verification?.ok === true && imp1.verification?.rows === 2613 && imp1.verification?.cells_mismatched === 0, `${imp1.status}: workbook ${imp1.workbook?.id} "${imp1.workbook?.name}", table ${imp1.table?.id}, ${imp1.verification?.cells_mismatched}/${imp1.verification?.cells_compared} cells differ`);
  const imp2 = await call("datapro_import", { run_id: y.run_id });
  check("retry does not duplicate", imp2.status === "already_imported" && imp2.workbook?.id === imp1.workbook?.id && imp2.table?.id === imp1.table?.id, `${imp2.status}: workbook ${imp2.workbook?.id}`);
  // goose tends to pass its own workbook name; the same bytes must still land in the same workbook.
  const imp3 = await call("datapro_import", { run_id: y.run_id, workbook_name: "ProductCS historical CP yield (retry with another name)" });
  check("renamed retry does not duplicate", imp3.status === "already_imported" && imp3.workbook?.id === imp1.workbook?.id, `${imp3.status}: workbook ${imp3.workbook?.id}; ${imp3.notes?.at(-1)}`);

  const an = await call("datapro_analyze", { run_id: y.run_id });
  const g = an.groups?.find((x: any) => x.recordId === cand.recordId);
  check("DataPro comparison", an.status === "ok" && an.cross_check?.ok && g?.yieldPct?.toFixed(2) === "41.12" && g?.peers?.meanYieldPct?.toFixed(2) === "87.43", `cross-check ${an.cross_check?.ok} (${an.cross_check?.comparedValues} values); agrees with investigation ${JSON.stringify(an.agreement_with_investigation?.map((a: any) => a.agrees))}`);

  const rep = await call("report_create_pptx", { run_id: y.run_id });
  const expected = ["trend", "lowest_records", "wafer_detail", "datapro_comparison", "findings"];
  check("default deck = every supported section", rep.status === "ok" && rep.slides === expected.length && rep.slide_outline.every((l: string, i: number) => l.startsWith(`${i + 1}. ${expected[i]}`)) && rep.check?.slide_count_as_requested, `${rep.path}: ${rep.slides} slides, ${rep.check?.figures_checked} figures, ${rep.check?.chart_values_checked} chart values`);
  const pyCount = (f: string) => execFileSync("python", ["-c", "import sys; from pptx import Presentation; p=Presentation(sys.argv[1]); print(len(p.slides), sum(1 for s in p.slides if s.has_notes_slide and s.notes_slide.notes_text_frame.text.strip()))", f]).toString().trim();
  const py = pyCount(rep.path);
  check("opens in python-pptx", py === `${expected.length} ${expected.length}`, `slides, notes = ${py}`);
  const custom = await call("report_create_pptx", { run_id: y.run_id, sections: ["findings", { section: "datapro_comparison", source: "web", record_id: cand.recordId }] });
  check("agent-chosen sections and order", custom.status === "ok" && custom.slides === 2 && /^1. findings/.test(custom.slide_outline?.[0]) && pyCount(custom.path) === "2 2", custom.slide_outline?.join(" | "));

  writeFileSync(join(dataDir(), `e2e-${Date.now()}.json`), JSON.stringify({ at: new Date().toISOString(), run_id: y.run_id, results, deck: rep.path }, null, 2));
} finally {
  await client.close();
  const bad = results.filter((r) => !r.ok).length;
  console.error(`\n${results.length - bad}/${results.length} checks passed`);
  if (stderr.some((l) => /token|password|de_token=/i.test(l) && !/REDACTED/.test(l))) console.error("WARNING: server stderr may contain a secret");
  process.exitCode = bad ? 1 : 0;
}
