import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "../config.js";

/**
 * A run is the audit trail of one investigation: every tool appends its verified output here, and
 * the report is rendered only from this file, never from numbers passed through the model.
 */
export interface RunRecord {
  runId: string;
  createdAt: string;
  updatedAt: string;
  environment: string;
  product: string;
  datasetId: string;
  yield?: any;
  investigation?: any;
  datapro?: { import?: any; analyses?: any[] };
  /** DataPro Desktop import and analyses (written by the DataPro Desktop server). */
  dataproDesktop?: { import?: any; analyses?: any[] };
  report?: any;
  context?: any;
  log: { at: string; step: string; detail: string }[];
}

export function runDir(runId: string) {
  return join(dataDir(), "runs", runId);
}

export function newRunId(): string {
  const d = new Date();
  const stamp = d.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  return `run_${stamp}_${randomBytes(3).toString("hex")}`;
}

export function createRun(init: Pick<RunRecord, "environment" | "product" | "datasetId">): RunRecord {
  const now = new Date().toISOString();
  const run: RunRecord = { runId: newRunId(), createdAt: now, updatedAt: now, ...init, log: [] };
  saveRun(run);
  return run;
}

export function loadRun(runId: string): RunRecord {
  const f = join(runDir(runId), "run.json");
  if (!existsSync(f)) throw new Error(`Unknown run_id ${runId}`);
  return JSON.parse(readFileSync(f, "utf8"));
}

export function saveRun(run: RunRecord) {
  run.updatedAt = new Date().toISOString();
  mkdirSync(runDir(run.runId), { recursive: true });
  writeFileSync(join(runDir(run.runId), "run.json"), JSON.stringify(run, null, 2));
}

export function updateRun(runId: string, mutate: (r: RunRecord) => void, step: string, detail: string): RunRecord {
  const run = loadRun(runId);
  mutate(run);
  run.log.push({ at: new Date().toISOString(), step, detail });
  saveRun(run);
  return run;
}

/** Latest run that used a dataset, for callers that pass only dataset_id. */
export function latestRunForDataset(datasetId: string): RunRecord | null {
  const root = join(dataDir(), "runs");
  if (!existsSync(root)) return null;
  const runs = readdirSync(root)
    .map((id) => {
      try {
        return loadRun(id);
      } catch {
        return null;
      }
    })
    .filter((r): r is RunRecord => !!r && r.datasetId === datasetId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return runs[0] ?? null;
}
