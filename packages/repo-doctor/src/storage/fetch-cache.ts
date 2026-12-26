/**
 * The repo's fetch cache, as the storage doctor needs it: `storage/homes.json` `cache`, read by
 * vibes-store's `vibes_store.cache` (docs/cache.md there). Filing an expired folder goes through
 * that command, so what is filed here is what `fetch` brings back.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";

export interface FetchCache {
  /** The cache folder, from the repo root (`.local/archive`). */
  readonly dir: string;
  /** File repo-relative paths on Drive, checked: for each, where it is there or why it is not. */
  readonly file: (paths: readonly string[]) => ReadonlyMap<string, Filed>;
}

export type Filed = { readonly at: string } | { readonly failed: string };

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
    file: (paths) => {
      const args = ["-m", "vibes_store.cache", "--repo", repo, "file", ...paths];
      const run = spawnSync(python, args, {
        cwd: repo,
        encoding: "utf8",
        maxBuffer: 2 ** 26,
        stdio: ["ignore", "pipe", "pipe"],
      });
      return readFiled(paths, run.stdout ?? "", run.error?.message ?? run.stderr ?? "");
    },
  };
}

/** What `vibes_store.cache file` said of each path. One it does not name was not filed. */
export function readFiled(
  paths: readonly string[],
  stdout: string,
  stderr: string,
): ReadonlyMap<string, Filed> {
  const filed = [...stdout.matchAll(/^filed: (.+)$/gmu)].map((m) => m[1]!);
  return new Map(
    paths.map((path): readonly [string, Filed] => {
      const at = filed.find((f) => f.endsWith(`/${path}`));
      if (at) return [path, { at }];
      const start = `failed: ${path}: `;
      const line = stderr.split("\n").find((l) => l.startsWith(start));
      const why = line?.slice(start.length) ?? stderr.trim();
      return [path, { failed: why || "vibes_store.cache did not say it filed the folder" }];
    }),
  );
}
