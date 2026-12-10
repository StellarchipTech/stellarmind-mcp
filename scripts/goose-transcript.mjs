// Summarize a `goose run --output-format json` capture: user text, tool calls, tool statuses, replies.
// Usage: node scripts/goose-transcript.mjs <capture.json> [--full]
import { readFileSync } from "node:fs";

const [file, flag] = process.argv.slice(2);
let raw = readFileSync(file, "utf8").replace(/^﻿/, "");
raw = raw.slice(raw.search(/^\{/m)); // drop goose's banner
const j = JSON.parse(raw);
const full = flag === "--full";
const clip = (s, n) => (full || s.length <= n ? s : `${s.slice(0, n)} …`);
for (const m of j.messages ?? []) {
  for (const c of m.content ?? []) {
    if (c.type === "text" && c.text?.trim()) console.log(`\n[${m.role}] ${clip(c.text.trim(), 6000)}`);
    else if (c.type === "toolRequest") {
      const v = c.toolCall?.value ?? {};
      console.log(`\n[call] ${v.name} ${clip(JSON.stringify(v.arguments ?? {}), 400)}`);
    } else if (c.type === "toolResponse") {
      const t = c.toolResult?.value?.content?.[0]?.text ?? JSON.stringify(c.toolResult ?? {});
      let status = "";
      try {
        status = JSON.parse(t).status ?? "";
      } catch {}
      console.log(`[result] ${status ? `status=${status} ` : ""}${clip(t.replace(/\s+/g, " "), full ? 1e9 : 300)}`);
    }
  }
}
