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

const collision = (path: string) => ({ status: "file_exists", path, message: "A file already exists there. Choose another path or ask the user before setting overwrite: true." });

export async function exportPpt(app: Desktop, args: { sheets: string[]; path: string; overwrite?: boolean; layout?: "16:9" | "16:10" | "4:3" }) {
  const dest = resolve(args.path);
  if (extname(dest).toLowerCase() !== ".pptx") throw new Error("Give a .pptx output file.");
  if (!args.overwrite && existsSync(dest)) return collision(dest);
  const all = await listSheets(app);
  const selected = args.sheets.map(ref => matchSheet(all, ref));
  if (!selected.length || new Set(selected.map(s => s.id)).size !== selected.length) throw new Error("Choose distinct sheets for the presentation.");
  const dir = await mkdtemp(join(dirname(dest), ".datapro-export-"));
  const filename = join(dir, basename(dest));
  const layout = { "16:9": "LAYOUT_16x9", "16:10": "LAYOUT_16x10", "4:3": "LAYOUT_4x3" }[args.layout ?? "16:9"];
  try {
    await app.run(`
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
    const parts = await readdir(dir);
    if (parts.length !== 1 || !parts.includes(basename(dest))) throw new Error(parts.length > 1
      ? "DataPro split this selection into multiple decks. Export fewer sheets per file."
      : "DataPro finished exporting without writing the requested .pptx file.");
    const info = await inspectExport(await readFile(filename));
    if (args.overwrite) await rename(filename, dest);
    else {
      try { await link(filename, dest); }
      catch (e) { if ((e as NodeJS.ErrnoException).code === "EEXIST") return collision(dest); throw e; }
    }
    return { status: "ok", path: dest, sheet_count: selected.length, ...info };
  } finally {
    // The staging directory was uniquely allocated beside the destination for atomic publication.
    for (const f of await readdir(dir)) await unlink(join(dir, f));
    await rmdir(dir);
  }
}
