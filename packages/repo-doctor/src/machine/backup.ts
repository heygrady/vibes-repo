/**
 * Time Machine for the whole machine: the shared caches in the home folder, and in every project
 * under one folder what its own backup scope says (`storage/backup-scope.ts`). It only sets
 * exclusions, and deletes nothing, so a project needs no setup to be covered.
 */
import { existsSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { type BackupRunner, rebuiltFolders, scopeOf } from "../storage/backup-scope.ts";
import { checkStorage } from "../storage/check.ts";

/**
 * Shared caches, from the home folder: each comes back by itself when a tool next needs it.
 * `~/Library/Caches` is out already (macOS does it). Installed programs and toolchains are not
 * caches and stay in the backup.
 */
export const MACHINE_CACHES: readonly string[] = [
  ".cache",
  ".yarn/berry",
  ".npm/_cacache",
  ".npm/_npx",
  ".pnpm-store",
  "Library/pnpm/store",
  ".bun/install/cache",
  ".cargo/registry",
  ".cargo/git",
  ".gradle/caches",
  "go/pkg/mod",
  "Library/Developer/Xcode/DerivedData",
];

const MARKS = [".git", "package.json", "pyproject.toml", "Cargo.toml", "deno.json"];

const folders = (dir: string): string[] => {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => join(dir, e.name));
  } catch {
    return []; // not there, or not ours to read
  }
};

/** Every project under `top`, up to two folders of projects deep, and each one's agent worktrees. */
export function projectsUnder(top: string, depth = 2): string[] {
  return folders(top)
    .filter((dir) => !/(^|\/)(\.[^/]*|node_modules)$/u.test(dir))
    .flatMap((dir) => {
      if (MARKS.some((m) => existsSync(join(dir, m))))
        return [dir, ...folders(join(dir, ".claude/worktrees"))];
      return depth > 0 ? projectsUnder(dir, depth - 1) : [];
    });
}

/** The folder that holds the projects: the first one under `home` on the way to `cwd`. */
export function projectsFolder(home: string, cwd: string): string | undefined {
  const [first] = relative(home, cwd).split(sep);
  return first && first !== ".." ? join(home, first) : undefined;
}

export interface BackupAll {
  /** What was backed up and should not be: excluded now with `apply`. */
  readonly added: readonly string[];
  /** Everything that belongs out of the backup. */
  readonly scope: number;
  readonly projects: readonly string[];
  /** One line per project that could not be read, or path that could not be excluded. */
  readonly problems: readonly string[];
}

/** The scope of one project: its storage table and records when it has them, else the installs. */
function scopeOfProject(repo: string): string[] {
  const full = existsSync(join(repo, "docs/storage.md"));
  // `.local` only: an `.archive` can be another drive with a million files, and is not in the scope
  const report = full && checkStorage(repo, { roots: [".local"], sizeOf: () => 0 });
  return report ? scopeOf(repo, report) : rebuiltFolders(repo);
}

const said = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function backupAll(
  home: string,
  runner: BackupRunner,
  options: { readonly top?: string; readonly apply?: boolean } = {},
): BackupAll {
  const projects = options.top ? projectsUnder(options.top) : [];
  if (!runner.available) return { added: [], scope: 0, projects, problems: [] };
  const problems: string[] = [];
  const scope = MACHINE_CACHES.map((p) => join(home, p)).filter((p) => existsSync(p));
  for (const repo of projects) {
    try {
      scope.push(...scopeOfProject(repo).map((p) => join(repo, p)));
    } catch (error) {
      problems.push(`${repo}: ${said(error)}`);
    }
  }
  const done = runner.excluded(scope);
  let added = scope.filter((p) => !done.has(p));
  if (options.apply && added.length > 0) {
    try {
      runner.exclude(added);
    } catch (error) {
      problems.push(said(error).split("\n")[0]!);
    }
    const now = runner.excluded(added); // what tmutil says, not what we asked for
    problems.push(...added.filter((p) => !now.has(p)).map((p) => `${p}: still backed up`));
    added = added.filter((p) => now.has(p));
  }
  return { added, scope: scope.length, projects, problems };
}

/** One line per project and a last line with the totals; `~` for the home folder. */
export function backupLines(got: BackupAll, home: string, apply: boolean): string[] {
  const short = (text: string): string => text.replaceAll(`${home}/`, "~/");
  const verb = apply ? "out of Time Machine now" : "backed up, and rebuildable";
  const by = Map.groupBy(got.added, (p) => got.projects.findLast((r) => p.startsWith(`${r}/`)));
  const lines = [...by].flatMap(([repo, paths]) => {
    if (!repo) return paths.map((p) => `${verb}: ${short(p)}`);
    const names = [...new Set(paths.map((p) => p.slice(repo.length + 1)))];
    const more = names.length > 3 ? ` and ${names.length - 3} more` : "";
    return [`${verb}: ${short(repo)}: ${names.slice(0, 3).join(", ")}${more}`];
  });
  return [
    ...lines,
    ...got.problems.map((p) => `not done: ${short(p)}`),
    `Time Machine: ${got.scope} rebuildable folders in ${got.projects.length} projects and the shared ` +
      `caches; ${got.added.length} ${apply ? "newly excluded" : "still backed up (--apply excludes them)"}`,
  ];
}
