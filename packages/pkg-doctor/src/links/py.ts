import { writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { formatArray, requirementName, section, stringArray } from "../toml.ts";
import { findWorkspaceDirs, readText } from "../workspaces.ts";
import { field, uvSources } from "./find.ts";
import { latestTag, remoteUrl, tagExists, type Host } from "./host.ts";

const ROOT = "pyproject.toml";

/** `name = { ... }` set in the root `[tool.uv.sources]`, replacing the package's old line. */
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

function declared(root: string, name: string): boolean {
  const paths = [
    ROOT,
    ...findWorkspaceDirs(root)
      .filter((d) => d.hasPyproject)
      .map((d) => `${d.dir}/pyproject.toml`),
  ];
  return paths.some((p) =>
    (stringArray(readText(root, p), "project", "dependencies")?.items ?? [])
      .map(requirementName)
      .includes(name),
  );
}

function addRootDependency(toml: string, name: string): string {
  const found = stringArray(toml, "project", "dependencies");
  if (!found) {
    const sec = section(toml, "project");
    if (!sec) return `[project]\n${formatArray("dependencies", [name])}\n\n${toml}`;
    return `${toml.slice(0, sec.end).trimEnd()}\n${formatArray("dependencies", [name])}\n\n${toml.slice(sec.end).trimStart()}`;
  }
  const items = [...found.items, name];
  return (
    toml.slice(0, found.span.start) +
    formatArray("dependencies", items) +
    toml.slice(found.span.end)
  );
}

/**
 * The uv equivalent of `yarn link`: an editable path source in the root `pyproject.toml`
 * (relative to the root), and a root dependency when nothing in the repo declares it yet.
 */
export function linkPy(root: string, host: Host): string[] {
  let toml = readText(root, ROOT);
  const lines: string[] = [];
  const path = relative(root, host.dir);
  toml = setSource(toml, host.name, `{ path = "${path}", editable = true }`);
  lines.push(
    `pyproject.toml: [tool.uv.sources] ${host.name} = { path = "${path}", editable = true }`,
  );
  if (!declared(root, host.name)) {
    toml = addRootDependency(toml, host.name);
    lines.push(`pyproject.toml: dependencies + ${host.name} (declare it where it is used)`);
  }
  writeFileSync(join(root, ROOT), toml);
  return lines;
}

/** The root path source for `name`, as an absolute folder, if it is linked. */
export function linkedPyDir(root: string, name: string): string | undefined {
  const path = field(uvSources(readText(root, ROOT)).get(name) ?? "", "path");
  return path ? resolve(root, path) : undefined;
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
  let toml = readText(root, ROOT);
  const current = uvSources(toml).get(name) ?? "";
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
    return `${name} is neither linked nor pinned in ${ROOT}: link it first (pkg-doctor link <path>).`;
  } else if (!chosen) {
    return `${name} is pinned to ${field(current, "tag") ?? "a commit"}; pass --tag <folder>@<version> to move it.`;
  }
  const sub = subdirectory ? `, subdirectory = "${subdirectory}"` : "";
  const table = `{ git = "${url}", tag = "${chosen}"${sub} }`;
  toml = setSource(toml, name, table);
  writeFileSync(join(root, ROOT), toml);
  return [`pyproject.toml: [tool.uv.sources] ${name} = ${table}`];
}
