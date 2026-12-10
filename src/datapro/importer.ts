import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { datasetDir, loadDataset } from "../core/dataset.js";
import { DataProTimeoutError, type DataProWeb, type DpWorkspace } from "./adapter.js";
import { verifyTable, type TableVerification } from "./verify.js";

export interface LedgerEntry {
  environment: string;
  /** "deleted": the workbook was removed from DataPro Web on purpose; never reused. */
  status: "pending" | "verified" | "verification_failed" | "upload_timeout" | "deleted";
  workbookId?: number;
  workbookName?: string;
  workspaceId?: string;
  tempWorkbookId?: number;
  tableId?: string;
  tableName: string;
  link?: string;
  importOptions?: Record<string, unknown>;
  verification?: Pick<TableVerification, "ok" | "rows" | "columns" | "stageCounts" | "mismatchedCells" | "comparedCells"> & { failed: string[] };
  at: string;
  note?: string;
}

export interface ImportResult {
  status: "imported" | "already_imported" | "recovered_after_timeout" | "verification_failed" | "upload_timeout";
  datasetId: string;
  sha256: string;
  environment: string;
  workbook?: { id: number; name: string; link: string };
  table?: { id: string; name: string };
  verification?: TableVerification;
  notes: string[];
}

function ledgerPath(datasetId: string) {
  return join(datasetDir(datasetId), "datapro-ledger.json");
}
export function readLedger(datasetId: string): LedgerEntry[] {
  const f = ledgerPath(datasetId);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : [];
}
function appendLedger(datasetId: string, e: LedgerEntry) {
  const all = readLedger(datasetId);
  all.push(e);
  writeFileSync(ledgerPath(datasetId), JSON.stringify(all, null, 2));
}

/** Deterministic upload name: original stem + dataset id, so a retry can find its own table. */
export function uploadName(datasetId: string, stem: string) {
  return `${stem.replace(/[^A-Za-z0-9_-]+/g, "_")}__${datasetId}`;
}

/** The newest verified import of a dataset in an environment, if any. */
export function verifiedImport(datasetId: string, env: string): LedgerEntry | undefined {
  return [...readLedger(datasetId)].reverse().find((e) => e.environment === env && e.status === "verified");
}

/**
 * Import a dataset's exact export bytes into a new private DataPro Web workbook and verify it.
 * Retries are idempotent: a verified import is reopened, re-verified and returned; a pending or
 * timed-out import is recovered if its workspace still holds the table; nothing is ever overwritten.
 * Every workspace this opens is closed before it returns (DataPro allows only a few per user),
 * except a timed-out upload's, which stays open so a retry can still find the table.
 */
export async function importDataset(
  dp: DataProWeb,
  env: string,
  datasetId: string,
  opts: { workbookName?: string; timeoutMs?: number; spotRecordIds?: string[]; description?: string; pollMs?: number; polls?: number } = {},
): Promise<ImportResult> {
  const ds = loadDataset(datasetId);
  const notes: string[] = [];
  const stem = ds.manifest.source.file ? basename(ds.manifest.source.file).replace(/\.csv$/i, "") : `${ds.manifest.product}_export`;
  const tableName = uploadName(datasetId, stem);
  const workbookName = opts.workbookName ?? `SM_${ds.manifest.product}_${datasetId}`;
  const ledger = readLedger(datasetId).filter((e) => e.environment === env);
  const verifyIn = (ws: DpWorkspace, tableId: string) => verifyTable(dp, ws.workspaceId, tableId, ds.manifest, ds.header, ds.rows, opts.spotRecordIds ?? []);
  const base = { datasetId, sha256: ds.manifest.sha256, environment: env };

  // 1. Already verified here: reopen the newest saved workbook that still exists, find the table by
  //    name, re-verify. No second upload.
  // Prefer the workbook carrying the requested name, then the one with the default name (the
  // original import), then the newest, so every retry lands in the same workbook.
  const defaultName = `SM_${ds.manifest.product}_${datasetId}`;
  const rank = (e: LedgerEntry) => (e.workbookName === workbookName ? 2 : e.workbookName === defaultName ? 1 : 0);
  const verified = [...ledger]
    .reverse()
    .filter((e) => e.status === "verified" && e.workbookId)
    .sort((a, b) => rank(b) - rank(a));
  if (verified.length) {
    const listed = await dp.listWorkbooks();
    const done = verified.find((e) => listed.some((w) => w.id === e.workbookId)) ?? verified[0];
    const wb = listed.find((w) => w.id === done.workbookId);
    if (wb) {
      const ws = await dp.openWorkbook(wb.id);
      try {
        const t = (await dp.listTables(ws.workspaceId)).find((x) => x.tableName === tableName);
        if (t) {
          const v = await verifyIn(ws, t.id);
          if (v.ok) {
            return {
              ...base,
              status: "already_imported",
              workbook: { id: wb.id, name: wb.name, link: dp.workbookLink(wb.id) },
              table: { id: t.id, name: t.tableName },
              verification: v,
              notes: [
                "Same checksum was imported and verified before; reopened and re-verified, no new upload.",
                ...(opts.workbookName && wb.name !== opts.workbookName
                  ? [`The requested workbook name "${opts.workbookName}" was not used: this exact data already lives in "${wb.name}", which is reused instead of creating a copy.`]
                  : []),
              ],
            };
          }
          notes.push(`Earlier workbook "${wb.name}" no longer matches the export (${v.checks.filter((c) => !c.pass).map((c) => c.name).join(", ")}); it was left untouched and a new workbook is created.`);
        } else notes.push(`Earlier workbook "${wb.name}" has no table ${tableName}; it was left untouched.`);
      } finally {
        await dp.closeWorkspace(ws).catch(() => {});
      }
    } else notes.push(`Earlier workbook "${done.workbookName}" (${done.workbookId}) is no longer listed.`);
  }

  // 2. The newest attempt timed out or stopped before saving: recover its table if that workspace is still open.
  const last = ledger.at(-1);
  const pending = last && (last.status === "pending" || last.status === "upload_timeout") ? last : undefined;
  let ws: DpWorkspace | null = null;
  let tableId: string | null = null;
  let status: ImportResult["status"] = "imported";
  if (pending?.workspaceId) {
    const stillOpen = (await dp.openWorkspaceList()).open.find((w) => w.workspaceId === pending.workspaceId);
    if (stillOpen) {
      const prev: DpWorkspace = { workbookId: stillOpen.workbookId, workspaceId: stillOpen.workspaceId };
      const t = (await dp.listTables(prev.workspaceId).catch(() => [])).find((x) => x.tableName === tableName);
      if (t) {
        ws = prev;
        tableId = t.id;
        status = "recovered_after_timeout";
        notes.push("Found the table created by the earlier unconfirmed upload; verifying it instead of uploading again.");
      } else {
        // Unsaved temporary workspace without our table: nothing in it is kept.
        await dp.closeWorkspace(prev).catch(() => {});
      }
    }
    if (!ws) notes.push("The earlier unfinished upload left no table; starting a fresh import (nothing was overwritten).");
  }

  let keepOpen = false;
  try {
    // 3. Fresh import into a new temporary workspace.
    let importOptions: Record<string, unknown> | undefined;
    if (!ws) {
      ws = await dp.openNewAnalysis();
      appendLedger(datasetId, { environment: env, status: "pending", tempWorkbookId: ws.workbookId, workspaceId: ws.workspaceId, tableName, at: new Date().toISOString() });
      const upload = join(datasetDir(datasetId), `${tableName}.csv`);
      if (!existsSync(upload)) copyFileSync(ds.csvPath, upload); // identical bytes, deterministic name
      try {
        const r = await dp.importCsv(ws, upload, opts.timeoutMs);
        tableId = r.table.id;
        importOptions = r.requestOptions;
        if (r.table.tableName !== tableName) notes.push(`DataPro named the table "${r.table.tableName}".`);
      } catch (e) {
        if (!(e instanceof DataProTimeoutError)) throw e;
        // The destination table may exist even though the confirmation never arrived.
        for (let i = 0; i < (opts.polls ?? 12) && !tableId; i++) {
          await new Promise((r) => setTimeout(r, opts.pollMs ?? 5000));
          const t = (await dp.listTables(ws.workspaceId).catch(() => [])).find((x) => x.tableName === tableName);
          if (t) tableId = t.id;
        }
        if (!tableId) {
          keepOpen = true;
          appendLedger(datasetId, { environment: env, status: "upload_timeout", tempWorkbookId: ws.workbookId, workspaceId: ws.workspaceId, tableName, at: new Date().toISOString(), note: (e as Error).message });
          return {
            ...base,
            status: "upload_timeout",
            notes: [
              ...notes,
              (e as Error).message,
              `No table appeared within ${Math.round(((opts.polls ?? 12) * (opts.pollMs ?? 5000)) / 1000)} s after the timeout. Its temporary workspace (${ws.workspaceId}) is left open. Retry datapro_import with the same dataset_id: it looks for the table there before uploading again.`,
            ],
          };
        }
        status = "recovered_after_timeout";
        notes.push("Upload confirmation timed out, but the table was found in the workspace; verifying it.");
      }
    }

    // 4. Verify against the export before anything is reported as imported, then save under a name no workbook has.
    const v = await verifyIn(ws, tableId!);
    const failed = v.checks.filter((c) => !c.pass).map((c) => c.name);
    const existingNames = new Set((await dp.listWorkbooks()).map((w) => w.name));
    const wanted = v.ok ? workbookName : `${workbookName}_UNVERIFIED`;
    let name = wanted;
    for (let i = 2; existingNames.has(name); i++) name = `${wanted}_${i}`;
    const description =
      opts.description ??
      `Stellarmind import. dataset ${datasetId}; sha256 ${ds.manifest.sha256}; ${ds.manifest.rows} rows x ${ds.manifest.columns.length} cols; stages ${JSON.stringify(ds.manifest.stageCounts)}; verified ${v.ok}`;
    const wb = await dp.saveAs(ws.workspaceId, name, description);

    appendLedger(datasetId, {
      environment: env,
      status: v.ok ? "verified" : "verification_failed",
      workbookId: wb.id,
      workbookName: wb.name,
      workspaceId: ws.workspaceId,
      tempWorkbookId: ws.workbookId,
      tableId: tableId!,
      tableName,
      link: dp.workbookLink(wb.id),
      importOptions,
      verification: { ok: v.ok, rows: v.rows, columns: v.columns, stageCounts: v.stageCounts, mismatchedCells: v.mismatchedCells, comparedCells: v.comparedCells, failed },
      at: new Date().toISOString(),
    });
    if (name !== wanted) notes.push(`A workbook named "${wanted}" already existed; saved as "${name}" instead of overwriting it.`);
    return {
      ...base,
      status: v.ok ? status : "verification_failed",
      workbook: { id: wb.id, name: wb.name, link: dp.workbookLink(wb.id) },
      table: { id: tableId!, name: tableName },
      verification: v,
      notes: v.ok ? notes : [...notes, `Verification failed: ${failed.join(", ")}. The workbook was saved as "${name}" for inspection and is not used downstream.`],
    };
  } finally {
    if (ws && !keepOpen) await dp.closeWorkspace(ws).catch(() => {});
  }
}
