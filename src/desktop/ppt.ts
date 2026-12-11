import { existsSync } from "node:fs";
import { link, mkdtemp, readFile, readdir, rename, rmdir, unlink } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";
import JSZip from "jszip";
import type { Desktop } from "./data.js";
import { listSheets } from "./charts.js";
import { matchSheet } from "./dashboard.js";

export async function inspectExport(bytes: Buffer) {
  const archive = await JSZip.loadAsync(bytes, { checkCRC32: true });
  const slides = archive.file(/^ppt\/slides\/slide\d+\.xml$/);
  if (!archive.file("ppt/presentation.xml") || !slides.length) throw new Error("DataPro produced a file without PowerPoint slides.");
  return { slide_count: slides.length, bytes: bytes.length };
}

// DataPro Web 4.6 exports through its Download Settings panel: tick the sheets, name the file,
// press OK; DataPro renders the deck in the page and downloads it.
const WEB_EXPORT = `
  if ($header.downloadPPTModalVisible || $header.downloadSettingVisible) throw new Error("DataPro already has an export in progress.");
  const ds = $header.$refs.downloadSetting;
  if (!ds || !ds.handleOk || !$header.handleExportPPT) throw new Error("DataPro's PowerPoint exporter is unavailable.");
  $header.handleExportPPT();
  // The panel loads its sheet list and the user's export settings after it opens; OK needs both.
  for (let i = 0; i < 100 && (!(ds.relSheetList || []).length || !ds.userSettings); i++) await new Promise(r => setTimeout(r, 200));
  if (!ds.userSettings) { ds.closeModal(); throw new Error("DataPro Web did not load the export settings; try again."); }
  const missing = arg.sheets.filter(id => !(ds.relSheetList || []).some(s => s.id === id));
  if (missing.length) { ds.closeModal(); throw new Error("One of the selected sheets is unavailable for PowerPoint export."); }
  ds.fileFormat = "ppt";
  ds.fileName = arg.filename;
  const lo = (ds.layoutOptions || []).find(o => [o.label, o.value, o.name].some(v => String(v) === arg.layout.replace(":", "x")));
  if (lo) ds.layout = lo.value !== undefined ? lo.value : lo;
  ds.checkedKeys = arg.sheets.slice();
  Object.assign(ds, { isNeedTitlePage: false, isNeedContentPage: false, isNeedChapterPage: false, isNeedEndPage: false, isNeedThankYouPage: false, pptNotGenerateWhenNoData: false });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { $header.$off("downloadPPTComplete", done); reject(new Error("DataPro timed out exporting the selected sheets.")); }, 240000);
    const done = () => { clearTimeout(timer); $header.$off("downloadPPTComplete", done); resolve(); };
    $header.$on("downloadPPTComplete", done);
    Promise.resolve(ds.handleOk()).catch(e => { clearTimeout(timer); $header.$off("downloadPPTComplete", done); reject(e); });
  });`;

const collision = (path: string) => ({ status: "file_exists", path, message: "A file already exists there. Choose another path or ask the user before setting overwrite: true." });

export async function exportPpt(app: Desktop, args: { sheets: string[]; path: string; overwrite?: boolean; layout?: "16:9" | "16:10" | "4:3" }) {
  const dest = resolve(args.path);
  if (extname(dest).toLowerCase() !== ".pptx") throw new Error("Give a .pptx output file.");
  if (!args.overwrite && existsSync(dest)) return collision(dest);
  const all = await listSheets(app);
  const selected = args.sheets.map(ref => matchSheet(all, ref));
  if (!selected.length || new Set(selected.map(s => s.id)).size !== selected.length) throw new Error("Choose distinct sheets for the presentation.");
  const dir = await mkdtemp(join(dirname(dest), ".datapro-export-"));
  const web = (app as { kind?: string }).kind === "web";
  // DataPro Desktop writes the deck to the path it is given; DataPro Web downloads it, saved into dir.
  const filename = web ? basename(dest) : join(dir, basename(dest));
  if (web) (app as { downloadsDir?: string | null }).downloadsDir = dir;
  const layout = { "16:9": "LAYOUT_16x9", "16:10": "LAYOUT_16x10", "4:3": "LAYOUT_4x3" }[args.layout ?? "16:9"];
  try {
    if (web) await app.run(WEB_EXPORT, { sheets: selected.map(s => s.id), filename: basename(dest, extname(dest)), layout: args.layout ?? "16:9" });
    else await app.run(`
      const exporter = $header.$refs.DownloadPPT;
      if (!exporter?.setExtraSetting || !$header.startPPTDownload) throw new Error("DataPro's PowerPoint exporter is unavailable.");
      if ($header.downloadPPTModalVisible || $header.downloadSettingVisible) throw new Error("DataPro already has an export in progress.");
      if (exporter.autorunConfig?.isAutoRun || exporter.$route?.query?.from === "multitask") throw new Error("Export requires an interactive workbook session.");
      const selected = arg.sheets.map(id => exporter.relSheetList.find(s => s.id === id));
      if (selected.some(s => !s)) throw new Error("One of the selected sheets is unavailable for PowerPoint export.");
      const settingProp = {
        lastExportPPTList: selected.map(s => ({ id: s.id, name: s.name, type: s.type })),
        pptFileName: arg.filename, pptLayout: arg.layout, pptNotGenerateWhenNoData: false,
        pptSettings: { isNeedTitlePage: false, isNeedContentPage: false, isNeedChapterPage: false, isNeedEndPage: false, isNeedThankYouPage: false },
        showPanel: $s.state.report.isShowPanel
      };
      await new Promise((resolve, reject) => {
        const done = result => {
          clearTimeout(timer);
          exporter.$off("closeModal", done);
          result?.errorMsg ? reject(new Error(result.errorMsg)) : resolve();
        };
        const timer = setTimeout(() => {
          // Stop only the temporary renderer this call started.
          exporter.isComplete = true;
          exporter.closeModal({ errorMsg: "DataPro timed out exporting the selected sheets." });
        }, 240000);
        exporter.$on("closeModal", done);
        try {
          exporter.setExtraSetting({ fileFormat: "ppt", settingProp });
          $header.startPPTDownload();
        } catch (e) { clearTimeout(timer); exporter.$off("closeModal", done); reject(e); }
      });`, { sheets: selected.map(s => s.id), filename, layout });
    if (web) {
      const t0 = Date.now();
      while (Date.now() - t0 < 120_000 && !(await readdir(dir)).some((f) => f.toLowerCase().endsWith(".pptx"))) await new Promise((r) => setTimeout(r, 500));
      (app as { downloadsDir?: string | null }).downloadsDir = null;
      const got = (await readdir(dir)).filter((f) => f.toLowerCase().endsWith(".pptx"));
      if (got.length === 1 && got[0] !== basename(dest)) await rename(join(dir, got[0]), join(dir, basename(dest)));
    }
    const parts = await readdir(dir);
    if (parts.length !== 1 || !parts.includes(basename(dest))) throw new Error(parts.length > 1
      ? "DataPro split this selection into multiple decks. Export fewer sheets per file."
      : "DataPro finished exporting without writing the requested .pptx file.");
    const info = await inspectExport(await readFile(join(dir, basename(dest))));
    if (args.overwrite) await rename(join(dir, basename(dest)), dest);
    else {
      try { await link(join(dir, basename(dest)), dest); }
      catch (e) { if ((e as NodeJS.ErrnoException).code === "EEXIST") return collision(dest); throw e; }
    }
    return { status: "ok", path: dest, sheet_count: selected.length, ...info };
  } finally {
    if (web) (app as { downloadsDir?: string | null }).downloadsDir = null;
    // The staging directory was uniquely allocated beside the destination for atomic publication.
    for (const f of await readdir(dir)) await unlink(join(dir, f));
    await rmdir(dir);
  }
}
