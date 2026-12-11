import { writeFileSync } from "node:fs";
import { parse, join } from "node:path";

/** Preserve both results when two exports choose the same name. */
export function writeNewFile(path: string, bytes: string | Buffer) {
  const { dir, name, ext } = parse(path);
  let file = path;
  for (let index = 2; ; index++) {
    try {
      writeFileSync(file, bytes, { flag: "wx" });
      return file;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      file = join(dir, name + "_" + index + ext);
    }
  }
}
