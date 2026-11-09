import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { stringValue } from "@heygrady/repo-doctor";

/** A package in another repo (the host), as a link or a pin needs to know it. */
export interface Host {
  /** The host repo's root (absolute). */
  readonly repo: string;
  /** The package folder (absolute). */
  readonly dir: string;
  /** The package folder inside the host repo (`packages/rig-core`): a git source's subdirectory. */
  readonly subdirectory: string;
  /** The folder name: the tag prefix (`rig-core@0.2.0`, the publish skill). */
  readonly folder: string;
  readonly language: "ts" | "py";
  readonly name: string;
  /** TS only: `"private": true`, so the publish step skips it. */
  readonly private: boolean;
  /** TS only: `publishConfig.registry` is set. */
  readonly publishes: boolean;
}

function git(cwd: string, args: readonly string[]): string | undefined {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return undefined;
  }
}

/** The package at `path` (a folder with a package.json or a pyproject.toml), or why not. */
export function readHost(path: string): Host | string {
  const dir = existsSync(path) ? realpathSync(resolve(path)) : resolve(path);
  if (!existsSync(dir)) return `no such folder: ${path}`;
  const repo = git(dir, ["rev-parse", "--show-toplevel"]);
  if (!repo) return `${path} is not in a git repo`;
  const subdirectory = relative(realpathSync(repo), dir);
  const base = { repo: realpathSync(repo), dir, subdirectory, folder: basename(dir) };
  if (existsSync(join(dir, "package.json"))) {
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as {
      name?: string;
      private?: boolean;
      publishConfig?: { registry?: string };
    };
    if (!pkg.name) return `${path}/package.json has no name`;
    return {
      ...base,
      language: "ts",
      name: pkg.name,
      private: pkg.private === true,
      publishes: Boolean(pkg.publishConfig?.registry),
    };
  }
  if (existsSync(join(dir, "pyproject.toml"))) {
    const name = stringValue(readFileSync(join(dir, "pyproject.toml"), "utf8"), "project", "name");
    if (!name) return `${path}/pyproject.toml has no [project] name`;
    return { ...base, language: "py", name, private: false, publishes: true };
  }
  return `${path} has no package.json or pyproject.toml`;
}

/** The newest `<folder>@<version>` tag in the host repo, if it has been versioned. */
export function latestTag(host: Pick<Host, "repo" | "folder">): string | undefined {
  const tags = git(host.repo, ["tag", "--list", `${host.folder}@*`, "--sort=-v:refname"]);
  return tags?.split("\n").find(Boolean);
}

export function tagExists(repo: string, tag: string): boolean {
  return git(repo, ["rev-parse", "-q", "--verify", `refs/tags/${tag}`]) !== undefined;
}

/**
 * The host's `origin` as a URL uv can fetch: scp-style `git@github.com:o/r.git` becomes
 * `ssh://git@github.com/o/r.git`. Undefined when the repo has no remote.
 */
export function remoteUrl(repo: string): string | undefined {
  const url = git(repo, ["remote", "get-url", "origin"]);
  if (!url) return undefined;
  const scp = /^([\w.-]+@[\w.-]+):(?!\/)(.+)$/.exec(url);
  return scp ? `ssh://${scp[1]}/${scp[2]}` : url;
}

/** `rig-core@0.2.0` -> `0.2.0`. */
export function tagVersion(tag: string): string {
  return tag.slice(tag.lastIndexOf("@") + 1);
}

/**
 * Why a link cannot be pinned for want of a version tag: names the tag it needs
 * (`<folder>@<version>`) and the repo whose ceremony (`vibes-flow ceremony`, or `publish` there)
 * makes it. Nothing is pinned until that repo has released.
 */
export function noTagMessage(name: string, host: Pick<Host, "repo" | "folder">): string {
  return `${name} has no ${host.folder}@<version> tag in ${host.repo} yet: that repo's ceremony (vibes-flow ceremony, publish skill) makes the tag. Pin after it has run, or pass --tag. The link stays.`;
}
