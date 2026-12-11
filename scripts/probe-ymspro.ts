/** Drive one YMSPro page in the hidden browser and record what it does (development probe). */
import { writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { loadEnvironment } from "../src/config.js";
import { HiddenSession } from "../src/ymspro/hidden.js";
import { YmsDriver } from "../src/ymspro/driver.js";
const [target, outputRoot, ...steps] = process.argv.slice(2);
if (!target || !outputRoot) throw new Error("Usage: probe-ymspro.ts <page> <output-root> [...steps]");
mkdirSync(outputRoot, { recursive: true });
const out = mkdtempSync(join(outputRoot, new Date().toISOString().replace(/[:.]/g, "-") + "-"));
console.log("Recording", out);
const s = new HiddenSession(loadEnvironment(), true);
const d = new YmsDriver(s, () => out);
try {
  const cat = await d.catalog();
  writeFileSync(out + "/catalog.json", JSON.stringify(cat, null, 1));
  console.log("catalog pages:", cat.length, "modules:", [...new Set(cat.map((c) => c.module))].join(", "));
  const t0 = Date.now();
  const op = await d.open(target);
  console.log("opened", op.title, "in", Date.now() - t0, "ms; calls", op.calls.length);
  for (const st of steps) {
    const [action, a1, a2] = st.split("::");
    const act: any = action === "text" ? { action: "click", text: a1 } : action === "fill" ? { action: "fill", ref: a1, value: a2 } : action === "wait" ? { action: "wait", ms: Number(a1) } : { action, ref: a1 };
    const t1 = Date.now();
    await d.act(op, [act]).catch((e) => console.log("ACT FAIL", String(e.message).slice(0, 300)));
    console.log("step", st, Date.now() - t1, "ms");
  }
  console.log("messages:", await d.messages(op));
  const snap = await d.snapshot(op, { maxChars: 200000 });
  writeFileSync(out + "/snap.yml", snap.text);
  const cap = await d.capture(op, { name: "page" });
  console.log("snapshot chars", snap.chars, "capture", cap.file);
  writeFileSync(out + "/calls.json", JSON.stringify(op.calls.map(({ response, ...c }) => ({ ...c, response_preview: response?.slice(0, 2500) })), null, 1));
  console.log("calls", op.calls.length, "blocked", JSON.stringify(s.blocked));
} finally {
  await d.closeAll();
  await s.close();
}
