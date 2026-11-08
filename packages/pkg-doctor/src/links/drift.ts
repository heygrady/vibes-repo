import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Link } from "./find.ts";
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
 * The newest tag of a pinned Python link's package, when the host's local checkout
 * (`<projects>/<repo from the git URL>`) has one newer than the pin. Informational: no checkout,
 * no tag or no newer tag all give undefined, and nothing here throws.
 */
export function latestFor(link: Link, projects: string = PROJECTS): string | undefined {
  if (link.language !== "py" || link.state !== "pinned" || !link.tag) return undefined;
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

/** The links with `latest` set on each pinned Python link that is behind its host's checkout. */
export function withDrift(links: Link[], projects: string = PROJECTS): Link[] {
  return links.map((l) => {
    const latest = latestFor(l, projects);
    return latest ? { ...l, latest } : l;
  });
}
