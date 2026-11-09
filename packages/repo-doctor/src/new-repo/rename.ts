import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { textFiles } from "./copy.ts";

/**
 * Rename the template's root name to the new one in every text file: the `@<name>/` scope, the
 * root manifests' names, the headings, lockfile entries. The snake_case form goes too. Returns
 * the files changed.
 */
export function renameAll(root: string, from: string, to: string): string[] {
  const pairs: [string, string][] = [[from, to]];
  const snake = (s: string) => s.replaceAll("-", "_");
  if (snake(from) !== from) pairs.push([snake(from), snake(to)]);
  const changed: string[] = [];
  for (const path of textFiles(root)) {
    const text = readFileSync(join(root, path), "utf8");
    let next = text;
    for (const [a, b] of pairs) next = next.replaceAll(a, b);
    if (next !== text) {
      writeFileSync(join(root, path), next);
      changed.push(path);
    }
  }
  return changed;
}

/**
 * `file:line` for each line that still names a dropped example (`words`, either case form) or a
 * removed root script (`yarn <script>`): for the agent to rewrite.
 */
export function mentions(
  root: string,
  words: readonly string[],
  scripts: readonly string[] = [],
): string[] {
  const alternatives = [
    ...words.map((w) => `\\b${w.replaceAll("-", "[-_]")}\\b`),
    ...scripts.map((s) => `\`yarn ${s}\``),
  ];
  if (alternatives.length === 0) return [];
  const pattern = new RegExp(alternatives.join("|"));
  const out: string[] = [];
  for (const path of textFiles(root)) {
    if (path.endsWith(".lock")) continue; // the installs rewrite these
    readFileSync(join(root, path), "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (pattern.test(line)) out.push(`${path}:${i + 1}`);
      });
  }
  return out;
}
