import { basename } from "node:path";
import { findWorkspaceDirs } from "@heygrady/repo-doctor";
import { tryGit } from "../../git.ts";
import type { Change } from "./changes.ts";

export interface Group {
  /** Stable name of the group: the scope, or `devnotes`, `repo`. */
  readonly id: string;
  /** The commit scope to use (workspace folder name, `devnotes`, `repo`, a skill name). */
  readonly scope: string;
  /** A starting type: `docs` for devnotes and Markdown-only groups, `chore` for changesets. */
  readonly type: string;
  /** Paths for `git commit --`: new paths and, for renames, the old ones. */
  readonly paths: readonly string[];
  /** The header's start, `<type>(<scope>): `: the agent adds what changed (`--message`). */
  readonly stub: string;
  /** The agent's commit message; `--apply` refuses a plan where one is missing. */
  readonly message?: string;
  /** Every path is a deletion (or a rename's old side): the message says remove, never add. */
  readonly deletesOnly?: boolean;
}

const LOCKFILES = new Set(["yarn.lock", "uv.lock", "package-lock.json", "pnpm-lock.yaml"]);

/** Which group a path belongs to (commit-everything step 4). `dirs` are the workspace folders. */
export function scopeOf(path: string, dirs: readonly string[]): { id: string; scope: string } {
  // A skill's own scope, even when skills/ is a workspace (the skills package).
  const skill = /^skills\/([^/]+)\//.exec(path)?.[1];
  if (skill) return { id: `skills/${skill}`, scope: skill };
  const dir = dirs.find((d) => path === d || path.startsWith(`${d}/`));
  if (dir) return { id: dir, scope: basename(dir) };
  if (path.startsWith(".devnotes/")) return { id: "devnotes", scope: "devnotes" };
  const changeset = /^\.changeset\/(?:python\/)?([^/]+)\.md$/.exec(path)?.[1];
  if (changeset && changeset !== "README")
    return { id: `changeset:${changeset}`, scope: changeset };
  return { id: "repo", scope: "repo" };
}

const isDoc = (p: string) => p.endsWith(".md") || p.startsWith(".devnotes/");

/** The manifest whose change a lockfile records. */
const MANIFEST_OF: Record<string, string> = {
  "yarn.lock": "package.json",
  "package-lock.json": "package.json",
  "pnpm-lock.yaml": "package.json",
  "uv.lock": "pyproject.toml",
};

/** Group changed files by package, `.devnotes/`, kept changesets, skills and the root. */
export function groupChanges(root: string, changes: readonly Change[]): Group[] {
  const dirs = findWorkspaceDirs(root).map((d) => d.dir);
  // On a case-insensitive checkout the old name of a case-only rename is an alias of the new one.
  const ignoreCase = tryGit(root, ["config", "--get", "core.ignorecase"]) === "true";
  return groupPaths(changes, dirs, ignoreCase);
}

/**
 * The pure grouping. Each path is listed once, in the group that owns it. Both sides of a rename
 * go in the destination's group, so a move across packages is one commit (git keeps the rename,
 * and neither half is left unbuildable); it starts as `refactor`. A plain deletion belongs to the
 * folder it left.
 */
export function groupPaths(
  changes: readonly Change[],
  dirs: readonly string[],
  ignoreCase: boolean,
): Group[] {
  const byId = new Map<
    string,
    {
      scope: string;
      paths: string[];
      docsOnly: boolean;
      changeset: boolean;
      deletes: boolean;
      moved?: boolean;
    }
  >();
  const claimed = new Set<string>();
  // Lockfiles ride with the change that caused them (commit-everything step 4): the one workspace
  // whose manifest changed alongside; with none, or several, or the root's own, they stay in `repo`.
  const lockHome = (path: string): { id: string; scope: string } | undefined => {
    const manifest = MANIFEST_OF[path];
    if (!manifest) return undefined;
    const owners = new Set(
      changes
        .filter((c) => basename(c.path) === manifest)
        .map((c) => (c.path === manifest ? "repo" : scopeOf(c.path, dirs).id)),
    );
    if (owners.size !== 1 || owners.has("repo")) return undefined;
    const id = [...owners][0]!;
    return id.startsWith("changeset:") || id === "devnotes" ? undefined : scopeOf(`${id}/x`, dirs);
  };
  const add = (path: string, docsOnly: boolean, deleted: boolean, homeOf = path) => {
    if (claimed.has(path)) return;
    claimed.add(path);
    const { id, scope } = lockHome(homeOf) ?? scopeOf(homeOf, dirs);
    const group = byId.get(id) ?? {
      scope,
      paths: [],
      docsOnly: true,
      deletes: true,
      changeset: id.startsWith("changeset:"),
    };
    group.paths.push(path);
    group.docsOnly &&= docsOnly;
    group.deletes &&= deleted;
    if (homeOf !== path && scopeOf(path, dirs).id !== id) group.moved = true;
    byId.set(id, group);
  };
  for (const c of changes) {
    const from =
      c.from && ignoreCase && c.from.toLowerCase() === c.path.toLowerCase() ? undefined : c.from;
    add(c.path, isDoc(c.path), c.status.includes("D"));
    // The old side of a rename stays with its new side, even in another package: one commit keeps
    // git's rename and each commit buildable.
    if (from) add(from, isDoc(from), true, c.path);
  }
  const rank = (id: string) =>
    id === "repo"
      ? 4
      : id === "devnotes"
        ? 3
        : id.startsWith("changeset:")
          ? 2
          : id.startsWith("skills/")
            ? 1
            : 0;
  return [...byId]
    .toSorted(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([id, g]) => {
      const type = g.changeset
        ? "chore"
        : g.docsOnly
          ? "docs"
          : g.deletes || g.moved
            ? "refactor"
            : LOCKFILES.has(g.paths[0] ?? "")
              ? "chore"
              : "feat";
      return {
        id,
        scope: g.scope,
        type,
        stub: `${type}(${g.scope}): `,
        paths: g.paths.toSorted(),
        ...(g.deletes ? { deletesOnly: true } : {}),
      };
    });
}
