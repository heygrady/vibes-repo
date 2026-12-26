/** A yarn cache inside the project that git does not hold: every package a second time on this
 * machine. A repo that commits its cache (zero-installs) chose that, and is left alone. */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";
import { readText } from "../workspaces.ts";
import { duBytes } from "./measure.ts";

const PLACE = ".yarn/cache";
const SETTING = /^enableGlobalCache:\s*false\b/mu;

function tracked(repo: string): boolean {
  try {
    const files = execFileSync("git", ["ls-files", "--", PLACE], {
      cwd: repo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return files.trim() !== "";
  } catch {
    return true; // cannot tell, so say nothing
  }
}

export function yarnCacheFindings(
  repo: string,
  sizeOf: (abs: string) => number = duBytes,
): Finding[] {
  const here = existsSync(join(repo, PLACE)) && existsSync(join(repo, ".yarnrc.yml"));
  if (!here || !SETTING.test(readText(repo, ".yarnrc.yml")) || tracked(repo)) return [];
  const gib = (sizeOf(join(repo, PLACE)) / 2 ** 30).toFixed(1);
  return [
    {
      rule: "storage-private-yarn-cache",
      severity: "warning",
      path: PLACE,
      message:
        `yarn keeps a second copy of every package here (${gib} GiB), beside the machine's own ` +
        "cache: take `enableGlobalCache: false` out of .yarnrc.yml, run `yarn`, then delete the folder",
      fixable: false,
    },
  ];
}
