/** What is measured on disk: a folder's size, its newest write and whether it holds records. */
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** `du -sk`, in bytes. The only slow call, made only for assets with a budget. */
export function duBytes(abs: string): number {
  const out = execFileSync("du", ["-sk", abs], { encoding: "utf8", timeout: 120_000 });
  return Number(out.split(/\s/)[0]) * 1024;
}

/** Whether folders directly inside `abs` carry their own `asset.json`: `abs` is a container. */
export function holdsRecords(abs: string): boolean {
  return readdirSync(abs, { withFileTypes: true }).some(
    (e) => e.isDirectory() && existsSync(join(abs, e.name, "asset.json")),
  );
}

/** The newest write anywhere in a folder (or the file itself), in ms. */
export function newestWrite(abs: string): number {
  const st = lstatSync(abs);
  if (!st.isDirectory()) return st.mtimeMs;
  return readdirSync(abs).reduce((t, name) => Math.max(t, newestWrite(join(abs, name))), 0);
}
