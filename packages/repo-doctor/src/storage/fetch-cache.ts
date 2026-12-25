/**
 * The repo's fetch cache, as the storage doctor needs it: `storage/homes.json` `cache`, read by
 * vibes-store's `vibes_store.cache` (docs/cache.md there). Filing an expired folder goes through
 * that command, so what is filed here is what `fetch` brings back.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";

export interface FetchCache {
  /** The cache folder, from the repo root (`.local/archive`). */
  readonly dir: string;
  /** File a repo-relative path on Drive, checked; where it is there. Throws on any doubt. */
  readonly file: (path: string) => string;
}

/** The declared cache folder, or undefined when the repo declares no cache. */
export function cacheDir(repo: string): string | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(join(repo, "storage/homes.json"), "utf8"));
  } catch {
    return undefined;
  }
  const dir = (raw as { cache?: { dir?: unknown } } | null)?.cache?.dir;
  return typeof dir === "string" && dir.startsWith(".local/")
    ? dir.replace(/\/+$/u, "")
    : undefined;
}

/** Whether `.archive` is the link to the fetch cache: its contents are the cache's to evict. */
export function archiveIsCache(repo: string): boolean {
  const dir = cacheDir(repo);
  if (!dir) return false;
  try {
    const cache = realpathSync(join(repo, dir));
    const archive = realpathSync(join(repo, ".archive"));
    return archive === cache || archive.startsWith(`${cache}${sep}`);
  } catch {
    return false;
  }
}

/** The fetch set up here: a declared cache and the repo's Python to run it. */
export function fetchCache(repo: string): FetchCache | undefined {
  const dir = cacheDir(repo);
  const python = join(repo, ".venv/bin/python");
  if (!dir || !existsSync(python)) return undefined;
  return {
    dir,
    file: (path) => {
      const out = execFileSync(python, ["-m", "vibes_store.cache", "--repo", repo, "file", path], {
        cwd: repo,
        encoding: "utf8",
        maxBuffer: 2 ** 26,
        stdio: ["ignore", "pipe", "pipe"],
      });
      const filed = /^filed: (.+)$/mu.exec(out)?.[1];
      if (!filed) throw new Error("vibes_store.cache did not say it filed the folder");
      return filed;
    },
  };
}
