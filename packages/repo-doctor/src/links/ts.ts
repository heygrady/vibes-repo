import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { findWorkspaceDirs, readText } from "../workspaces.ts";
import { githubScopes } from "./find.ts";
import { latestTag, noTagMessage, tagVersion, type Host } from "./host.ts";

type Manifest = Record<string, unknown> & {
  resolutions?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

const DEP_FIELDS = ["dependencies", "devDependencies", "optionalDependencies"] as const;

function read(root: string, path: string): Manifest {
  return JSON.parse(readText(root, path) || "{}") as Manifest;
}

function write(root: string, path: string, pkg: Manifest): void {
  writeFileSync(join(root, path), `${JSON.stringify(pkg, null, 2)}\n`);
}

/** Every package.json in the repo that declares `name` as a dependency. */
function declarers(root: string, name: string): string[] {
  const paths = [
    "package.json",
    ...findWorkspaceDirs(root)
      .filter((d) => d.hasPackageJson)
      .map((d) => `${d.dir}/package.json`),
  ];
  return paths.filter((p) => {
    const pkg = read(root, p) as Record<string, Record<string, string> | undefined>;
    return DEP_FIELDS.some((f) => pkg[f]?.[name] !== undefined);
  });
}

/**
 * What `yarn link <dir>` writes: `"<name>": "portal:<absolute dir>"` in the root `resolutions`
 * (Yarn reads resolutions only at the root). A package nothing declares yet also gets `"*"`:
 * in the dependencies of the workspace `to` names, or else in the root devDependencies (root
 * tooling, as the standing links to vibes-repo's tools are), so it installs. A `sibling` (a
 * `workspace:` dependency of a linked package, from its checkout) gets the portal alone.
 */
export function linkTs(root: string, host: Host, to?: string, sibling = false): string[] {
  const pkg = read(root, "package.json");
  const lines: string[] = [];
  pkg.resolutions = { ...pkg.resolutions, [host.name]: `portal:${host.dir}` };
  lines.push(
    `package.json: resolutions ${host.name} -> portal:${host.dir}${sibling ? " (a workspace dep of the link, same checkout)" : ""}`,
  );
  // A sibling needs only its portal: Yarn resolves the linked package's `workspace:` dep by it.
  const declared = sibling || declarers(root, host.name).length > 0;
  const into = to?.replace(/\/+$/, "");
  if (!declared && into && into !== ".") {
    const path = `${into}/package.json`;
    const ws = read(root, path);
    ws.dependencies = { ...ws.dependencies, [host.name]: "*" };
    write(root, path, ws);
    lines.push(`${path}: dependencies ${host.name} "*"`);
  } else if (!declared) {
    pkg.devDependencies = { ...pkg.devDependencies, [host.name]: "*" };
    lines.push(
      `package.json: devDependencies ${host.name} "*" (root tooling; --to <workspace> for a package's own)`,
    );
  }
  write(root, "package.json", pkg);
  return lines;
}

/** The root `portal:` resolution for `name`, as a folder, if it is linked. */
export function linkedTsDir(root: string, name: string): string | undefined {
  return /^portal:(.+)$/.exec(read(root, "package.json").resolutions?.[name] ?? "")?.[1];
}

/**
 * The portable form: the `portal:` resolution removed, and each declaration of the package set
 * to `^<version>` from the GitHub Packages release. Refuses (returns why) when the host is not
 * set up to publish or has no version yet.
 */
export function pinTs(
  root: string,
  name: string,
  host: Host | undefined,
  tag?: string,
): string[] | string {
  if (host) {
    if (host.private || !host.publishes)
      return `${name} is not published: its package.json is ${host.private ? '"private": true' : "missing publishConfig.registry"} (toolchain references/sharing.md). The link stays.`;
  }
  const chosen = tag ?? (host ? latestTag(host) : undefined);
  if (!chosen)
    return host
      ? noTagMessage(name, host)
      : `${name} has no version tag: pass --tag <folder>@<version>. The link stays.`;
  const range = `^${tagVersion(chosen)}`;
  const lines: string[] = [];
  const rootPkg = read(root, "package.json");
  if (rootPkg.resolutions?.[name] !== undefined) {
    const { [name]: _gone, ...rest } = rootPkg.resolutions;
    if (Object.keys(rest).length > 0) rootPkg.resolutions = rest;
    else delete rootPkg.resolutions;
    write(root, "package.json", rootPkg);
    lines.push(`package.json: resolutions ${name} removed`);
  }
  for (const path of declarers(root, name)) {
    const pkg = read(root, path) as Record<string, Record<string, string> | undefined>;
    for (const f of DEP_FIELDS) {
      const deps = pkg[f];
      if (deps?.[name] === undefined || deps[name] === range) continue;
      deps[name] = range;
      lines.push(`${path}: ${f} ${name} ${range}`);
    }
    write(root, path, pkg as Manifest);
  }
  const scope = /^@([^/]+)\//.exec(name)?.[1];
  if (scope && !githubScopes(root).includes(scope)) lines.push(addScope(root, scope));
  return lines;
}

/** The GitHub Packages block for `scope` in `.yarnrc.yml`, which a pinned range needs to install. */
export function addScope(root: string, scope: string): string {
  const block = `  ${scope}:
    npmAlwaysAuth: true
    npmPublishRegistry: "https://npm.pkg.github.com"
    npmRegistryServer: "https://npm.pkg.github.com"
`;
  const yml = readText(root, ".yarnrc.yml");
  const has = /^npmScopes:[ \t]*\n/m.test(yml);
  const next = has
    ? yml.replace(/^npmScopes:[ \t]*\n/m, (m) => m + block)
    : `${yml.trimEnd()}${yml.trim() ? "\n\n" : ""}npmScopes:\n${block}`;
  writeFileSync(join(root, ".yarnrc.yml"), next);
  return `.yarnrc.yml: npmScopes ${scope} (GitHub Packages)`;
}
