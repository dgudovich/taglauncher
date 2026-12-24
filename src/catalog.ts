import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseCatalog } from "./model.ts";

const execute = promisify(execFile);

export async function readCatalog(assetsPath: string, signal?: AbortSignal) {
  const { stdout } = await execute(join(assetsPath, "app-catalog"), [], {
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
    timeout: 15_000,
    signal,
  });
  return parseCatalog(stdout);
}
