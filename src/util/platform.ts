import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Per-user folders, so an installed copy never writes into its own install folder.
 * Windows: %APPDATA%\StellarmindYield (settings) and %LOCALAPPDATA%\StellarmindYield (runs, browser
 * profiles). Elsewhere: XDG-style folders under the home directory.
 */
export function userConfigDir(): string {
  if (process.env.STELLARMIND_CONFIG_DIR) return process.env.STELLARMIND_CONFIG_DIR;
  if (process.platform === "win32") return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "StellarmindYield");
  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "stellarmind-yield");
}

export function userStateDir(): string {
  if (process.env.STELLARMIND_STATE_DIR) return process.env.STELLARMIND_STATE_DIR;
  if (process.platform === "win32") return join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "StellarmindYield");
  return join(process.env.XDG_STATE_HOME ?? join(homedir(), ".local", "state"), "stellarmind-yield");
}

/** Default value of a Windows registry key, or null. Never throws. */
export function regDefault(key: string): string | null {
  if (process.platform !== "win32") return null;
  try {
    const out = execFileSync("reg", ["query", key, "/ve"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true, timeout: 5000 });
    const m = /REG_(?:EXPAND_)?SZ\s+(.+)\s*$/m.exec(out);
    return m ? expandEnv(m[1].trim()) : null;
  } catch {
    return null;
  }
}

const expandEnv = (s: string) => s.replace(/%([^%]+)%/g, (_, v) => process.env[v] ?? `%${v}%`);

/** First quoted or unquoted token of a shell command line, e.g. `"C:\x\app.exe" "%1"` -> C:\x\app.exe. */
export function commandExe(cmd: string): string {
  const m = /^\s*"([^"]+)"/.exec(cmd) ?? /^\s*(\S+\.exe)/i.exec(cmd);
  return m ? m[1] : cmd.trim();
}

/**
 * Locate an installed program: an explicit override, then Windows "App Paths" registration, then the
 * usual per-machine and per-user install folders taken from the environment (not fixed drive paths).
 */
export function findProgram(opts: { override?: string; appPathsName?: string; relativeCandidates?: string[] }): string | null {
  if (opts.override) return existsSync(opts.override) ? opts.override : null;
  if (opts.appPathsName) {
    for (const hive of ["HKLM", "HKCU"]) {
      const p = regDefault(`${hive}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${opts.appPathsName}`);
      if (p && existsSync(commandExe(p))) return commandExe(p);
    }
  }
  const roots = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.ProgramW6432, process.env.LOCALAPPDATA].filter(Boolean) as string[];
  for (const rel of opts.relativeCandidates ?? [])
    for (const r of roots) {
      const p = join(r, rel);
      if (existsSync(p)) return p;
    }
  return null;
}
