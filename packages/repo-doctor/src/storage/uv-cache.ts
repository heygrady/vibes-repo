/** A second uv cache inside the project. uv shares files between its cache and an environment only
 * from one cache, so an environment built from a private one is downloaded again, whole. */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";
import { duBytes } from "./measure.ts";

/** Where our tools have made one. */
const PLACES = [".local/cache/uv", ".local/uv-cache", ".uv-cache", ".uv_cache"];
/** Settings a private cache comes from, when the file also names the folder. */
const SETTINGS = ["UV_CACHE_DIR", "uv_cache_dir", "cache-dir"];

/** Tracked files that set uv's cache to `place`: the setting to take out. */
function setBy(repo: string, place: string): string[] {
  try {
    const names = SETTINGS.flatMap((s) => ["-e", s]);
    const files = ["--", ":(exclude).devnotes", ":(exclude,glob)**/*.md"];
    const out = execFileSync(
      "git",
      ["grep", "-hnF", "--full-name", "--heading", ...names, ...files],
      {
        cwd: repo,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const found = new Set<string>();
    let file = "";
    for (const line of out.split("\n")) {
      if (!/^\d+:/u.test(line)) file = line || file;
      else if (line.includes(place)) found.add(file);
    }
    return [...found];
  } catch {
    return []; // no match, or not a git repo
  }
}

/** One warning for each private uv cache here, naming the setting that makes it. */
export function uvCacheFindings(
  repo: string,
  sizeOf: (abs: string) => number = duBytes,
): Finding[] {
  return PLACES.filter((place) => existsSync(join(repo, place, "CACHEDIR.TAG"))).map((place) => {
    const files = setBy(repo, place);
    const fix =
      files.length > 0
        ? `take the setting out of ${files.join(", ")}, then delete the folder`
        : "nothing tracked sets it, so delete the folder (a shell's UV_CACHE_DIR may have made it)";
    const gib = (sizeOf(join(repo, place)) / 2 ** 30).toFixed(1);
    return {
      rule: "storage-second-uv-cache",
      severity: "warning",
      path: place,
      message: `uv has a cache of its own here (${gib} GiB), so environments built from it share nothing with the machine's: ${fix}`,
      fixable: false,
    };
  });
}
