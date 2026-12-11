import { writeNewFile } from "./output.js";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import JSZip from "jszip";
import pptxgenImport from "pptxgenjs";

const PptxGen: new () => any = ((pptxgenImport as any).default ?? pptxgenImport) as any;

export interface CaptureSlide {
  file: string;
  title?: string;
  notes?: string;
}

/** Width and height of a PNG from its header. */
export function pngSize(buf: Buffer): { w: number; h: number } {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

/**
 * YMSPro's "Picture Shopping Cart" + "Export to PPT", done from the agent's captures: one slide per
 * picture (title, the picture scaled to fit, notes as speaker notes), after an optional title slide.
 * Never replaces an existing file: a taken name gets _2, _3 ….
 */
export async function exportCapturesPptx(opts: { slides: CaptureSlide[]; title?: string; subtitle?: string; outDir: string; fileName?: string }) {
  if (!opts.slides.length) throw new Error("No pictures to export. Capture charts first (ymspro_capture).");
  for (const s of opts.slides) if (!existsSync(s.file)) throw new Error(`Picture not found: ${s.file}`);
  const pres = new PptxGen();
  pres.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 in
  pres.title = opts.title ?? "YMSPro export";
  const W = 13.333;
  const H = 7.5;
  if (opts.title) {
    const s = pres.addSlide();
    s.addText(opts.title, { x: 0.6, y: 2.6, w: W - 1.2, h: 1.2, fontSize: 34, bold: true, color: "1F2A44" });
    if (opts.subtitle) s.addText(opts.subtitle, { x: 0.6, y: 3.8, w: W - 1.2, h: 0.8, fontSize: 18, color: "555555" });
  }
  for (const c of opts.slides) {
    const s = pres.addSlide();
    const buf = readFileSync(c.file);
    const { w, h } = pngSize(buf);
    const top = c.title ? 1.0 : 0.3;
    if (c.title) s.addText(c.title, { x: 0.4, y: 0.2, w: W - 0.8, h: 0.7, fontSize: 22, bold: true, color: "1F2A44" });
    const boxW = W - 0.8;
    const boxH = H - top - 0.3;
    const scale = Math.min(boxW / w, boxH / h);
    const iw = w * scale;
    const ih = h * scale;
    s.addImage({ data: `data:image/png;base64,${buf.toString("base64")}`, x: 0.4 + (boxW - iw) / 2, y: top + (boxH - ih) / 2, w: iw, h: ih });
    if (c.notes) s.addNotes(c.notes);
  }
  mkdirSync(opts.outDir, { recursive: true });
  const stem = (opts.fileName ?? opts.title ?? "ymspro_export").replace(/\.pptx$/i, "").replace(/[<>:"/\\|?*]+/g, "_").slice(0, 80) || "ymspro_export";
  const out = (await pres.write({ outputType: "nodebuffer" })) as Buffer;
  const file = writeNewFile(join(opts.outDir, `${stem}.pptx`), out);
  // Check what was written: slide and picture count.
  const zip = await JSZip.loadAsync(out);
  const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).length;
  const media = Object.keys(zip.files).filter((f) => /^ppt\/media\//.test(f)).length;
  return { file, name: basename(file), slides, pictures: media, expected_slides: opts.slides.length + (opts.title ? 1 : 0) };
}
