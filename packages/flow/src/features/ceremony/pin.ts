import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { latestTag, link, pinMany, readHost } from "@heygrady/repo-doctor";
import { RefusalError } from "../../errors.ts";
import { crossRepoLinks } from "../../links.ts";
import { git, rawGit, tryGit } from "../../git.ts";
import type { PinnedLink } from "./resume.ts";
import type { Shell } from "./shell.ts";

/** The hot (linked) cross-repo links of the repo, one per package, with the folder they point at. */
export function hotLinks(root: string): PinnedLink[] {
  const seen = new Set<string>();
  const out: PinnedLink[] = [];
  for (const l of crossRepoLinks(root)) {
    if (l.state !== "linked" || seen.has(`${l.language} ${l.name}`)) continue;
    seen.add(`${l.language} ${l.name}`);
    out.push({
      language: l.language,
      name: l.name,
      dir: resolve(root, dirname(l.manifest), l.target),
    });
  }
  return out;
}

const normal = (name: string): string => name.toLowerCase().replace(/[-_.]+/g, "-");

/** Names a Python package lists under `[project] dependencies`, normalised. */
export function pythonDependencies(dir: string): string[] {
  const file = join(dir, "pyproject.toml");
  if (!existsSync(file)) return [];
  const body = /^dependencies\s*=\s*\[([\s\S]*?)\n?\]/m.exec(readFileSync(file, "utf8"))?.[1] ?? "";
  return [...body.matchAll(/"\s*([A-Za-z0-9._-]+)/g)].map((m) => normal(m[1] ?? ""));
}

/**
 * The tag each Python link is pinned at. The default is the host's newest tag for the package
 * (left to `pin`). The same-tag rule (`261108-standards-pin-same-tag-for-workspace-deps`): when
 * another hot link's package depends on this one, as a workspace dependency in the same host,
 * this one is pinned at the depending package's tag, so both resolve to one version of the repo.
 */
export function sameTags(links: readonly PinnedLink[]): Map<string, string> {
  const py = links.filter((l) => l.language === "py");
  const tags = new Map<string, string>();
  for (const dependency of py)
    for (const dependent of [...py].sort((a, b) => a.name.localeCompare(b.name))) {
      if (
        dependent === dependency ||
        !pythonDependencies(dependent.dir).includes(normal(dependency.name))
      )
        continue;
      const host = readHost(dependent.dir);
      const theirs = readHost(dependency.dir);
      // Only within one host repo: rig-core's tag names a vibes-model tree, but embeddings' tag
      // is a football-scans tree with no match-core in it.
      if (typeof host === "string" || typeof theirs === "string" || host.repo !== theirs.repo)
        continue;
      const tag = latestTag(host);
      if (tag) tags.set(dependency.name, tag);
      break;
    }
  return tags;
}

/**
 * The tag each link is pinned at, always explicit: the same-tag rule's, else the newest tag of
 * the package's own folder in its host repo. On a resume this moves an old pin to a tag released
 * in between. A package with no tag is left out, and `pin` refuses it, naming the tag.
 */
export function chosenTags(links: readonly PinnedLink[]): Map<string, string> {
  const tags = sameTags(links);
  for (const l of links) {
    if (tags.has(l.name)) continue;
    const host = readHost(l.dir);
    const tag = typeof host === "string" ? undefined : latestTag(host);
    if (tag) tags.set(l.name, tag);
  }
  return tags;
}

/**
 * A link line in a manifest: a `[tool.uv.sources]` entry (`name = { path = ... }` or
 * `{ git = ... }`) or a `portal:`/`link:` resolution. Flow's own pins and relinks change only
 * these, so they are not code a pin would lack.
 */
const LINK_LINE =
  /^\s*("?[@\w./-]+"?\s*[=:]\s*(\{\s*(path|git)\s*=|"(portal|link):)|"?[@\w./-]+"?\s*:\s*"\^?\d)/;

/**
 * The changed lines in `subdirectory` since `tag` that are not link lines (at most a few, for
 * the message). Empty means the folder holds only pin and relink edits since the tag.
 */
export function unreleasedChanges(repo: string, tag: string, subdirectory: string): string[] {
  const diff = tryGit(repo, ["diff", "--unified=0", `${tag}..HEAD`, "--", subdirectory]) ?? "";
  const out: string[] = [];
  let file = "";
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) file = line.slice(6);
    if (line.startsWith("+++") || line.startsWith("---") || !/^[+-]/.test(line)) continue;
    const body = line.slice(1);
    if (body.trim() === "" || LINK_LINE.test(body)) continue;
    out.push(`${file}: ${body.trim().slice(0, 60)}`);
  }
  return out;
}

/** Paths git reports as changed, for the pin commit. */
function changedPaths(root: string): string[] {
  return (rawGit(root, ["status", "--porcelain", "--untracked-files=no"]) ?? "")
    .split("\n")
    .filter(Boolean)
    .map((l) => l.slice(3).replace(/^.* -> /, ""));
}

/** Pin every hot link and commit the result as `chore(repo): pin ...`. Returns what was pinned. */
export function pinAll(root: string, links: readonly PinnedLink[], shell: Shell): string[] {
  const tags = chosenTags(links);
  const lines: string[] = [];
  for (const l of links)
    if (!existsSync(l.dir))
      throw new RefusalError(
        ["pin-failed"],
        `${l.name}: the linked folder ${l.dir} does not exist on this machine`,
      );
  // The upstream must be released first: a pin at its newest tag would lack the code the branch uses.
  for (const l of links) {
    const host = readHost(l.dir);
    const tag = tags.get(l.name);
    if (typeof host === "string" || !tag) continue;
    const unreleased = unreleasedChanges(host.repo, tag, host.subdirectory);
    if (unreleased.length > 0)
      throw new RefusalError(
        ["pin-failed"],
        `${l.name}: ${host.repo} has changes in ${host.subdirectory} since ${tag} (${unreleased.slice(0, 3).join("; ")}), so a pin would lack code this branch may use. Release ${basename(host.repo)} first (its ceremony), then rerun.`,
      );
  }
  // One batch, one install per language: links that need each other (a portal tool on a
  // `workspace:*` sibling; rig-core on match-core) cannot be installed one at a time. A refusal
  // puts every manifest back, so the tree is as it was.
  const results = pinMany(
    root,
    links.map((l) => ({ name: l.name, tag: tags.get(l.name) })),
  );
  if (typeof results === "string") throw new RefusalError(["pin-failed"], results);
  for (const result of results) {
    lines.push(...result.changed);
    for (const [cmd, ...args] of result.sync) {
      const done = shell(root, cmd!, args);
      if (done.status !== 0)
        throw new RefusalError(
          ["pin-failed"],
          `${cmd} ${args.join(" ")} failed after pinning ${result.name}`,
        );
    }
  }
  const paths = changedPaths(root);
  if (paths.length > 0) {
    git(root, ["add", "--", ...paths]);
    git(root, [
      "commit",
      "-q",
      "-m",
      `chore(repo): pin ${links.map((l) => l.name).join(", ")}`,
      "--",
      ...paths,
    ]);
  }
  return lines;
}

/** Link the pinned packages again on the next branch and commit it as `chore(repo): relink ...`. */
export function relinkAll(root: string, links: readonly PinnedLink[], shell: Shell): string[] {
  const lines: string[] = [];
  const before = new Set(changedPaths(root));
  for (const l of links) {
    const result = link(root, l.dir);
    if (typeof result === "string")
      throw new RefusalError(["pin-failed"], `relink ${l.name}: ${result}`);
    lines.push(...result.changed);
    for (const [cmd, ...args] of result.sync) shell(root, cmd!, args);
  }
  const paths = changedPaths(root).filter((p) => !before.has(p));
  if (paths.length > 0) {
    git(root, ["add", "--", ...paths]);
    git(root, [
      "commit",
      "-q",
      "-m",
      `chore(repo): relink ${links.map((l) => l.name).join(", ")}`,
      "--",
      ...paths,
    ]);
  }
  return lines;
}
