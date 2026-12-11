import { z } from "zod";
import type { DataProDesktop } from "../desktop/app.js";
import { createDashboard } from "../desktop/dashboard.js";
import { exportPpt } from "../desktop/ppt.js";
import type { ToolResult } from "./runtime.js";

const name = z.string().trim().min(1);
export const dashboardInput = {
  name: name.describe("Unique name of the new Dashboard sheet."),
  blocks: z.array(z.union([z.strictObject({ sheet: name }), z.strictObject({ table: name })])).min(1)
    .describe("Existing sheets or tables by name or ID, in display order."),
  layout: z.enum(["grid", "side_by_side", "stacked"]).optional(),
};
export const pptInput = {
  sheets: z.array(name).min(1).describe("Names or IDs of the sheets to export, in slide order."),
  path: name.describe("Destination .pptx file in an existing folder."),
  overwrite: z.boolean().optional().describe("Replace an existing file only with the user's agreement."),
  layout: z.enum(["16:9", "16:10", "4:3"]).optional(),
};
export async function desktopDashboard(app: DataProDesktop, args: z.infer<z.ZodObject<typeof dashboardInput>>): Promise<ToolResult> {
  return { status: "ok", ...await createDashboard(app, args.name, args.blocks, args.layout ?? "grid") };
}
export async function desktopExportPpt(app: DataProDesktop, args: z.infer<z.ZodObject<typeof pptInput>>): Promise<ToolResult> {
  return exportPpt(app, args);
}
