/**
 * Keep session tokens and passwords out of logs, tool results and discovery files.
 * Applied to every URL, header map and JSON body that leaves the browser layer.
 */
const SECRET_KEYS = /^(token|de_token|password|passwd|pwd|authorization|cookie|set-cookie|accessToken|refreshToken|secret)$/i;

export function redactUrl(url: string): string {
  return url.replace(/([?&](?:token|access_token|password)=)[^&#]*/gi, "$1REDACTED");
}

export function redactHeaders(h: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) out[k] = SECRET_KEYS.test(k) ? "REDACTED" : v;
  return out;
}

export function redactValue(v: unknown, depth = 0): unknown {
  if (depth > 12 || v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map((x) => redactValue(x, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    out[k] = SECRET_KEYS.test(k) ? "REDACTED" : redactValue(val, depth + 1);
  }
  return out;
}

/** Redact a request/response body that may or may not be JSON. */
export function redactBody(body: string | null | undefined, max = 20000): string | null {
  if (body == null) return null;
  let s = body;
  try {
    s = JSON.stringify(redactValue(JSON.parse(body)));
  } catch {
    s = s.replace(/("?(?:token|password)"?\s*[:=]\s*"?)[^"&,\s}]+/gi, "$1REDACTED");
  }
  return s.length > max ? s.slice(0, max) + `…[${s.length - max} more chars]` : s;
}
