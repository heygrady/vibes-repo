/**
 * Just enough YAML for `~/.yarnrc.yml`: block mappings by indentation, read and edited by line so
 * every other line and comment stays as it is. Flow mappings and multi-line scalars are not read.
 */

interface Entry {
  readonly key: string;
  readonly line: number;
  readonly indent: number;
  readonly value: string;
  /** One past the last line of its block. */
  readonly end: number;
}

const KEY = /^(\s*)(?:"([^"]*)"|'([^']*)'|([^\s#"'][^:]*?)):(?:\s+(.*))?$/;
const content = (line: string): boolean => line.trim() !== "" && !line.trim().startsWith("#");
const indentOf = (line: string): number => line.length - line.trimStart().length;

/** The keys at `indent` among lines `[start, end)`, with the block each one owns. */
function entries(lines: readonly string[], start: number, end: number, indent: number): Entry[] {
  const out: Entry[] = [];
  for (let i = start; i < end; i++) {
    const line = lines[i] ?? "";
    if (!content(line) || indentOf(line) !== indent) continue;
    const m = KEY.exec(line);
    if (!m) continue;
    let stop = i + 1;
    while (stop < end && !(content(lines[stop] ?? "") && indentOf(lines[stop] ?? "") <= indent))
      stop++;
    out.push({ key: m[2] ?? m[3] ?? m[4] ?? "", line: i, indent, value: m[5] ?? "", end: stop });
  }
  return out;
}

/** The indent of the first content line in `[start, end)`, or `fallback`. */
function childIndent(lines: readonly string[], start: number, end: number, fallback: number) {
  for (let i = start; i < end; i++) if (content(lines[i] ?? "")) return indentOf(lines[i] ?? "");
  return fallback;
}

/** How a key matches a wanted one: registry URLs match with or without the trailing slash. */
export const same = (a: string, b: string): boolean =>
  a === b || a.replace(/\/+$/, "") === b.replace(/\/+$/, "");

/** Find the entry at `path` (each key matched by `same`), or how far the path got. */
function walk(lines: readonly string[], path: readonly string[]) {
  let start = 0;
  let end = lines.length;
  let indent = 0;
  let found: Entry | undefined;
  for (const [depth, key] of path.entries()) {
    const hit = entries(lines, start, end, indent).find((e) => same(e.key, key));
    if (!hit) return { found: undefined, depth, start, end, indent, parent: found };
    found = hit;
    start = hit.line + 1;
    end = hit.end;
    indent = childIndent(lines, start, end, indent + 2);
  }
  return { found, depth: path.length, start, end, indent, parent: found };
}

/** The scalar at `path` (`["npmScopes", "heygrady", "npmRegistryServer"]`), comments and quotes off. */
export function getYaml(yml: string, path: readonly string[]): string | undefined {
  const hit = walk(yml.split("\n"), path).found;
  if (!hit) return undefined;
  return hit.value
    .replace(/\s+#.*$/, "")
    .trim()
    .replace(/^(["'])(.*)\1$/, "$2");
}

/** The keys of the mapping at `path` (`["npmScopes"]` -> each scope), in file order. */
export function keysAt(yml: string, path: readonly string[]): string[] {
  const lines = yml.split("\n");
  const at = walk(lines, path);
  if (!at.found) return [];
  return entries(lines, at.start, at.end, at.indent).map((e) => e.key);
}

const quoteKey = (key: string): string => (/[:#\s"']/.test(key) ? `"${key}"` : key);

/** `yml` with the scalar at `path` set to `value` (written as given), adding what is missing. */
export function setYaml(yml: string, path: readonly string[], value: string): string {
  const lines = yml.split("\n");
  const at = walk(lines, path);
  if (at.found) {
    lines[at.found.line] = `${" ".repeat(at.found.indent)}${quoteKey(path.at(-1) ?? "")}: ${value}`;
    return lines.join("\n");
  }
  // Add the rest of the path under the deepest key found, after its block's last content line.
  const rest = path.slice(at.depth);
  const add = rest.map(
    (key, i) =>
      `${" ".repeat(at.indent + 2 * i)}${quoteKey(key)}:${i === rest.length - 1 ? ` ${value}` : ""}`,
  );
  if (at.depth === 0) {
    const body = yml.trimEnd();
    return `${body}${body ? "\n" : ""}${add.join("\n")}\n`;
  }
  let last = at.end - 1;
  while (last > at.start - 1 && !content(lines[last] ?? "")) last--;
  lines.splice(last + 1, 0, ...add);
  return lines.join("\n");
}
