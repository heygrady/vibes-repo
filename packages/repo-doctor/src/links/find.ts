import { existsSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findWorkspaceDirs, readText } from "../workspaces.ts";
import { sectionText } from "../toml.ts";

/**
 * The vibes-repo checkout: the folder above this module whose `package.json` is vibes-repo's
 * root, or, when repo-doctor runs from a published install in `node_modules`, the usual
 * `~/projects/vibes-repo`. Links into it are the standing links to the standard's own tools
 * (repo-create skill, `references/adopting.md`, 1a), not links to list.
 */
export const STANDARD_ROOT = findStandardRoot(dirname(fileURLToPath(import.meta.url)));

/** The standard's own tools: pinned from GitHub Packages in a GitHub-mode repo, never listed. */
export const STANDARD_PACKAGES: readonly string[] = [
  "@heygrady/code-rules",
  "@heygrady/flow",
  "@heygrady/git-hooks",
  "@heygrady/pkg-doctor",
  "@heygrady/publish",
  "@heygrady/repo-doctor",
  "@heygrady/vibes-config",
  "@heygrady/vibes-repo-skills",
];

export function findStandardRoot(from: string): string {
  for (let dir = from; dir !== dirname(dir); dir = dirname(dir)) {
    const manifest = join(dir, "package.json");
    if (!existsSync(manifest)) continue;
    const { name } = JSON.parse(readFileSync(manifest, "utf8")) as { name?: string };
    if (name === "@heygrady/vibes-repo") return dir;
  }
  return join(homedir(), "projects/vibes-repo");
}

/** A dependency on another repo's package, linked (a local folder) or pinned (portable). */
export interface Link {
  readonly language: "ts" | "py";
  readonly name: string;
  readonly state: "linked" | "pinned";
  /** Linked: the folder as written. Pinned: the git URL (py) or the version range (ts). */
  readonly target: string;
  /** Pinned Python: the tag. */
  readonly tag?: string;
  /** Pinned, `links` only: the host checkout's newer tag, when the pin is behind it. */
  readonly latest?: string;
  /**
   * Pinned Python, `links` only: the newer tags passed over because their `requires-python`
   * leaves out this repo's Python, said in one line (`latest` is the newest one that admits it).
   */
  readonly skipped?: string;
  /** The repo-relative manifest that holds it. */
  readonly manifest: string;
}

/** `portal:`, `link:` and `file:` specifiers: the ones that name a folder on this machine. */
const LOCAL = /^(?:portal|link|file):(.+)$/;
const FIELDS = ["resolutions", "dependencies", "devDependencies", "optionalDependencies"] as const;
const GITHUB_REGISTRY = "npm.pkg.github.com";

/** The scopes `.yarnrc.yml` routes to GitHub Packages (`heygrady`, `neat-evolution`). */
export function githubScopes(root: string): string[] {
  const yml = readText(root, ".yarnrc.yml");
  const block = /^npmScopes:\s*\n((?:[ \t]+.*\n?)*)/m.exec(yml)?.[1] ?? "";
  const scopes: string[] = [];
  let current: string | undefined;
  for (const line of block.split("\n")) {
    const scope = /^ {2}"?([\w.-]+)"?:\s*$/.exec(line)?.[1];
    if (scope) current = scope;
    else if (current && line.includes(GITHUB_REGISTRY) && !scopes.includes(current))
      scopes.push(current);
  }
  return scopes;
}

/** The `[tool.uv.sources]` entries as name -> inline table text. */
export function uvSources(toml: string): Map<string, string> {
  const body = sectionText(toml, "tool.uv.sources");
  return new Map(
    [...body.matchAll(/^"?([A-Za-z0-9._-]+)"?\s*=\s*(\{[^}\n]*\})/gm)].map((m) => [
      m[1] ?? "",
      m[2] ?? "",
    ]),
  );
}

export function field(table: string, key: string): string | undefined {
  return new RegExp(`\\b${key}\\s*=\\s*"([^"]*)"`).exec(table)?.[1];
}

/**
 * True when `target`, written in `from` (repo-relative), points outside the repo, and, unless
 * `includeStanding`, outside vibes-repo too. A target inside the repo itself is never outside,
 * so vibes-repo's own tools are never links to it.
 */
export function isOutside(
  root: string,
  from: string,
  target: string,
  standard: string,
  includeStanding = false,
): boolean {
  const abs = isAbsolute(target) ? target : resolve(join(root, from), target);
  const inside = (base: string) => !relative(resolve(base), abs).startsWith("..");
  return !inside(root) && (includeStanding || !inside(standard));
}

export interface FindOptions {
  /**
   * List the standing links (into the standard's checkout) too. They are exempt only where they
   * cannot reach CI; in a GitHub-mode repo (`vibes.json` `publish.prs`) the ceremony and
   * `vibes-flow status` set this, so they are pinned for the PR and relinked on the next branch.
   */
  readonly includeStanding?: boolean;
  /**
   * List the standard's own tools where they are pinned from GitHub Packages (a GitHub-mode
   * repo), so `links` can say when one is behind and `pin --latest` can bump it.
   */
  readonly standingPins?: boolean;
}

/** Every manifest a link can sit in: the root's and each workspace's. */
export function manifests(root: string): { node: string[]; python: string[] } {
  const dirs = findWorkspaceDirs(root);
  return {
    node: [
      "package.json",
      ...dirs.filter((d) => d.hasPackageJson).map((d) => `${d.dir}/package.json`),
    ],
    python: [
      "pyproject.toml",
      ...dirs.filter((d) => d.hasPyproject).map((d) => `${d.dir}/pyproject.toml`),
    ],
  };
}

function nodeLinks(
  root: string,
  path: string,
  scopes: string[],
  standard: string,
  includeStanding: boolean,
  standingPins: boolean,
): Link[] {
  const text = readText(root, path);
  if (!text) return [];
  const pkg = JSON.parse(text) as Record<string, Record<string, string> | undefined>;
  const from = dirname(path);
  const linked = new Map<string, Link>();
  const pinned = new Map<string, Link>();
  for (const key of FIELDS)
    for (const [name, spec] of Object.entries(pkg[key] ?? {})) {
      if (typeof spec !== "string") continue;
      const target = LOCAL.exec(spec)?.[1];
      if (target) {
        if (isOutside(root, from, target, standard, includeStanding) && !linked.has(name))
          linked.set(name, { language: "ts", name, state: "linked", target, manifest: path });
        continue;
      }
      const scope = /^@([^/]+)\//.exec(name)?.[1];
      if (
        key !== "resolutions" &&
        scope &&
        (standingPins || !STANDARD_PACKAGES.includes(name)) &&
        scopes.includes(scope) &&
        !spec.startsWith("workspace:")
      )
        pinned.set(name, { language: "ts", name, state: "pinned", target: spec, manifest: path });
    }
  for (const name of linked.keys()) pinned.delete(name);
  return [...linked.values(), ...pinned.values()];
}

function pythonLinks(
  root: string,
  path: string,
  standard: string,
  includeStanding: boolean,
): Link[] {
  const text = readText(root, path);
  const from = dirname(path);
  const out: Link[] = [];
  for (const [name, table] of uvSources(text)) {
    const local = field(table, "path");
    const git = field(table, "git");
    const index = field(table, "index");
    if (local && isOutside(root, from, local, standard, includeStanding))
      out.push({ language: "py", name, state: "linked", target: local, manifest: path });
    else if (index)
      out.push({ language: "py", name, state: "pinned", target: `index ${index}`, manifest: path });
    else if (git)
      out.push({
        language: "py",
        name,
        state: "pinned",
        target: git,
        tag: field(table, "tag") ?? field(table, "rev"),
        manifest: path,
      });
  }
  return out;
}

/**
 * Every dependency on another repo's package: linked (a `portal:`/`link:`/`file:` specifier, a
 * uv `path` source outside the repo) or pinned (a GitHub Packages range in a scope `.yarnrc.yml`
 * routes there, a uv git source). The standard's own tools in vibes-repo are left out unless
 * `includeStanding`.
 */
export function findLinks(
  at: string,
  standard: string = STANDARD_ROOT,
  options: FindOptions = {},
): Link[] {
  const includeStanding = options.includeStanding === true;
  const root = realpathSync(at);
  const scopes = githubScopes(root);
  const { node, python } = manifests(root);
  const all = [
    ...node.flatMap((p) =>
      nodeLinks(root, p, scopes, standard, includeStanding, options.standingPins === true),
    ),
    ...python.flatMap((p) => pythonLinks(root, p, standard, includeStanding)),
  ];
  // A local resolution wins over a range for the same package: a link listed as linked, a
  // standing link to vibes-repo (its `"*"` devDependency) not listed at all.
  const resolutions =
    (
      JSON.parse(readText(root, "package.json") || "{}") as {
        resolutions?: Record<string, string>;
      }
    ).resolutions ?? {};
  const local = new Set(
    Object.entries(resolutions)
      .filter(([, spec]) => LOCAL.test(spec))
      .map(([name]) => `ts ${name}`),
  );
  for (const l of all) if (l.state === "linked") local.add(`${l.language} ${l.name}`);
  return all.filter((l) => l.state === "linked" || !local.has(`${l.language} ${l.name}`));
}
