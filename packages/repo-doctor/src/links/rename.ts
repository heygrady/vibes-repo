import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { githubScopes } from "./find.ts";

/** The registry host's namespace when `.yarnrc.yml` names no single GitHub Packages scope. */
export const DEFAULT_SCOPE = "heygrady";

/**
 * The published name of a workspace: `@<owner>/<repo>-<folder>`. A vendor constraint of the
 * registry host, not a style: GitHub Packages names npm packages by the owning account, so
 * every repo's packages share one namespace and the repo goes in the name (cross-repo skill).
 * A different host would change this function.
 */
export function publishedName(root: string, dir: string): string {
  const scopes = githubScopes(root);
  const scope = scopes.length === 1 ? scopes[0] : DEFAULT_SCOPE;
  const manifest = join(root, "package.json");
  const named = existsSync(manifest)
    ? (JSON.parse(readFileSync(manifest, "utf8")) as { name?: string }).name
    : undefined;
  const repo = (named ?? basename(root)).replace(/^@[^/]+\//, "");
  return `@${scope}/${repo}-${basename(dir)}`;
}

export interface RenameResult {
  readonly from: string;
  readonly to: string;
  /** Repo-relative files whose text changed. */
  readonly changed: readonly string[];
  /** What is left for a person or agent: publishing setup, consumers in other repos. */
  readonly todo: readonly string[];
  readonly sync: readonly (readonly string[])[];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Tracked and untracked-but-not-ignored files: never node_modules, never the lock. */
function repoFiles(root: string): string[] {
  return execFileSync("git", ["ls-files", "-z", "-co", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1 << 30,
  })
    .split("\0")
    .filter((p) => p && !p.endsWith(".lock") && existsSync(join(root, p)));
}

/**
 * Rename a TS workspace to its published name (or `to`), everywhere in the repo: its
 * `package.json` name, every dependency key on it, import specifiers (`"<old>"`, `"<old>/x"`),
 * docs. A whole-name match only: `@r/corpus` never touches `@r/corpus-units`. `yarn` refreshes
 * the lock. Returns why not, changing nothing, for a folder with no package.json.
 */
export function renameForPublish(at: string, dir: string, to?: string): RenameResult | string {
  const root = realpathSync(at);
  const path = join(root, dir, "package.json");
  if (!existsSync(path))
    return `${dir} has no package.json: only TS packages take the registry's name (a Python package's git source keeps its name)`;
  const manifest = JSON.parse(readFileSync(path, "utf8")) as {
    name?: string;
    private?: boolean;
    publishConfig?: { registry?: string };
  };
  const from = manifest.name;
  if (!from) return `${dir}/package.json has no name`;
  const target = to ?? publishedName(root, dir);
  if (from === target) return `${dir} is already ${target}`;
  const pattern = new RegExp(`${escape(from)}(?![\\w.-])`, "g");
  const changed: string[] = [];
  for (const file of repoFiles(root)) {
    const full = join(root, file);
    const buffer = readFileSync(full);
    if (buffer.includes(0)) continue;
    const text = buffer.toString("utf8");
    const next = text.replace(pattern, target);
    if (next !== text) {
      writeFileSync(full, next);
      changed.push(file);
    }
  }
  const todo: string[] = [];
  if (manifest.private)
    todo.push(`${dir}: drop "private": true so the release publishes it (toolchain sharing.md)`);
  if (!manifest.publishConfig?.registry)
    todo.push(`${dir}: add publishConfig.registry and the build (toolchain sharing.md)`);
  todo.push(
    `consumers in other repos that linked ${from}: run repo-doctor link again there, then pin once it is published`,
  );
  return { from, to: target, changed, todo, sync: [["yarn"]] };
}
