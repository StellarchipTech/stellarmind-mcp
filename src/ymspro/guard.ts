/**
 * Read-only guard for YMSPro. Every request the hidden browser or a typed tool sends to the portal
 * API passes through `classifyRequest`; in read-only mode anything that would change shared
 * YMSPro data (settings, specs, comments, tags, saved filters, users…) is blocked before it leaves
 * the PC.
 *
 * YMSPro names its endpoints after the action (`/bininfo/savehbin`, `/comment/add`,
 * `/assy/deleteAssyBinKey/{id}`), so a path segment that starts with a write verb marks a write.
 * The usage log and temporary analysis tables are allowed. Saving per-user UI state is blocked.
 */

const WRITE_VERBS = [
  "save",
  "update",
  "delete",
  "del",
  "remove",
  "add",
  "insert",
  "upload",
  "import",
  "modify",
  "edit",
  "create",
  "reset",
  "rename",
  "copy",
  "move",
  "submit",
  "commit",
  "batch",
  "change",
  "enable",
  "disable",
  "send",
  "share",
  "notify",
  "push",
  "merge",
  "replace",
  "sync",
  "write",
  "set",
  "bind",
  "unbind",
  "approve",
  "publish",
  "abort",
  "cancel",
  "release",
  "confirm",
  "lock",
  "unlock",
  "recalculate",
  "recalculation",
  "execute",
  "trigger",
  "start",
  "stop",
  "restore",
  "rollback",
  "apply",
  "manualink",
  "releaseauth",
];

/** `saveX`, `save_x`, `save`, `deleteByIds` … but not `settings`, `setup`, `address`, `deliver`. */
const WRITE_SEGMENT = new RegExp(`^(?:${WRITE_VERBS.join("|")})(?:[A-Z_0-9-].*)?$`);

/**
 * Verbs YMSPro also glues to a lowercase noun (`savehbin`, `deletesbin`, `uploadfile`). Only verbs
 * that do not begin ordinary read words are listed (not `set`→settings, `add`→address, `import`→important).
 */
const LOWERCASE_COMPOUND = /^(?:save|update|delete|remove|insert|upload|modify|create|submit)[a-z]/;

/** A write verb inside a name: `inkProductCreate`, `prdedit`, `EditD0Info`. */
const EMBEDDED_WRITE = /(?:Create|Save|Update|Delete|Remove|Edit|Upload|Import|Insert|Modify)(?:[A-Z_0-9-]|$)|(?:create|save|update|delete|remove|edit|upload|import|insert|modify)$/;

/** Segments that only read, whatever words follow (`getEditInfo`, `checkWaferConflict`). */
const READ_SEGMENT = /^(?:get|query|list|find|check|search|count|load|fetch|download|export|show|view|preview|calc|calculate|statistic)(?:[A-Z_0-9-]|$)/;

/**
 * Writes YMSPro makes on its own while pages are viewed; they change nothing shared.
 * Not allowed: `userconfig/saveOrUpdate`, which stores the account's page layout and last filters.
 * Blocking it keeps the agent's filter choices out of what the engineer sees next time in YMSPro.
 */
const ALLOWED_WRITES: RegExp[] = [
  /^\/api\/v1\/prd\/user\/addUserLog$/, // usage log
  /^\/api\/v1\/prd\/visEngine\//, // temporary analysis tables behind charts
];

export interface RequestClass {
  write: boolean;
  reason?: string;
}

/** Decide whether a portal request changes data. `path` is the URL path without query. */
export function classifyRequest(method: string, path: string): RequestClass {
  if (!path.startsWith("/api/")) return { write: false };
  if (ALLOWED_WRITES.some((r) => r.test(path))) return { write: false };
  const m = method.toUpperCase();
  if (m === "PUT" || m === "DELETE" || m === "PATCH") return { write: true, reason: `HTTP ${m}` };
  for (const raw of path.split("/").slice(3)) {
    if (!raw) continue;
    const seg = raw[0].toLowerCase() + raw.slice(1);
    if (READ_SEGMENT.test(seg)) continue;
    if (WRITE_SEGMENT.test(seg) || LOWERCASE_COMPOUND.test(seg) || EMBEDDED_WRITE.test(raw)) return { write: true, reason: `"${raw}" changes data` };
  }
  return { write: false };
}

export class ReadOnlyBlockedError extends Error {
  readonly code = "read_only";
  constructor(readonly path: string, readonly reason: string) {
    super(`read_only: ${path} was not sent (${reason}). This connector is read-only; change YMSPro settings in YMSPro yourself.`);
  }
}
