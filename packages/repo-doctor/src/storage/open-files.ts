/** Which paths this user's processes hold open, for the guards that must not delete them. */
import { spawnSync } from "node:child_process";

/** `lsof -Fn` text, one `n<path>` per line, working folders included; empty when it cannot run. */
export function openPathsOf(): string {
  const args = ["-w", "-n", "-P", "-u", String(process.getuid?.() ?? ""), "-Fn"];
  const got = spawnSync("lsof", args, { encoding: "utf8", maxBuffer: 2 ** 28 });
  return got.stdout ?? "";
}
