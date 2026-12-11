import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { userConfigDir, userStateDir } from "./util/platform.js";

export interface EnvironmentConfig {
  name: string;
  label: string;
  baseUrl: string;
  ymsHome: string;
  ymsBinYieldPage: string;
  ssoLogin: string;
  dataproHome: string;
  ssoAssetPathFix: boolean;
  browserChannel: "msedge" | "chrome";
  profileDir: string;
  cdpPort: number;
}

/** Package root (one level above src/ or dist/). Holds only the shipped defaults, never user data. */
export const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Version from package.json, reported in the MCP handshake. */
export const PACKAGE_VERSION: string = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")).version;

/**
 * A settings file, looked up in order: the user's settings folder (STELLARMIND_CONFIG_DIR, default
 * %APPDATA%\StellarmindYield), then the defaults shipped in the package's config/ folder.
 */
export function configFile(...parts: string[]): string | null {
  for (const dir of [userConfigDir(), join(PACKAGE_ROOT, "config")]) {
    const f = join(dir, ...parts);
    if (existsSync(f)) return f;
  }
  return null;
}

function readJson<T>(override: string | undefined, ...parts: string[]): { file: string; data: T } | null {
  const file = override ?? configFile(...parts);
  if (!file) return null;
  return { file, data: JSON.parse(readFileSync(file, "utf8")) as T };
}

/** Where runs, datasets and reports are written. STELLARMIND_DATA_DIR, else <user state dir>\data. */
export function dataDir(): string {
  const d = process.env.STELLARMIND_DATA_DIR;
  if (d) return isAbsolute(d) ? d : resolve(d);
  return join(userStateDir(), "data");
}

type EnvFile = { defaultEnvironment?: string; environments: Record<string, Omit<EnvironmentConfig, "name">> };

function environmentsFile() {
  const f = readJson<EnvFile>(process.env.STELLARMIND_ENV_FILE, "environments.json");
  if (!f) throw new Error(`No environments.json found (looked in ${userConfigDir()} and the package's config folder; or set STELLARMIND_ENV_FILE).`);
  return f;
}

/** STELLARMIND_ENV, else the file's defaultEnvironment, else its only/first environment. */
export function defaultEnvironment(): string {
  if (process.env.STELLARMIND_ENV) return process.env.STELLARMIND_ENV;
  const { data } = environmentsFile();
  return data.defaultEnvironment ?? Object.keys(data.environments)[0];
}

export function loadEnvironment(name: string = defaultEnvironment()): EnvironmentConfig {
  const { data } = environmentsFile();
  const env = data.environments[name];
  if (!env) throw new Error(`Unknown environment "${name}". Configured: ${Object.keys(data.environments).join(", ")}`);
  // Relative profile folders live under the user's state folder, one per environment.
  const profileDir = isAbsolute(env.profileDir) ? env.profileDir : join(userStateDir(), env.profileDir || join("profiles", name));
  return { ...env, name, profileDir };
}

export function listEnvironments(): string[] {
  return Object.keys(environmentsFile().data.environments);
}

