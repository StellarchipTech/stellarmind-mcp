// Show recorded requests whose URL contains a key: node scripts/rec-grep.mjs <key> [max]
import { readFileSync, readdirSync } from "node:fs";
const [key, max = "2"] = process.argv.slice(2);
let shown = 0;
for (const f of readdirSync("discovery").filter((x) => x.endsWith(".jsonl"))) {
  for (const line of readFileSync(`discovery/${f}`, "utf8").split("\n")) {
    if (!line.includes(key) || shown >= Number(max)) continue;
    const j = JSON.parse(line);
    if (j.kind !== "http" || !j.url.includes(key)) continue;
    shown++;
    console.log(j.method, j.url.replace(/time=\d+&?/, "").replace(/^https:\/\/[^/]+/, ""));
    console.log(" REQ", (j.req ?? "").slice(0, 1200));
    console.log(" RES", (j.res ?? "").slice(0, 500));
  }
}
