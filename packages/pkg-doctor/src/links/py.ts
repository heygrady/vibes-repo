import { existsSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { externalSources, pyDeclared } from "../deps/declared.ts";
import { normalize } from "../deps/py-dists.ts";
import { formatArray, requirementName, section, stringArray } from "../toml.ts";
import { findWorkspaceDirs, readText } from "../workspaces.ts";
import { field, uvSources } from "./find.ts";
import { latestTag, remoteUrl, tagExists, type Host } from "./host.ts";

const ROOT = "pyproject.toml";

/** `name = { ... }` set in a pyproject's `[tool.uv.sources]`, replacing the package's old line. */
export function setSource(toml: string, name: string, table: string): string {
  const line = `${name} = ${table}`;
  const sec = section(toml, "tool.uv.sources");
  if (!sec) return `${toml.trimEnd()}\n\n[tool.uv.sources]\n${line}\n`;
  const body = toml.slice(sec.start, sec.end);
  const old = new RegExp(`^"?${name.replaceAll(".", "\\.")}"?\\s*=\\s*\\{[^}\\n]*\\}[ \\t]*$`, "m");
  const next = old.test(body)
    ? body.replace(old, line)
    : `${body.trimEnd()}\n${line}\n${sec.end < toml.length ? "\n" : ""}`;
  return toml.slice(0, sec.start) + next + toml.slice(sec.end);
}

/** The uv members (folders) whose pyproject declares `name`: dependencies, extras or groups. */
export function pyUsers(root: string, name: string): string[] {
  return findWorkspaceDirs(root)
    .filter((d) => d.hasPyproject && !d.hasPackageJson)
    .filter((d) => {
      const own = pyDeclared(readText(root, `${d.dir}/pyproject.toml`));
      return own.runtime.has(normalize(name)) || own.dev.has(normalize(name));
    })
    .map((d) => d.dir);
}

/** The manifest holding `name`'s uv source that is not `{ workspace = true }`: a member's first, else the root's. */
export function sourceManifest(root: string, name: string): string | undefined {
  return sourceManifests(root, name)[0];
}

/** Every manifest (members first, then the root) with a non-workspace source for `name`. */
export function sourceManifests(root: string, name: string): string[] {
  const members = findWorkspaceDirs(root)
    .filter((d) => d.hasPyproject && !d.hasPackageJson)
    .map((d) => `${d.dir}/pyproject.toml`);
  return [...members, ROOT].filter((p) => externalSources(readText(root, p)).includes(name));
}

function addDependency(toml: string, name: string): string {
  const found = stringArray(toml, "project", "dependencies");
  if (found?.items.map(requirementName).includes(name)) return toml;
  if (!found) {
    const sec = section(toml, "project");
    if (!sec) return `[project]\n${formatArray("dependencies", [name])}\n\n${toml}`;
    return `${toml.slice(0, sec.end).trimEnd()}\n${formatArray("dependencies", [name])}\n\n${toml.slice(sec.end).trimStart()}`;
  }
  return (
    toml.slice(0, found.span.start) +
    formatArray("dependencies", [...found.items, name]) +
    toml.slice(found.span.end)
  );
}

/** The root's own line for `name` dropped: its non-workspace source, and a dependency that is not a member. */
function dropFromRoot(root: string, name: string): string[] {
  let toml = readText(root, ROOT);
  const lines: string[] = [];
  const sec = section(toml, "tool.uv.sources");
  if (sec && externalSources(toml).includes(name)) {
    const old = new RegExp(`^"?${name.replaceAll(".", "\\.")}"?\\s*=.*\\n?`, "m");
    toml =
      toml.slice(0, sec.start) +
      toml.slice(sec.start, sec.end).replace(old, "") +
      toml.slice(sec.end);
    lines.push(`pyproject.toml: [tool.uv.sources] ${name} removed (it belongs to the member)`);
  }
  const deps = stringArray(toml, "project", "dependencies");
  const member = findWorkspaceDirs(root).some((d) => d.hasPyproject && d.name === name);
  if (deps && !member && deps.items.map(requirementName).includes(name)) {
    const kept = deps.items.filter((d) => requirementName(d) !== name);
    toml =
      toml.slice(0, deps.span.start) +
      formatArray("dependencies", kept) +
      toml.slice(deps.span.end);
    lines.push(`pyproject.toml: dependencies - ${name} (the member declares it)`);
  }
  if (lines.length > 0) writeFileSync(join(root, ROOT), toml);
  return lines;
}

/**
 * The uv equivalent of `yarn link`, where uv's own `uv add --package <m> --editable <path>`
 * puts it: an editable path source in the pyproject of the member that declares the package
 * (relative to that member), and nothing at the root. `to` names the member when none declares
 * it yet, and adds the dependency there. Declared by two or more members, the source is the
 * shared line in the root's `[tool.uv.sources]`; members that already hold their own source (a pin) all take the link, since a member's source wins. Returns why not when no member is known.
 */
export function linkPy(root: string, host: Host, to?: string): string[] | string {
  const users = pyUsers(root, host.name);
  // Members holding their own source win in uv, so with no `to` each of them takes the link (as pin does).
  const holders = to
    ? []
    : sourceManifests(root, host.name)
        .filter((m) => m !== ROOT)
        .map((m) => dirname(m));
  if (holders.length > 1) return holders.flatMap((m) => linkPy(root, host, m) as string[]);
  const target =
    to?.replace(/\/+$/, "") ??
    holders[0] ??
    (users.length === 1 ? users[0] : users.length > 1 ? "." : undefined);
  if (target === undefined)
    return `no uv member declares ${host.name}: pass --to <member folder> (the member that imports it), and link adds it there. Nothing changed.`;
  if (target !== "." && !existsSync(join(root, target, "pyproject.toml")))
    return `${target} is not a uv member (no pyproject.toml). Nothing changed.`;
  const manifest = target === "." ? ROOT : `${target}/pyproject.toml`;
  let toml = readText(root, manifest);
  const lines: string[] = [];
  const path = relative(join(root, target), host.dir);
  toml = setSource(toml, host.name, `{ path = "${path}", editable = true }`);
  lines.push(`${manifest}: [tool.uv.sources] ${host.name} = { path = "${path}", editable = true }`);
  if (target !== "." && !users.includes(target)) {
    toml = addDependency(toml, host.name);
    lines.push(`${manifest}: dependencies + ${host.name}`);
  }
  writeFileSync(join(root, manifest), toml);
  if (target !== ".") lines.push(...dropFromRoot(root, host.name));
  return lines;
}

/** The path source for `name` (a member's or the root's), as an absolute folder, if it is linked. */
export function linkedPyDir(root: string, name: string): string | undefined {
  const manifest = sourceManifest(root, name);
  if (!manifest) return undefined;
  const path = field(uvSources(readText(root, manifest)).get(name) ?? "", "path");
  return path ? resolve(root, dirname(manifest), path) : undefined;
}

/**
 * The portable form: a git source pinned to the host's `<folder>@<version>` tag, with its
 * subdirectory, read from the host's `origin`. An existing git source (a bump) keeps its URL and
 * subdirectory and takes the new tag. Refuses (returns why) with no remote or no tag.
 */
export function pinPy(
  root: string,
  name: string,
  host: Host | undefined,
  tag?: string,
): string[] | string {
  const holders = sourceManifests(root, name);
  const manifests = holders.length > 0 ? holders : [ROOT];
  const current = uvSources(readText(root, manifests[0] ?? ROOT)).get(name) ?? "";
  let url = field(current, "git");
  let subdirectory = field(current, "subdirectory");
  let chosen = tag;
  if (host) {
    url = remoteUrl(host.repo);
    subdirectory = host.subdirectory;
    if (!url)
      return `${host.repo} has no remote, so there is nothing portable to pin to (cross-repo skill, Repos with no remote). The link stays.`;
    chosen ??= latestTag(host);
    if (!chosen)
      return `${name} has no version tag in ${host.repo} yet: version it first (publish skill). The link stays.`;
    if (!tagExists(host.repo, chosen)) return `no tag ${chosen} in ${host.repo}. The link stays.`;
  } else if (!url) {
    return `${name} is neither linked nor pinned in any pyproject.toml: link it first (pkg-doctor link <path>).`;
  } else if (!chosen) {
    return `${name} is pinned to ${field(current, "tag") ?? "a commit"}; pass --tag <folder>@<version> to move it.`;
  }
  const sub = subdirectory ? `, subdirectory = "${subdirectory}"` : "";
  const table = `{ git = "${url}", tag = "${chosen}"${sub} }`;
  // Every member that holds a source for it moves together: a pin is one version per repo.
  return manifests.map((manifest) => {
    writeFileSync(join(root, manifest), setSource(readText(root, manifest), name, table));
    return `${manifest}: [tool.uv.sources] ${name} = ${table}`;
  });
}
