import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { normalize } from "../py-declared.ts";
import { stringArray } from "../toml.ts";
import { readText } from "../workspaces.ts";
import { field, manifests, uvSources } from "./find.ts";

const ROOT = "pyproject.toml";

/** The tag a pyproject's git source for `name` names, if it has one. */
function sourceTag(toml: string, name: string): string | undefined {
  const table = uvSources(toml).get(name) ?? "";
  return field(table, "git") ? field(table, "tag") : undefined;
}

/**
 * The root's `[tool.uv] override-dependencies` lines for `names` moved to the tag the pins now
 * name: `"match-core @ git+https://...example-models.git@rig-core%400.22.1#subdirectory=..."` (the
 * `@` in the tag written `%40`). The consumer decides the shared set (cross-repo skill,
 * linking-and-pinning), so the overrides move with the sources or the lock refuses. Other
 * override lines and comments stay as written. Returns one line per file changed.
 */
export function moveOverrides(root: string, names: readonly string[]): string[] {
  const toml = readText(root, ROOT);
  const found = stringArray(toml, "tool.uv", "override-dependencies");
  if (!found) return [];
  const wanted = new Map<string, string>();
  for (const name of names) {
    const tag = manifests(root)
      .python.map((m) => sourceTag(readText(root, m), name))
      .find(Boolean);
    if (tag) wanted.set(normalize(name), tag);
  }
  const text = toml.slice(found.span.start, found.span.end);
  const moved: string[] = [];
  const next = text.replaceAll(
    /"([A-Za-z0-9._-]+)(\s*@\s*git\+[^@"#\s]+@)([^#"]*)(#[^"]*)?"/g,
    (whole, name: string, head: string, tag: string, rest: string | undefined) => {
      const to = wanted.get(normalize(name))?.replaceAll("@", "%40");
      if (!to || to === tag) return whole;
      moved.push(name);
      return `"${name}${head}${to}${rest ?? ""}"`;
    },
  );
  if (moved.length === 0) return [];
  writeFileSync(
    join(root, ROOT),
    toml.slice(0, found.span.start) + next + toml.slice(found.span.end),
  );
  return moved.map((n) => `${ROOT}: [tool.uv] override-dependencies ${n} moved to the pinned tag`);
}

/**
 * Why the git sources for `names` do not all name one tag across the consumer's manifests (a
 * member the pin did not reach), naming the files; undefined when each package has one tag.
 */
export function splitSources(root: string, names: readonly string[]): string | undefined {
  for (const name of names) {
    const tags = new Map<string, string>();
    for (const m of manifests(root).python) {
      const tag = sourceTag(readText(root, m), name);
      if (tag) tags.set(m, tag);
    }
    if (new Set(tags.values()).size > 1)
      return `${name} would be left at more than one tag (${[...tags].map(([m, t]) => `${m}: ${t}`).join("; ")}): a member's source was not moved.`;
  }
  return undefined;
}
