import { requirementName, sectionText, stringArray, tableKeys } from "./toml.ts";

/** PEP 503 normal form: `Foo_Bar.baz` -> `foo-bar-baz`. */
export function normalize(name: string): string {
  return name.toLowerCase().replaceAll(/[-_.]+/g, "-");
}

/** The requirement strings of every array in a table (`[project.optional-dependencies]`, `[dependency-groups]`); inline tables (`{ include-group = "x" }`) are skipped. */
function tableRequirements(toml: string, sectionName: string): string[] {
  const body = sectionText(toml, sectionName).replaceAll(/\{[^}]*\}/g, "");
  return [...body.matchAll(/"([^"\n]+)"/g)].map((m) => m[1] ?? "");
}

/** A uv member's (or the root's) declared distributions, normalized: `[project].dependencies`, its extras and its dependency groups. */
export function pyDeclared(toml: string): {
  runtime: Set<string>;
  dev: Set<string>;
} {
  const names = (items: readonly string[]) => items.map((r) => normalize(requirementName(r)));
  return {
    runtime: new Set([
      ...names(stringArray(toml, "project", "dependencies")?.items ?? []),
      ...names(tableRequirements(toml, "project.optional-dependencies")),
    ]),
    dev: new Set(names(tableRequirements(toml, "dependency-groups"))),
  };
}

/** The `[tool.uv.sources]` entries that are not `{ workspace = true }`: path, git, url and index sources. */
export function externalSources(toml: string): string[] {
  const body = sectionText(toml, "tool.uv.sources");
  return tableKeys(toml, "tool.uv.sources").filter((name) => {
    const line = new RegExp(`^"?${name.replaceAll(".", "\\.")}"?\\s*=\\s*(.*)$`, "m").exec(body);
    return !/workspace\s*=\s*true/.test(line?.[1] ?? "");
  });
}
