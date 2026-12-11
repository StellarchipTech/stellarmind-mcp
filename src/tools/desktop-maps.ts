import { existsSync } from "node:fs";
import type { DataProDesktop } from "../desktop/app.js";
import { createMap, type MapInput } from "../desktop/maps.js";
import { finish } from "./desktop-charts.js";

export async function desktopMap(app: DataProDesktop, args: MapInput) {
  if (args.picture_path && existsSync(args.picture_path)) throw new Error("Picture path already exists. Give a new file name.");
  await app.connect();
  return finish(app, await createMap(app, args), args.picture_path);
}
