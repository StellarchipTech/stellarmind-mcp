import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import YAML from "yaml";

/** One goose stdio extension entry, in the shape goose itself writes to config.yaml. */
export interface GooseExtension {
  enabled: boolean;
  type: "stdio";
  name: string;
  display_name: string;
  description: string;
  cmd: string;
  args: string[];
  envs: Record<string, string>;
  env_keys: string[];
  timeout: number;
  cwd: null;
  bundled: null;
}

const entry = (name: string, display: string, cmd: string, description: string): GooseExtension => ({
  enabled: true,
  type: "stdio",
  name,
  display_name: display,
  description,
  cmd,
  args: [],
  envs: {},
  env_keys: [],
  timeout: 900,
  cwd: null,
  bundled: null,
});

/** The extensions this package provides, keyed as goose keys them under `extensions:`. */
export const EXTENSIONS: Record<string, GooseExtension> = {
  "datapro-desktop": entry(
    "datapro-desktop",
    "DataPro Desktop",
    "datapro-desktop-mcp",
    "Drive the DataPro Desktop (APX-DataPro) window open on this PC without taking over the screen: import, tables and rows, statistics, charts, semiconductor maps, transforms, dashboards, PowerPoint export, configurations and scripts",
  ),
  "datapro-web": entry(
    "datapro-web",
    "DataPro Web",
    "datapro-web-mcp",
    "Work in DataPro Web workbooks on the portal in a hidden browser, with the same tools as DataPro Desktop: import, tables and rows, statistics, charts, semiconductor maps, transforms, dashboards, PowerPoint export, configurations and scripts; open, save and close workbooks",
  ),
  ymspro: entry(
    "ymspro",
    "YMSPro",
    "ymspro-mcp",
    "Operate APX-YMSPro in a hidden browser (read-only): open any page, set filters, read tables and charts, CP, WAT and Metrology tools, the user manual, and Export to PPT",
  ),
};

/** Extensions earlier versions of this package added and setup now removes from goose, with their tool permissions. */
export const RETIRED: Record<string, string> = { "stellarmind-yield": "Stellarmind Yield (retired)" };

export type EntryState = "missing" | "current" | "differs";
export type Mode = "add" | "update" | "remove";

export interface Plan {
  /** New file text, or null when nothing has to change. */
  text: string | null;
  states: Record<string, EntryState>;
  added: string[];
  replaced: string[];
  removed: string[];
  /** Entries that exist with other settings and were left as they are (mode add). */
  kept: string[];
  /** Retired entries found and removed (every mode). */
  retired: string[];
}

/** An existing entry counts as current when goose would start the same command the same way. */
export function entryState(existing: any, want: GooseExtension): EntryState {
  if (existing == null) return "missing";
  const same =
    existing.type === "stdio" &&
    existing.cmd === want.cmd &&
    (existing.args == null || (Array.isArray(existing.args) && existing.args.length === 0)) &&
    existing.enabled !== false;
  return same ? "current" : "differs";
}

const lines = (s: string) => s.split("\n");

/** Line index range [start, end) of `key:` directly under the extensions block, or null. */
function findEntry(ls: string[], extLine: number, indent: string, key: string): [number, number] | null {
  const head = new RegExp(`^${indent}(?:${escapeRe(key)}|"${escapeRe(key)}"|'${escapeRe(key)}'):\\s*(#.*)?$`);
  for (let i = extLine + 1; i < ls.length; i++) {
    const l = ls[i];
    if (l.trim() === "" || l.trimStart().startsWith("#")) continue;
    if (!l.startsWith(indent) || /^\S/.test(l)) break; // left the extensions block
    if (head.test(l)) {
      let j = i + 1;
      while (j < ls.length && (ls[j].trim() === "" || ls[j].startsWith(indent + " ") || ls[j].startsWith(indent + "-"))) j++;
      // Leave trailing blank lines to the next entry.
      while (j > i + 1 && ls[j - 1].trim() === "") j--;
      return [i, j];
    }
  }
  return null;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function renderEntries(keys: string[], indent: string): string[] {
  const out: string[] = [];
  for (const k of keys) {
    const y = YAML.stringify({ [k]: EXTENSIONS[k] }, { lineWidth: 0 }).replace(/\n$/, "");
    out.push(...lines(y).map((l) => indent + l));
  }
  return out;
}

/**
 * Work out the edit to goose's config.yaml text. The edit is made on the text, so everything else in
 * the file stays byte for byte as goose wrote it; the result is then parsed and compared with the
 * original to prove that only the intended entries changed.
 */
export function planGooseConfig(original: string, mode: Mode, keys: string[] = Object.keys(EXTENSIONS)): Plan {
  const eol = original.includes("\r\n") ? "\r\n" : "\n";
  const text = original.replace(/\r\n/g, "\n");
  const doc = text.trim() ? YAML.parse(text) ?? {} : {};
  if (typeof doc !== "object" || Array.isArray(doc)) throw new Error("goose config.yaml is not a YAML mapping");
  const current: Record<string, any> = doc.extensions && typeof doc.extensions === "object" ? doc.extensions : {};
  const states = Object.fromEntries(keys.map((k) => [k, entryState(current[k], EXTENSIONS[k])])) as Record<string, EntryState>;

  const toAdd = mode === "remove" ? [] : keys.filter((k) => states[k] === "missing");
  const toReplace = mode === "update" ? keys.filter((k) => states[k] === "differs") : [];
  const toRemove = mode === "remove" ? keys.filter((k) => states[k] !== "missing") : [];
  const kept = mode === "add" ? keys.filter((k) => states[k] === "differs") : [];
  const retired = Object.keys(RETIRED).filter((k) => k in current);
  const plan: Plan = { text: null, states, added: toAdd, replaced: toReplace, removed: toRemove, kept, retired };
  if (!toAdd.length && !toReplace.length && !toRemove.length && !retired.length) return plan;

  let ls = lines(text);
  let extLine = ls.findIndex((l) => /^extensions:\s*(#.*)?$/.test(l));
  if (extLine < 0) {
    const flow = ls.findIndex((l) => /^extensions:\s*(\{\s*\}|null|~)?\s*(#.*)?$/.test(l));
    if (flow >= 0) {
      ls[flow] = "extensions:";
      extLine = flow;
    } else if (/^extensions:/m.test(text)) {
      throw new Error("goose config.yaml writes extensions in a form this setup does not edit; add the entries in goose Desktop instead");
    } else {
      if (ls.length && ls[ls.length - 1] !== "") ls.push("");
      ls.splice(ls.length - 1, 0, "extensions:");
      extLine = ls.length - 2;
    }
  }
  // Indentation of the entries under `extensions:` (goose writes two spaces).
  let indent = "  ";
  for (let i = extLine + 1; i < ls.length; i++) {
    const l = ls[i];
    if (l.trim() === "" || l.trimStart().startsWith("#")) continue;
    const m = /^(\s+)\S/.exec(l);
    if (m) indent = m[1];
    break;
  }

  for (const k of [...toReplace, ...toRemove, ...retired]) {
    const r = findEntry(ls, extLine, indent, k);
    if (!r) throw new Error(`could not find the "${k}" entry in goose config.yaml to change it`);
    ls.splice(r[0], r[1] - r[0], ...(toReplace.includes(k) ? renderEntries([k], indent) : []));
  }
  if (toAdd.length) ls.splice(extLine + 1, 0, ...renderEntries(toAdd, indent));

  const next = ls.join("\n");
  // Prove the edit: the requested entries are exactly as intended and nothing else moved.
  const after = YAML.parse(next) ?? {};
  const want = { ...doc, extensions: { ...current } };
  for (const k of [...toAdd, ...toReplace]) want.extensions[k] = EXTENSIONS[k];
  for (const k of [...toRemove, ...retired]) delete want.extensions[k];
  if (!isDeepStrictEqual(after, want)) throw new Error("the edited goose config did not check out; nothing was written");
  plan.text = next.replace(/\n/g, eol);
  return plan;
}

/** goose's config file: STELLARMIND_GOOSE_CONFIG if set, else goose's per-user location. */
export function gooseConfigPath(): string {
  if (process.env.STELLARMIND_GOOSE_CONFIG) return process.env.STELLARMIND_GOOSE_CONFIG;
  if (process.platform === "win32") return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "Block", "goose", "config", "config.yaml");
  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "goose", "config.yaml");
}

/** Full path of a command found on PATH, or null. */
export function onPath(cmd: string): string | null {
  try {
    const out = execFileSync(process.platform === "win32" ? "where" : "which", [cmd], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true, timeout: 5000 });
    return out.split(/\r?\n/).find(Boolean) ?? null;
  } catch {
    return null;
  }
}

function gooseRunning(): boolean {
  if (process.platform !== "win32") return false;
  try {
    const out = execFileSync("tasklist", ["/FI", "IMAGENAME eq Goose.exe", "/FO", "CSV", "/NH"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true, timeout: 5000 });
    return /goose\.exe/i.test(out);
  } catch {
    return false;
  }
}

const stamp = () => new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

// ---------------------------------------------------------------------------------------------
// Tool permissions. goose keeps them in permission.yaml next to config.yaml:
//   user: { always_allow: [...], ask_before: [...], never_allow: [...] }
// with tools named <extension key>__<tool>. In goose's Manual and Smart modes an always_allow
// tool runs without asking; in Autonomous mode goose asks for nothing anyway.
// ---------------------------------------------------------------------------------------------

export const LEVELS = ["always_allow", "ask_before", "never_allow"] as const;
export type Level = (typeof LEVELS)[number];

export interface PermissionPlan {
  text: string | null;
  allowed: string[];
  already: string[];
  /** Tools the user set to ask_before or never_allow, left as they are (mode add). */
  kept: { tool: string; level: Level }[];
  /** Tools moved from ask_before / never_allow to always_allow (mode update). */
  changed: { tool: string; from: Level }[];
  removed: string[];
}

const ourTool = (t: string) => Object.keys(EXTENSIONS).some((k) => t.startsWith(k + "__"));
const retiredTool = (t: string) => Object.keys(RETIRED).some((k) => t.startsWith(k + "__"));

export function planPermissions(original: string, tools: string[], mode: Mode): PermissionPlan {
  const doc = original.trim() ? YAML.parse(original) ?? {} : {};
  if (typeof doc !== "object" || Array.isArray(doc)) throw new Error("goose permission.yaml is not a YAML mapping");
  const user: Record<Level, string[]> = { always_allow: [], ask_before: [], never_allow: [], ...(doc.user ?? {}) };
  for (const l of LEVELS) if (!Array.isArray(user[l])) throw new Error("goose permission.yaml: user." + l + " is not a list");
  const plan: PermissionPlan = { text: null, allowed: [], already: [], kept: [], changed: [], removed: [] };
  const next: Record<Level, string[]> = { always_allow: [...user.always_allow], ask_before: [...user.ask_before], never_allow: [...user.never_allow] };

  // Permissions of retired extensions go in every mode.
  for (const l of LEVELS) {
    plan.removed.push(...next[l].filter(retiredTool));
    next[l] = next[l].filter((t) => !retiredTool(t));
  }
  if (mode === "remove") {
    for (const l of LEVELS) {
      plan.removed.push(...next[l].filter(ourTool));
      next[l] = next[l].filter((t) => !ourTool(t));
    }
  } else {
    for (const t of tools) {
      const level = LEVELS.find((l) => next[l].includes(t));
      if (level === "always_allow") plan.already.push(t);
      else if (level && mode === "add") plan.kept.push({ tool: t, level });
      else {
        if (level) {
          next[level] = next[level].filter((x) => x !== t);
          plan.changed.push({ tool: t, from: level });
        } else plan.allowed.push(t);
        next.always_allow.push(t);
      }
    }
  }
  if (!plan.allowed.length && !plan.changed.length && !plan.removed.length) return plan;
  const out = { ...doc, user: { ...(doc.user ?? {}), ...next } };
  const text = YAML.stringify(out, { lineWidth: 0 });
  if (!isDeepStrictEqual(YAML.parse(text), out)) throw new Error("the edited goose permission.yaml did not check out; nothing was written");
  plan.text = text;
  return plan;
}

/** Ask each installed server for its tools over MCP, so the list always matches the code. */
export async function listServerTools(): Promise<string[]> {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
  const { PACKAGE_ROOT } = await import("../config.js");
  const servers: Record<string, string> = { "datapro-desktop": "desktop-server.js", "datapro-web": "web-server.js", ymspro: "ymspro-server.js" };
  const names: string[] = [];
  for (const [key, file] of Object.entries(servers)) {
    const transport = new StdioClientTransport({ command: process.execPath, args: [join(PACKAGE_ROOT, "dist", file)], stderr: "ignore" });
    const client = new Client({ name: "stellarmind-setup", version: "1" });
    await client.connect(transport);
    try {
      names.push(...(await client.listTools()).tools.map((t) => key + "__" + t.name));
    } finally {
      await client.close();
    }
  }
  return names;
}

function writeWithBackup(file: string, text: string, existed: boolean): void {
  if (existed) {
    const backup = file + ".bak-" + stamp();
    copyFileSync(file, backup);
    console.log("Backup: " + backup);
  } else {
    mkdirSync(dirname(file), { recursive: true });
  }
  writeFileSync(file, text);
}

const USAGE = `Usage: stellarmind-mcp setup [--update | --remove] [--ask-first] [--dry-run] [--config <goose config.yaml>]

Adds the DataPro Desktop, DataPro Web and YMSPro extensions to goose (goose Desktop and the goose CLI
share one config file) and sets their tools to "always allow", so goose does not stop to ask before
each one. Existing entries or tool permissions you set otherwise are left as they are unless --update.
A backup of each file is written next to it before any change.
  --update     replace entries with other settings; set tools you set to ask or deny to always allow
  --ask-first  add the extensions but leave tool permissions alone (goose asks as its mode says)
  --remove     remove our entries and their tool permissions (for example before npm uninstall)
  --dry-run    show what would change and write nothing
Exit code 3: something you set differently was left as it is.`;

/** `stellarmind-mcp setup ...`; returns the process exit code. */
export async function runSetup(argv: string[]): Promise<number> {
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  if (flags.has("--help") || argv.includes("-h")) {
    console.log(USAGE);
    return 0;
  }
  const ci = argv.indexOf("--config");
  const file = ci >= 0 ? argv[ci + 1] : gooseConfigPath();
  const unknown = [...flags].filter((f) => !["--update", "--remove", "--dry-run", "--config", "--ask-first"].includes(f));
  if (!file || unknown.length || (flags.has("--update") && flags.has("--remove"))) {
    if (unknown.length) console.error("Unknown option " + unknown.join(", ") + "\n");
    console.error(USAGE);
    return 1;
  }
  const mode: Mode = flags.has("--remove") ? "remove" : flags.has("--update") ? "update" : "add";
  const dry = flags.has("--dry-run");
  const permissions = !flags.has("--ask-first");

  if (mode !== "remove") {
    const missing = Object.values(EXTENSIONS).map((e) => e.cmd).filter((c) => !onPath(c));
    if (missing.length) {
      console.error("Not on PATH: " + missing.join(", ") + '. Install the package with "npm install -g <release file or package name>" first; goose starts the extensions by these command names.');
      return 1;
    }
  }

  // 1. Extensions in config.yaml.
  const exists = existsSync(file);
  const original = exists ? readFileSync(file, "utf8") : "";
  let plan: Plan;
  try {
    plan = planGooseConfig(original, mode);
  } catch (e) {
    console.error("goose config " + file + ": " + (e as Error).message);
    return 1;
  }
  console.log("goose config: " + file + (exists ? "" : " (not there yet; it will be created)"));
  for (const [k, st] of Object.entries(plan.states)) {
    const what = plan.added.includes(k) ? "add" : plan.replaced.includes(k) ? "replace" : plan.removed.includes(k) ? "remove" : plan.kept.includes(k) ? "leave as is (other settings; use --update to replace)" : st === "current" ? "already set up" : "not there";
    console.log("  " + EXTENSIONS[k].display_name + " (" + k + "): " + what);
  }
  for (const k of plan.retired) console.log("  " + RETIRED[k] + " (" + k + "): remove");

  // 2. Tool permissions in permission.yaml.
  const permFile = join(dirname(file), "permission.yaml");
  const permExists = existsSync(permFile);
  let perm: PermissionPlan | null = null;
  if (permissions || mode === "remove") {
    try {
      const tools = mode === "remove" ? [] : await listServerTools();
      perm = planPermissions(permExists ? readFileSync(permFile, "utf8") : "", tools, mode);
    } catch (e) {
      console.error("goose tool permissions " + permFile + ": " + (e as Error).message);
      return 1;
    }
    console.log("goose tool permissions: " + permFile);
    if (mode === "remove") console.log("  " + (perm.removed.length ? "remove " + perm.removed.length + " tool permissions" : "none of ours set"));
    else {
      if (perm.removed.length) console.log("  remove " + perm.removed.length + " permissions of the retired Stellarmind Yield tools");
      const total = perm.allowed.length + perm.changed.length + perm.already.length + perm.kept.length;
      console.log("  always allow: " + (perm.allowed.length + perm.changed.length) + " to set, " + perm.already.length + " already set, of " + total + " tools");
      for (const c of perm.changed) console.log("  " + c.tool + ": " + c.from + " -> always_allow");
      for (const k of perm.kept) console.log("  " + k.tool + ": left as " + k.level + " (you set this; use --update to change)");
    }
  }

  const changes = plan.text !== null || (perm?.text ?? null) !== null;
  if (!changes) {
    console.log(mode === "remove" ? "Nothing to remove." : plan.kept.length || perm?.kept.length ? "Nothing changed." : "goose is already set up.");
  } else if (dry) {
    console.log("Dry run: nothing written.");
  } else {
    if (plan.text !== null) writeWithBackup(file, plan.text, exists);
    if (perm?.text) writeWithBackup(permFile, perm.text, permExists);
    console.log("Written.");
    if (gooseRunning()) console.log("goose Desktop is running: quit and reopen it to load the change.");
  }
  if (mode !== "remove") {
    console.log("\nIf you have not signed in to YMSPro on this PC yet: stellarmind-mcp login  (YMSPro and DataPro Web share it; DataPro Desktop needs none).");
  }
  return plan.kept.length || perm?.kept.length ? 3 : 0;
}
