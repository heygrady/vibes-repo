import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { findWorkspaceDirs } from "@heygrady/repo-doctor";
import { STANDARD_ROOT, type Link } from "./find.ts";
import { latestTag, tagVersion } from "./host.ts";

/** Where host repos are checked out, the same `~/projects/<repo>` convention find.ts uses. */
export const PROJECTS = join(homedir(), "projects");

/** True when version `a` is newer than `b` (dotted numbers; a prerelease suffix is ignored). */
export function isNewer(a: string, b: string): boolean {
  const parts = (v: string) => v.split("-")[0]?.split(".").map(Number) ?? [];
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const [p, q] = [x[i] ?? 0, y[i] ?? 0];
    if (Number.isNaN(p) || Number.isNaN(q)) return false;
    if (p !== q) return p > q;
  }
  return false;
}

/**
 * Where a published TS package lives on this machine: the standard's checkout for its own tools,
 * else a `<projects>/<repo>` whose name starts the package's (`@heygrady/<repo>-<folder>`, the
 * cross-repo name rule), confirmed by a workspace there declaring that name. Local only.
 */
export function tsHostOf(
  name: string,
  projects: string = PROJECTS,
  standard: string = STANDARD_ROOT,
): { repo: string; folder: string } | undefined {
  const rest = name.replace(/^@[^/]+\//, "");
  const repos = existsSync(projects)
    ? readdirSync(projects)
        .filter((r) => rest.startsWith(`${r}-`))
        .map((r) => join(projects, r))
    : [];
  for (const repo of [standard, ...repos]) {
    if (!existsSync(join(repo, ".git"))) continue;
    const dir = findWorkspaceDirs(repo).find((d) => d.hasPackageJson && d.name === name);
    if (dir) return { repo, folder: basename(dir.dir) };
  }
  return undefined;
}

/** The version a pinned range starts from (`^0.1.0` -> `0.1.0`), if it names one. */
function rangeBase(range: string): string | undefined {
  return /\d+(?:\.\d+)*/.exec(range)?.[0];
}

/**
 * The newest tag of a pinned link's package, when the host's local checkout has one newer than
 * the pin: Python's `<projects>/<repo from the git URL>` against its tag, TS's checkout
 * (`tsHostOf`) against the range's base version. Informational: no checkout, no tag or no newer
 * tag all give undefined, and nothing here throws.
 */
export function latestFor(
  link: Link,
  projects: string = PROJECTS,
  standard: string = STANDARD_ROOT,
): string | undefined {
  if (link.state !== "pinned") return undefined;
  if (link.language === "ts") {
    const base = rangeBase(link.target);
    const host = base ? tsHostOf(link.name, projects, standard) : undefined;
    const latest = host ? latestTag(host) : undefined;
    return latest && base && isNewer(tagVersion(latest), base) ? latest : undefined;
  }
  if (!link.tag) return undefined;
  const repoName = /([\w.-]+?)(?:\.git)?(?:[#?@].*)?$/.exec(
    link.target.split("/").slice(-1)[0] ?? "",
  )?.[1];
  const folder = link.tag.slice(0, link.tag.lastIndexOf("@"));
  if (!repoName || !folder || folder === link.tag) return undefined;
  const repo = join(projects, repoName);
  if (!existsSync(join(repo, ".git"))) return undefined;
  const latest = latestTag({ repo, folder });
  return latest && isNewer(tagVersion(latest), tagVersion(link.tag)) ? latest : undefined;
}

/** The links with `latest` set on each pinned link that is behind its host's checkout. */
export function withDrift(
  links: Link[],
  projects: string = PROJECTS,
  standard: string = STANDARD_ROOT,
): Link[] {
  return links.map((l) => {
    const latest = latestFor(l, projects, standard);
    return latest ? { ...l, latest } : l;
  });
}
