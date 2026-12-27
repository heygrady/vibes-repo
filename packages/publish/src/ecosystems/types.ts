/** A workspace with a version: a node package, a uv member, or any other ecosystem's. */
export interface Versioned {
  /** Repo-relative folder, e.g. `packages/block-store`. */
  readonly dir: string;
  /** The folder name: the commit scope and the tag prefix (`block-store@0.1.0`). */
  readonly folder: string;
  /** The manifest's name: what a changeset file names (`@heygrady/git-hooks`, `block-store`). */
  readonly name: string;
  /** The ecosystem that found it (`Ecosystem.kind`). */
  readonly kind: string;
  /** Repo-relative manifest path. */
  readonly manifest: string;
  readonly version: string;
  /** A content package (`"vibes": { "kind": "skills" }`, policy.ts `CONTENT_KINDS`): docs bump it. */
  readonly content?: boolean;
}

/** A workspace in the dependency graph: what it is called and which workspaces it depends on. */
export interface DependencyNode {
  readonly name: string;
  readonly version: string;
  /** Never installed by version (npm's `"private": true`), so nothing cascades into it. */
  readonly private: boolean;
  /** The names of the workspaces its published dependencies name. */
  readonly deps: readonly string[];
}

/** A lockfile a version change leaves stale. */
export interface Lockfile {
  /** Repo-relative path, committed with the version change. */
  readonly path: string;
  /** Refresh it; false when the tool failed. */
  readonly refresh: (root: string) => boolean;
  /** What to tell the owner when `refresh` failed (the command to run by hand). */
  readonly retry: string;
}

/**
 * One language's side of versioning: how to find its workspaces, read and write a version,
 * name the workspace dependencies that cascade, and refresh a lockfile. The shared core (policy,
 * history, cascade, CHANGELOG, tags, CI) asks and never branches on the language: a new language
 * is one new file here, listed in `index.ts`.
 */
export interface Ecosystem {
  /** `Versioned.kind`. */
  readonly kind: string;
  /** The workspace at `dir` (repo-relative), if this ecosystem owns it and it has a plain version. */
  readonly find: (root: string, dir: string, folder: string) => Versioned | undefined;
  /** The version in a manifest's text, if any (also for old revisions of it). */
  readonly versionIn: (text: string) => string | undefined;
  /** A `git log -G` pattern that matches the manifest's version line. */
  readonly versionLine: string;
  /** Write the version into the manifest (leaving every other byte alone); the other files it touched. */
  readonly write: (root: string, pkg: Versioned, version: string) => string[];
  /** Other repo-relative files that carry the version and are written with it. */
  readonly extraFiles: (root: string, pkg: Versioned) => string[];
  /** Its node in the dependency graph; `all` is every workspace of every ecosystem. */
  readonly dependencies: (
    root: string,
    pkg: Versioned,
    all: readonly Versioned[],
  ) => DependencyNode;
  /** The lockfile its version changes stale, when the repo has one. */
  readonly lockfile?: Lockfile;
  /** Optional artifact/build verification for this ecosystem's packages; returns failure messages. */
  readonly verify?: (
    root: string,
    pkgs: readonly Versioned[],
    say?: (line: string) => void,
  ) => string[];
}
