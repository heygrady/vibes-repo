/**
 * Backup scope: Time Machine follows the designation (`disk-upkeep`, asset-record reference).
 * One rule, one home: `backupScope` says which folders of a repo are rebuildable and so stay out of
 * the backup; `backupScopeFindings` and `applyBackupScope` act on it through an injected runner,
 * so the tests never call the real `tmutil`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";
import { findWorkspaceDirs } from "../workspaces.ts";
import type { Asset } from "./asset.ts";
import { checkStorage, type StorageOptions, type StorageReport } from "./check.ts";
import { cacheDir } from "./fetch-cache.ts";

/** Designations that are rebuildable or expiring: out of the backup. `keep`, `archive` and `sync` stay in. */
const EXCLUDED_DESIGNATIONS: ReadonlySet<string> = new Set(["cache", "checkout", "scratch"]);

/** Out of the backup: rebuildable, or said to stay on this machine alone (`backup: no`). */
const leaves = (a: Asset): boolean =>
  a.backup === false || EXCLUDED_DESIGNATIONS.has(a.designation);

/** What `backupScope` reads: the storage report's assets and loose paths, and what is on disk. */
export interface ScopeInput {
  /** Folders that are rebuildable by what they are: installs, tool caches, the fetch cache. */
  readonly rebuilt?: readonly string[];
  readonly assets: readonly Asset[];
  readonly undesignated: readonly string[];
  readonly exists: (rel: string) => boolean;
}

/** `.local/<name>`, `.local/<name>/<child>`, ...: every ancestor of `path` below `.local`, coarsest first. */
function ancestors(path: string): string[] {
  const parts = path.split("/");
  const out: string[] = [];
  for (let i = 2; i <= parts.length; i++) out.push(parts.slice(0, i).join("/"));
  return out;
}

/**
 * What a tool makes again in the repo root and in each workspace: `node_modules`, `.venv`, a
 * `.yarn/cache` (only repos with a private one have it), and any folder with a `CACHEDIR.TAG`, the
 * mark cargo, uv, pytest and ruff put on their own caches (bford.info/cachedir). Then the fetch
 * cache `storage/homes.json` declares.
 */
export function rebuiltFolders(repo: string): string[] {
  const out: string[] = [];
  for (const dir of [".", ...findWorkspaceDirs(repo).map((w) => w.dir)]) {
    const entries = readdirSync(join(repo, dir), { withFileTypes: true });
    for (const e of entries.filter((entry) => entry.isDirectory())) {
      const rel = dir === "." ? e.name : `${dir}/${e.name}`;
      if (["node_modules", ".venv"].includes(e.name)) out.push(rel);
      else if (existsSync(join(repo, rel, "CACHEDIR.TAG"))) out.push(rel);
    }
  }
  for (const rel of [".yarn/cache", cacheDir(repo)])
    if (rel && existsSync(join(repo, rel))) out.push(rel);
  return out;
}

/**
 * The repo-relative folders to keep out of Time Machine: `rebuilt`, and every asset under `.local/`
 * designated `cache`, `checkout` or `scratch`, or marked `backup: no` (the storage doc's rows are
 * assets too). Each is taken at the coarsest folder whose every asset qualifies (`.local/work`, not
 * its hundreds of children); a folder holding a `keep`, an `archive` asset or anything undesignated
 * is not excluded, only its qualifying members are. Pure: no disk reads except through `exists`.
 */
export function backupScope(input: ScopeInput): string[] {
  const out = new Set<string>(input.rebuilt);
  const local = input.assets.filter(
    (a) => a.path.startsWith(".local/") && a.designation !== "family",
  );
  const blockers = [
    ...input.undesignated.filter((p) => p.startsWith(".local/")),
    ...local.filter((a) => !leaves(a)).map((a) => a.path),
  ];
  const under = (folder: string, path: string): boolean =>
    path === folder || path.startsWith(`${folder}/`);
  for (const a of local) {
    if (!leaves(a) || !input.exists(a.path)) continue;
    const folder = ancestors(a.path).find((f) => !blockers.some((b) => under(f, b)));
    if (folder) out.add(folder);
  }
  // A coarse folder swallows the finer ones inside it.
  return [...out].filter((p) => ![...out].some((q) => q !== p && p.startsWith(`${q}/`))).toSorted();
}

/** The machine's backup tool, injectable: tmutil on a Mac, nothing elsewhere. */
export interface BackupRunner {
  /** False where there is no Time Machine (Linux, CI): no findings, no exclusions. */
  readonly available: boolean;
  /** Which of the absolute paths are already excluded. One batched call. */
  readonly excluded: (paths: readonly string[]) => Set<string>;
  /** Exclude the absolute paths (sticky: an xattr on each folder). */
  readonly exclude: (paths: readonly string[]) => void;
}

/** At most 400 paths a command: a whole machine's are too many for one command line. */
function* batches(paths: readonly string[]): Generator<readonly string[]> {
  for (let i = 0; i < paths.length; i += 400) yield paths.slice(i, i + 400);
}

/** `tmutil isexcluded` prints `[Excluded]   <path>` or `[Included]   <path>` per path, many at once. */
export function tmutilRunner(): BackupRunner {
  const available = process.platform === "darwin" && existsSync("/usr/bin/tmutil");
  return {
    available,
    excluded: (paths) => {
      const set = new Set<string>();
      for (const some of batches(paths)) {
        const out = execFileSync("/usr/bin/tmutil", ["isexcluded", ...some], { encoding: "utf8" });
        for (const line of out.split("\n")) {
          const m = /^\[Excluded\]\s+(.+)$/.exec(line);
          if (m) set.add(m[1]!);
        }
      }
      return set;
    },
    exclude: (paths) => {
      if (paths.length === 0) return;
      // tmutil waits a second on each path, so 16 side by side; one it refuses stops no other
      const args = ["-0", "-n1", "-P16", "/usr/bin/tmutil", "addexclusion"];
      execFileSync("/usr/bin/xargs", args, { input: paths.join("\0"), stdio: "pipe" });
    },
  };
}

/** The scope for a repo on disk, from a storage report. */
export function scopeOf(repo: string, report: StorageReport): string[] {
  return backupScope({
    assets: report.assets,
    undesignated: report.undesignated,
    rebuilt: rebuiltFolders(repo),
    exists: (rel) => existsSync(join(repo, rel)),
  });
}

/** The scope paths that are not yet excluded (repo-relative). Empty without a backup tool. */
export function missingExclusions(
  repo: string,
  scope: readonly string[],
  runner: BackupRunner,
): string[] {
  if (!runner.available) return [];
  const done = runner.excluded(scope.map((p) => join(repo, p)));
  return scope.filter((p) => !done.has(join(repo, p)));
}

/** `storage-backup-scope` warnings, one per path that should be excluded and is not. */
export function backupScopeFindings(
  repo: string,
  report: StorageReport,
  runner: BackupRunner,
): Finding[] {
  return missingExclusions(repo, scopeOf(repo, report), runner).map((path) => ({
    rule: "storage-backup-scope" as const,
    severity: "warning" as const,
    path,
    message:
      "rebuildable, but Time Machine backs it up; run `repo-doctor storage --apply-backup-scope`",
    fixable: false,
  }));
}

/**
 * Exclude what is missing from the backup, idempotent. Reads the storage report itself (never
 * measuring sizes). Returns the repo-relative paths it excluded; none without a backup tool.
 */
export function applyBackupScope(
  repo: string,
  runner: BackupRunner = tmutilRunner(),
  options: StorageOptions = {},
): string[] {
  if (!runner.available) return [];
  const report = checkStorage(repo, { roots: [".local"], sizeOf: () => 0, ...options });
  const todo = missingExclusions(repo, scopeOf(repo, report), runner);
  runner.exclude(todo.map((p) => join(repo, p)));
  return todo;
}

/**
 * The same for the folders tools make again, and nothing else: no storage report, so it takes about
 * a tenth of a second. A sticky exclusion goes with the folder, so a `.venv` made anew is backed up
 * until this runs; the post-commit hook runs it. Returns what it excluded, repo-relative.
 */
export function excludeRebuilt(repo: string, runner: BackupRunner = tmutilRunner()): string[] {
  if (!runner.available) return [];
  const todo = missingExclusions(repo, rebuiltFolders(repo), runner);
  runner.exclude(todo.map((p) => join(repo, p)));
  return todo;
}
