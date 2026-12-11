import type { HiddenSession } from "./hidden.js";

/**
 * The APX-YMSPro user manual, read live from the portal (Oxygen WebHelp under /api/manuals), so it
 * always matches the installed YMSPro version and nothing of it ships in this package.
 */
const MANUAL_BASE = "/api/manuals/YMS-EN/webhelp-responsive/";

export interface ManualTopic {
  path: string;
  title: string;
  summary: string;
}

let cache: { at: number; topics: ManualTopic[] } | null = null;

export async function manualTopics(s: HiddenSession): Promise<ManualTopic[]> {
  if (cache && Date.now() - cache.at < 3_600_000) return cache.topics;
  const ctx = await s.context();
  const res = await ctx.request.get(`${s.env.baseUrl}${MANUAL_BASE}oxygen-webhelp/app/search/index/htmlFileInfoList.js`, { timeout: 60_000 });
  if (!res.ok()) throw new Error(`The YMSPro manual is not available on this portal (HTTP ${res.status()}).`);
  const text = await res.text();
  const m = /=\s*(\[[\s\S]*\])\s*;?\s*$/.exec(text.trim());
  if (!m) throw new Error("Could not read the manual's topic list.");
  const list = JSON.parse(m[1]) as string[];
  const topics = list
    .map((e) => e.split("@@@"))
    .filter((p) => p[0]?.startsWith("topics/"))
    .map(([path, title, summary]) => ({ path, title: decode(title ?? ""), summary: decode(summary ?? "").replace(/\s*\.\.\.$/, "").slice(0, 300) }));
  cache = { at: Date.now(), topics };
  return topics;
}

/** Rank topics by how well their title (then summary) matches the words of the query. */
export function searchTopics(topics: ManualTopic[], query: string, limit = 15): (ManualTopic & { score: number })[] {
  const words = query.toLowerCase().split(/[^a-z0-9/%#.-]+/).filter((w) => w.length > 1);
  if (!words.length) return [];
  const q = query.toLowerCase().trim();
  return topics
    .map((t) => {
      const title = t.title.toLowerCase();
      const summary = t.summary.toLowerCase();
      let score = title === q ? 50 : title.includes(q) ? 20 : 0;
      for (const w of words) score += (title.includes(w) ? 5 : 0) + (summary.includes(w) ? 1 : 0);
      return { ...t, score };
    })
    .filter((t) => t.score > 0)
    .sort((a, b) => b.score - a.score || a.title.length - b.title.length)
    .slice(0, limit);
}

/** One manual topic as plain text (headings, steps, tables and image captions kept). */
export async function manualTopic(s: HiddenSession, path: string): Promise<{ path: string; title: string; text: string; url: string }> {
  if (!/^topics\/[\w.%()-]+\.html$/.test(path)) throw new Error(`"${path}" is not a manual topic path (topics/....html); search first.`);
  const ctx = await s.context();
  const url = `${s.env.baseUrl}${MANUAL_BASE}${path}`;
  const res = await ctx.request.get(url, { timeout: 60_000 });
  if (!res.ok()) throw new Error(`Manual topic ${path} is not available (HTTP ${res.status()}).`);
  const html = await res.text();
  const title = decode(/<title>([^<]*)<\/title>/i.exec(html)?.[1] ?? path);
  const start = html.search(/<article[\s>]|<div[^>]+class="[^"]*wh_topic_content/i);
  const end = html.search(/<\/article>/i);
  const body = start >= 0 ? html.slice(start, end > start ? end : undefined) : html;
  return { path, title, text: htmlToText(body).slice(0, 40_000), url };
}

export function htmlToText(html: string): string {
  return decode(
    html
      .replace(/<(script|style|nav|header|footer)[\s\S]*?<\/\1>/gi, "")
      .replace(/<img[^>]*\balt=(?:"([^"]*)"|'([^']*)')[^>]*>/gi, (_, a1, a2) => ((a1 ?? a2) ? `\n[image: ${a1 ?? a2}]` : ""))
      .replace(/<img[^>]*>/gi, "")
      .replace(/<h([1-6])[^>]*>/gi, (_, n) => "\n" + "#".repeat(Number(n)) + " ")
      .replace(/<\/h[1-6]>/gi, "\n")
      .replace(/<li[^>]*>/gi, "\n- ")
      .replace(/<tr[^>]*>/gi, "\n| ")
      .replace(/<\/t[dh]>/gi, " | ")
      .replace(/<(p|br|div|table|ol|ul|section|dt|dd|figcaption)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

function decode(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&");
}
