import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { basename, join } from "node:path";
import { normalize, pyDeclared } from "../py-declared.ts";
import { stringValue } from "../toml.ts";
import { readText } from "../workspaces.ts";
import { PROJECTS } from "./drift.ts";
import { field, findLinks, uvSources } from "./find.ts";
import { latestTag, noTagMessage, readHost } from "./host.ts";
import { linkedPyDir, sourceManifest } from "./py.ts";

/**
 * A host release pins as a set (ticket 261108-standards-pin-same-tag-for-workspace-deps): a
 * Python package's workspace siblings come from the same host commit, so a consumer that takes
 * two of them (rig-core and match-core, rig-core depending on match-core) pins both at one tag.
 * A split set makes uv report "conflicting URLs" for the shared package. Policy, not a guess:
 * the set is read from the host's manifests at the tag it is pinned at (`docs/links.md`).
 */

/** Where a consumer's Python link or git pin comes from: the host checkout and the package folder there. */
export interface Checkout {
  readonly repo: string;
  readonly subdirectory: string;
}

/** A Python package in the host at one tag: its folder and what it depends on (normalized). */
interface Node {
  readonly subdirectory: string;
  readonly deps: ReadonlySet<string>;
}

function git(repo: string, args: readonly string[]): string | undefined {
  try {
    return execFileSync("git", args, {
      cwd: repo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return undefined;
  }
}

/** The commit a tag names, so two tags on one commit count as one. */
export function commitOf(repo: string, tag: string): string | undefined {
  return git(repo, ["rev-parse", "-q", "--verify", `refs/tags/${tag}^{commit}`])?.trim();
}

/**
 * The host checkout of a consumer's Python package: a linked one's folder, or for a git pin the
 * `<projects>/<repo>` its URL names (the convention `links` uses). Undefined when it is not on
 * this machine; then nothing here can read its manifests and the pin goes ahead alone.
 */
export function pyCheckout(
  root: string,
  name: string,
  projects: string = PROJECTS,
): Checkout | undefined {
  const dir = linkedPyDir(root, name);
  if (dir) {
    const host = readHost(dir);
    return typeof host === "string" ? undefined : host;
  }
  const manifest = sourceManifest(root, name);
  const table = manifest ? (uvSources(readText(root, manifest)).get(name) ?? "") : "";
  const url = field(table, "git");
  const repoName = url && /([\w.-]+?)(?:\.git)?$/.exec(url.split("/").at(-1) ?? "")?.[1];
  const repo = repoName ? join(projects, repoName) : undefined;
  if (!repo || !existsSync(join(repo, ".git"))) return undefined;
  return { repo: realpathSync(repo), subdirectory: field(table, "subdirectory") ?? "" };
}

/** A host package's pyproject.toml as it was at `tag` (empty when it was not there). */
export function manifestAt(repo: string, tag: string, subdirectory: string): string {
  return git(repo, ["show", `${tag}:${subdirectory}/pyproject.toml`]) ?? "";
}

/** Every Python package in the host at `tag`, by normalized name, read from its manifests there. */
export function graphAt(repo: string, tag: string): Map<string, Node> {
  const graph = new Map<string, Node>();
  const files = (git(repo, ["ls-tree", "-r", "--name-only", tag]) ?? "")
    .split("\n")
    .filter((p) => p.endsWith("/pyproject.toml"));
  for (const path of files) {
    const toml = manifestAt(repo, tag, path.slice(0, -"/pyproject.toml".length));
    const name = stringValue(toml, "project", "name");
    if (name)
      graph.set(normalize(name), {
        subdirectory: path.slice(0, -"/pyproject.toml".length),
        deps: pyDeclared(toml).runtime,
      });
  }
  return graph;
}

/** What `name` depends on in the host, directly or through other packages there. */
export function closure(graph: ReadonlyMap<string, Node>, name: string): Set<string> {
  const seen = new Set<string>();
  const todo = [...(graph.get(normalize(name))?.deps ?? [])];
  for (let next = todo.pop(); next !== undefined; next = todo.pop()) {
    if (seen.has(next) || !graph.has(next)) continue;
    seen.add(next);
    todo.push(...(graph.get(next)?.deps ?? []));
  }
  return seen;
}

/** The consumer's packages tied to `name` through the host graph: either depends on the other. */
function setOf(graph: ReadonlyMap<string, Node>, name: string, siblings: readonly string[]) {
  const set = [name];
  const tied = (a: string, b: string) =>
    closure(graph, a).has(normalize(b)) || closure(graph, b).has(normalize(a));
  for (let grew = true; grew;) {
    grew = false;
    for (const s of siblings)
      if (!set.includes(s) && set.some((m) => tied(m, s))) {
        set.push(s);
        grew = true;
      }
  }
  return set.sort();
}

/** The consumer's Python packages (linked or pinned) from the same host checkout as `name`. */
function siblingsOf(root: string, name: string, at: Checkout, projects: string): string[] {
  const names = new Set(findLinks(root).flatMap((l) => (l.language === "py" ? [l.name] : [])));
  names.delete(name);
  return [...names].filter((n) => pyCheckout(root, n, projects)?.repo === at.repo);
}

/** One link for `pinMany`: its name and, optionally, the tag to pin it at. */
export interface PinRequest {
  readonly name: string;
  readonly tag?: string;
}

/**
 * What `pin <name>` pins: `name` alone, or with the consumer's other packages from its host
 * that it depends on or that depend on it (through the host's workspace graph at the tag), all
 * at one tag. With `tag` given the set takes it. Without, it is the newest tag of the set's
 * dependent (the package nothing else in the set depends on): its release names the commit its
 * dependencies were released with. Two dependents whose newest tags name different commits
 * cannot share one, so it says why and asks for `--tag`.
 */
export function pinSet(
  at: string,
  name: string,
  tag?: string,
  projects: string = PROJECTS,
): PinRequest[] | string {
  const root = realpathSync(at);
  const alone = [{ name, ...(tag ? { tag } : {}) }];
  const self = pyCheckout(root, name, projects);
  if (!self) return alone;
  const siblings = siblingsOf(root, name, self, projects);
  if (siblings.length === 0) return alone;
  // Untagged itself, its dependents may still have tags: read the set at the host's HEAD first.
  let chosen = tag ?? latestTag({ repo: self.repo, folder: basename(self.subdirectory) }) ?? "HEAD";
  // Up to three reads: the set at the package's own tag can name a dependent whose tag differs.
  for (let round = 0; chosen && round < 3; round++) {
    const graph = graphAt(self.repo, chosen);
    const set = setOf(graph, name, siblings);
    if (set.length === 1) return alone;
    const as = chosen;
    if (tag) return set.map((n) => ({ name: n, tag: as }));
    const dependents = set.filter(
      (a) => !set.some((b) => b !== a && closure(graph, b).has(normalize(a))),
    );
    const tops = dependents.map((d) => {
      const folder = basename(graph.get(normalize(d))?.subdirectory ?? d);
      return { name: d, folder, tag: latestTag({ repo: self.repo, folder }) };
    });
    const untagged = tops.find((t) => !t.tag);
    if (untagged) return noTagMessage(untagged.name, { repo: self.repo, folder: untagged.folder });
    const commits = new Set(tops.map((t) => commitOf(self.repo, t.tag ?? "")));
    if (commits.size > 1)
      return `${set.join(", ")} come from one host commit in ${self.repo} and pin as a set, but their dependents' newest tags ${tops.map((t) => t.tag).join(" and ")} name different commits: pass --tag <one of them> to pin the set there. Nothing changed.`;
    const next = commits.has(commitOf(self.repo, chosen)) ? chosen : (tops[0]?.tag ?? chosen);
    if (next === chosen) return set.map((n) => ({ name: n, tag: as }));
    chosen = next;
  }
  return alone;
}
