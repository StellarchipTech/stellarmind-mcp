import { z } from "zod";
import type { DataProDesktop } from "../desktop/app.js";
import { changeColumns, columnOperation } from "../desktop/column-operations.js";

export const columnsInput = {
  table: z.string().min(1).describe("Target table name or id."),
  operation: columnOperation,
  confirm: z.boolean().optional().describe("For deleting columns, set true only after the user agrees."),
};

export async function desktopColumns(app: DataProDesktop, args: { table: string; operation: z.infer<typeof columnOperation>; confirm?: boolean }) {
  await app.connect();
  return changeColumns(app, args.table, args.operation, args.confirm === true);
}
