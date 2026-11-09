import { writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
  formatArray,
  requirementName,
  section,
  stringArray,
  stringValue,
  tableKeys,
} from "./toml.ts";
import { readText } from "./workspaces.ts";

function replaceArray(toml: string, sectionName: string, key: string, items: string[]): string {
  const found = stringArray(toml, sectionName, key);
  if (!found) {
    const sec = section(toml, sectionName);
    if (!sec) return `${toml.trimEnd()}\n\n[${sectionName}]\n${formatArray(key, items)}\n`;
    const body = toml.slice(sec.start, sec.end).trimEnd();
    const rest = toml.slice(sec.end).trimStart();
    return `${toml.slice(0, sec.start)}${body}\n${formatArray(key, items)}\n${rest ? `\n${rest}` : ""}`;
  }
  return toml.slice(0, found.span.start) + formatArray(key, items) + toml.slice(found.span.end);
}

function addSource(toml: string, name: string): string {
  if (tableKeys(toml, "tool.uv.sources").includes(name)) return toml;
  const line = `${name} = { workspace = true }`;
  const sec = section(toml, "tool.uv.sources");
  if (!sec) return `${toml.trimEnd()}\n\n[tool.uv.sources]\n${line}\n`;
  const body = toml.slice(sec.start, sec.end).trimEnd();
  return `${toml.slice(0, sec.start)}${body}\n${line}\n\n${toml.slice(sec.end).trimStart()}`;
}

/** A PEP 508 name for the root project: the root package.json's name, else the folder's. */
function rootProjectName(root: string): string {
  const pkg = JSON.parse(readText(root, "package.json") || "{}") as { name?: string };
  const raw = (pkg.name ?? basename(root)).replace(/^@[^/]+\//, "");
  return (
    raw
      .toLowerCase()
      .replaceAll(/[^a-z0-9._-]+/g, "-")
      .replaceAll(/^[^a-z0-9]+|[^a-z0-9]+$/g, "") || "workspace"
  );
}

/**
 * uv needs `project.name` once a `[project]` table exists (`uv lock` fails without it), and the
 * root dependencies live there. A root with only `[tool.uv]` tables gets a whole `[project]` at
 * the top: name, version and, from `.python-version`, requires-python. One with a nameless
 * `[project]` gets the name.
 */
function ensureRootProject(root: string, toml: string): string {
  const sec = section(toml, "project");
  const name = `name = "${rootProjectName(root)}"`;
  if (sec) {
    if (stringValue(toml, "project", "name") !== undefined) return toml;
    return `${toml.slice(0, sec.start)}\n${name}${toml.slice(sec.start)}`;
  }
  const python = /^(\d+\.\d+)/.exec(readText(root, ".python-version").trim())?.[1];
  const lines = [
    "[project]",
    name,
    'version = "0.0.0"',
    ...(python ? [`requires-python = ">=${python}"`] : []),
  ];
  return `${lines.join("\n")}\n\n${toml.trimStart()}`;
}

/**
 * Register a Python workspace in the root pyproject: member, uv source, and root dependency
 * when the root has a `[project]`. A virtual root (none) gets no `[project]` written: `uv sync`
 * already installs every member there, and adding one would make it sync only those listed.
 */
export function registerPython(root: string, dir: string, name: string): void {
  let toml = readText(root, "pyproject.toml");
  const virtual =
    section(toml, "project") === undefined && section(toml, "tool.uv.workspace") !== undefined;
  if (!virtual) toml = ensureRootProject(root, toml);
  const members = stringArray(toml, "tool.uv.workspace", "members")?.items ?? [];
  if (!members.includes(dir))
    toml = replaceArray(toml, "tool.uv.workspace", "members", [...members, dir].toSorted());
  const deps = stringArray(toml, "project", "dependencies")?.items ?? [];
  if (!virtual && !deps.map(requirementName).includes(name))
    toml = replaceArray(toml, "project", "dependencies", [...deps, name].toSorted());
  toml = addSource(toml, name);
  writeFileSync(join(root, "pyproject.toml"), toml);
}

/** Drop uv members whose folder no longer has a pyproject.toml. */
export function dropMembers(root: string, stale: readonly string[]): void {
  const toml = readText(root, "pyproject.toml");
  const members = stringArray(toml, "tool.uv.workspace", "members")?.items ?? [];
  const kept = members.filter((m) => !stale.includes(m));
  if (kept.length !== members.length)
    writeFileSync(
      join(root, "pyproject.toml"),
      replaceArray(toml, "tool.uv.workspace", "members", kept),
    );
}

/**
 * Make a node CLI tool's bin runnable from the root (`yarn <bin>`): Yarn only exposes the bins of
 * the root's own dependencies, so the root gets `"<name>": "workspace:*"` in devDependencies.
 */
export function registerBin(root: string, name: string): void {
  const pkg = JSON.parse(readText(root, "package.json") || "{}") as {
    devDependencies?: Record<string, string>;
  };
  const deps = { ...pkg.devDependencies, [name]: "workspace:*" };
  pkg.devDependencies = Object.fromEntries(
    Object.entries(deps).toSorted(([a], [b]) => a.localeCompare(b)),
  );
  writeFileSync(join(root, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);
}

/** Undo `registerPython`: drop the member, the root dependency and the uv source. */
export function unregisterPython(root: string, dir: string, name: string): void {
  let toml = readText(root, "pyproject.toml");
  const members = stringArray(toml, "tool.uv.workspace", "members")?.items ?? [];
  if (members.includes(dir))
    toml = replaceArray(
      toml,
      "tool.uv.workspace",
      "members",
      members.filter((m) => m !== dir),
    );
  const deps = stringArray(toml, "project", "dependencies")?.items ?? [];
  if (deps.map(requirementName).includes(name))
    toml = replaceArray(
      toml,
      "project",
      "dependencies",
      deps.filter((d) => requirementName(d) !== name),
    );
  const source = new RegExp(`^${name.replaceAll(".", "\\.")}\\s*=.*\\n`, "m");
  const sec = section(toml, "tool.uv.sources");
  if (sec)
    toml =
      toml.slice(0, sec.start) +
      toml.slice(sec.start, sec.end).replace(source, "") +
      toml.slice(sec.end);
  writeFileSync(join(root, "pyproject.toml"), toml);
}
