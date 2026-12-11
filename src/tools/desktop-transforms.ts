import { z } from "zod";
import type { DataProDesktop } from "../desktop/app.js";
import { createTransform, transformSchema } from "../desktop/transforms.js";
import { desktopReadRows } from "./desktop.js";
import type { ToolResult } from "./runtime.js";

type TransformArgs = z.infer<z.ZodObject<typeof transformSchema>>;

export async function desktopTransform(app: DataProDesktop, args: TransformArgs): Promise<ToolResult> {
  await app.connect();
  const created = await createTransform(app, args.table, args.output_name, args.transform);
  try {
    return await desktopReadRows(app, { table: created.id, count: 5 });
  } catch (error) {
    return { status: "error", table: created, message: `Created "${created.name}", but reading the preview failed: ${(error as Error).message}` };
  }
}
