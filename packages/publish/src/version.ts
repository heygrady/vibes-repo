import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { changelogSection, prependChangelog } from "./changelog.ts";
import { isKept, readChangesets, type Changeset } from "./changesets.ts";
import { commitOnly, dirty, git, tracked, tryGit } from "./git.ts";
import { tagName } from "./history.ts";
import { cascadeBumps, dependencyGraph } from "./dependents.ts";
import type { Versioned } from "./ecosystems/types.ts";
import { extraManifests, findPackages, lockfileOf, writeVersion } from "./packages.ts";
import { pendingFor, type Pending } from "./pending.ts";
import { versioning } from "./opt-in.ts";
import { highest, type Bump } from "./policy.ts";

/** One package's next version and what it comes from. */
export interface PlannedVersion {
  readonly pkg: Versioned;
  readonly to: string;
  readonly bump: Bump;
  /** Its commits since the last bump, from git: the only input besides the overrides. */
  readonly pending?: Pending;
  /** Hand-written override files that name it (`.changeset/*.md`). */
  readonly changesets: readonly Changeset[];
  /**
   * Kept changesets the old post-commit hook committed for it (branches from before ADR 0003):
   * never read, removed by its version commit.
   */
  readonly kept: readonly string[];
  /** The workspace dependencies bumping with it, as `<folder> <version>` (dependents.ts). */
  readonly dependencies: readonly string[];
}

/**
 * What the version step would do, from git history (ADR 0003): each package's commits since its
 * last version, then the hand-written override files in `.changeset/`, applied as written (kept
 * changesets an old hook committed are skipped). Then every published dependent of a bumped
 * package gets at least a patch (`cascadeBumps`), and the plan runs dependencies first. Nothing
 * when the repo does not version (`versioning`).
 */
export function planVersions(root: string): PlannedVersion[] {
  if (!versioning(root).on) return [];
  const packages = findPackages(root);
  const byName = new Map(packages.map((p) => [p.name, p]));
  const files = readChangesets(root);
  const kept = files.filter(isKept);
  const written = files.filter((c) => !isKept(c));
  for (const c of written)
    for (const name of c.releases.keys())
      if (!byName.has(name)) throw new Error(`${c.path}: no workspace is named ${name}`);
  const own = new Map<string, { pending?: Pending; changesets: Changeset[]; bump: Bump }>();
  for (const pkg of packages) {
    const pending = pendingFor(root, pkg);
    const changesets = written.filter((c) => c.releases.has(pkg.name));
    const bump = highest([pending?.bump, ...changesets.map((c) => c.releases.get(pkg.name))]);
    if (bump) own.set(pkg.name, { pending, changesets, bump });
  }
  const bumps = new Map([...own].map(([name, o]) => [name, o.bump]));
  return [...cascadeBumps(dependencyGraph(root, packages), bumps)].flatMap(([name, c]) => {
    const pkg = byName.get(name);
    if (!pkg) return [];
    const mine = own.get(name);
    const dependencies = c.moved.map((m) => `${byName.get(m.name)?.folder ?? m.name} ${m.to}`);
    return [
      {
        pkg,
        to: c.to,
        bump: c.bump,
        pending: mine?.pending,
        changesets: mine?.changesets ?? [],
        kept: kept.filter((c) => c.releases.has(name)).map((c) => c.path),
        dependencies,
      },
    ];
  });
}

export function describePlan(v: PlannedVersion): string {
  const commits = v.pending
    ? `${v.pending.commits.length} commit(s) since ${v.pending.base.label}`
    : "";
  const files = v.changesets.length > 0 ? `${v.changesets.length} changeset file(s)` : "";
  const deps = v.dependencies.length > 0 ? `dependency bumps: ${v.dependencies.join(", ")}` : "";
  const from = [commits, files, deps].filter(Boolean).join(", ");
  return `${v.pkg.folder} ${v.pkg.version} -> ${v.to} (${v.bump}) from ${from}`;
}

/** What the version step would do, one line per package (`status`, `version --dry-run`). */
export function describePlans(plan: readonly PlannedVersion[]): string {
  return plan.length > 0 ? plan.map(describePlan).join("\n") : "nothing to version";
}

export interface VersionOptions {
  /** Commit and tag each package (default); false only writes the files. */
  readonly commit?: boolean;
  /**
   * Tag each version commit (default true). `vibes-publish ci` passes false when CI tags on `main`
   * after publishing.
   */
  readonly tag?: boolean;
  /**
   * Commit all bumped packages in one `chore(release): publish N package(s) [skip ci]` commit
   * instead of one commit per package (used by `vibes-publish ci` in `ciMode: "auto"`).
   */
  readonly combinedCommit?: boolean;
  readonly date?: string;
}

/**
 * Apply the plan: per package the manifest version, CHANGELOG.md, the lockfile of its ecosystem, the
 * override files used up and any kept changeset left by the old hook, then one
 * `chore(version): <folder>@<version>` commit and its tag.
 */
export function applyVersions(
  root: string,
  plan: readonly PlannedVersion[],
  options: VersionOptions = {},
): string[] {
  const commit = options.commit ?? true;
  const date = options.date ?? localDate(new Date());
  const locks = [...new Set(plan.flatMap((v) => lockfileOf(root, v.pkg)?.path ?? []))];
  refuseSharedFolders(root, plan);
  if (commit) refuseUnsafe(root, plan, locks);
  const uses = new Map<string, number>();
  for (const v of plan) for (const c of v.changesets) uses.set(c.path, (uses.get(c.path) ?? 0) + 1);
  const lines: string[] = [];
  const combinedPaths = new Set<string>();
  for (const v of plan) {
    writeVersion(root, v.pkg, v.to);
    const notes = v.changesets.map((c) => c.summary).filter(Boolean);
    if (v.dependencies.length > 0) notes.push(`Dependency bumps: ${v.dependencies.join(", ")}`);
    const section = changelogSection(v.to, date, v.pending?.commits ?? [], notes);
    const paths = [
      v.pkg.manifest,
      ...extraManifests(root, v.pkg),
      prependChangelog(root, v.pkg, section),
    ];
    const lock = lockfileOf(root, v.pkg);
    if (lock) {
      if (lock.refresh(root)) paths.push(lock.path);
      else
        lines.push(
          `${lock.path} not updated (${lock.retry} failed): run \`${lock.retry}\` and commit it`,
        );
    }
    const used = [...v.kept];
    for (const c of v.changesets) {
      const left = (uses.get(c.path) ?? 1) - 1;
      uses.set(c.path, left);
      if (left === 0) used.push(c.path);
    }
    const known = new Set(tracked(root, used));
    for (const path of used) {
      if (existsSync(join(root, path))) rmSync(join(root, path));
      if (known.has(path)) paths.push(path);
    }
    if (!commit) {
      lines.push(`${describePlan(v)} (written, not committed)`);
      continue;
    }
    if (options.combinedCommit) {
      for (const p of paths) combinedPaths.add(p);
      continue;
    }
    const tag = tagName(v.pkg, v.to);
    const sha = commitOnly(root, paths, message(v, tag));
    if (options.tag === false) {
      lines.push(`${sha} chore(version): ${tag}`);
      continue;
    }
    git(root, ["tag", "-a", tag, "-m", tag]);
    lines.push(`${sha} chore(version): ${tag}, tagged`);
  }
  if (commit && options.combinedCommit && plan.length > 0) {
    const sha = commitOnly(root, [...combinedPaths], combinedMessage(plan));
    if (options.tag !== false) {
      for (const v of plan) {
        const tag = tagName(v.pkg, v.to);
        git(root, ["tag", "-a", tag, "-m", tag]);
      }
    }
    const summary = `chore(release): publish ${plan.length} package${plan.length === 1 ? "" : "s"} [skip ci]`;
    lines.push(options.tag === false ? `${sha} ${summary}` : `${sha} ${summary}, tagged`);
  }
  return lines;
}

/** Today in the machine's time zone: a CHANGELOG date is the day the owner saw it happen. */
function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function message(v: PlannedVersion, tag: string): string {
  return `chore(version): ${tag}\n\n${describePlan(v)}.\n\nCommitted-by: vibes-publish (version step)`;
}

function combinedMessage(plan: readonly PlannedVersion[]): string {
  const noun = plan.length === 1 ? "package" : "packages";
  const body = plan.map((v) => `- ${describePlan(v)}`).join("\n");
  return `chore(release): publish ${plan.length} ${noun} [skip ci]\n\n${body}\n\nCommitted-by: vibes-publish (ci auto)`;
}

/** Stop before writing anything another agent has uncommitted, or any tag that already exists. */
function refuseUnsafe(
  root: string,
  plan: readonly PlannedVersion[],
  locks: readonly string[],
): void {
  const paths = plan.flatMap((v) => [
    v.pkg.manifest,
    ...extraManifests(root, v.pkg),
    `${v.pkg.dir}/CHANGELOG.md`,
    ...v.changesets.map((c) => c.path),
  ]);
  const busy = dirty(root, [...paths, ...locks]);
  if (busy.length > 0)
    throw new Error(`uncommitted changes in ${busy.join(", ")}: run the commit pass first`);
  const taken = plan
    .map((v) => tagName(v.pkg, v.to))
    .filter((tag) => tryGit(root, ["rev-parse", "-q", "--verify", `refs/tags/${tag}`]))
    .toSorted();
  if (taken.length > 0)
    throw new Error(
      `tags already exist: ${taken.join(", ")}; nothing was committed (a tag names <folder>@<version>: is that version released already?)`,
    );
}

/**
 * The folder is a package's identity (its tag, its commit scope), so a planned
 * package whose folder name another workspace shares is refused before anything is written, naming
 * every folder (pkg-doctor's `folder-name` rule says the same at check time).
 */
function refuseSharedFolders(root: string, plan: readonly PlannedVersion[]): void {
  const all = findPackages(root);
  const shared = [...new Set(plan.map((v) => v.pkg.folder))]
    .map((folder) => ({ folder, dirs: all.filter((p) => p.folder === folder).map((p) => p.dir) }))
    .filter((s) => s.dirs.length > 1);
  if (shared.length > 0)
    throw new Error(
      `${shared.map((s) => `folder name ${s.folder} is shared by ${s.dirs.toSorted().join(", ")}`).join("; ")}: tags would collide; rename the folders first (pkg-doctor folder-name), nothing was written`,
    );
}
