import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { findWorkspaceDirs, readText } from "../workspaces.ts";
import { formatArray, requirementName, stringArray } from "../toml.ts";
import { latestTag, tagVersion, type Host } from "./host.ts";
import { setSource, sourceManifest } from "./py.ts";

/**
 * The `index` backend for Python pins: a private index (GitLab's PyPI registry, pyx) instead of
 * git tags. Future, not yet set up anywhere (cross-repo skill); this writes the config only:
 * a named `[[tool.uv.index]]` with `explicit = true` at the root, `<name> = { index = "<index>" }`
 * where its source was (a member's `[tool.uv.sources]`, else the root's), and a version range in
 * each declaring `dependencies`.
 */
export interface IndexPin {
  /** The index's name in `[[tool.uv.index]]`. */
  readonly index?: string;
  /** Its URL, for the first pin when the index is not declared yet. */
  readonly url?: string;
  readonly tag?: string;
}

const ROOT = "pyproject.toml";

/** The names of the `[[tool.uv.index]]` tables in a pyproject. */
export function indexNames(toml: string): string[] {
  return [...toml.matchAll(/^\[\[tool\.uv\.index\]\]\s*\n((?:(?!\[).*\n?)*)/gm)].flatMap((m) => {
    const name = /^name\s*=\s*"([^"]+)"/m.exec(m[1] ?? "")?.[1];
    return name ? [name] : [];
  });
}

/** `0.2.0` -> `>=0.2.0,<0.3.0`; `1.4.2` -> `>=1.4.2,<2`: the caret, in PEP 440. */
export function caretRange(version: string): string {
  const [major = 0, minor = 0] = version.split(".").map(Number);
  return major === 0 ? `>=${version},<0.${minor + 1}.0` : `>=${version},<${major + 1}`;
}

function setRequirement(toml: string, name: string, requirement: string): string {
  const found = stringArray(toml, "project", "dependencies");
  if (!found || !found.items.map(requirementName).includes(name)) return toml;
  const items = found.items.map((item) => (requirementName(item) === name ? requirement : item));
  return (
    toml.slice(0, found.span.start) +
    formatArray("dependencies", items) +
    toml.slice(found.span.end)
  );
}

export function pinPyIndex(
  root: string,
  name: string,
  host: Host | undefined,
  options: IndexPin,
): string[] | string {
  let toml = readText(root, ROOT);
  const declaredIndexes = indexNames(toml);
  const index = options.index ?? (declaredIndexes.length === 1 ? declaredIndexes[0] : undefined);
  if (!index)
    return `pass --index <name> (and --index-url the first time): the index backend needs a named [[tool.uv.index]]. Nothing changed.`;
  if (!declaredIndexes.includes(index) && !options.url)
    return `no [[tool.uv.index]] named ${index} in ${ROOT}: pass --index-url to declare it. Nothing changed.`;
  const tag = options.tag ?? (host ? latestTag(host) : undefined);
  if (!tag) return `pass --tag <folder>@<version>: ${name} has no version to pin. Nothing changed.`;
  const lines: string[] = [];
  if (!declaredIndexes.includes(index)) {
    toml = `${toml.trimEnd()}\n\n[[tool.uv.index]]\nname = "${index}"\nurl = "${options.url}"\nexplicit = true\n`;
    lines.push(`pyproject.toml: [[tool.uv.index]] ${index} = ${options.url} (explicit)`);
  }
  // The source stays where it was (a member's pyproject, as link writes it); the index is the root's.
  const holder = sourceManifest(root, name) ?? ROOT;
  if (holder === ROOT) toml = setSource(toml, name, `{ index = "${index}" }`);
  else
    writeFileSync(
      join(root, holder),
      setSource(readText(root, holder), name, `{ index = "${index}" }`),
    );
  lines.push(`${holder}: [tool.uv.sources] ${name} = { index = "${index}" }`);
  const requirement = `${name}${caretRange(tagVersion(tag))}`;
  const paths = [
    ROOT,
    ...findWorkspaceDirs(root)
      .filter((d) => d.hasPyproject)
      .map((d) => `${d.dir}/pyproject.toml`),
  ];
  for (const path of paths) {
    const before = path === ROOT ? toml : readText(root, path);
    const after = setRequirement(before, name, requirement);
    if (path === ROOT) toml = after;
    else if (after !== before) writeFileSync(join(root, path), after);
    if (after !== before) lines.push(`${path}: dependencies ${requirement}`);
  }
  writeFileSync(join(root, ROOT), toml);
  return lines;
}
