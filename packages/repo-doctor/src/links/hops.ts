import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { normalize, pyDeclared } from "../py-declared.ts";
import { stringArray, stringValue } from "../toml.ts";
import { readText } from "../workspaces.ts";
import { field, findLinks, type Link, STANDARD_ROOT, uvSources } from "./find.ts";
import { readHost, type Host } from "./host.ts";
import { tsSiblings } from "./ts-set.ts";

/**
 * A link in a linked checkout: the second hop (and further). The consumer reaches `target`
 * through the packages in `via`, so it depends on a checkout it never names.
 */
export interface Hop {
  readonly language: "ts" | "py";
  readonly name: string;
  /** The folder, absolute (it was written relative to the host's manifest). */
  readonly target: string;
  /** The host repo that holds the link (absolute) and its manifest there. */
  readonly repo: string;
  readonly manifest: string;
  /** The consumer's own link first, then each package the path went through. */
  readonly via: readonly string[];
}

const LOCAL = /^(?:portal|link|file):(.+)$/;
const INSTALLED = ["dependencies", "optionalDependencies", "peerDependencies"] as const;

const json = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
const inside = (base: string, abs: string) => !relative(base, abs).startsWith("..");

/** The names a TS package and its same-checkout set install: what the host's portals can reach. */
function tsInstalled(host: Host): Set<string> {
  const names = new Set<string>();
  for (const dir of [host.dir, ...tsSiblings(host).map((s) => s.dir)]) {
    const pkg = json(join(dir, "package.json")) as Partial<Record<string, Record<string, string>>>;
    for (const f of INSTALLED) for (const name of Object.keys(pkg[f] ?? {})) names.add(name);
  }
  return names;
}

/** The host root's `portal:`/`link:` resolutions to folders outside it that `host` installs. */
function tsHops(host: Host): Omit<Hop, "via">[] {
  const pkg = JSON.parse(readText(host.repo, "package.json") || "{}") as {
    resolutions?: Record<string, string>;
  };
  const installed = tsInstalled(host);
  return Object.entries(pkg.resolutions ?? {}).flatMap(([name, spec]) => {
    const target = LOCAL.exec(spec)?.[1];
    if (!target || !installed.has(name)) return [];
    const abs = resolve(host.repo, target);
    if (inside(host.repo, abs)) return [];
    return [
      { language: "ts" as const, name, target: abs, repo: host.repo, manifest: "package.json" },
    ];
  });
}

/**
 * The uv `path` sources outside the host that `host` installs: its runtime dependencies' sources
 * in its own pyproject or the host root's, and those of each host member it depends on through
 * `{ workspace = true }`, theirs in turn.
 */
function pyHops(host: Host): Omit<Hop, "via">[] {
  const rootToml = readText(host.repo, "pyproject.toml");
  const rootSources = uvSources(rootToml);
  const out: Omit<Hop, "via">[] = [];
  const seen = new Set<string>();
  const visit = (memberDir: string): void => {
    const rel = relative(host.repo, memberDir) || ".";
    if (seen.has(rel)) return;
    seen.add(rel);
    const toml = readText(memberDir, "pyproject.toml");
    const own = uvSources(toml);
    for (const dep of pyDeclared(toml).runtime) {
      const mine = sourceFor(own, dep);
      const table = mine ?? sourceFor(rootSources, dep);
      const from = mine ? memberDir : host.repo;
      if (!table) continue;
      const path = field(table, "path");
      if (path) {
        const abs = resolve(from, path);
        const manifest = join(relative(host.repo, from) || ".", "pyproject.toml");
        if (!inside(host.repo, abs))
          out.push({ language: "py", name: dep, target: abs, repo: host.repo, manifest });
        else if (existsSync(join(abs, "pyproject.toml"))) visit(abs);
      } else if (/workspace\s*=\s*true/.test(table)) {
        const member = memberDirByName(host.repo, dep);
        if (member) visit(member);
      }
    }
  };
  visit(host.dir);
  return out;
}

const sourceFor = (sources: Map<string, string>, dep: string) =>
  [...sources].find(([n]) => normalize(n) === dep)?.[1];

/** A host member's folder by its distribution name, from `[tool.uv.workspace].members`. */
function memberDirByName(repo: string, name: string): string | undefined {
  const members = stringArray(readText(repo, "pyproject.toml"), "tool.uv.workspace", "members");
  return (members?.items ?? [])
    .map((m) => join(repo, m))
    .find((dir) => {
      const own = stringValue(readText(dir, "pyproject.toml"), "project", "name");
      return own !== undefined && normalize(own) === name;
    });
}

/** The folder a consumer's link points at, absolute. */
function linkDir(root: string, l: Link): string {
  return isAbsolute(l.target) ? l.target : resolve(root, dirname(l.manifest), l.target);
}

/**
 * The links behind the consumer's links: each linked package's own links (`portal:` resolutions
 * in its host root that it installs; uv `path` sources outside its host), followed hop by hop.
 * Each package is listed once, with the shortest path that led to it; one the consumer links
 * itself, or a link back into the consumer, is not listed. Links into the standard count here:
 * a hop is never standing, since the consumer did not choose it.
 */
export function findHops(at: string, standard: string = STANDARD_ROOT): Hop[] {
  const root = realpathSync(at);
  const direct = findLinks(root, standard, { includeStanding: true }).filter(
    (l) => l.state === "linked",
  );
  const seen = new Set(direct.map((l) => `${l.language} ${normalizeName(l)}`));
  const queue = direct.map((l) => ({ dir: linkDir(root, l), via: [l.name] }));
  const out: Hop[] = [];
  for (let next = queue.shift(); next; next = queue.shift()) {
    if (!existsSync(next.dir)) continue;
    const host = readHost(next.dir);
    if (typeof host === "string") continue;
    const hops = host.language === "ts" ? tsHops(host) : pyHops(host);
    for (const h of hops) {
      const key = `${h.language} ${normalizeName(h)}`;
      if (seen.has(key) || inside(root, h.target)) continue;
      seen.add(key);
      out.push({ ...h, via: next.via });
      queue.push({ dir: h.target, via: [...next.via, h.name] });
    }
  }
  return out;
}

const normalizeName = (l: { language: string; name: string }) =>
  l.language === "py" ? normalize(l.name) : l.name;
