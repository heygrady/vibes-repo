/**
 * Backup scope: Time Machine follows the designation (`disk-upkeep`, asset-record reference).
 * One rule, one home: `backupScope` says which folders of a repo are rebuildable and so stay out of
 * the backup; `backupScopeFindings` and `applyBackupScope` act on it through an injected runner,
 * so the tests never call the real `tmutil`.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";
import { findWorkspaceDirs } from "../workspaces.ts";
import type { Asset } from "./asset.ts";
import { checkStorage, type StorageOptions, type StorageReport } from "./check.ts";

/** Designations that are rebuildable or expiring: out of the backup. `keep`, `archive` and `sync` stay in. */
const EXCLUDED_DESIGNATIONS: ReadonlySet<string> = new Set(["cache", "checkout", "scratch"]);

/** What `backupScope` reads: the storage report's assets and loose paths, and what is on disk. */
export interface ScopeInput {
  readonly assets: readonly Asset[];
  readonly undesignated: readonly string[];
  /** Repo-relative workspace folders (a `node_modules` or `.venv` in each is excluded). */
  readonly workspaces: readonly string[];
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
 * The repo-relative folders to keep out of Time Machine: `node_modules` and `.venv` at the root and
 * in each workspace, and every asset under `.local/` designated `cache`, `checkout` or `scratch`
 * (the storage doc's cache rows are assets too). Each is taken at the coarsest folder whose every
 * asset qualifies (`.local/work`, not its hundreds of children); a folder holding a `keep`, an
 * `archive` asset or anything undesignated is not excluded, only its qualifying members are.
 * Pure: no disk reads except through `exists`.
 */
export function backupScope(input: ScopeInput): string[] {
  const out = new Set<string>();
  for (const dir of [".", ...input.workspaces])
    for (const name of ["node_modules", ".venv"]) {
      const rel = dir === "." ? name : `${dir}/${name}`;
      if (input.exists(rel)) out.add(rel);
    }

  const local = input.assets.filter(
    (a) => a.path.startsWith(".local/") && a.designation !== "family",
  );
  const blockers = [
    ...input.undesignated.filter((p) => p.startsWith(".local/")),
    ...local.filter((a) => !EXCLUDED_DESIGNATIONS.has(a.designation)).map((a) => a.path),
  ];
  const under = (folder: string, path: string): boolean =>
    path === folder || path.startsWith(`${folder}/`);
  for (const a of local) {
    if (!EXCLUDED_DESIGNATIONS.has(a.designation) || !input.exists(a.path)) continue;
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

/** `tmutil isexcluded` prints `[Excluded]   <path>` or `[Included]   <path>` per path, many at once. */
export function tmutilRunner(): BackupRunner {
  const available = process.platform === "darwin" && existsSync("/usr/bin/tmutil");
  return {
    available,
    excluded: (paths) => {
      if (paths.length === 0) return new Set();
      const out = execFileSync("/usr/bin/tmutil", ["isexcluded", ...paths], { encoding: "utf8" });
      const set = new Set<string>();
      for (const line of out.split("\n")) {
        const m = /^\[Excluded\]\s+(.+)$/.exec(line);
        if (m) set.add(m[1]!);
      }
      return set;
    },
    exclude: (paths) => {
      if (paths.length > 0) execFileSync("/usr/bin/tmutil", ["addexclusion", ...paths]);
    },
  };
}

/** The scope for a repo on disk, from a storage report. */
export function scopeOf(repo: string, report: StorageReport): string[] {
  return backupScope({
    assets: report.assets,
    undesignated: report.undesignated,
    workspaces: findWorkspaceDirs(repo).map((w) => w.dir),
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
  const report = checkStorage(repo, { sizeOf: () => 0, ...options });
  const todo = missingExclusions(repo, scopeOf(repo, report), runner);
  runner.exclude(todo.map((p) => join(repo, p)));
  return todo;
}
