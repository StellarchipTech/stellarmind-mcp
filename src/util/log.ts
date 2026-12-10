import { redactValue } from "./redact.js";

/**
 * Diagnostics go to stderr only: in the stdio MCP server, stdout carries protocol messages.
 * Values are redacted (tokens, cookies, passwords) before they are written.
 */
export function log(level: "info" | "warn" | "error", msg: string, data?: unknown) {
  const line = { t: new Date().toISOString(), level, msg, ...(data === undefined ? {} : { data: redactValue(data) }) };
  process.stderr.write(JSON.stringify(line) + "\n");
}
